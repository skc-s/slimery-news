/* スライムリー自動更新のテスト（実キー不要）
   実行: node tests/test-update.mjs
   RSS・Gemini・Commons はモックfetchで置き換え、全フローと失敗時の前号保持を確認する。 */
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  parseFeed, isListingUrl, applySelectionRules, enforceGlobalExtraCap,
  dedupeCrossGenre, isSameEvent, isAllowedLicense, isExcludedImageTitle,
  matchesImageTitle,
  assembleData, validateData, callGemini, findCommonsImage, runUpdate, CATEGORIES,
} from "../scripts/update.mjs";

let passed = 0;
const ok = (name) => { passed++; console.log(`  ok - ${name}`); };
const silent = () => {};

/* --- RSSパース --- */
{
  const rss2 = `<?xml version="1.0"?><rss version="2.0"><channel><title>x</title>
    <item><title><![CDATA[新スマホ &amp; 発売]]></title><link>https://example.com/a/1</link>
    <description>説明&lt;b&gt;文&lt;/b&gt;</description><pubDate>Mon, 15 Dec 2026 07:00:00 +0900</pubDate></item></channel></rss>`;
  const rdf = `<rdf:RDF><item rdf:about="https://example.com/b/2"><title>PCの話題</title>
    <link>https://example.com/b/2</link><description>抜粋</description>
    <dc:date>2026-12-15T08:00:00+09:00</dc:date></item></rdf:RDF>`;
  const atom = `<feed><entry><title>アニメの話題</title><link href="https://example.com/c/3"/>
    <summary>あらすじ</summary><published>2026-12-14T20:00:00+09:00</published></entry></feed>`;
  assert.equal(parseFeed(rss2, "A")[0].title, "新スマホ & 発売");
  assert.equal(parseFeed(rss2, "A")[0].publishedAt, "2026-12-15");
  assert.equal(parseFeed(rdf, "B")[0].url, "https://example.com/b/2");
  assert.equal(parseFeed(atom, "C")[0].url, "https://example.com/c/3");
  assert.equal(isListingUrl("https://example.com/category/news/"), true);
  assert.equal(isListingUrl("https://example.com/news/123.html"), false);
  ok("RSS 2.0 / RDF / Atom パースと一覧URL除外");
}

/* --- 選定ルールの強制（下限45・噂制限・上限5+2） --- */
{
  const cands = Array.from({ length: 10 }, (_, i) => ({
    title: `候補${i}`, url: `https://example.com/${i}`, description: "",
    publishedAt: "2026-12-15", sourceName: "媒体",
  }));
  const out = { topics: [
    { candidateIndex: 0, headline: "a", summary: "s", priority: 44 },              // 下限未満→除外
    { candidateIndex: 1, headline: "b", summary: "s", priority: 95, rumor: true }, // 噂→70に制限
    { candidateIndex: 2, headline: "c", summary: "s", priority: 90 },
    { candidateIndex: 3, headline: "d", summary: "s", priority: 88 },
    { candidateIndex: 4, headline: "e", summary: "s", priority: 86 },
    { candidateIndex: 5, headline: "f", summary: "s", priority: 84 },
    { candidateIndex: 6, headline: "g", summary: "s", priority: 82 },
    { candidateIndex: 7, headline: "h", summary: "s", priority: 81 },              // 超過2件まで
    { candidateIndex: 8, headline: "i", summary: "s", priority: 80 },              // 超過3件目→除外
    { candidateIndex: 9, headline: "j", summary: "s", priority: 80 },              // 超過3件目→除外
    { candidateIndex: 99, headline: "x", summary: "s", priority: 99 },             // 不正index→除外
  ]};
  const kept = applySelectionRules("mobile", cands, out, "2026-12-15");
  assert.equal(kept.length, 7);
  // 噂の上限は単体でも確認（上限5件の枠内に入る構成で）
  const rumorKept = applySelectionRules("mobile", cands, { topics: [
    { candidateIndex: 1, headline: "b", summary: "s", priority: 95, rumor: true }] }, "2026-12-15");
  assert.equal(rumorKept[0].priority, 70);
  assert.equal(rumorKept[0].hot, false);
  assert.ok(!kept.some((t) => t.headline === "a"));
  assert.ok(!kept.some((t) => t.headline === "j"));
  assert.equal(kept[0].sourceName, "媒体"); // 出典はRSS値そのまま
  ok("priority下限45・噂70制限・5+2上限・出典はRSS値");
}

/* --- 号全体の超過+6 --- */
{
  const byGenre = {};
  for (const { key } of CATEGORIES) {
    byGenre[key] = Array.from({ length: 7 }, (_, i) => ({
      category: key, headline: `${key}${i}`, summary: "s", priority: 90 - i,
      sourceUrl: `https://example.com/${key}/${i}`,
    }));
  }
  enforceGlobalExtraCap(byGenre);
  const extras = Object.values(byGenre).reduce((n, l) => n + Math.max(0, l.length - 5), 0);
  assert.equal(extras, 6);
  ok("号全体の超過は+6まで");
}

/* --- ジャンル横断の重複除去 --- */
{
  const a = { category: "mobile", headline: "新型スマホ発表会で折りたたみ機種が登場",
    summary: "新型スマホの発表会で、折りたたみ機種と新しいタブレットが発表された。価格は10万円から。",
    priority: 70, sourceUrl: "https://example.com/1", publishedAt: "2026-12-15", editionDate: "2026-12-15" };
  const b = { category: "gadget", headline: "新型スマホ発表会で折りたたみ機種が登場",
    summary: "新型スマホの発表会で、折りたたみ機種と新しいタブレットが発表された。価格は10万円から発売。",
    priority: 85, sourceUrl: "https://example.com/2", publishedAt: "2026-12-15", editionDate: "2026-12-15" };
  const c = { category: "game", headline: "人気ゲームの新作が発売決定",
    summary: "人気シリーズの新作が来春発売されることが決まった。",
    priority: 60, sourceUrl: "https://example.com/3", publishedAt: "2026-12-15", editionDate: "2026-12-15" };
  assert.equal(isSameEvent(a, b), true);
  assert.equal(isSameEvent(a, c), false);
  const result = dedupeCrossGenre({ mobile: [a], gadget: [b], game: [c] });
  assert.equal(result.mobile.length, 0);      // priorityの高いgadget側が残る
  assert.equal(result.gadget.length, 1);
  assert.equal(result.game.length, 1);
  ok("ジャンル横断重複は1件に（bigram Dice判定）");
}

/* --- 画像ライセンス・除外 --- */
{
  assert.equal(isAllowedLicense("CC0"), true);
  assert.equal(isAllowedLicense("CC BY 4.0"), true);
  assert.equal(isAllowedLicense("CC BY-SA 3.0"), true);
  assert.equal(isAllowedLicense("Public domain"), true);
  assert.equal(isAllowedLicense("CC BY-NC 4.0"), false);
  assert.equal(isAllowedLicense("CC BY-ND 4.0"), false);
  assert.equal(isAllowedLicense(""), false);
  assert.equal(isExcludedImageTitle("Anime fan art of a character"), true);
  assert.equal(isExcludedImageTitle("Midjourney generated cat"), true);
  assert.equal(isExcludedImageTitle("Smartphone on a desk.jpg"), false);
  ok("ライセンス許可リストと除外タイトル");
}

/* --- Commons検索（モックfetch・busyリトライ） --- */
{
  let calls = 0;
  const fetchImpl = async () => {
    calls++;
    if (calls === 1) return { ok: true, status: 200, json: async () => ({ query: { pages: {} } }) };
    return { ok: true, status: 200, json: async () => ({ query: { pages: {
      1: { title: "File:Bad NC.jpg", index: 1, imageinfo: [{ mime: "image/jpeg",
        extmetadata: { LicenseShortName: { value: "CC BY-NC 4.0" }, Artist: { value: "X" } } }] },
      2: { title: "File:Smartphone desk.jpg", index: 2, imageinfo: [{ mime: "image/jpeg",
        extmetadata: { LicenseShortName: { value: "CC BY 4.0" },
          Artist: { value: '<a href="#">山田</a>' }, Restrictions: { value: "" } } }] },
    } } }) };
  };
  const img = await findCommonsImage("smartphone", { fetchImpl, sleepImpl: async () => {}, log: silent });
  assert.equal(calls, 2);
  assert.equal(img.license, "CC BY 4.0");
  assert.equal(img.credit, "山田");
  assert.ok(img.url.includes("Special:FilePath/Smartphone%20desk.jpg?width=640"));
  assert.equal(img.generic, true);
  ok("Commons画像検索（空応答リトライ・NC除外・クレジット保存）");
}

/* --- 画像タイトルと主題の一致チェック --- */
{
  // 2026-12-15の実例：まどマギ記事に別キャラの絵、ゴールデンカムイ記事にSAOポスターがついた
  assert.equal(matchesImageTitle("Anime Girl upright version.jpg", "Madoka Magica"), false);
  assert.equal(matchesImageTitle("SAO Movie signature poster 20180303 plaque.jpg", "Golden Kamuy"), false);
  assert.equal(matchesImageTitle("Madoka Magica cosplay at Anime Expo.jpg", "Madoka Magica"), true);
  assert.equal(matchesImageTitle("IPhone models.jpg", "iPhone 17"), true);
  assert.equal(matchesImageTitle("Smartphone desk.jpg", "smartphone"), true);
  ok("画像タイトルと主題の一致チェック（無関係な画像を弾く）");
}

/* --- Commons検索：主題と合わない候補を飛ばす --- */
{
  const fetchImpl = async () => ({ ok: true, status: 200, json: async () => ({ query: { pages: {
    1: { title: "File:Anime Girl upright version.jpg", index: 1, imageinfo: [{ mime: "image/jpeg",
      extmetadata: { LicenseShortName: { value: "CC BY-SA 3.0" }, Artist: { value: "Niabot" } } }] },
    2: { title: "File:Madoka Magica cosplay at Anime Expo.jpg", index: 2, imageinfo: [{ mime: "image/jpeg",
      extmetadata: { LicenseShortName: { value: "CC BY 4.0" }, Artist: { value: "Cosplayer" } } }] },
  } } }) });
  const img = await findCommonsImage("Madoka Magica", { fetchImpl, sleepImpl: async () => {}, log: silent });
  assert.ok(img.url.includes("Madoka%20Magica%20cosplay%20at%20Anime%20Expo.jpg"));
  ok("Commons画像検索（主題と合わない候補を飛ばして合う画像を選ぶ）");
}

/* --- Commons検索：合う候補がなければnull（デフォルト画像に任せる） --- */
{
  const fetchImpl = async () => ({ ok: true, status: 200, json: async () => ({ query: { pages: {
    1: { title: "File:SAO Movie signature poster 20180303 plaque.jpg", index: 1, imageinfo: [{ mime: "image/jpeg",
      extmetadata: { LicenseShortName: { value: "CC BY-SA 4.0" }, Artist: { value: "Solomon203" } } }] },
  } } }) });
  const img = await findCommonsImage("Golden Kamuy", { fetchImpl, sleepImpl: async () => {}, log: silent });
  assert.equal(img, null);
  ok("Commons画像検索（合う候補がなければnullを返す）");
}

/* --- Gemini 429バックオフ --- */
{
  let calls = 0;
  const fetchImpl = async (url, opts) => {
    calls++;
    assert.ok(opts.headers["x-goog-api-key"]); // キーはヘッダーのみ
    if (calls < 3) return { ok: false, status: 429, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => ({
      candidates: [{ content: { parts: [{ text: '{"topics":[]}' }] } }] }) };
  };
  const out = await callGemini("prompt", {
    apiKey: "test-key", fetchImpl, sleepImpl: async () => {}, log: silent });
  assert.equal(calls, 3);
  assert.deepEqual(out, { topics: [] });
  ok("Gemini 429は指数バックオフで再試行");
}

/* --- data.json組み立て（pool移行・上限80・id通し番号・money除去） --- */
{
  const old = {
    editionDate: "2026-12-14",
    categories: [...CATEGORIES, { key: "money", label: "クレカ・お金" }],
    topics: [
      { id: 10, category: "mobile", editionDate: "2026-12-14", headline: "旧", summary: "s",
        tag: "その他", priority: 60, hot: false, publishedAt: null,
        sourceName: "A", sourceUrl: "https://example.com/old", image: null },
      { id: 11, category: "money", editionDate: "2026-12-14", headline: "お金", summary: "s",
        tag: "その他", priority: 60, hot: false, publishedAt: null,
        sourceName: "A", sourceUrl: "https://example.com/money", image: null },
    ],
    pool: Array.from({ length: 85 }, (_, i) => ({
      id: 100 + i, category: "pc", editionDate: "2026-12-01", headline: `p${i}`, summary: "s",
      tag: "その他", priority: 50, hot: false, publishedAt: null,
      sourceName: "A", sourceUrl: `https://example.com/pool/${i}`, image: null })),
    defaultImages: Object.fromEntries([...CATEGORIES.map(({ key }) => [key, []]), ["money", [{}]]]),
  };
  const fresh = { mobile: [{ category: "mobile", editionDate: "2026-12-15", headline: "新",
    summary: "s", tag: "発売", priority: 85, hot: true, publishedAt: "2026-12-15",
    sourceName: "B", sourceUrl: "https://example.com/new", image: null }] };
  const data = assembleData(old, fresh, new Set(["mobile"]), "2026-12-15");
  assert.equal(data.categories.length, 17);
  assert.ok(!data.topics.some((t) => t.category === "money"));
  assert.ok(!("money" in data.defaultImages));
  assert.equal(data.pool.length, 80);
  assert.ok(data.pool.some((t) => t.sourceUrl === "https://example.com/old"));
  const newTopic = data.topics.find((t) => t.headline === "新");
  assert.ok(newTopic.id > 184);
  validateData(data);
  ok("assembleData（17ジャンル・pool上限80・id通し番号）+ validateData");
}

/* --- 全フロー（モックfetch: RSS→選定→重複除去→画像→書き出し） --- */
const dir = await mkdtemp(path.join(tmpdir(), "slimery-test-"));
const dataPath = path.join(dir, "data.json");
const initial = {
  editionDate: "2026-12-14", categories: CATEGORIES,
  topics: CATEGORIES.map(({ key }, i) => ({
    id: i + 1, category: key, editionDate: "2026-12-14", headline: `前号${key}`,
    summary: "s", tag: "その他", priority: 55, hot: false, publishedAt: "2026-12-14",
    sourceName: "前媒体", sourceUrl: `https://example.com/prev/${key}`, image: null })),
  pool: [],
  defaultImages: Object.fromEntries(CATEGORIES.map(({ key }) => [key, []])),
  note: "test",
};
await writeFile(dataPath, JSON.stringify(initial));

function mockFetchFactory({ failGenres = new Set(), failAll = false } = {}) {
  return async (url) => {
    const u = String(url);
    if (u.includes("commons.wikimedia.org")) {
      // クエリの主題を含むタイトルを返す（主題チェックを素通りさせるため）
      const q = new URL(u).searchParams.get("gsrsearch")?.replace("filetype:bitmap ", "") || "subject";
      return { ok: true, status: 200, json: async () => ({ query: { pages: {
        1: { title: `File:${q} photo.jpg`, index: 1, imageinfo: [{ mime: "image/jpeg",
          extmetadata: { LicenseShortName: { value: "CC0" }, Artist: { value: "作者" } } }] },
      } } }) };
    }
    if (failAll) throw new Error("network down");
    // RSS: URLからジャンルを推定できないので、フィードごとに一意な記事を返す
    const seed = [...u].reduce((a, c) => a + c.charCodeAt(0), 0);
    const items = [0, 1, 2].map((i) => `<item><title>話題${seed}-${i} 新製品が発売</title>
      <link>https://example.com/article/${seed}/${i}</link>
      <description>価格は${1000 + i}円、発売日は今月末。</description>
      <pubDate>${new Date().toUTCString()}</pubDate></item>`).join("");
    return { ok: true, status: 200, text: async () => `<rss><channel>${items}</channel></rss>` };
  };
}

{
  const result = await runUpdate({
    dataPath, mock: true, fetchImpl: mockFetchFactory(),
    sleepImpl: async () => {}, log: silent,
  });
  assert.equal(result.succeeded.length, 17);
  assert.ok(result.data.topics.length > 0);
  assert.ok(result.data.topics.every((t) => t.image?.license === "CC0"));
  assert.ok(result.data.pool.length > 0); // 前号がpoolへ
  const written = JSON.parse(await readFile(dataPath, "utf8"));
  validateData(written);
  ok("全フロー（RSS実取得形式→モック選定→画像→data.json生成→検証）");
}

/* --- ジャンル単位の失敗は前回分を保持 --- */
{
  const before = JSON.parse(await readFile(dataPath, "utf8"));
  const animeBefore = before.topics.filter((t) => t.category === "anime");
  const result = await runUpdate({
    dataPath, fetchImpl: mockFetchFactory(), sleepImpl: async () => {}, log: silent,
    selectImpl: async (genre, candidates) => {
      if (genre === "anime") throw new Error("Gemini HTTP 429（上限）");
      const { mockSelect } = await import("../scripts/update.mjs");
      return mockSelect(genre, candidates);
    },
  });
  assert.equal(result.succeeded.length, 16);
  assert.deepEqual(
    result.data.topics.filter((t) => t.category === "anime").map((t) => t.id),
    animeBefore.map((t) => t.id));
  ok("失敗ジャンルは前回分を保持、他ジャンルは更新");
}

/* --- 全ジャンル失敗時はdata.jsonを変更しない --- */
{
  const beforeText = await readFile(dataPath, "utf8");
  await assert.rejects(
    runUpdate({ dataPath, mock: true, fetchImpl: mockFetchFactory({ failAll: true }),
      sleepImpl: async () => {}, log: silent }),
    /全ジャンルで収集に失敗/);
  assert.equal(await readFile(dataPath, "utf8"), beforeText);
  ok("全ジャンル失敗時は前号保持（ファイル不変）");
}

console.log(`\n全${passed}件のテストに合格しました`);

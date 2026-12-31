#!/usr/bin/env node
/* スライムリー 自動更新スクリプト
GitHub Actions（cron 1日2回）から実行される。
RSS取得 → Gemini（1ジャンル1回）で選定+要約 → ジャンル横断重複除去
→ Wikimedia Commons画像 → data.json 書き出し。
失敗時は前号を保持する（ジャンル単位でも）。APIキーは環境変数 GEMINI_API_KEY のみ。
依存ライブラリなし（Node.js 20+ 標準機能のみ）。 */
import { readFile, writeFile, rename} from "node:fs/promises";
import { fileURLToPath} from "node:url";
import path from "node:path";

/* ================= 設定 ================= */
export const CATEGORIES = [
  { key: "mobile", label: "スマホ・タブレット"},
  { key: "pc", label: "パソコン"},
  { key: "gadget", label: "ガジェット"},
  { key: "game", label: "ゲーム"},
  { key: "anime", label: "アニメ"},
  { key: "manga", label: "漫画"},
  { key: "sports", label: "スポーツ"},
  { key: "movie", label: "映画"},
  { key: "music", label: "音楽"},
  { key: "entertainment", label: "芸能"},
  { key: "food", label: "料理・グルメ"},
  { key: "travel", label: "旅行"},
  { key: "fashion", label: "ファッション・美容"},
  { key: "pet", label: "ペット"},
  { key: "car", label: "車"},
  { key: "hobby", label: "ホビー・おもちゃ"},
  { key: "life", label: "生活・暮らし"},
];

/* ジャンルの振り分け基準（HANDOFF.md） */
export const SCOPES = {
  mobile: "iPhone/Androidスマホ、iPad/Androidタブレット、iOS/Android、携帯キャリアの話題。Macはパソコン、Apple Watch/AirPods等のウェアラブル・オーディオはガジェットなので選ばない。",
  pc: "Mac/Windowsパソコン、OS、周辺機器、PCソフトの話題。スマホ・タブレットは選ばない。",
  gadget: "ウェアラブル、オーディオ、カメラ、家電、その他ガジェットの話題。スマホ本体・パソコン本体は選ばない。",
  game: "ゲーム全般（家庭用・PC・スマホゲーム、ハード、イベント）の話題。",
  anime: "アニメ作品・放送・配信・イベント・声優の話題。ネタバレ禁止。",
  manga: "漫画作品・新刊・連載・漫画家・電子書籍の話題。ネタバレ禁止。",
  sports: "スポーツ全般（野球・サッカー・相撲・格闘技・オリンピックなど）の話題。選手・試合・記録の話題。",
  movie: "映画作品・公開・興行・映画祭の話題。",
  music: "音楽・アーティスト・ライブ・新曲・音楽チャートの話題。",
  entertainment: "芸能人・テレビ・タレント・お笑いの話題。ゴシップやプライバシーの詮索は選ばない。",
  food: "料理・レシピ・グルメ・外食・食品の話題。お店の紹介や季節の食べ物の話題。",
  travel: "旅行・観光地・ホテル・交通の話題。お得なキャンペーンや季節の旅先の話題。",
  fashion: "ファッション・美容・コスメの話題。新作やトレンドの話題。",
  pet: "ペット（犬・猫など）の話題。癒やしや飼い方の話題。動物の虐待や悲しい話題は選ばない。",
  car: "車・バイクの話題。新車・試乗・技術の話題。",
  hobby: "ホビー・おもちゃ・フィギュア・プラモデル・コレクションの話題。子どもも楽しめる話題。",
  life: "生活・暮らしの話題。家事・収納・日用品・季節の行事の話題。お金や医療・健康アドバイスの話題は選ばない。",
};

/* ジャンル別ペルソナ（HANDOFF.md。クレカ・お金は廃止済み） */
export const PERSONAS = {
  mobile: "明るくミーハー、新製品に素直にわくわく。色・デザインの変化に目が行くが、価格や発売日はきちんと伝える。反応例:「え、かわいい！」「これは欲しくなる……」",
  pc: "落ち着いて詳しい、お姉さん寄り。性能や使い勝手の変化を噛み砕いて伝える。時々敬語。反応例:「これは助かりますね」「地味に大きい変化ですよ」",
  gadget: "好奇心旺盛、「これ便利そう」が口癖寄り。日常での用途が伝わる書き方。反応例:「これ便利そう！」「生活が変わりそう」",
  game: "元気でテンション高め、でもうるさくない。感嘆符は控えめ。反応例:「来た！」「これは遊びたい！」",
  anime: "熱量高め、推し語り寄り。ファンが嬉しくなるポイントを拾う。ネタバレ禁止。反応例:「待ってた……！」「これは見なきゃ」",
  manga: "静かに熱い、じっくり読むタイプ。落ち着いた文で空気感を丁寧に。ネタバレ禁止。反応例:「続きが気になる……」「じっくり読みたい」",
  sports: "元気で応援上手、勝負のドラマに素直に感動する。数字や記録はきちんと伝える。反応例:「すごい！」「これは熱い！」",
  movie: "映画好き、観た気になるポイントを拾う。ネタバレ禁止。反応例:「これは観たい！」「泣きそう……」",
  music: "音楽好き、メロディや歌詞の良さを伝える。ライブの熱気が伝わる書き方。反応例:「この曲いいなぁ」「ライブ行きたい！」",
  entertainment: "明るくミーハー、テレビの話題に素直に反応する。悪口や詮索はしない。反応例:「え、そうなの！？」「面白そう！」",
  food: "食いしん坊、美味しそうなポイントを伝える。季節や旬に目が行く。反応例:「美味しそう！」「食べたい……」",
  travel: "旅好き、行きたくなるポイントを拾う。景色や体験が伝わる書き方。反応例:「行ってみたい！」「きれい……」",
  fashion: "おしゃれ好き、色や形の変化に目が行く。真似したくなるポイントを伝える。反応例:「かわいい！」「真似したいな」",
  pet: "動物好き、癒やしのポイントを拾う。優しい文で。反応例:「かわいい……」「癒やされる〜」",
  car: "車好き、デザインや走りの変化を伝える。反応例:「かっこいい！」「乗ってみたい！」",
  hobby: "わくわくする、集めたくなる気持ちを伝える。子どもも分かる言葉で。反応例:「欲しい！」「作ってみたい！」",
  life: "しっかり者、暮らしが楽になるポイントを伝える。反応例:「便利そう！」「試してみたいな」",
};

/* RSSフィード一覧（2026-12-15に実際に取得して生存確認したものだけ。
確認結果は README.md の「RSSフィード一覧」参照） */
export const FEEDS = {
  mobile: [
    { name: "ケータイ Watch", url: "https://k-tai.watch.impress.co.jp/data/rss/1.0/ktw/feed.rdf"},
    { name: "ITmedia Mobile", url: "https://rss.itmedia.co.jp/rss/2.0/mobile.xml"},
    { name: "iPhone Mania", url: "https://iphone-mania.jp/feed/"},
    { name: "AppBank", url: "https://www.appbank.net/feed"},
  ],
  pc: [
    { name: "PC Watch", url: "https://pc.watch.impress.co.jp/data/rss/1.0/pcw/feed.rdf"},
    { name: "ITmedia PC USER", url: "https://rss.itmedia.co.jp/rss/2.0/pcuser.xml"},
    { name: "窓の杜", url: "https://forest.watch.impress.co.jp/data/rss/1.0/wf/feed.rdf"},
    { name: "AKIBA PC Hotline!", url: "https://akiba-pc.watch.impress.co.jp/data/rss/1.0/ah/feed.rdf"},
  ],
  gadget: [
    { name: "家電 Watch", url: "https://kaden.watch.impress.co.jp/data/rss/1.0/kdw/feed.rdf"},
    { name: "AV Watch", url: "https://av.watch.impress.co.jp/data/rss/1.0/avw/feed.rdf"},
    { name: "ギズモード・ジャパン", url: "https://www.gizmodo.jp/index.xml"},
    { name: "デジカメ Watch", url: "https://dc.watch.impress.co.jp/data/rss/1.0/dcw/feed.rdf"},
  ],
  game: [
    { name: "4Gamer.net", url: "https://www.4gamer.net/rss/index.xml"},
    { name: "AUTOMATON", url: "https://automaton-media.com/feed/"},
    { name: "GAME Watch", url: "https://game.watch.impress.co.jp/data/rss/1.0/gmw/feed.rdf"},
    { name: "電ファミニコゲーマー", url: "https://news.denfaminicogamer.jp/feed"},
  ],
  anime: [
    { name: "アニメ！アニメ！", url: "https://animeanime.jp/rss/index.rdf"},
    { name: "声優グランプリ", url: "https://seigura.com/feed"},
    { name: "電撃ホビーウェブ", url: "https://hobby.dengeki.com/feed"},
  ],
  manga: [
    { name: "Google ニュース（漫画）", url: "https://news.google.com/rss/search?q=%E6%BC%AB%E7%94%BB&hl=ja&gl=JP&ceid=JP:ja"},
    { name: "マンバ", url: "https://manba.co.jp/feed"},
    { name: "少年ジャンプ＋", url: "https://shonenjumpplus.com/rss"},
    { name: "となりのヤングジャンプ", url: "https://tonarinoyj.jp/rss"},
    { name: "コミックDAYS", url: "https://comic-days.com/rss"},
    { name: "Google ニュース（漫画 新刊）", url: "https://news.google.com/rss/search?q=%E6%BC%AB%E7%94%BB%20%E6%96%B0%E5%88%8A&hl=ja&gl=JP&ceid=JP:ja"},
  ],
  sports: [
    { name: "Google ニュース（スポーツ）", url: "https://news.google.com/rss/search?q=%E3%82%B9%E3%83%9D%E3%83%BC%E3%83%84&hl=ja&gl=JP&ceid=JP:ja"},
  ],
  movie: [
    { name: "Google ニュース（映画）", url: "https://news.google.com/rss/search?q=%E6%98%A0%E7%94%BB&hl=ja&gl=JP&ceid=JP:ja"},
  ],
  music: [
    { name: "Google ニュース（音楽）", url: "https://news.google.com/rss/search?q=%E9%9F%B3%E6%A5%BD&hl=ja&gl=JP&ceid=JP:ja"},
  ],
  entertainment: [
    { name: "Google ニュース（芸能）", url: "https://news.google.com/rss/search?q=%E8%8A%B8%E8%83%BD&hl=ja&gl=JP&ceid=JP:ja"},
  ],
  food: [
    { name: "Google ニュース（グルメ）", url: "https://news.google.com/rss/search?q=%E3%82%B0%E3%83%AB%E3%83%A1&hl=ja&gl=JP&ceid=JP:ja"},
  ],
  travel: [
    { name: "トラベル Watch", url: "https://travel.watch.impress.co.jp/data/rss/1.0/trw/feed.rdf"},
    { name: "Google ニュース（旅行）", url: "https://news.google.com/rss/search?q=%E6%97%85%E8%A1%8C&hl=ja&gl=JP&ceid=JP:ja"},
  ],
  fashion: [
    { name: "Google ニュース（ファッション）", url: "https://news.google.com/rss/search?q=%E3%83%95%E3%82%A1%E3%83%83%E3%82%B7%E3%83%A7%E3%83%B3&hl=ja&gl=JP&ceid=JP:ja"},
    { name: "WWD Japan", url: "https://www.wwdjapan.com/feed"},
  ],
  pet: [
    { name: "Google ニュース（ペット）", url: "https://news.google.com/rss/search?q=%E3%83%9A%E3%83%83%E3%83%88&hl=ja&gl=JP&ceid=JP:ja"},
  ],
  car: [
    { name: "カー Watch", url: "https://car.watch.impress.co.jp/data/rss/1.0/car/feed.rdf"},
    { name: "くるまのニュース", url: "https://kuruma-news.jp/feed/"},
    { name: "ベストカーWeb", url: "https://bestcarweb.jp/rss/"},
  ],
  hobby: [
    { name: "HOBBY Watch", url: "https://hobby.watch.impress.co.jp/data/rss/1.0/hbw/feed.rdf"},
    { name: "Google ニュース（ホビー）", url: "https://news.google.com/rss/search?q=%E3%83%9B%E3%83%93%E3%83%BC&hl=ja&gl=JP&ceid=JP:ja"},
  ],
  life: [
    { name: "Google ニュース（生活）", url: "https://news.google.com/rss/search?q=%E7%94%9F%E6%B4%BB&hl=ja&gl=JP&ceid=JP:ja"},
    { name: "Google ニュース（暮らし）", url: "https://news.google.com/rss/search?q=%E6%9A%AE%E3%82%89%E3%81%97&hl=ja&gl=JP&ceid=JP:ja"},
    { name: "ROOMIE", url: "https://www.roomie.jp/feed"},
    { name: "ライフハッカー", url: "https://www.lifehacker.jp/feed/index.xml"},
    { name: "Google ニュース（家事・収納）", url: "https://news.google.com/rss/search?q=%E5%AE%B6%E4%BA%8B%20%E5%8F%8E%E7%B4%8D&hl=ja&gl=JP&ceid=JP:ja"},
  ],
};

export const SETTINGS = {
  minPriority: 45, // 掲載下限（弱い話題で件数を埋めない）
  maxPerGenre: 6, // 通常のジャンル上限
  hotThreshold: 80, // 「話題」バッジ＆超過可のしきい値
  hotExtraPerGenre: 2, // priority 80+ のジャンルごと超過上限
  hotExtraTotal: 6, // 号全体の超過上限
  poolMax: 120, // 過去号プール上限
  candidatesPerGenre: 48, // Geminiへ渡す候補上限（トークン節約）
  candidateMaxAgeDays: 7, // これより古い候補は原則渡さない
  defaultModel: "gemini-3.5-flash-lite", // 環境変数 GEMINI_MODEL で差し替え可
};

const USER_AGENT = "SlimeryBot/1.0 (RSS reader; +https://github.com/)";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ================= ユーティリティ ================= */
export function jstDateString(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Tokyo", year: "numeric", month: "2-digit", day: "2-digit",
    }).format(now);
}

export function decodeEntities(s) {
  return String(s?? "")
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
  .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">")
  .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
}
export function stripTags(s) {
  const noCdata = String(s ?? "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
  return decodeEntities(noCdata.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}
function tagText(block, names) {
  for (const name of names) {
    const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i"));
    if (m) return stripTags(m[1]);
    const self = block.match(new RegExp(`<${name}(?:\\s[^>]*?)?\\shref="([^"]+)"`, "i"));
    if (self) return decodeEntities(self[1]).trim();
  }
  return "";
}

/* RSS 2.0 / RDF(RSS 1.0) / Atom をざっくりパースする（依存なし） */
export function parseFeed(xml, sourceName) {
  const items = [];
  const blocks = String(xml).match(/<(?:item|entry)(?:\s[^>]*)?>[\s\S]*?<\/(?:item|entry)>/gi) || [];
  for (const block of blocks) {
    const title = tagText(block, ["title"]);
    let link = tagText(block, ["link"]);
    if (!link) {
      const guid = tagText(block, ["guid", "id"]);
      if (/^https?:\/\//.test(guid)) link = guid;
      }
      if (!title ||!/^https?:\/\//.test(link)) continue;
        const description = tagText(block, ["description", "summary", "content:encoded", "content"])
        .slice(0, 400);
        const dateRaw = tagText(block, ["pubDate", "dc:date", "published", "updated", "date"]);
        const d = dateRaw? new Date(dateRaw): null;
        const publishedAt = d &&!Number.isNaN(d.getTime())? jstDateString(d): null;
        items.push({ title, url: link.trim(), description, publishedAt, sourceName});
      }
      return items;
    }

    export function normalizeUrl(u) {
      try {
        const url = new URL(u);
        url.hash = "";
        for (const p of [...url.searchParams.keys()]) {
          if (/^(utm_|fbclid|gclid|ref$|source$)/.test(p)) url.searchParams.delete(p);
        }
        return url.toString().replace(/\/$/, "");
      } catch { return String(u?? "").trim();}
    }

    /* 一覧ページ等のURLを除外する */
    export function isListingUrl(u) {
      try {
        const { pathname} = new URL(u);
        if (pathname === "/" || pathname === "") return true;
        return /\/(category|categories|tag|tags|list|index|archive|archives|ranking|search)(\/|$|\.)/i.test(pathname)
        || /\/page\/\d+\/?$/i.test(pathname);
      } catch { return true;}
    }

    async function fetchWithTimeout(url, options = {}, timeoutMs = 20000, fetchImpl = fetch) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      try {
        return await fetchImpl(url, {...options, signal: ctrl.signal, redirect: "follow"});
      } finally { clearTimeout(timer);}
    }

    export async function fetchFeed(feed, fetchImpl = fetch) {
      const res = await fetchWithTimeout(feed.url, {
          headers: { "user-agent": USER_AGENT, accept: "application/rss+xml, application/atom+xml, application/xml, text/xml"},
        }, 20000, fetchImpl);
      if (!res.ok) throw new Error(`RSS ${feed.name}: HTTP ${res.status}`);
      const xml = await res.text();
      return parseFeed(xml, feed.name);
    }

    /* ジャンルの候補を集める。フィード単位の失敗は許容し、全部失敗したら throw */
    export async function collectCandidates(genreKey, { fetchImpl = fetch, now = new Date(), log = console.log} = {}) {
      const feeds = FEEDS[genreKey] || [];
      const results = await Promise.allSettled(feeds.map((f) => fetchFeed(f, fetchImpl)));
      const seen = new Set();
      const all = [];
      let okFeeds = 0;
      results.forEach((r, i) => {
          if (r.status === "fulfilled") {
            okFeeds++;
            for (const item of r.value) {
              const key = normalizeUrl(item.url);
              if (seen.has(key) || isListingUrl(item.url)) continue;
              seen.add(key);
              all.push(item);
            }
          } else {
            log(` [${genreKey}] RSS失敗 ${feeds[i].name}: ${r.reason.message}`);
          }
        });
      if (okFeeds === 0) throw new Error(`[${genreKey}] RSSを1つも取得できませんでした`);
      const cutoff = new Date(now.getTime() - SETTINGS.candidateMaxAgeDays * 86400000);
      const fresh = all.filter((c) =>!c.publishedAt || new Date(c.publishedAt + "T00:00:00+09:00") >= cutoff);
      const sorted = (fresh.length >= 5 ? fresh : all)
        .sort((a, b) => String(b.publishedAt || "").localeCompare(String(a.publishedAt || "")));
      // 候補が特定媒体に偏らないよう、媒体ごとに均等に混ぜてから上限で切る
      const bySource = new Map();
      for (const c of sorted) {
        if (!bySource.has(c.sourceName)) bySource.set(c.sourceName, []);
        bySource.get(c.sourceName).push(c);
      }
      const pool = [];
      let added = true;
      while (added && pool.length < SETTINGS.candidatesPerGenre) {
        added = false;
        for (const list of bySource.values()) {
          if (list.length && pool.length < SETTINGS.candidatesPerGenre) {
            pool.push(list.shift()); added = true;
          }
        }
      }
      return pool;
    }

    /* ================= Gemini ================= */
    export function buildPrompt(genreKey, candidates) {
      const label = CATEGORIES.find((c) => c.key === genreKey)?.label || genreKey;
      const list = candidates.map((c, i) =>
        `[${i}] ${c.title}\n 媒体: ${c.sourceName} / 日付: ${c.publishedAt || "不明"}\n 抜粋: ${c.description || "（なし）"}`).join("\n");
      return `あなたは「スライムリー」というSNS風情報まとめの編集者です。ジャンル「${label}」の候補記事から、掲載する話題を選んで要約してください。


${SCOPES[genreKey]}


優しい女の子がSNSに投稿しているイメージ。ジャンル別の個性: ${PERSONAS[genreKey]}
個性は文の雰囲気と目の付けどころに少しにじむ程度。口癖の繰り返しや事実の水増しは禁止。過剰な萌え語尾禁止。


- 物差しは「日本の読者がおっと思うか」。日本で買える／申し込める／読める／遊べる、知名度、具体的な数字や変化、話題性を優先する。
- 海外限定マイナー製品、日本発売未定、仕事向けの細かい発表は priority 35以下にして原則選ばない（世界級の大発表のみ例外）。
- priority は 0〜100。目安: 90以上=ジャンル全体が沸く級、80〜89=むっちゃ話題、60〜79=注目、45〜59=通常、44以下=掲載しない。
- 掲載下限は priority ${SETTINGS.minPriority}。弱い話題で件数を埋めない。ふさわしい話題がなければ0件でもよい。
- 通常は最大${SETTINGS.maxPerGenre}件。priority ${SETTINGS.hotThreshold}以上の話題だけ、最大${SETTINGS.maxPerGenre + SETTINGS.hotExtraPerGenre}件まで選んでよい。
- 噂・リークは priority を${SETTINGS.hotThreshold}未満に制限し、単独媒体のリークは70以下。rumor を true にし、文内でも未確定と分かるように書く。
- 同じイベントの記事が複数あれば1件だけ選ぶ。発表会全体の記事は、このジャンルが主役のときだけ選ぶ。
- 一覧ページ・まとめページ・広告色の強い記事は選ばない。


- 簡単な言葉で書く。中学生でもすっと読める日常の言葉に言い換える（例: 搭載→入ってる、発売開始→売り始めた、大幅に向上→だいぶ良くなった）。見出しも同様。
- 1文目に一番強い材料（数字・価格・日付・固有名詞・驚きの変化・損得）を置き、反応と事実を一文に溶かす。汎用的な入り（「新しい発表があったよ」等）や、反応だけ・名前だけの1文目は禁止。
- 最初の2文で「何が起きたか」と大事な数字・日付が分かること。折りたたみ表示（最初の5行ほど）だけで要点が伝わる構成にする。
- 釣り・誇張・事実と違う断定・煽り言葉（衝撃／ヤバい／知らないと損）は禁止。強さは盛るのではなく一番強い事実を最初に置くことで作る。
- 長さ・構成は話題ごとに変える。短い話題は80〜140字、具体情報が多い話題は〜300字。全記事を同じ長さ・同じ型にしない。
- 「気になるね」「続報を見たい」だけの埋め草感想、定型の締め文（「気になったら下のリンクからどうぞ」等）は禁止。
- 絵文字は1記事に最大1つまで、文末のみ、なくてもよい。
- 改行は最大2か所（冒頭の反応の後、製品名・作品名の後）まで。本文は改行せず一続きに流す。
- ネタバレ禁止（アニメ・漫画）。
- 事実は候補の見出し・抜粋の範囲内だけ。書かれていない数字・日付・価格を作らない。


- imageQuery は、その話題の主題そのものを表す英語2〜5語（作品名・製品名・人物名・イベント名など。例: "Madoka Magica", "Golden Kamuy", "iPhone 17"）。主題と関係ない一般的な被写体（例: "anime girl"）は禁止。主題の画像がCommonsになさそうでも、主題の名前をそのまま書く（見つからなければこちらでデフォルト画像にする）。合う主題が思いつかなければ null。


JSONだけを出力する（説明文・コードフェンス禁止）。
{"topics":[{"candidateIndex":0,"headline":"見出し","summary":"本文","tag":"発売","priority":78,"rumor":false,"imageQuery":"iPhone 17"}]}
tag は短い分類（発売／発表／アップデート／イベント／セール／噂 など）。candidateIndex は候補番号。出典URL・媒体名は出力しない（こちらで候補の値をそのまま使う）。


${list}`;
    }

    /* Gemini呼び出し。429/5xx は指数バックオフで再試行する。キーはヘッダーでのみ渡し、ログに出さない。 */
    export async function callGemini(prompt, {
        apiKey, model = SETTINGS.defaultModel, fetchImpl = fetch,
        maxRetries = 3, sleepImpl = sleep, log = console.log,
      } = {}) {
      if (!apiKey) throw new Error("GEMINI_API_KEY が設定されていません");
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      let lastError;
      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        try {
          const res = await fetchWithTimeout(url, {
              method: "POST",
              headers: { "content-type": "application/json", "x-goog-api-key": apiKey},
              body: JSON.stringify({
                  contents: [{ parts: [{ text: prompt}]}],
                  generationConfig: { temperature: 0.7, responseMimeType: "application/json"},
                }),
            }, 60000, fetchImpl);
          if (res.status === 429 || res.status >= 500) {
            lastError = new Error(`Gemini HTTP ${res.status}`);
            if (attempt < maxRetries) {
              const wait = Math.min(60000, 5000 * 2 ** attempt);
              log(` Gemini ${res.status}。${Math.round(wait / 1000)}秒待って再試行 (${attempt + 1}/${maxRetries})`);
              await sleepImpl(wait);
              continue;
            }
            throw lastError;
          }
          if (!res.ok) {
            const body = await res.text().catch(() => "");
            throw new Error(`Gemini HTTP ${res.status}: ${body.slice(0, 500)}`);
          }
          const data = await res.json();
          const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
          if (!text) throw new Error("Geminiの応答が空でした");
          return parseModelJson(text);
        } catch (e) {
          lastError = e;
          if (attempt < maxRetries && /abort|fetch failed|network/i.test(e.message)) {
            await sleepImpl(Math.min(30000, 3000 * 2 ** attempt));
            continue;
          }
          throw e;
        }
      }
      throw lastError;
    }

    export function parseModelJson(text) {
      const cleaned = String(text).replace(/```(?:json)?/gi, "").trim();
const start = cleaned.indexOf("{"), end = cleaned.lastIndexOf("}");
if (start < 0 || end < start) throw new Error("Geminiの応答からJSONを取り出せませんでした");
return JSON.parse(cleaned.slice(start, end + 1));
}

/* テスト・ドライラン用モック。候補の先頭から決定的に選ぶ（実キーなしで全フロー確認用） */
export function mockSelect(genreKey, candidates) {
return {
topics: candidates.slice(0, 3).map((c, i) => ({
candidateIndex: i,
headline: c.title.slice(0, 60),
summary: `${c.title}、気になる話題だね！${(c.description || "くわしくは元記事で読めるよ。").slice(0, 120)}`,
tag: "その他",
priority: 82 - i * 10,
rumor: false,
imageQuery: { mobile: "smartphone", pc: "laptop computer", gadget: "wireless earbuds",
game: "video game controller", anime: "anime convention", manga: "manga books",
sports: "soccer stadium", movie: "movie theater", music: "concert stage",
entertainment: "television studio", food: "japanese food", travel: "japan travel",
fashion: "fashion model", pet: "dog", car: "sports car", hobby: "toys",
life: "home interior"}[genreKey] || null,
})),
};
}

/* モデル出力を検証し、編集ルールをサーバー側でも強制する */
export function applySelectionRules(genreKey, candidates, modelOutput, editionDate) {
const raw = Array.isArray(modelOutput?.topics)? modelOutput.topics: [];
const used = new Set();
const topics = [];
for (const t of raw) {
const idx = t?.candidateIndex;
if (!Number.isInteger(idx) || idx < 0 || idx >= candidates.length || used.has(idx)) continue;
const headline = String(t.headline || "").trim();
const summary = String(t.summary || "").trim();
if (!headline ||!summary) continue;
used.add(idx);
let priority = Math.round(Number(t.priority));
if (!Number.isFinite(priority)) continue;
priority = Math.max(0, Math.min(100, priority));
if (t.rumor === true) priority = Math.min(priority, 70); // 噂は話題(80)未満、単独リーク想定で70以下
if (priority < SETTINGS.minPriority) continue; // 掲載下限を強制
const c = candidates[idx];
topics.push({
category: genreKey,
editionDate,
headline,
summary,
tag: String(t.tag || "その他").slice(0, 12),
priority,
hot: priority >= SETTINGS.hotThreshold,
publishedAt: c.publishedAt || null,
sourceName: c.sourceName, // 出典はRSSの値をそのまま使う
sourceUrl: c.url,
image: null,
_imageQuery: typeof t.imageQuery === "string" && t.imageQuery.trim()? t.imageQuery.trim(): null,
});
}
topics.sort((a, b) => b.priority - a.priority);
const kept = [];
let extra = 0;
for (const t of topics) {
if (kept.length < SETTINGS.maxPerGenre) kept.push(t);
else if (t.priority >= SETTINGS.hotThreshold && extra < SETTINGS.hotExtraPerGenre) {
kept.push(t); extra++;
}
}
return kept;
}

/* 号全体の超過（+6）上限を強制する */
export function enforceGlobalExtraCap(topicsByGenre) {
const extras = [];
for (const [genre, list] of Object.entries(topicsByGenre)) {
list.forEach((t, i) => { if (i >= SETTINGS.maxPerGenre) extras.push({ genre, t});});
}
if (extras.length <= SETTINGS.hotExtraTotal) return topicsByGenre;
extras.sort((a, b) => b.t.priority - a.t.priority);
const drop = new Set(extras.slice(SETTINGS.hotExtraTotal).map((e) => e.t));
for (const genre of Object.keys(topicsByGenre)) {
topicsByGenre[genre] = topicsByGenre[genre].filter((t) =>!drop.has(t));
}
return topicsByGenre;
}

/* ================= ジャンル横断の重複除去（仕様書5-3） ================= */
function bigrams(s) {
const text = String(s || "").replace(/\s+/g, "");
const set = new Map();
for (let i = 0; i < text.length - 1; i++) {
const bg = text.slice(i, i + 2);
set.set(bg, (set.get(bg) || 0) + 1);
}
return set;
}
export function diceCoefficient(a, b) {
const A = bigrams(a), B = bigrams(b);
let inter = 0, totalA = 0, totalB = 0;
for (const v of A.values()) totalA += v;
for (const v of B.values()) totalB += v;
if (!totalA ||!totalB) return 0;
for (const [k, v] of A) inter += Math.min(v, B.get(k) || 0);
return (2 * inter) / (totalA + totalB);
}
export function featureTokens(s) {
const text = String(s || "");
const tokens = new Set();
for (const m of text.matchAll(/[A-Za-z][A-Za-z0-9\-]{2,}|[ァ-ヶー]{3,}|\d{2,}(?:\.\d+)?/g)) {
tokens.add(m[0].toLowerCase());
}
return tokens;
}
export function isSameEvent(a, b) {
if (normalizeUrl(a.sourceUrl) === normalizeUrl(b.sourceUrl)) return true;
const dice = diceCoefficient(a.headline + a.summary, b.headline + b.summary);
if (dice >= 0.40) return true;
if (dice >= 0.27) {
const ta = featureTokens(a.headline + a.summary);
const shared = [...featureTokens(b.headline + b.summary)].filter((t) => ta.has(t));
const dayA = (a.publishedAt || a.editionDate || "").slice(5);
const dayB = (b.publishedAt || b.editionDate || "").slice(5);
if (shared.length >= 2 && dayA && dayA === dayB) return true;
}
return false;
}
/* 重複したら priority の高い方（一番合うジャンルのコピー）を残す */
export function dedupeCrossGenre(topicsByGenre) {
const flat = [];
for (const genre of CATEGORIES.map((c) => c.key)) {
for (const t of topicsByGenre[genre] || []) flat.push(t);
}
const kept = [];
for (const t of flat) {
const dupIdx = kept.findIndex((k) => isSameEvent(k, t));
if (dupIdx < 0) kept.push(t);
else if (t.priority > kept[dupIdx].priority) kept[dupIdx] = t;
}
const result = {};
for (const genre of CATEGORIES.map((c) => c.key)) {
result[genre] = kept.filter((t) => t.category === genre)
.sort((a, b) => b.priority - a.priority);
}
return result;
}

/* ================= Wikimedia Commons 画像（仕様書5-4） ================= */
const EXCLUDED_TITLE_WORDS = ["hentai", "ecchi", "nude", "fanart", "clipart", "midjourney", "chatgpt"];
const EXCLUDED_TITLE_PHRASES = ["fan art", "dall-e", "stable diffusion", "ai generated", "key art", "box art", "cover art"];
export function isAllowedLicense(license) {
const l = String(license || "").trim();
if (/^(CC0|Public domain)/i.test(l)) return true;
if (/^CC BY-NC|^CC BY-ND/i.test(l)) return false;
return /^CC BY(-SA)?\b/i.test(l);
}
export function isExcludedImageTitle(title) {
const t = String(title || "").toLowerCase();
if (EXCLUDED_TITLE_PHRASES.some((p) => t.includes(p))) return true;
return EXCLUDED_TITLE_WORDS.some((w) => new RegExp(`\\b${w}\\b`).test(t));
}

/* 画像タイトルが検索クエリの主題と関係あるかの関門。関係ない画像（別キャラ・別作品）
   を記事の画像にしないためのもの。クエリから意味のある単語を抜き、タイトルに1つでも
   含まれれば採用する。単語が抜けない短いクエリは、従来どおり最初の候補を採用する。
   "anime" / "manga" は除外する（"Anime Girl" のような無関係な絵が通ってしまうため）。 */
const IMAGE_TITLE_STOPWORDS = new Set(["the", "and", "for", "with", "from", "movie", "film", "poster", "image", "photo", "anime", "manga"]);
export function matchesImageTitle(title, query) {
  const t = String(title || "").toLowerCase();
  const words = String(query || "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length >= 3 && !IMAGE_TITLE_STOPWORDS.has(w));
  if (!words.length) return true;
  return words.some((w) => t.includes(w));
}

export async function findCommonsImage(query, { fetchImpl = fetch, sleepImpl = sleep, maxRetries = 3, log = console.log} = {}) {
if (!query) return null;
const params = new URLSearchParams({
action: "query", format: "json", generator: "search",
gsrsearch: `filetype:bitmap ${query}`, gsrnamespace: "6", gsrlimit: "20",
prop: "imageinfo", iiprop: "url|mime|extmetadata", iiurlwidth: "640",
});
const url = `https://commons.wikimedia.org/w/api.php?${params}`;
        for (let attempt = 0; attempt <= maxRetries; attempt++) {
          try {
            const res = await fetchWithTimeout(url, { headers: { "user-agent": USER_AGENT}}, 20000, fetchImpl);
            if (res.status === 429 || res.status >= 500) throw new Error(`Commons HTTP ${res.status}`);
            if (!res.ok) return null;
            const data = await res.json();
            const pages = Object.values(data?.query?.pages || {})
            .sort((a, b) => (a.index?? 99) - (b.index?? 99));
            if (!pages.length) {
              // Commons検索が「too busy」で空を返すことがあるのでリトライ
              if (attempt < maxRetries) { await sleepImpl(2000 * 2 ** attempt); continue;}
              return null;
            }
            for (const page of pages) {
              const info = page.imageinfo?.[0];
              if (!info ||!/^image\/(jpeg|png)$/.test(info.mime || "")) continue;
              const title = String(page.title || "").replace(/^File:/, "");
              if (isExcludedImageTitle(title)) continue;
              if (!matchesImageTitle(title, query)) continue; // 主題と関係ない画像は採用しない
              const meta = info.extmetadata || {};
              const license = stripTags(meta.LicenseShortName?.value || "");
              if (!isAllowedLicense(license)) continue;
              const restrictions = String(meta.Restrictions?.value || "").toLowerCase();
              if (restrictions.includes("fan-art")) continue;
              const credit = stripTags(meta.Artist?.value || "") || "Wikimedia Commons";
              return {
                url: `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(title)}?width=640`,
                credit: credit.slice(0, 120),
                license,
                pageUrl: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(title)}`,
                generic: true, // 作品・製品そのものではないイメージ画像として表示
                sourceName: "Wikimedia Commons",
              };
            }
            return null; // 合う画像がなければデフォルト画像に任せる
          } catch (e) {
            if (attempt < maxRetries) { await sleepImpl(2000 * 2 ** attempt); continue;}
            log(` 画像検索失敗（${query}）: ${e.message}。デフォルト画像を使います`);
            return null;
          }
        }
        return null;
      }

      /* ================= data.json 組み立て・検証 ================= */
      export function assembleData(oldData, newByGenre, succeededGenres, editionDate) {
        const oldTopics = (oldData.topics || []).filter((t) => t.category!== "money");
        const oldPool = (oldData.pool || []).filter((t) => t.category!== "money");
        const topics = [];
        for (const { key} of CATEGORIES) {
          if (succeededGenres.has(key) && (newByGenre[key] || []).length) topics.push(...newByGenre[key]);
          else {
            // 候補0件・失敗時は前号を保持。前号も空なら過去号poolから直近分を戻す（空表示防止）
            const retained = oldTopics.filter((t) => t.category === key);
            topics.push(...(retained.length ? retained : oldPool.filter((t) => t.category === key).slice(0, 3)));
          }
        }
        // id通し番号
        let nextId = Math.max(0,...oldTopics.map((t) => t.id || 0),...oldPool.map((t) => t.id || 0)) + 1;
        for (const t of topics) if (!Number.isInteger(t.id)) t.id = nextId++;
        // 古い号はpoolへ（上限80、topicsと重複するURLは除く）
        const topicUrls = new Set(topics.map((t) => normalizeUrl(t.sourceUrl)));
        const carried = oldTopics.filter((t) => succeededGenres.has(t.category));
        const poolSeen = new Set();
        const pool = [];
        for (const t of [...carried,...oldPool]) {
          const key = normalizeUrl(t.sourceUrl);
          if (topicUrls.has(key) || poolSeen.has(key)) continue;
          poolSeen.add(key);
          pool.push(t);
          if (pool.length >= SETTINGS.poolMax) break;
        }
        const defaultImages = {};
        for (const { key} of CATEGORIES) {
          defaultImages[key] = (oldData.defaultImages?.[key] || []).slice(0, 4);
        }
        return {
          editionDate,
          categories: CATEGORIES.map((c) => ({...c})),
          topics: topics.map(({ _imageQuery,...t}) => t),
          pool,
          defaultImages,
          note: oldData.note || "このファイルはサーバー側cronが差し替える想定。topics=現在の号、pool=過去号プール（無限スクロール/未読ローテーション用）、defaultImages=ジャンル別デフォルト画像（イメージ画像）。",
        };
      }

      export function validateData(data) {
        const errors = [];
        if (!/^\d{4}-\d{2}-\d{2}$/.test(data.editionDate || "")) errors.push("editionDate が不正");
        const catKeys = (data.categories || []).map((c) => c.key);
        if (JSON.stringify(catKeys)!== JSON.stringify(CATEGORIES.map((c) => c.key))) {
          errors.push(`categories が17ジャンル固定でない: ${catKeys.join(",")}`);
        }
        const ids = new Set(), urls = new Set();
        const checkTopic = (t, where) => {
          if (!catKeys.includes(t.category)) errors.push(`${where}: 不明なcategory ${t.category}`);
          if (!t.headline ||!t.summary ||!t.sourceUrl ||!t.sourceName) errors.push(`${where}: 必須項目不足`);
          if (!Number.isInteger(t.id) || ids.has(t.id)) errors.push(`${where}: id重複/不正 ${t.id}`);
          ids.add(t.id);
          if (typeof t.priority!== "number" || t.priority < 0 || t.priority > 100) errors.push(`${where}: priority不正`);
          if (t.hot!== (t.priority >= SETTINGS.hotThreshold)) errors.push(`${where}: hot判定不一致`);
          if (t.image &&!isAllowedLicense(t.image.license)) errors.push(`${where}: 画像ライセンス不可 ${t.image.license}`);
        };
        (data.topics || []).forEach((t, i) => {
            checkTopic(t, `topics[${i}]`);
            const u = normalizeUrl(t.sourceUrl);
            if (urls.has(u)) errors.push(`topics[${i}]: sourceUrl重複`);
            urls.add(u);
          });
        (data.pool || []).forEach((t, i) => checkTopic(t, `pool[${i}]`));
        if ((data.pool || []).length > SETTINGS.poolMax) errors.push("poolが上限80を超えている");
        for (const { key} of CATEGORIES) {
          if (!Array.isArray(data.defaultImages?.[key])) errors.push(`defaultImages.${key} がない`);
        }
        if (errors.length) throw new Error("data.json検証エラー:\n- " + errors.join("\n- "));
        return true;
      }

      /* ================= メイン ================= */
      export async function runUpdate({
          dataPath, outPath = dataPath, apiKey = process.env.GEMINI_API_KEY,
          model = process.env.GEMINI_MODEL || SETTINGS.defaultModel,
          mock = false, fetchImpl = fetch, sleepImpl = sleep, log = console.log, now = new Date(),
          selectImpl = null, imageImpl = null, genres = null,
        } = {}) {
        const editionDate = jstDateString(now);
        const oldData = JSON.parse(await readFile(dataPath, "utf8"));
        const newByGenre = {};
        const succeeded = new Set();
        const failures = [];

        for (const { key, label} of CATEGORIES.filter(c=>!genres||genres.includes(c.key))) {
          try {
            log(`[${label}] RSS取得中…`);
            const candidates = await collectCandidates(key, { fetchImpl, now, log});
            log(`[${label}] 候補${candidates.length}件。選定・要約中…`);
            const output = selectImpl
            ? await selectImpl(key, candidates)
            : mock
            ? mockSelect(key, candidates)
            : await callGemini(buildPrompt(key, candidates),
              { apiKey, model, fetchImpl, sleepImpl, log});
            newByGenre[key] = applySelectionRules(key, candidates, output, editionDate);
            succeeded.add(key);
            log(`[${label}] ${newByGenre[key].length}件を採用`);
          } catch (e) {
            failures.push(`${label}: ${e.message}`);
            log(`[${label}] 失敗（前回分を保持）: ${e.message}`);
          }
        }

        if (succeeded.size === 0) {
          // 全ジャンル失敗: data.jsonには触らない（前号がそのまま残る）
          throw new Error("全ジャンルで収集に失敗しました。data.jsonは変更していません。\n" + failures.join("\n"));
        }

        enforceGlobalExtraCap(newByGenre);
        const deduped = dedupeCrossGenre(newByGenre);

        // 画像（失敗しても記事は出す。デフォルト画像表示になる）
        for (const { key} of CATEGORIES) {
          for (const t of deduped[key] || []) {
            t.image = imageImpl
            ? await imageImpl(t._imageQuery, t)
            : await findCommonsImage(t._imageQuery, { fetchImpl, sleepImpl, log});
          }
        }

        const data = assembleData(oldData, deduped, succeeded, editionDate);
        validateData(data);
        const json = JSON.stringify(data, null, 2) + "\n";
        JSON.parse(json); // 書き出し前にJSONとして有効か再確認
        const tmpPath = outPath + ".tmp";
        await writeFile(tmpPath, json, "utf8");
        await rename(tmpPath, outPath);
        log(`data.json を更新しました（号: ${editionDate}、topics: ${data.topics.length}件、pool: ${data.pool.length}件、成功ジャンル: ${succeeded.size}/6）`);
        if (failures.length) log("一部ジャンルは前回分を保持:\n- " + failures.join("\n- "));
        return { data, succeeded: [...succeeded], failures};
      }

      const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
      if (isMain) {
        const args = process.argv.slice(2);
        const getArg = (name) => {
          const i = args.indexOf(name);
          return i >= 0? args[i + 1]: null;
        };
        const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
        const dataPath = getArg("--data") || path.join(root, "data.json");
        const outPath = getArg("--out") || dataPath;
        const genresArg = getArg("--genres") || process.env.SLIMERY_GENRES;
        const genres = genresArg ? genresArg.split(",").map(x=>x.trim()).filter(Boolean) : null;
        const mock = args.includes("--mock") || process.env.SLIMERY_MOCK_GEMINI === "1";
        if (mock) console.log("※モックモード（Geminiを呼ばずに全フローを確認します）");
        runUpdate({ dataPath, outPath, mock, genres}).catch((e) => {
            console.error("自動更新に失敗しました:", e.message);
            process.exit(1); // Actionsの失敗通知メールでオーナーに知らせる
          });
      }

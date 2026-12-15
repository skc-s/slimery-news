# スライムリー｜SNS風情報まとめ — 公開向けパッケージ

SNSのタイムラインみたいに読める、自動更新の情報まとめ（PWA）です。
GitHub Actions＋RSS＋Gemini API無料枠で、**承認タップなし・1日2回（朝7時／夜19時JST）**
自動更新します。仕様の詳細は **自動更新-仕様書.md**、文体・画像ルール・編集方針は
**HANDOFF.md** を読んでください。

ジャンルは6つ: スマホ・タブレット / パソコン / ガジェット / ゲーム / アニメ / 漫画
（クレカ・お金は廃止済み。理由は仕様書12）。

## オーナーが最初に1回だけやること（これ以外、作業はありません）

1. **リポジトリを作る** — GitHubでリポジトリを作成し（公開でよい）、このフォルダの中身を
   そのまま置く（`.github/workflows/update.yml` が入っていることを確認）。
2. **Gemini APIキーを発行する** — Google AI Studio（aistudio.google.com）でAPIキーを取得。
   **カード登録なし・課金アカウントを紐付けないこと**（紐付けなければ勝手に有料化しません。
   無料枠の上限に達したらエラーで止まるだけです）。
   あわせてAI Studioで自分のプロジェクトの無料枠上限を確認しておくと安心です
   （目安: Flash-Lite系は500回/日程度。本アプリの必要量は1日12回）。
3. **キーをGitHub Secretsに登録する** — リポジトリの Settings → Secrets and variables →
   Actions → New repository secret。名前は `GEMINI_API_KEY`、値に発行したキー。
   コードには絶対に書かないこと。
4. **ホスティングを有効化する** — Cloudflare Pages推奨（GitHub Pagesは広告前提だと
   規約上グレー）。リポジトリを接続し、既存ドメインのサブドメインを割り当てる。
   ビルドコマンドは不要（静的ファイルそのまま）、出力ディレクトリはルート（`/`）。
   HTTPS必須（PWA・Service Workerの前提）。

この4つが終われば、あとは承認タップもトークン消費もなく回り続けます。
動作確認したいときは GitHub の Actions タブ →「スライムリー自動更新」→
「Run workflow」で手動実行できます。**2回連続で成功したら完成**です。

### モデル名について

デフォルトは `gemini-3.5-flash-lite`（Flash-Lite系）です。モデルが変わったら、
リポジトリの Settings → Secrets and variables → Actions → Variables に
`GEMINI_MODEL` を登録すれば、コードを触らずに差し替えられます。

## 中身

```
（リポジトリのルートにそのまま置ける構成）
├─ index.html / styles.css / app.js   PWA本体（依存ライブラリなし）
├─ data.json                          話題データ（★自動更新が差し替えるのはこれだけ）
├─ manifest.webmanifest / sw.js       PWAマニフェスト＋Service Worker（ネットワーク優先、slimery-v2）
├─ icons/                             アイコン一式（icon.svg が原画）
├─ scripts/update.mjs                 自動更新スクリプト（Node.js、依存なし）
├─ tests/test-update.mjs              テスト（実キー不要）
├─ .github/workflows/update.yml       GitHub Actions（cron 朝7時・夜19時JST）
├─ 自動更新-仕様書.md                  自動更新の仕様
├─ HANDOFF.md                         引き継ぎメモ（文体・画像ルール・編集方針）
└─ README.md                          このファイル
```

## 自動更新の仕組み

```
GitHub Actions（cron UTC 22:00 / 10:00 = JST 7:00 / 19:00）
  → ジャンルごとにRSSを読む（キー不要・無料）
  → Gemini（Flash-Lite系）で選定＋要約（1ジャンル1回、1日12回）
  → ジャンル横断の重複を1件に → Wikimedia Commonsで画像を探す
  → data.json を検証してからコミット＆プッシュ
  → Cloudflare Pagesが自動デプロイ
```

- 収集はサーバー側で1回だけ行い、全訪問者に同じ号を配ります（コストが訪問者数に比例しません）。
- 編集ルールはプロンプトとスクリプト側の両方で強制します:
  掲載下限 priority 45（弱い話題で件数を埋めない、0件も可）、通常最大5件/ジャンル、
  priority 80以上は +2/ジャンル・号全体+6まで超過可、噂・リークは70以下で文内でも未確定表示、
  出典URL・媒体名はRSSの値をそのまま使用（モデルに生成させない）。
- 画像はWikimedia Commonsの商用利用可ライセンス（CC0 / CC BY / CC BY-SA / Public domain）
  のみ。生成画像・ファンアート・キービジュアル等は除外。クレジット・ライセンス・出典リンクを
  データに保存しカードに表示。合う画像がなければジャンルデフォルト画像を表示します。
- 古い号は `pool` へ移ります（上限80件、無限スクロール・未読ローテーション用）。
  `id` は通し番号です。

### 失敗したとき

- ジャンル単位で失敗しても他のジャンルは更新し、失敗したジャンルは前回分を保持します。
- 全ジャンル失敗時は `data.json` に一切触りません。前回の号がそのまま残り、
  サイトは古くなるだけで、消えたり壊れたりしません。
- Geminiが429（無料枠上限）のときは指数バックオフで再試行し、ダメならその回を諦めます。
- 失敗時はGitHub Actionsのデフォルト通知メールがオーナーに届きます。
- 更新日時は画面に表示しません（古さが目立つ表示を避ける方針）。

### セキュリティ

- APIキーは GitHub Secrets（`GEMINI_API_KEY`）のみ。コード・data.json・ログに出しません。
- リポジトリは公開で問題ありません（守るべき鍵はSecretsの中にあります）。

## RSSフィード一覧（2026-12-15 生存確認済み）

すべて実際に取得して記事が返ることを確認したフィードです。一覧の変更は
`scripts/update.mjs` の `FEEDS` を編集してください。

| ジャンル | 媒体 | フィードURL |
|---|---|---|
| スマホ・タブレット | ケータイ Watch | https://k-tai.watch.impress.co.jp/data/rss/1.0/ktw/feed.rdf |
| スマホ・タブレット | ITmedia Mobile | https://rss.itmedia.co.jp/rss/2.0/mobile.xml |
| スマホ・タブレット | iPhone Mania | https://iphone-mania.jp/feed/ |
| スマホ・タブレット | AppBank | https://www.appbank.net/feed |
| パソコン | PC Watch | https://pc.watch.impress.co.jp/data/rss/1.0/pcw/feed.rdf |
| パソコン | ITmedia PC USER | https://rss.itmedia.co.jp/rss/2.0/pcuser.xml |
| パソコン | 窓の杜 | https://forest.watch.impress.co.jp/data/rss/1.0/wf/feed.rdf |
| パソコン | AKIBA PC Hotline! | https://akiba-pc.watch.impress.co.jp/data/rss/1.0/ah/feed.rdf |
| ガジェット | 家電 Watch | https://kaden.watch.impress.co.jp/data/rss/1.0/kdw/feed.rdf |
| ガジェット | AV Watch | https://av.watch.impress.co.jp/data/rss/1.0/avw/feed.rdf |
| ガジェット | ギズモード・ジャパン | https://www.gizmodo.jp/index.xml |
| ガジェット | デジカメ Watch | https://dc.watch.impress.co.jp/data/rss/1.0/dcw/feed.rdf |
| ゲーム | 4Gamer.net | https://www.4gamer.net/rss/index.xml |
| ゲーム | AUTOMATON | https://automaton-media.com/feed/ |
| ゲーム | GAME Watch | https://game.watch.impress.co.jp/data/rss/1.0/gmw/feed.rdf |
| ゲーム | 電ファミニコゲーマー | https://news.denfaminicogamer.jp/feed |
| アニメ | アニメ！アニメ！ | https://animeanime.jp/rss/index.rdf |
| アニメ | 声優グランプリ | https://seigura.com/feed |
| アニメ | 電撃ホビーウェブ | https://hobby.dengeki.com/feed |
| 漫画 | Google ニュース（漫画） | https://news.google.com/rss/search?q=漫画&hl=ja&gl=JP&ceid=JP:ja |
| 漫画 | マンバ | https://manba.co.jp/feed |
| 漫画 | 少年ジャンプ＋ | https://shonenjumpplus.com/rss |
| 漫画 | となりのヤングジャンプ | https://tonarinoyj.jp/rss |
| 漫画 | コミックDAYS | https://comic-days.com/rss |
| スポーツ | Google ニュース（スポーツ） | https://news.google.com/rss/search?q=スポーツ&hl=ja&gl=JP&ceid=JP:ja |
| 映画 | Google ニュース（映画） | https://news.google.com/rss/search?q=映画&hl=ja&gl=JP&ceid=JP:ja |
| 音楽 | Google ニュース（音楽） | https://news.google.com/rss/search?q=音楽&hl=ja&gl=JP&ceid=JP:ja |
| 芸能 | Google ニュース（芸能） | https://news.google.com/rss/search?q=芸能&hl=ja&gl=JP&ceid=JP:ja |
| 料理・グルメ | Google ニュース（グルメ） | https://news.google.com/rss/search?q=グルメ&hl=ja&gl=JP&ceid=JP:ja |
| 旅行 | トラベル Watch | https://travel.watch.impress.co.jp/data/rss/1.0/trw/feed.rdf |
| 旅行 | Google ニュース（旅行） | https://news.google.com/rss/search?q=旅行&hl=ja&gl=JP&ceid=JP:ja |
| ファッション・美容 | Google ニュース（ファッション） | https://news.google.com/rss/search?q=ファッション&hl=ja&gl=JP&ceid=JP:ja |
| ファッション・美容 | WWD Japan | https://www.wwdjapan.com/feed |
| ペット | Google ニュース（ペット） | https://news.google.com/rss/search?q=ペット&hl=ja&gl=JP&ceid=JP:ja |
| 車 | カー Watch | https://car.watch.impress.co.jp/data/rss/1.0/car/feed.rdf |
| 車 | くるまのニュース | https://kuruma-news.jp/feed/ |
| 車 | ベストカーWeb | https://bestcarweb.jp/rss/ |
| ホビー・おもちゃ | HOBBY Watch | https://hobby.watch.impress.co.jp/data/rss/1.0/hbw/feed.rdf |
| ホビー・おもちゃ | Google ニュース（ホビー） | https://news.google.com/rss/search?q=ホビー&hl=ja&gl=JP&ceid=JP:ja |
| 生活・暮らし | Google ニュース（生活） | https://news.google.com/rss/search?q=生活&hl=ja&gl=JP&ceid=JP:ja |
| 生活・暮らし | Google ニュース（暮らし） | https://news.google.com/rss/search?q=暮らし&hl=ja&gl=JP&ceid=JP:ja |

注意: ファミ通・電撃オンライン・アニメイトタイムズ・コミックナタリー等は、
確認時点で使えるRSSがありませんでした（404 / 人間確認ページ）。RSSの制約として、
鮮度・網羅性は検索APIより劣ります（構成Aの前提として受け入れ済み）。

## ローカルでの確認

```bash
# アプリ表示（file:// では fetch / Service Worker が動かないため静的サーバーで）
python3 -m http.server 8000   # → http://localhost:8000

# テスト（実キー不要。RSS・Gemini・Commonsはモック）
node tests/test-update.mjs

# 実RSS取得＋モック選定で全フロー確認（data.jsonは上書きしない）
node scripts/update.mjs --mock --out /tmp/slimery-data-mock.json

# 本番実行（GEMINI_API_KEY が必要。通常はGitHub Actionsが実行）
GEMINI_API_KEY=... node scripts/update.mjs
```

## アプリ仕様メモ

- 保存・既読・設定（文字サイズ極小〜特大／背景白・黒・グラデーション／表示ジャンル／
  アイコン色・写真）は localStorage に端末内保存。サーバー送信なし。
  廃止ジャンルが保存済み設定に残っていても自動で除外されます。
- 検索は収集済みデータ内のみ。引っ張って更新は再収集せず未読ローテーション。
- 横スワイプでジャンル切替、本文タップで展開、見出しは本文の下に小さく、
  無限スクロールで過去プール追加。記事の時刻は今日／昨日／2日前／3日前／以前。
- Service Workerはネットワーク優先（数秒タイムアウトでキャッシュへフォールバック、
  キャッシュ名 `slimery-v2`）。ホーム画面アプリが古い版を出し続ける問題を防ぎます。
- 広告スロットは6件ごとの構造のみ（`app.js` の `AD_INTERVAL = 6`、現在は非表示）。
  広告自体の実装は審査が通ってから。
- X/Twitterのトレードドレス（ロゴ・黒基調・認証バッジ・いいね等の数値列・「ポスト」文言）は
  真似ないこと。マスコットはまん丸ミントクリーム色スライムのオリジナル描画。

## 公開前に別途やること（このパッケージの範囲外）

- 「スライムリー」の商標チェック
- 審査用ページ（プライバシーポリシー／運営者情報／お問い合わせ等）とSEO
- 画像ライセンスの最終監査
- 実キーでの自動実行2回連続成功の確認（上の4手順のあと）
- 公開するかどうか自体の最終決定

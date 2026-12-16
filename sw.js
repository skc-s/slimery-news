/* スライムリー Service Worker
   ページ読み込み・アプリ本体はネットワーク優先（数秒タイムアウトでキャッシュへフォールバック）。
   data.json もネットワーク優先（失敗時は前回分）。更新に失敗しても前回の号が残り、サイトは消えない。
   キャッシュ優先にするとホーム画面アプリが古い版を出し続けるため、必ずネットワーク優先にすること。 */
const CACHE = "slimery-v7";
const IMG_CACHE = "slimery-img-v1"; /* Wikimedia画像専用。画像は変わらないのでキャッシュ優先で即表示 */
const NETWORK_TIMEOUT_MS = 3500;
const ASSETS = ["./", "index.html", "styles.css", "app.js", "manifest.webmanifest",
  "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png",
  "icons/apple-touch-icon.png", "icons/favicon-32.png"];
self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys =>
    Promise.all(keys.filter(k => k !== CACHE && k !== IMG_CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
/* ネットワーク優先。タイムアウト・失敗時はキャッシュ、キャッシュもなければネットワークの結果を待つ */
function networkFirst(request, cacheKey) {
  return caches.open(CACHE).then(cache => {
    const network = fetch(request).then(res => {
      if (res && res.ok) cache.put(cacheKey || request, res.clone());
      return res;
    });
    const timeout = new Promise(resolve => setTimeout(() => resolve(null), NETWORK_TIMEOUT_MS));
    return Promise.race([network.catch(() => null), timeout]).then(res => {
      if (res) return res;
      return cache.match(cacheKey || request, { ignoreSearch: true })
        .then(hit => hit || network);
    });
  });
}
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET") return;
  if (url.pathname.endsWith("data.json")) {
    e.respondWith(networkFirst(e.request, "data.json"));
    return;
  }
  /* Wikimedia画像はキャッシュ優先。2回目以降は即表示される */
  if (e.request.destination === "image" &&
      (url.hostname === "thumb.wikimedia.org" || url.hostname === "upload.wikimedia.org" || url.hostname === "commons.wikimedia.org")) {
    e.respondWith(caches.open(IMG_CACHE).then(cache =>
      cache.match(e.request, { ignoreSearch: false }).then(hit => {
        if (hit) return hit;
        return fetch(e.request).then(res => {
          if (res && res.ok) cache.put(e.request, res.clone());
          return res;
        });
      })));
    return;
  }
  if (url.origin === location.origin) {
    // ナビゲーション／ページ読み込みを含め、同一オリジンはすべてネットワーク優先
    e.respondWith(networkFirst(e.request));
  }
  // その他の外部リソースはブラウザキャッシュに任せる
});

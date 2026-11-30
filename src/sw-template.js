/* SHOE TRACE Service Worker（ビルド時に vite.config.ts が生成） */
/* キャッシュ対象はアプリ本体（HTML/JS/CSS/アイコン/manifest）のみ。 */
/* 画像・カメラ映像は blob/MediaStream として端末内で扱われ、fetch を通らないためキャッシュされない。 */
const CACHE_NAME = 'shoe-trace-__CACHE_VERSION__';
const PRECACHE = __PRECACHE_FILES__;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith('shoe-trace-') && k !== CACHE_NAME)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // 同一オリジン以外・blob: 等には一切関与しない
  if (url.origin !== self.location.origin) return;

  // 画面遷移はキャッシュ済み index.html を返す（オフライン起動用）。
  // ネットワークが使える場合は最新を優先する。
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put('./', copy));
          }
          return res;
        })
        .catch(() => caches.match('./', { ignoreSearch: true, ignoreVary: true })),
    );
    return;
  }

  // それ以外はキャッシュ優先（事前キャッシュ済みのアプリ本体のみ。新規保存はしない）
  event.respondWith(caches.match(req, { ignoreSearch: true, ignoreVary: true }).then((hit) => hit || fetch(req)));
});

const CACHE = "wishlist-v4";
const CORE = ["./", "./index.html", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function tell() {
  const all = await self.clients.matchAll({ type: "window" });
  all.forEach(c => c.postMessage({ t: "upd" }));
}

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  const same = url.origin === location.origin;
  const isFont = url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com";
  if (!same && !isFont) return;

  // Fonts: cache first.
  if (isFont) {
    e.respondWith(
      caches.match(req).then(hit => hit || fetch(req).then(res => {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(req, copy));
        return res;
      }).catch(() => hit))
    );
    return;
  }

  // The app itself: open instantly from the saved copy, refresh it quietly in the background.
  // (A slow or flaky connection can no longer stop the app opening.)
  const nav = req.mode === "navigate";
  const key = nav ? new Request(url.origin + url.pathname) : req;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(key, { ignoreSearch: nav });
    const net = fetch(req).then(res => {
      if (res && res.ok) {
        const old = hit && (hit.headers.get("etag") || hit.headers.get("content-length"));
        const now = res.headers.get("etag") || res.headers.get("content-length");
        cache.put(key, res.clone());
        if (nav && hit && old && now && old !== now) tell();
      }
      return res;
    }).catch(() => null);
    if (hit) { e.waitUntil(net); return hit; }
    const res = await net;
    return res || (await cache.match("./index.html")) || new Response("You’re offline and the app isn’t saved yet. Open it once with a connection.", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  })());
});

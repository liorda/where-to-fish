// Keeps the app usable without a signal. Forecast services are never cached here.
const V = "fish-shell-2", SHELL = ["./", "index.html", "logic.js", "live.js", "fonts.css", "places.json", "spots.json", "photos/photos.json", "photos/thumbs.jpg", "map/detail.json", "map/relief.webp", "manifest.webmanifest"];
self.addEventListener("install", e => e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith("fish-shell") && n !== V).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url); if (e.request.method !== "GET" || u.origin !== location.origin || u.pathname.endsWith("/state.json")) return;
  const save = r => { if (r.ok) { const c = r.clone(); e.waitUntil(caches.open(V).then(x => x.put(e.request, c))); } return r; };
  if (/\.(jpg|png|woff2)$/.test(u.pathname) && !u.pathname.endsWith("thumbs.jpg")) e.respondWith(caches.match(e.request).then(r => r || fetch(e.request).then(save)));
  else e.respondWith(fetch(e.request, { cache: "no-cache" }).then(save).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || (e.request.mode === "navigate" ? caches.match("index.html") : Response.error()))));
});

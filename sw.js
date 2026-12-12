// Offline support: the free part of the app is saved on the device; members-only chapters are never cached here.
const CACHE = 'ethiopian-mind-v11';
const FILES = ["./", "assets/index-CYaqn3WS.css", "assets/index-CksdbC91.js", "cover.jpg", "data/ar.json", "data/book-ar.json", "data/book-en.json", "data/book.json", "data/decks.json", "data/graph.json", "icon-192.png", "icon-512.png", "index.html", "manifest.webmanifest", "pay.js", "pdf/ch1-am.pdf", "pdf/ch1-ar.pdf", "pdf/ch1-en.pdf", "pdf/intro-am.pdf", "pdf/intro-ar.pdf", "pdf/intro-en.pdf"];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())) });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())) });
// Network first, so readers always get the current version (and the free/members split); the cache is only for offline use.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const same = new URL(e.request.url).origin === location.origin;
  if (!same && !e.request.url.includes('fonts.g')) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const cp = r.clone(); caches.open(CACHE).then(c => c.put(e.request, cp)) }
    return r
  }).catch(() => caches.match(e.request, { ignoreSearch: true })))
});

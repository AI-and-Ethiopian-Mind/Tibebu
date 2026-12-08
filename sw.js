// Offline support: on first visit the whole app (book, translations, map, slides) is saved on the device.
const CACHE = 'ethiopian-mind-v4';
const FILES = ["./", "assets/index-BOFwKOyW.js", "assets/index-CddimMsm.css", "cover.jpg", "data/ar.json", "data/book-ar.json", "data/book-en.json", "data/book.json", "data/decks.json", "data/graph.json", "icon-192.png", "icon-512.png", "index.html", "manifest.webmanifest", "pdf/ch1-am.pdf", "pdf/ch1-ar.pdf", "pdf/ch1-en.pdf", "pdf/ch2-am.pdf", "pdf/ch2-ar.pdf", "pdf/ch2-en.pdf", "pdf/ch3-am.pdf", "pdf/ch3-ar.pdf", "pdf/ch3-en.pdf", "pdf/ch4-am.pdf", "pdf/ch4-ar.pdf", "pdf/ch4-en.pdf", "pdf/ch5-am.pdf", "pdf/ch5-ar.pdf", "pdf/ch5-en.pdf", "pdf/ch6-am.pdf", "pdf/ch6-ar.pdf", "pdf/ch6-en.pdf", "pdf/ch7-am.pdf", "pdf/ch7-ar.pdf", "pdf/ch7-en.pdf", "pdf/ch8-am.pdf", "pdf/ch8-ar.pdf", "pdf/ch8-en.pdf", "pdf/ch9-am.pdf", "pdf/ch9-ar.pdf", "pdf/ch9-en.pdf", "pdf/intro-am.pdf", "pdf/intro-ar.pdf", "pdf/intro-en.pdf"];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())) });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())) });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request).then(r => {
    if (r.ok && (new URL(e.request.url).origin === location.origin || e.request.url.includes('fonts.g'))) { const cp = r.clone(); caches.open(CACHE).then(c => c.put(e.request, cp)) }
    return r
  }).catch(() => hit)))
});

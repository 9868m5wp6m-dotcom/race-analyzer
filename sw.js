// Offline-Cache für Race Analyzer. Bei jeder Änderung VERSION erhöhen.
const VERSION = 'ra-v1.0.1';
const FILES = ['./', 'index.html', 'css/app.css', 'js/app.js', 'js/calc.js', 'js/db.js', 'manifest.webmanifest',
  'fonts/Barlow-400.woff2', 'fonts/Barlow-600.woff2', 'fonts/BarlowCondensed-600.woff2', 'fonts/BarlowCondensed-700.woff2',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  if (r.headers.get('range')) return; // Videos (blob:) und Teilanfragen nicht anfassen
  e.respondWith(caches.match(r, { ignoreSearch: true }).then((hit) => hit || fetch(r).then((res) => {
    if (res.ok && res.type === 'basic') { const cp = res.clone(); caches.open(VERSION).then((c) => c.put(r, cp)); }
    return res;
  }).catch(() => (r.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
});

// Service worker: lets the site be installed as an app and open quickly.
// Pages and data always try the network first (so numbers are fresh) and fall back to the last copy when offline.
const CACHE = 'mft-v1';
const SHELL = ['./', 'index.html', 'style.css', 'extra.css', 'theme.css', 'app.js', 'tools.js', 'global.js', 'stocks.js', 'news.js', 'home.js', 'calc.js', 'icon.svg', 'icon-192.png', 'manifest.webmanifest'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).catch(() => {})); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // live prices and news go straight to the network
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok && !u.pathname.includes('/data/s/')) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request).then(r => r || caches.match('index.html'))));
});

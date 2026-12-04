// Service worker: lets the site be installed as an app and open quickly.
// Pages and data always try the network first (so numbers are fresh) and fall back to the last copy when offline.
const CACHE = 'mft-v3';
const SHELL = ['./', 'index.html', 'style.css', 'extra.css', 'theme.css', 'app.js', 'tools.js', 'global.js', 'stocks.js', 'news.js', 'home.js', 'calc.js', 'guide.js', 'voice.js', 'voice-text.js', 'cas.js', 'icon.svg', 'icon-192.png', 'manifest.webmanifest'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).catch(() => {})); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
// Fresh from the network when it answers within 2.5 seconds; otherwise the last saved copy is shown at once
// and the fresh copy, when it arrives, is saved for next time. Offline: always the last saved copy.
const WAIT = 2500;
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.includes('/guide/')) return; // live prices and news go straight to the network
  const net = fetch(e.request).then(r => {
    if (r.ok && !u.pathname.includes('/data/s/')) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return r;
  });
  e.waitUntil(net.catch(() => {}));
  e.respondWith(new Promise(resolve => {
    let done = false;
    const fallback = () => caches.match(e.request).then(c => c || (e.request.mode === 'navigate' ? caches.match('index.html') : null));
    const timer = setTimeout(() => fallback().then(c => { if (c && !done) { done = true; resolve(c); } }), WAIT);
    net.then(r => { if (!done) { done = true; clearTimeout(timer); resolve(r); } })
       .catch(() => fallback().then(c => { if (!done) { done = true; clearTimeout(timer); resolve(c || Response.error()); } }));
  }));
});

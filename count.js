// Visitor counts with GoatCounter (free, open source, no cookies, no personal data).
// Counts: visits to each screen, app installs, opens of the installed app, guide downloads and WhatsApp shares.
// Switched off until GC is set to the site's GoatCounter code (the part before .goatcounter.com).
{
const GC = 'mftracker';
const on = GC && /\.github\.io$|\.[a-z]{2,}$/.test(location.hostname) && !/^(localhost|127\.)/.test(location.hostname) && navigator.sendBeacon;
const send = (p, t, ev) => {
  if (!on) return;
  try {
    navigator.sendBeacon(`https://${GC}.goatcounter.com/count?` + new URLSearchParams({
      p, t: t || p, e: ev ? 'true' : 'false', r: ev ? '' : document.referrer,
      s: [screen.width, screen.height, window.devicePixelRatio || 1].join(','), rnd: Math.random().toString(36).slice(2),
    }));
  } catch {}
};
const once = (k, f) => { try { if (sessionStorage.getItem('mft:c:' + k)) return; sessionStorage.setItem('mft:c:' + k, '1'); } catch {} f(); };

// Screens: one count per screen opened (Markets, Mutual funds, Plan, ...).
let last = '';
const NAMES = { home: 'Markets', performance: 'Mutual funds', stocks: 'Stocks', global: 'World', commodities: 'Commodities', news: 'News', plan: 'Investment plan', calc: 'Calculators', watch: 'Watchlist', portfolio: 'Portfolio', baskets: 'Baskets', guide: 'How to use' };
window.addEventListener('mf:view', e => { const v = e.detail; if (v === last) return; last = v; send('/' + (v === 'home' ? '' : v), NAMES[v] || v); });

// Installed app: counted when installed (Android, Chrome, Edge) and each time it is opened (all phones, iPhone too).
if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) once('app', () => send('app-opened', 'Opened the installed app', true));
window.addEventListener('appinstalled', () => send('app-installed', 'Installed as an app', true));

// Other moments (for example someone listening to Mitra).
window.addEventListener('mf:count', e => send(e.detail.p, e.detail.t, true));

// Guide downloads and WhatsApp shares.
document.addEventListener('click', e => {
  const a = e.target.closest('a'); if (!a) return;
  if (a.classList.contains('gdl')) send('guide-pdf-download', 'Downloaded the guide PDF', true);
  else if (a.href.startsWith('https://wa.me/')) send('whatsapp-share', 'Shared on WhatsApp', true);
});
}

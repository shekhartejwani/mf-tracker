// "How to use" guide inside the site: Mitra (the guide character), what the app does for you, the illustrated
// guide pages (built daily into guide/ by make_guide.py), a PDF download and a WhatsApp share,
// plus Mitra floating (animated) in the corner of every screen, inviting people to the guide.
{
const $ = id => document.getElementById(id);
const BASE = window.MF_BASE || '';
const SITE = window.MF_BASE || location.href.split('#')[0];

function mitra(pose = 'wave', size = 120) {
  const arm = pose === 'wave'
    ? '<path d="M158 196 Q186 170 196 124" stroke="#13305f" stroke-width="20" fill="none" stroke-linecap="round"/><path d="M187 104 l-4 -14 M194 102 l-1 -16 M201 102 l1 -16 M208 104 l4 -13" stroke="#f2c29b" stroke-width="6.5" stroke-linecap="round"/><path d="M186 117 l-11 -9" stroke="#f2c29b" stroke-width="7" stroke-linecap="round"/><rect x="183" y="101" width="28" height="25" rx="10" fill="#f2c29b"/>'
    : '<path d="M158 200 Q186 196 202 184" stroke="#13305f" stroke-width="20" fill="none" stroke-linecap="round"/><path d="M209 175 l15 -5" stroke="#f2c29b" stroke-width="6.5" stroke-linecap="round"/><path d="M201 172 l3 -9" stroke="#f2c29b" stroke-width="6.5" stroke-linecap="round"/><rect x="194" y="170" width="22" height="23" rx="9" fill="#f2c29b"/><circle cx="215.5" cy="181" r="4" fill="#f2c29b"/><circle cx="215.5" cy="186.5" r="4" fill="#f2c29b"/><circle cx="214.5" cy="191.5" r="3.8" fill="#f2c29b"/><path d="M207 183.8 h10 M207 189.2 h9" stroke="#d99b74" stroke-width="1.4" stroke-linecap="round"/>';
  return `<svg class="mitra" width="${size}" height="${Math.round(size * 1.18)}" viewBox="0 0 230 272" aria-hidden="true">
  <path d="M46 258 Q46 178 112 172 Q178 178 178 258 Z" fill="#13305f"/><path d="M92 175 L112 200 L132 175" fill="none" stroke="#2dd4bf" stroke-width="7" stroke-linejoin="round"/>
  <rect x="99" y="150" width="26" height="28" rx="9" fill="#e3a982"/>
  <g transform="translate(14 196) rotate(-10)"><rect width="58" height="72" rx="8" fill="#fff" stroke="#0b1f44" stroke-width="4"/><path d="M10 54 L22 40 L32 46 L48 22" fill="none" stroke="#0f9488" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></g>
  <path d="M66 200 Q52 214 50 232" stroke="#13305f" stroke-width="20" fill="none" stroke-linecap="round"/><circle cx="52" cy="236" r="12" fill="#f2c29b"/><path d="M51 231 h8 M50 236 h10 M51 241 h8" stroke="#d99b74" stroke-width="1.3" stroke-linecap="round"/><g class="marm">${arm}</g>
  <circle cx="58" cy="112" r="10" fill="#e3a982"/><circle cx="166" cy="112" r="10" fill="#e3a982"/><circle cx="112" cy="106" r="54" fill="#f2c29b"/>
  <path d="M56 104 Q54 46 112 44 Q170 46 168 102 Q158 76 134 70 Q112 86 80 84 Q64 88 56 104Z" fill="#2b2140"/><path d="M120 46 Q140 30 150 44" fill="#2b2140"/>
  <circle cx="91" cy="112" r="15" fill="#e8f7f5" stroke="#0b1f44" stroke-width="4"/><circle cx="133" cy="112" r="15" fill="#e8f7f5" stroke="#0b1f44" stroke-width="4"/>
  <path d="M106 112 h12 M76 109 l-16 -4 M148 109 l16 -4" stroke="#0b1f44" stroke-width="4" stroke-linecap="round"/>
  <g class="meyes"><circle cx="92" cy="114" r="5" fill="#0b1f44"/><circle cx="134" cy="114" r="5" fill="#0b1f44"/></g>
  <circle cx="76" cy="134" r="7" fill="#f59e8b" opacity=".55"/><circle cx="148" cy="134" r="7" fill="#f59e8b" opacity=".55"/>
  <path class="mmouth" d="M96 134 Q112 150 128 134" fill="none" stroke="#0b1f44" stroke-width="4.5" stroke-linecap="round"/></svg>`;
}

const wa = `https://wa.me/?text=${encodeURIComponent('📈 India MF Tracker: financial planning made simple. Every Indian mutual fund ranked and explained, a SIP planner, 7 calculators and a portfolio tracker. Free, no sign-up.\n' + SITE + '#guide')}`;
const FEATURES = [
  ['₹', 'Find the right fund', 'All 8,700+ funds ranked by return, cost and risk, with ready-made lists.', '#performance'],
  ['✓', 'Understand it simply', '“₹1 lakh 5 years ago is worth ₹1.8 lakh today”: every number in plain words.', '#performance'],
  ['◎', 'Plan your SIP', 'Enter your amount, years and comfort with risk. Get a mix you can change.', '#plan'],
  ['%', 'Do the maths', 'SIP, lump sum, retirement, goal, SWP, Direct vs Regular, tax on selling.', '#calc'],
  ['★', 'Track your money', 'Watchlist and portfolio with your real yearly return. Import your CAMS statement.', '#portfolio'],
  ['↗', 'Know the market', 'Live indices, stocks, gold, world markets and why markets moved today.', '#home'],
];

let pages = 0, langs = null;
const LANG_NAMES = { en: 'English', hi: 'हिंदी', gu: 'ગુજરાતી' };
let lang = (() => { try { return localStorage.getItem('mft:glang') || 'en'; } catch { return 'en'; } })();
async function loadPages() {
  try { const j = await fetch(BASE + 'guide/index.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : null); pages = j?.pages || 0; langs = j?.langs || null; } catch { pages = 0; }
  if (!langs?.[lang]) lang = 'en';
  return pages;
}

function render() {
  const v = $('vGuide'); if (!v) return;
  const L = langs?.[lang], dir = BASE + 'guide/' + (lang === 'en' || !L ? '' : lang + '/');
  const pdf = BASE + 'guide/' + (L?.pdf || 'guide.pdf'), file = L?.file || 'India MF Tracker - User Guide.pdf', n = L?.pages || pages;
  const langBar = langs ? `<div class="glang" role="group" aria-label="Guide language">${Object.keys(langs).map(k => `<button type="button" data-glang="${k}" class="${k === lang ? 'on' : ''}">${LANG_NAMES[k] || k}</button>`).join('')}</div>` : '';
  v.innerHTML = `
  <section class="band"><div class="ghero">
    <div class="ghero-t"><span class="gkick">Meet Mitra, your guide</span>
      <h2>Financial planning <em>made simple.</em></h2>
      <p>See in 2 minutes how India MF Tracker helps you choose funds, plan your SIP and track your money. Free, no sign-up, no ads.</p>
      ${langBar}<div class="gbtns">${pages ? `<a class="gdl" href="${pdf}" download="${file}">Download the guide (PDF${lang !== 'en' ? ', ' + LANG_NAMES[lang] : ''})</a>` : ''}
        ${'speechSynthesis' in window ? '<button type="button" class="glisten" data-glisten>🔊 Listen to the guide</button>' : ''}
        <a class="ghost wa" href="${wa}" target="_blank" rel="noopener">Share on WhatsApp</a></div></div>
    <div class="ghero-m">${mitra('wave', 150)}</div></div></section>
  <section class="band"><h3 class="gh">What it does for you</h3><div class="gfeat">${FEATURES.map(([i, h, t, href]) =>
    `<a class="gf" href="${href}"><span class="gi">${i}</span><b>${h}</b><span>${t}</span><em>Show me →</em></a>`).join('')}</div></section>
  ${pages ? `<section class="band"><h3 class="gh">Step-by-step guide <span class="meta">(swipe)</span></h3>
    <div class="gpages" tabindex="0" aria-label="Guide pages">${Array.from({ length: n }, (_, i) =>
      `<img src="${dir}p${String(i + 1).padStart(2, '0')}.jpg" alt="Guide page ${i + 1} of ${n}" loading="${i < 2 ? 'eager' : 'lazy'}" width="720" height="900">`).join('')}</div></section>` : ''}
  <section class="band"><h3 class="gh">Install it as an app</h3><div class="ginst">
    <div class="gtile"><b>Android (Chrome)</b><ol><li>Tap the <b>⋮</b> menu, top right</li><li>Tap <b>Install app</b> or <b>Add to Home screen</b></li><li>Tap <b>Install</b></li></ol></div>
    <div class="gtile"><b>iPhone (Safari)</b><ol><li>Tap <b>Share</b> (square with an arrow)</li><li>Tap <b>Add to Home Screen</b></li><li>Tap <b>Add</b></li></ol></div>
    <div class="gtile"><b>Computer</b><ol><li>Click <b>Install app</b> at the top of the site, or the install icon in the address bar</li></ol></div></div>
    <p class="meta">India MF Tracker is a free educational tool and does not give investment advice. Mutual fund investments are subject to market risks.</p></section>`;
}

// ---- floating, animated Mitra on every screen: tap him for the tour and the PDF guide ----
const LINES = [
  'Hi, I\'m Mitra! 👋 Want your money to work smarter?',
  'Tap me: a 2-minute tour + free PDF guide 📘',
  'Funds feel confusing? I\'ll make them simple.',
  'Find out what ₹1 lakh in your fund became 💡',
  'SIP, tax, Direct vs Regular… I\'ll show you how.',
  'Guide now in हिंदी and ગુજરાતી too 📘',
  'Don\'t like reading? Tap 🔊 and I\'ll explain, in English, हिंदी or ગુજરાતી.',
];
let fm, li = 0, timer;
function floatMitra() {
  fm = document.createElement('div');
  fm.className = 'fmitra';
  fm.innerHTML = `<a class="fm-b" href="#guide" aria-live="polite"><span class="fm-t">${LINES[0]}</span><span class="fm-c">Tap to see how it helps you →</span></a>
    <button class="fm-x" aria-label="Hide the speech bubble" title="Hide">×</button>
    <a class="fm-m" href="#guide" aria-label="Open the guide: how this app helps you">${mitra('wave', 92)}</a>`;
  document.body.appendChild(fm);
  try { if (sessionStorage.getItem('mft:fmq') === '1') fm.classList.add('quiet'); } catch {}
  timer = setInterval(() => {
    if (fm.classList.contains('quiet') || document.hidden) return;
    const t = fm.querySelector('.fm-t'); li = (li + 1) % LINES.length;
    t.classList.add('swap'); setTimeout(() => { t.textContent = LINES[li]; t.classList.remove('swap'); }, 250);
  }, 5000);
  fm.querySelector('.fm-x').addEventListener('click', () => { fm.classList.add('quiet'); try { sessionStorage.setItem('mft:fmq', '1'); } catch {} });
  fm.querySelector('.fm-m').addEventListener('click', e => { if (fm.classList.contains('quiet') && location.hash !== '#guide') { e.preventDefault(); fm.classList.remove('quiet'); } });
}
floatMitra();
const syncFloat = v => fm && (fm.hidden = v === 'guide');
window.addEventListener('mf:view', e => syncFloat(e.detail));
syncFloat((location.hash || '').slice(1));

document.addEventListener('click', e => {
  const b = e.target.closest('[data-glang]'); if (!b) return;
  lang = b.dataset.glang; try { localStorage.setItem('mft:glang', lang); } catch {}
  render(); $('vGuide').querySelector('.gpages')?.scrollTo({ left: 0 });
});
window.addEventListener('mf:view', async e => {
  if (e.detail === 'guide') { if (!$('vGuide').innerHTML) { render(); if (await loadPages()) render(); } }
});
if (location.hash === '#guide') { render(); loadPages().then(n => n && render()); }
}

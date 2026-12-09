// Mitra speaks: listen instead of reading, in English, Hindi or Gujarati.
// Uses the phone's or computer's own built-in voice (free, nothing is sent anywhere).
// - 🔊 next to the floating Mitra: "Mitra explains this screen".
// - "Listen to the guide" on the How to use page: Mitra reads the guide page by page and the pictures follow along.
{
const S = window.speechSynthesis;
if (S && window.SpeechSynthesisUtterance) {
const BASE = window.MF_BASE || '';
const LOCALE = { en: 'en-IN', hi: 'hi-IN', gu: 'gu-IN' };
const NAMES = { en: 'English', hi: 'हिंदी', gu: 'ગુજરાતી' };
const NO_VOICE = {
  hi: 'इस फ़ोन में हिंदी आवाज़ इंस्टॉल नहीं है। Android: Settings → "Text-to-speech" खोजें → Google → Install voice data → Hindi. iPhone: Settings → Accessibility → Spoken Content → Voices → Hindi.',
  gu: 'આ ફોનમાં ગુજરાતી અવાજ ઇન્સ્ટોલ નથી. Android: Settings → "Text-to-speech" શોધો → Google → Install voice data → Gujarati. (iPhone માં ગુજરાતી અવાજ નથી, હિંદી કે English માં સાંભળો.)',
  en: 'No English voice found on this device. Check your phone\'s Text-to-speech settings.',
};
const getLang = () => { try { return localStorage.getItem('mft:glang') || 'en'; } catch { return 'en'; } };
const setLang = l => { try { localStorage.setItem('mft:glang', l); } catch {} };
const count = (p, t) => window.dispatchEvent(new CustomEvent('mf:count', { detail: { p, t } }));

// ---- the words (loaded only when someone first presses listen) ----
let words = window.MF_VOICE || null;
const loadWords = () => words ? Promise.resolve(words) : new Promise((ok, fail) => {
  const s = document.createElement('script'); s.src = BASE + 'voice-text.js';
  s.onload = () => (words = window.MF_VOICE) ? ok(words) : fail(); s.onerror = fail; document.head.appendChild(s);
});

// ---- voices ----
let voices = [];
const refresh = () => { try { voices = S.getVoices() || []; } catch { voices = []; } };
refresh(); try { S.addEventListener('voiceschanged', refresh); } catch { S.onvoiceschanged = refresh; }
const waitVoices = () => voices.length ? Promise.resolve() : new Promise(r => { let n = 0; const t = setInterval(() => { refresh(); if (voices.length || ++n > 15) { clearInterval(t); r(); } }, 100); });
function pickVoice(lang) {
  const norm = v => (v.lang || '').replace('_', '-').toLowerCase();
  const all = voices.filter(v => norm(v).startsWith(lang));
  const local = all.filter(v => norm(v) === LOCALE[lang].toLowerCase());
  const good = v => /google|natural|neural|enhanced|premium/i.test(v.name);
  return local.find(good) || local[0] || all.find(good) || all[0] || null;
}

// ---- speaking: long text is said sentence by sentence (browsers cut off long speech) ----
// Split only where a full stop, comma etc. is followed by a space, so numbers like 1.89 or ₹1,47,064 stay whole
// and are read as one number ("one point eight nine lakh"), not "one … point eight nine".
const cut = (t, re) => t.replace(re, '$1\u0001').split('\u0001');
const chunks = t => cut(t, /([.!?।])\s+/g).flatMap(s => s.length > 220 ? cut(s, /([,;:])\s+/g) : [s]).map(s => s.trim()).filter(Boolean);
let gen = 0, active = null;
function talking(on, who) {
  active = on ? who : null;
  document.documentElement.classList.toggle('mtalk', on);
  document.querySelectorAll('[data-glisten]').forEach(b => b.textContent = on && who === 'guide' ? '⏹ Stop' : '🔊 Listen to the guide');
  const fs = document.querySelector('.fm-s'); if (fs) { fs.textContent = on && who === 'screen' ? '⏹' : '🔊'; fs.setAttribute('aria-label', on ? 'Stop FundVaani' : 'Listen: FundVaani explains this screen'); }
}
function stop() { gen++; try { S.cancel(); } catch {} talking(false); }
async function speak(list, lang, who, onItem) {
  stop(); const my = gen;
  await waitVoices();
  const v = pickVoice(lang);
  if (!v && voices.length) { note(NO_VOICE[lang] || NO_VOICE.en); return; }
  talking(true, who);
  let i = 0, parts = [], j = 0;
  const next = () => {
    if (my !== gen) return;
    while (j >= parts.length) {
      if (i >= list.length) { talking(false); return; }
      onItem?.(i); parts = chunks(list[i++]); j = 0;
    }
    const u = new SpeechSynthesisUtterance(parts[j++]);
    u.lang = LOCALE[lang]; if (v) u.voice = v; u.rate = lang === 'en' ? 0.97 : 0.92;
    u.onend = () => setTimeout(next, 90);
    u.onerror = e => { if (my === gen && !/interrupted|canceled/.test(e.error)) setTimeout(next, 90); };
    S.speak(u);
  };
  setTimeout(next, 80); // some browsers ignore speech queued straight after cancel
}

// ---- small message box (e.g. voice not installed) ----
function note(msg) {
  let n = document.querySelector('.mvnote');
  if (!n) { n = document.createElement('div'); n.className = 'mvnote'; n.setAttribute('role', 'status'); document.body.appendChild(n); n.addEventListener('click', () => n.hidden = true); }
  n.textContent = msg; n.hidden = false; clearTimeout(note.t); note.t = setTimeout(() => n.hidden = true, 12000);
}

// ---- 🔊 next to the floating Mitra ----
let view = (location.hash || '#home').slice(1).split(/[?=]/)[0] || 'home';
const fm = document.querySelector('.fmitra');
if (fm) {
  const b = document.createElement('button'); b.type = 'button'; b.className = 'fm-s'; b.textContent = '🔊';
  b.setAttribute('aria-label', 'Listen: FundVaani explains this screen'); b.title = 'Listen: FundVaani explains this screen';
  const p = document.createElement('div'); p.className = 'fm-p'; p.hidden = true;
  p.innerHTML = `<b>🔊 FundVaani explains this screen</b><span>Choose a language</span><div class="fm-pl">${Object.keys(NAMES).map(k => `<button type="button" data-vlang="${k}">${NAMES[k]}</button>`).join('')}</div>`;
  fm.append(b, p);
  b.addEventListener('click', e => { e.stopPropagation(); if (active) { stop(); p.hidden = true; return; } p.querySelectorAll('[data-vlang]').forEach(x => x.classList.toggle('on', x.dataset.vlang === getLang())); p.hidden = !p.hidden; });
  p.addEventListener('click', async e => {
    const x = e.target.closest('[data-vlang]'); if (!x) return;
    const lang = x.dataset.vlang; setLang(lang); p.hidden = true;
    try { const W = await loadWords(); speak([(W[lang] || W.en).screens[view] || (W[lang] || W.en).pages[1]], lang, 'screen'); count('mitra-listen-screen', 'Listened to FundVaani (screen, ' + NAMES[lang] + ')'); }
    catch { note('Could not load FundVaani\'s voice text. Check your internet and try again.'); }
  });
  document.addEventListener('click', e => { if (!p.hidden && !e.target.closest('.fm-p,.fm-s')) p.hidden = true; });
}
window.addEventListener('mf:view', e => { if (e.detail !== view) { view = e.detail; if (active) stop(); } });

// ---- "Listen to the guide" on the How to use page ----
document.addEventListener('click', async e => {
  if (e.target.closest('[data-glang]') && active === 'guide') { stop(); return; } // language changed: start again in the new one
  if (!e.target.closest('[data-glisten]')) return;
  if (active === 'guide') { stop(); return; }
  const lang = getLang();
  try {
    const W = await loadWords();
    speak((W[lang] || W.en).pages, lang, 'guide', i => {
      const g = document.querySelector('#vGuide .gpages'), im = g?.children[i];
      if (im) g.scrollTo({ left: im.offsetLeft - g.offsetLeft, behavior: 'smooth' });
    });
    count('mitra-listen-guide', 'Listened to the guide (' + NAMES[lang] + ')');
  } catch { note('Could not load FundVaani\'s voice text. Check your internet and try again.'); }
});
document.addEventListener('visibilitychange', () => { if (document.hidden && active) stop(); });
window.addEventListener('pagehide', stop);
}
}

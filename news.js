// Market news + live ticker. Headlines come from a fixed list of established publishers and official regulators
// (see build-news.mjs). On the live site they refresh every ~15 minutes from the repository's live-data branch.
{
const $ = id => document.getElementById(id);
let M = null, N = null, loading = null, shown = 40, lastLoad = 0;
const st = { topic: '', sec: '', src: '', q: '' };
const TOPICS = ['Markets', 'Policy & Govt', 'Economy', 'Global', 'Commodities'];

function liveUrl() {
  if (window.MF_LIVE_NEWS_URL) return window.MF_LIVE_NEWS_URL;
  const h = location.hostname;
  if (h.endsWith('.github.io')) { const owner = h.split('.')[0], repo = location.pathname.split('/')[1]; if (repo) return `https://raw.githubusercontent.com/${owner}/${repo}/live-data/news.json`; }
  return null;
}
async function load(force) {
  if (loading && !force) return loading;
  loading = (async () => {
    const urls = [liveUrl(), (M.BASE || '') + 'data/news.json'].filter(Boolean);
    let got = null;
    for (const u of urls) {
      try { const r = await fetch(u + (u.includes('raw.githubusercontent') ? '?t=' + Math.floor(Date.now() / 60000) : ''), { cache: 'no-cache' }); if (r.ok) { const j = await r.json(); if (!got || j.generatedAt > got.generatedAt) got = j; } } catch {}
    }
    if (window.MF_NEWS_EMBEDDED && (!got || window.MF_NEWS_EMBEDDED.generatedAt > got.generatedAt)) got = window.MF_NEWS_EMBEDDED;
    if (got) { N = got; lastLoad = Date.now(); }
    ticker(); if (!$('vNews').hidden) render();
    return N;
  })();
  return loading;
}

const ago = ts => { const m = Math.round((Date.now() - ts) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeUrl = u => /^https?:\/\//i.test(u) ? u : '#';

// ---- ticker strip ----
function ticker() {
  const el = $('ticker'); if (!N?.quotes?.length) { el.hidden = true; return; }
  el.hidden = false;
  const t = Math.max(...N.quotes.map(q => q.t || 0)) * 1000;
  el.innerHTML = N.quotes.map(q => `<span class="tq"><b>${esc(q.name)}</b> ${q.price.toLocaleString('en-IN', { maximumFractionDigits: q.price < 100 ? 2 : 0 })} <span class="${q.chg > 0 ? 'up' : q.chg < 0 ? 'dn' : ''}">${q.chg == null ? '' : (q.chg > 0 ? '▲' : q.chg < 0 ? '▼' : '') + Math.abs(q.chg).toFixed(2) + '%'}</span></span>`).join('')
    + `<span class="tq meta">as of ${new Date(t || Date.parse(N.generatedAt)).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })} · delayed</span>`;
}

// ---- stock mentions (uses the curated company names from stocks.json) ----
let matchers = null;
function buildMatchers() {
  const S = window.MFS && window.MFS.rows ? window.MFS.rows() : [];
  const names = window.__stockNames; if (!names || !S.length) return null;
  const byTk = new Map(S.map(r => [r.tk, r]));
  return Object.entries(names).map(([tk, ws]) => { const r = byTk.get(tk); if (!r) return null;
    const parts = ws.map(w => w.length <= 4 && w === w.toUpperCase() ? `\\b${w.replace(/[.*+?^${}()|[\]\\&]/g, '\\$&')}\\b` : `\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);
    return { r, rxCase: new RegExp(parts.filter((p, i) => ws[i].length <= 4 && ws[i] === ws[i].toUpperCase()).join('|') || '(?!)'), rx: new RegExp(parts.filter((p, i) => !(ws[i].length <= 4 && ws[i] === ws[i].toUpperCase())).join('|') || '(?!)', 'i') };
  }).filter(Boolean);
}
const mentions = t => (matchers || []).filter(m => m.rxCase.test(t) || m.rx.test(t)).slice(0, 3).map(m => m.r);

function item(x, compact) {
  const st2 = mentions(x.t);
  return `<li class="ni"><div class="nm"><span class="src ${x.o ? 'off' : ''}">${esc(x.s)}${x.o ? ' · official' : ''}</span><time datetime="${new Date(x.ts).toISOString()}" title="${new Date(x.ts).toLocaleString('en-IN')}">${ago(x.ts)}</time></div>
    <a class="nt" href="${esc(safeUrl(x.u))}" target="_blank" rel="noopener noreferrer">${esc(x.t)}</a>
    ${compact ? '' : `<div class="ntags">${[...(x.tags || []), ...(x.sec || [])].map(t => `<span>${esc(t)}</span>`).join('')}${st2.map(r => `<button class="chip-s" data-code="${r.code}">${esc(r.tk)}</button>`).join('')}</div>`}</li>`;
}

function render() {
  if (!N) { $('nMeta').textContent = 'Headlines are not available right now.'; return; }
  const secs = [...new Set(N.items.flatMap(x => x.sec || []))].sort(), srcs = [...new Set(N.items.map(x => x.s))].sort();
  $('nTopic').innerHTML = ['', ...TOPICS, 'Official'].map(t => `<button data-t="${esc(t)}" class="${t === st.topic ? 'on' : ''}">${t || 'All'}</button>`).join('');
  $('nSec').innerHTML = '<option value="">All sectors</option>' + secs.map(s => `<option ${s === st.sec ? 'selected' : ''}>${esc(s)}</option>`).join('');
  $('nSrc').innerHTML = '<option value="">All sources</option>' + srcs.map(s => `<option ${s === st.src ? 'selected' : ''}>${esc(s)}</option>`).join('');
  const q = st.q.toLowerCase().split(/\s+/).filter(Boolean);
  const list = N.items.filter(x => (!st.topic || (st.topic === 'Official' ? x.o : (x.tags || []).includes(st.topic))) && (!st.sec || (x.sec || []).includes(st.sec)) && (!st.src || x.s === st.src) && q.every(w => x.t.toLowerCase().includes(w)));
  $('nList').innerHTML = list.slice(0, shown).map(x => item(x)).join('') || '<li class="empty">No headlines match.</li>';
  $('nMore').hidden = shown >= list.length;
  $('nMeta').textContent = `${N.items.length} headlines from the last 4 days · refreshed ${ago(Date.parse(N.generatedAt))} · checks for new headlines every 5 minutes`;
  $('nSrcNote').textContent = `Sources: ${N.sources.join(', ')}. Only established publishers and official regulators are included (no aggregators or social media). Headlines link to the original article; tags and company links are added automatically from the headline text and can occasionally be off.`;
}

// Related headlines for a pop-up: any headline mentioning one of the given words.
async function fill(el, words, headEl) {
  el.innerHTML = '<li class="meta">Loading headlines…</li>';
  await load();
  const ws = (words || []).filter(w => w && w.length >= 2);
  const rx = ws.length ? new RegExp(ws.map(w => (w.length <= 4 && w === w.toUpperCase() ? '\\b' : '\\b') + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b').join('|'), ws.some(w => w.length > 4 || w !== w.toUpperCase()) ? 'i' : '') : null;
  const hits = rx && N ? N.items.filter(x => rx.test(x.t)).slice(0, 6) : [];
  el.innerHTML = hits.length ? hits.map(x => item(x, true)).join('') : `<li class="meta">No headlines in the last 4 days mention ${esc(ws[0] || 'this')}.</li>`;
  if (headEl) headEl.hidden = false;
}

function init() {
  M = window.MF;
  load();
  setInterval(() => { if (document.visibilityState === 'visible' && Date.now() - lastLoad > 5 * 60000) load(true); }, 60000);
  $('nTopic').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { st.topic = b.dataset.t; shown = 40; render(); } });
  $('nSec').addEventListener('change', e => { st.sec = e.target.value; shown = 40; render(); });
  $('nSrc').addEventListener('change', e => { st.src = e.target.value; shown = 40; render(); });
  let qt; $('nQ').addEventListener('input', e => { clearTimeout(qt); qt = setTimeout(() => { st.q = e.target.value; shown = 40; render(); }, 150); });
  $('nMore').addEventListener('click', () => { shown += 40; render(); });
  $('nList').addEventListener('click', e => { const b = e.target.closest('[data-code]'); if (b) window.MFS.open(b.dataset.code); });
}
window.addEventListener('mf:ready', init);
window.addEventListener('mf:view', e => {
  if (e.detail !== 'news') return;
  load().then(render);
  // Load the stock list in the background so headlines can link to companies.
  window.MFS?.load().then(S => { if (S?.names) { window.__stockNames = S.names; matchers = buildMatchers(); render(); } });
});
window.MFN = { load, fill };
}

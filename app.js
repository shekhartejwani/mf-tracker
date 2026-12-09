{
// Every fresh open starts on the Markets home screen. A reload in the same tab keeps its place, and direct links
// to a fund (#fund=…), the guide (#guide) or a calculator (#calc?…) still open where they point.
try {
  if (!sessionStorage.getItem('mft:open')) {
    sessionStorage.setItem('mft:open', '1');
    if (location.hash && !/^#(fund=\d+|guide|calc\?\w+)$/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search);
  }
} catch {}
// ---------- config ----------
const BASE = window.MF_BASE || '';                     // a standalone copy sets this to the live site's address
const DATA_URL = BASE + 'data/funds.json';             // built daily from AMFI by build-data.mjs
// Live full NAV history for charts. The ref parameter avoids stale cached copies on mfapi.in that lack CORS headers.
const HISTORY_API = (code, bust) => `https://api.mfapi.in/mf/${code}?ref=mftracker${bust ? '&t=' + Date.now() : ''}`;
const PAGE = 50;
const LABEL = { '1D':'1 day','1W':'1 week','1M':'1 month','3M':'3 months','6M':'6 months','1Y':'1 year','3Y':'3 years','5Y':'5 years','10Y':'10 years' };
const CAGR = new Set(['3Y','5Y','10Y']);

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pct = v => v == null ? '–' : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(2) + '%';
const cls = v => v == null ? 'na' : v > 0 ? 'up' : v < 0 ? 'dn' : '';
const inr = v => v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
const dmy = s => { const d = new Date(s + 'T00:00:00Z'); return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }); };
const shortName = n => n.replace(/\s*[-–]\s*(Direct|Regular|Retail|Institutional)\b.*$/i, '').replace(/\s*[-–]\s*(Growth|IDCW|Dividend)\b.*$/i, '').replace(/\s+/g, ' ').trim();

let D, funds = [], P = [], view = [], shown = PAGE;
const st = { period: '1Y', mv: 'top', preset: '' };

// ---------- ready-made lists ----------
const catMed = new Map(); // "sub|period" -> median return of direct growth funds
function medOf(sub, p) {
  const k = sub + '|' + p; if (catMed.has(k)) return catMed.get(k);
  const i = P.indexOf(p), a = funds.filter(f => f.sub === sub && f.plan === 'Direct' && f.opt === 'Growth' && f.ret[i] != null).map(f => f.ret[i]).sort((x, y) => x - y);
  const m = median(a); catMed.set(k, m); return m;
}
const catRisk = new Map();
function riskAvg(sub, j) {
  const k = sub + '|' + j; if (catRisk.has(k)) return catRisk.get(k);
  const a = funds.filter(f => f.sub === sub && f.opt === 'Growth' && f.risk?.[j] != null).map(f => f.risk[j]);
  const m = a.length >= 5 ? a.reduce((x, y) => x + y, 0) / a.length : null; catRisk.set(k, m); return m;
}
const PRESETS = [
  { k: 'elss', n: 'Tax savers (ELSS)', note: 'Equity funds that qualify for the section 80C deduction (old tax regime), with a 3-year lock-in. Ranked by 3-year return.',
    set: { fGroup: 'Equity', fSub: 'ELSS', fPlan: 'Direct', fOpt: 'Growth', period: '3Y', sort: 'desc' } },
  { k: 'index', n: 'Low-cost index funds', note: 'Funds that simply copy a stock market index, with an expense ratio of 0.30% a year or less. Cheapest first.',
    set: { fGroup: '', fSub: 'Equity Index', fPlan: 'Direct', fOpt: 'Growth', period: '1Y', sort: 'ter' }, pred: f => f.ter != null && f.ter <= 0.3 },
  { k: 'consistent', n: 'Consistent performers', note: 'Equity funds that beat the median of their category over 1, 3 and 5 years. Ranked by 5-year return.',
    set: { fGroup: 'Equity', fSub: '', fPlan: 'Direct', fOpt: 'Growth', period: '5Y', sort: 'desc' },
    pred: f => ['1Y', '3Y', '5Y'].every(p => { const v = f.ret[P.indexOf(p)], m = medOf(f.sub, p); return v != null && m != null && v > m; }) },
  { k: 'steady', n: 'Steadier equity funds', note: 'Equity funds whose returns swung less than their category average over 3 years, with a better Sharpe ratio (more return per unit of risk).',
    set: { fGroup: 'Equity', fSub: '', fPlan: 'Direct', fOpt: 'Growth', period: '3Y', sort: 'desc' },
    pred: f => f.risk && f.risk[0] != null && f.risk[1] != null && riskAvg(f.sub, 0) != null && f.risk[0] < riskAvg(f.sub, 0) && f.risk[1] > riskAvg(f.sub, 1) },
  { k: 'parking', n: 'Safe parking', note: 'Liquid, overnight and money market funds: very low risk, for emergency money or cash you need within months. Ranked by 1-year return.',
    set: { fGroup: 'Debt', fSub: '', fPlan: 'Direct', fOpt: 'Growth', period: '1Y', sort: 'desc' }, pred: f => /^(Liquid|Overnight|Money Market)/i.test(f.sub) },
  { k: 'global', n: 'International funds', note: 'Indian funds that invest abroad. Some have paused new money because of SEBI\'s overseas limit, so check with the fund house.',
    set: { fGroup: '', fSub: '', fPlan: 'Direct', fOpt: 'Growth', period: '1Y', sort: 'desc' }, pred: f => /overseas/i.test(f.sub) || /nasdaq|s&p ?500|\bus\b|u\.s\.|global|international|world|overseas|china|japan|taiwan/i.test(f.name) },
  { k: 'big', n: 'Biggest funds', note: 'Funds trusted with the most money by investors (fund size, all plans together).',
    set: { fGroup: '', fSub: '', fPlan: 'Direct', fOpt: 'Growth', period: '1Y', sort: 'aum' } },
];
function setPreset(k) {
  const pr = PRESETS.find(x => x.k === k);
  st.preset = pr && st.preset !== k ? k : '';
  if (st.preset) {
    const s = pr.set; $('q').value = ''; $('fAmc').value = ''; $('fType').value = 'Open Ended';
    if ('fGroup' in s) { $('fGroup').value = s.fGroup; fillSub(); }
    if ('fSub' in s) $('fSub').value = s.fSub;
    for (const id of ['fPlan', 'fOpt', 'sort']) if (id in s) $(id).value = s[id];
    if (s.period) st.period = s.period;
  }
  shown = PAGE; render();
}
function renderPresets() {
  $('presets').innerHTML = PRESETS.map(p => `<button class="chip${st.preset === p.k ? ' on' : ''}" data-k="${p.k}">${esc(p.n)}</button>`).join('');
  const pr = PRESETS.find(x => x.k === st.preset);
  $('presetNote').hidden = !pr;
  if (pr) $('presetNote').innerHTML = `${esc(pr.note)} <button class="link" data-k="${pr.k}">Clear list</button>`;
}
const store = { get(k){ try { return JSON.parse(localStorage.getItem('mft:' + k)); } catch { return null; } }, set(k, v){ try { localStorage.setItem('mft:' + k, JSON.stringify(v)); } catch {} } };

// ---------- load ----------
async function load() {
  // 1) A standalone copy may name the live site's data URL to pull fresh numbers from.
  // 2) Otherwise fetch data/funds.json next to the page.
  // 3) A standalone copy also carries an embedded snapshot as the last resort.
  const urls = [window.MF_EMBEDDED && !BASE ? null : DATA_URL].filter(Boolean);
  let err = '';
  for (const u of urls) {
    try {
      const res = await fetch(u, { cache: 'no-cache', signal: AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const j = await res.json();
      if (!D || j.asOf >= D.asOf) D = j;
      break;
    } catch (e) { err = e.message; }
  }
  if (window.MF_EMBEDDED && (!D || window.MF_EMBEDDED.asOf > D.asOf)) D = window.MF_EMBEDDED;
  if (!D) {
    $('meta').textContent = 'Could not load fund data (' + err + '). Run build-data.mjs to create data/funds.json.';
    return;
  }
  P = D.periods;
  funds = D.rows.map(r => ({ code: r[0], name: r[1], amc: r[2], type: r[3], group: r[4], sub: r[5], plan: r[6], opt: r[7], nav: r[8], date: r[9], ret: r[10], base: r[11], aum: r[12] ?? null, ter: r[13] ?? null, risk: r[14] || null,
    hay: (r[1] + ' ' + r[2] + ' ' + r[0]).toLowerCase() }));
  $('meta').textContent = `${funds.length.toLocaleString('en-IN')} schemes · NAVs as of ${dmy(D.asOf)} · source AMFI · updated ${new Date(D.generatedAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}`;

  const uniq = k => [...new Set(funds.map(f => f[k]))].filter(Boolean).sort((a, b) => a.localeCompare(b));
  fill($('fAmc'), uniq('amc'), 'All fund houses');
  fill($('fGroup'), uniq('group'), 'All asset classes');
  fillSub();

  const saved = store.get('state');
  if (saved) {
    if (P.includes(saved.period)) st.period = saved.period;
    for (const id of ['fAmc','fGroup','fPlan','fOpt','fType','sort']) if (saved[id] != null) $(id).value = saved[id];
    fillSub(); if (saved.fSub != null) $('fSub').value = saved.fSub;
  }
  $('periods').innerHTML = P.map(p => `<button data-p="${p}">${p}<span>${CAGR.has(p) ? 'CAGR' : 'abs'}</span></button>`).join('');
  window.dispatchEvent(new CustomEvent('mf:data', { detail: funds }));
  render();
  window.MF = { setPreset, PRESETS, drawChart, getChart: () => ({ cur, curPts, curRange }), setRange: r => { curRange = r; }, BASE, D, P, funds, byCode: new Map(funds.map(f => [f.code, f])), openFund, LABEL, CAGR, pct, cls, inr, dmy, esc, shortName, store, median, HISTORY_API, histCache, fetchHistory };
  window.dispatchEvent(new Event('mf:ready'));
  // Links from the fund pages (f/…html) arrive as #fund=CODE: open that fund over the fund list.
  const deep = /^#fund=(\d+)$/.exec(location.hash);
  if (deep) { history.replaceState(null, '', '#performance'); route(); openFund(deep[1]); return; }
  route();
}

// ---------- views (#performance, #stocks, #global, #commodities, #news, #plan, #baskets) ----------
const VIEWS = { home: 'vHome', performance: 'vPerf', stocks: 'vStk', global: 'vGlob', commodities: 'vGlob', news: 'vNews', plan: 'vPlan', calc: 'vCalc', watch: 'vWatch', portfolio: 'vPort', baskets: 'vBask', guide: 'vGuide' };
function route() {
  const v = (location.hash || '#home').slice(1).split('?')[0];
  const view = VIEWS[v] ? v : 'home';
  for (const id of new Set(Object.values(VIEWS))) $(id).hidden = id !== VIEWS[view];
  $('periods').hidden = view !== 'performance';
  document.querySelectorAll('.tabs a, .bnav a').forEach(a => a.classList.toggle('on', a.dataset.v === view || (a.dataset.grp || '').split(' ').includes(view)));
  if (route.last && route.last !== view) window.scrollTo(0, 0);
  route.last = view;
  window.dispatchEvent(new CustomEvent('mf:view', { detail: view }));
}
window.addEventListener('hashchange', route);
// Show the Markets home straight away (it needs only the small live-prices file); other screens wait for the fund data.
document.addEventListener('DOMContentLoaded', () => { if (!window.MF && ['', '#', '#home'].includes(location.hash)) route(); });
function fill(sel, vals, all) { sel.innerHTML = `<option value="">${all}</option>` + vals.map(v => `<option>${esc(v)}</option>`).join(''); }
function fillSub() {
  const g = $('fGroup').value, cur = $('fSub').value;
  const subs = [...new Set(funds.filter(f => !g || f.group === g).map(f => f.sub))].sort();
  fill($('fSub'), subs, 'All categories');
  if (subs.includes(cur)) $('fSub').value = cur;
}

// ---------- filter + sort ----------
function apply() {
  const q = $('q').value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const pred = PRESETS.find(x => x.k === st.preset)?.pred;
  const amc = $('fAmc').value, g = $('fGroup').value, sub = $('fSub').value, plan = $('fPlan').value, opt = $('fOpt').value, type = $('fType').value;
  const base = funds.filter(f => (!amc || f.amc === amc) && (!g || f.group === g) && (!sub || f.sub === sub) && (!plan || f.plan === plan)
    && (!opt || f.opt === opt) && (!type || f.type === type) && q.every(w => f.hay.includes(w)) && (!pred || pred(f)));
  const i = P.indexOf(st.period), s = $('sort').value;
  const r = f => f.ret[i];
  const sorters = {
    desc: (a, b) => (r(b) ?? -Infinity) - (r(a) ?? -Infinity),
    asc: (a, b) => (r(a) ?? Infinity) - (r(b) ?? Infinity),
    name: (a, b) => a.name.localeCompare(b.name),
    nav: (a, b) => b.nav - a.nav,
    aum: (a, b) => (b.aum ?? -1) - (a.aum ?? -1),
    ter: (a, b) => (a.ter ?? 99) - (b.ter ?? 99),
  };
  return { base, sorted: base.slice().sort(sorters[s]) };
}

function render() {
  document.querySelectorAll('#periods button').forEach(b => b.classList.toggle('on', b.dataset.p === st.period));
  const { base, sorted } = apply();
  view = sorted;
  const i = P.indexOf(st.period);
  const vals = base.map(f => f.ret[i]).filter(v => v != null).sort((a, b) => a - b);
  renderStats(base, vals, i);
  renderMovers(base, i);
  renderCats(base, i);
  renderTable(i);
  renderPresets();
  store.set('state', { period: st.period, fAmc: $('fAmc').value, fGroup: $('fGroup').value, fSub: $('fSub').value, fPlan: $('fPlan').value, fOpt: $('fOpt').value, fType: $('fType').value, sort: $('sort').value });
}

const median = a => !a.length ? null : a.length % 2 ? a[(a.length - 1) / 2] : (a[a.length / 2 - 1] + a[a.length / 2]) / 2;

function renderStats(base, vals, i) {
  const pos = vals.filter(v => v > 0).length;
  const best = base.reduce((b, f) => f.ret[i] != null && (!b || f.ret[i] > b.ret[i]) ? f : b, null);
  const kind = CAGR.has(st.period) ? 'annualised' : 'return';
  $('stats').innerHTML = `
    <div class="stat"><b>${base.length.toLocaleString('en-IN')}</b><span>schemes match · ${vals.length.toLocaleString('en-IN')} with ${LABEL[st.period]} history</span></div>
    <div class="stat"><b class="${cls(median(vals))}">${pct(median(vals))}</b><span>median ${LABEL[st.period]} ${kind}</span></div>
    <div class="stat"><b>${vals.length ? Math.round(pos / vals.length * 100) + '%' : '–'}</b><span>of funds are up over ${LABEL[st.period]}</span></div>
    <div class="stat">${best ? `<b class="up">${pct(best.ret[i])}</b><span>best: </span><span class="sm" style="display:block;color:var(--ink)">${esc(shortName(best.name))}</span>` : '<b>–</b><span>best fund</span>'}</div>`;
}

function barRows(items, i, labelFn, onAttr) {
  const vals = items.map(x => x.v);
  const max = Math.max(0, ...vals), min = Math.min(0, ...vals), span = (max - min) || 1;
  const zero = (-min / span) * 100;
  return items.map(x => {
    const w = Math.abs(x.v) / span * 100, left = x.v >= 0 ? zero : zero - w;
    return `<button class="bar" ${onAttr(x)}><span class="lab">${labelFn(x)}</span><span class="v ${cls(x.v)}">${pct(x.v)}</span>
      <span class="trk"><i style="left:${left}%;width:${Math.max(w, .4)}%;background:var(${x.v >= 0 ? '--upbar' : '--dnbar'})"></i></span></button>`;
  }).join('');
}

function renderMovers(base, i) {
  const withV = base.filter(f => f.ret[i] != null)
    .sort((a, b) => st.mv === 'top' ? b.ret[i] - a.ret[i] : a.ret[i] - b.ret[i]);
  // One row per fund: skip the other plan/option variants of a fund already listed.
  const seen = new Set(), sorted = [];
  for (const f of withV) { const k = f.amc + '|' + shortName(f.name).toLowerCase().replace(/[^a-z0-9]/g, ''); if (seen.has(k)) continue; seen.add(k); sorted.push(f); if (sorted.length === 10) break; }
  $('moversTitle').textContent = `${st.mv === 'top' ? 'Top' : 'Bottom'} 10 · ${LABEL[st.period]}`;
  document.querySelectorAll('[data-mv]').forEach(b => b.classList.toggle('on', b.dataset.mv === st.mv));
  $('movers').innerHTML = sorted.length ? barRows(sorted.map(f => ({ f, v: f.ret[i] })), i,
    x => `${esc(shortName(x.f.name))}<small>${esc(x.f.plan)} · ${esc(x.f.opt)}</small>`, x => `data-code="${x.f.code}"`)
    : '<p class="empty">No funds with this much history match your filters.</p>';
}

function renderCats(base, i) {
  const byGroup = !$('fGroup').value && !$('fSub').value;
  const key = byGroup ? 'group' : 'sub';
  const m = new Map();
  for (const f of base) if (f.ret[i] != null) { const k = f[key]; (m.get(k) || m.set(k, []).get(k)).push(f.ret[i]); }
  const items = [...m].filter(([, a]) => a.length >= 3).map(([k, a]) => ({ k, n: a.length, v: median(a.sort((x, y) => x - y)) }))
    .sort((a, b) => b.v - a.v).slice(0, 14);
  $('catTitle').textContent = `Median ${LABEL[st.period]} return by ${byGroup ? 'asset class' : 'category'}`;
  $('cats').innerHTML = items.length ? barRows(items, i, x => `${esc(x.k)}<small>${x.n} funds</small>`, x => `data-${key}="${esc(x.k)}"`)
    : '<p class="empty">Not enough funds to compare.</p>';
}

function renderTable(i) {
  $('thead').innerHTML = `<th>Scheme</th><th class="n">NAV (₹)</th>` +
    P.map((p, k) => `<th class="n p ${k === i ? 'sel' : ''}" data-p="${p}" title="${LABEL[p]}${CAGR.has(p) ? ' (annualised)' : ''}">${p}${k === i ? ($('sort').value === 'asc' ? ' ▲' : ' ▼') : ''}</th>`).join('');
  const rows = view.slice(0, shown);
  $('tbody').innerHTML = rows.length ? rows.map(f => `<tr tabindex="0" data-code="${f.code}">
    <td class="name"><b>${esc(f.name)}</b><span>${esc(f.amc.replace(/ Mutual Fund$/, ''))} · ${esc(f.sub)} · ${esc(f.plan)} · ${esc(f.opt)}</span>${window.MFX ? MFX.rowFacts(f) : ''}</td>
    <td class="n nav">${inr(f.nav)}</td>
    ${f.ret.map((v, k) => `<td class="n p ${cls(v)} ${k === i ? 'sel' : ''}">${pct(v)}</td>`).join('')}</tr>`).join('')
    : `<tr><td colspan="${P.length + 2}" class="empty">No schemes match. Try clearing a filter.</td></tr>`;
  $('count').textContent = `Showing ${Math.min(shown, view.length).toLocaleString('en-IN')} of ${view.length.toLocaleString('en-IN')} schemes · ranked by ${{ aum: 'fund size', ter: 'expense ratio, lowest first', name: 'name', nav: 'NAV' }[$('sort').value] || LABEL[st.period] + ' return' + (CAGR.has(st.period) ? ' (CAGR)' : '')}`;
  $('more').hidden = shown >= view.length;
}

// ---------- fund detail ----------
const histCache = new Map();
let cur = null, curPts = null, curRange = '1Y';

function openFund(code) {
  const f = funds.find(x => x.code === +code); if (!f) return;
  cur = f;
  if (window.MFX) MFX.mode = 'nav';
  $('dName').textContent = f.name;
  $('dSub').textContent = `${f.amc} · ${f.group} › ${f.sub} · ${f.plan} · ${f.opt} · ${f.type} · AMFI code ${f.code}`;
  $('dNav').textContent = '₹' + inr(f.nav);
  // Link to the fund's own page (built for Growth plans) and a WhatsApp share of that page, which shows a proper preview.
  const page = f.type === 'Open Ended' && f.opt === 'Growth' ? `f/${f.name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 90)}-${f.plan.toLowerCase()}-${f.code}.html` : null;
  const best = ['5Y', '3Y', '1Y'].map(p => [p, f.ret[P.indexOf(p)]]).find(([, v]) => v != null);
  const home = window.MF_BASE || location.href.split('#')[0], pageUrl = new URL(page || `#fund=${f.code}`, home).href;
  $('dLinks').innerHTML = (page ? `<a href="${new URL(page, home).href}">Fund page</a> · ` : '') + `<a href="https://wa.me/?text=${encodeURIComponent(shortName(f.name) + (best ? `: ${best[0]} ${pct(best[1])}${CAGR.has(best[0]) ? ' a year' : ''}` : '') + '\n' + pageUrl)}" target="_blank" rel="noopener">Share on WhatsApp</a>`;
  $('dNavDate').textContent = 'NAV on ' + dmy(f.date);
  $('dRet').innerHTML = P.map((p, k) => `<tr><td>${LABEL[p]}${CAGR.has(p) ? ' <span class="na">(CAGR)</span>' : ''}</td>
    <td class="n">${f.base[k] == null ? '–' : inr(f.base[k])}</td><td class="n">${f.base[k] == null ? '–' : dmy(D.anchors[p])}</td>
    <td class="n ${cls(f.ret[k])}"><b>${pct(f.ret[k])}</b></td></tr>`).join('');
  curRange = P.includes(st.period) && st.period !== '1D' ? st.period : '1M';
  $('dRanges').innerHTML = [...P.filter(p => p !== '1D'), 'Max'].map(p => `<button data-r="${p}">${p}</button>`).join('');
  curPts = null; drawChart();
  if (!$('dlg').open) $('dlg').showModal();
  window.dispatchEvent(new CustomEvent('mf:fundopen', { detail: f }));
  loadHistory(f);
}

// mfapi.in throttles bursts, so requests go through a small queue (3 at a time) with retries,
// and each fund's history is fetched once per visit.
const inflight = new Map();
let active = 0; const waiting = [];
const slot = () => active < 3 ? (active++, Promise.resolve()) : new Promise(r => waiting.push(r));
const release = () => { const n = waiting.shift(); n ? n() : active--; };
function fetchHistory(code) {
  code = +code;
  if (histCache.has(code)) return Promise.resolve(histCache.get(code));
  if (inflight.has(code)) return inflight.get(code);
  const p = (async () => {
    for (let attempt = 0; ; attempt++) {
      await slot();
      try {
        const res = await fetch(HISTORY_API(code, attempt > 0));
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const j = await res.json();
        const pts = (j.data || []).map(x => { const [d, m, y] = x.date.split('-'); return [Date.UTC(+y, m - 1, +d), +x.nav]; }).filter(p => p[1] > 0).sort((a, b) => a[0] - b[0]);
        if (!pts.length) throw new Error('no data');
        histCache.set(code, pts);
        return pts;
      } catch (e) {
        if (attempt >= 3) throw e;
        await new Promise(r => setTimeout(r, 800 * 2 ** attempt));
      } finally { release(); }
    }
  })();
  inflight.set(code, p);
  p.catch(() => {}).finally(() => inflight.delete(code));
  return p;
}

async function loadHistory(f) {
  $('dChartNote').textContent = 'Loading full NAV history…';
  try {
    const pts = await fetchHistory(f.code);
    if (cur !== f) return;
    curPts = pts;
    $('dChartNote').textContent = `Daily NAV history: ${pts.length.toLocaleString('en-IN')} data points via mfapi.in (AMFI data).`;
  } catch (e) {
    if (cur !== f) return;
    // Fallback: the period anchor NAVs we already have.
    curPts = null;
    $('dChartNote').textContent = 'Live history unavailable right now — showing NAV at each period start instead.';
  }
  drawChart();
}

function snapshotPts(f) {
  const pts = P.map((p, k) => f.base[k] == null ? null : [Date.parse(D.anchors[p] + 'T00:00:00Z'), f.base[k]]).filter(Boolean);
  pts.push([Date.parse(f.date + 'T00:00:00Z'), f.nav]);
  return pts.sort((a, b) => a[0] - b[0]);
}

function rangeStart(end, r) {
  if (r === 'Max') return -Infinity;
  const d = new Date(end);
  if (r === '1W') return end - 7 * 864e5;
  const months = { '1M': 1, '3M': 3, '6M': 6, '1Y': 12, '3Y': 36, '5Y': 60, '10Y': 120 }[r];
  d.setUTCMonth(d.getUTCMonth() - months);
  return d.getTime();
}

function drawChart() {
  const svg = $('dSvg'); if (!cur) return;
  document.querySelectorAll('#dRanges button').forEach(b => b.classList.toggle('on', b.dataset.r === curRange));
  if (window.MFX && MFX.mode !== 'nav') { MFX.draw(cur, curPts, curRange); return; }
  const all = curPts || snapshotPts(cur);
  if (!all.length) { svg.innerHTML = ''; return; }
  const end = all[all.length - 1][0], start = rangeStart(end, curRange);
  let pts = all.filter(p => p[0] >= start);
  if (pts.length < 2) pts = all.slice(-2);
  const W = svg.clientWidth, H = svg.clientHeight; if (!W || !H) return;
  const padL = 52, padR = 12, padT = 28, padB = 26;
  const t0 = pts[0][0], t1 = pts[pts.length - 1][0];
  let lo = Math.min(...pts.map(p => p[1])), hi = Math.max(...pts.map(p => p[1]));
  const pad = (hi - lo) * 0.08 || hi * 0.01; lo -= pad; hi += pad;
  const x = t => padL + (t - t0) / ((t1 - t0) || 1) * (W - padL - padR);
  const y = v => padT + (hi - v) / (hi - lo) * (H - padT - padB);
  const chg = pts[pts.length - 1][1] / pts[0][1] - 1;
  const col = chg >= 0 ? 'var(--upbar)' : 'var(--dnbar)';
  const ticks = [0, 1, 2, 3].map(k => lo + (hi - lo) * (k + .5) / 4);
  const spanDays = (t1 - t0) / 864e5;
  const fmtX = t => new Date(t).toLocaleDateString('en-IN', spanDays > 400 ? { year: 'numeric', timeZone: 'UTC' } : { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const nx = W < 520 ? 3 : 5;
  const xt = Array.from({ length: nx }, (_, k) => t0 + (t1 - t0) * k / (nx - 1));
  const line = pts.map((p, k) => (k ? 'L' : 'M') + x(p[0]).toFixed(1) + ',' + y(p[1]).toFixed(1)).join('');
  const area = line + `L${x(t1).toFixed(1)},${H - padB}L${x(t0).toFixed(1)},${H - padB}Z`;
  svg.innerHTML = `
    <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${col}" stop-opacity=".22"/><stop offset="1" stop-color="${col}" stop-opacity="0"/></linearGradient></defs>
    <text x="${padL}" y="14" style="fill:var(--ink);font-weight:700">${curRange === 'Max' ? 'Since launch' : LABEL[curRange]}: <tspan style="fill:${col}">${pct(chg * 100)}</tspan>${!curPts ? ' (approx.)' : ''}</text>
    ${ticks.map(v => `<line x1="${padL}" x2="${W - padR}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${padL - 6}" y="${y(v) + 4}" text-anchor="end">${v >= 1000 ? Math.round(v).toLocaleString('en-IN') : v.toFixed(v < 20 ? 2 : 1)}</text>`).join('')}
    ${xt.map((t, k) => `<text x="${x(t)}" y="${H - 6}" text-anchor="${k === 0 ? 'start' : k === nx - 1 ? 'end' : 'middle'}">${fmtX(t)}</text>`).join('')}
    <path d="${area}" fill="url(#g)"/><path d="${line}" fill="none" stroke="${col}" stroke-width="2" stroke-linejoin="round"/>
    <line id="hx" y1="${padT}" y2="${H - padB}" stroke="var(--mute)" stroke-dasharray="3 3" visibility="hidden"/><circle id="hc" r="4" fill="${col}" visibility="hidden"/>
    <rect id="hit" x="${padL}" y="0" width="${W - padL - padR}" height="${H}" fill="transparent"/>`;
  const hit = svg.querySelector('#hit'), hx = svg.querySelector('#hx'), hc = svg.querySelector('#hc'), tip = $('dTip');
  const move = e => {
    const r = svg.getBoundingClientRect(), mx = e.clientX - r.left;
    const t = t0 + (mx - padL) / (W - padL - padR) * (t1 - t0);
    let lo2 = 0, hi2 = pts.length - 1; while (hi2 - lo2 > 1) { const m = (lo2 + hi2) >> 1; pts[m][0] < t ? lo2 = m : hi2 = m; }
    const p = Math.abs(pts[lo2][0] - t) < Math.abs(pts[hi2][0] - t) ? pts[lo2] : pts[hi2];
    const px = x(p[0]), py = y(p[1]);
    hx.setAttribute('x1', px); hx.setAttribute('x2', px); hx.setAttribute('visibility', 'visible');
    hc.setAttribute('cx', px); hc.setAttribute('cy', py); hc.setAttribute('visibility', 'visible');
    tip.hidden = false; tip.style.left = Math.min(Math.max(px, 70), W - 70) + 'px'; tip.style.top = '18px';
    tip.textContent = `${new Date(p[0]).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })} · ₹${inr(p[1])}`;
  };
  const leave = () => { hx.setAttribute('visibility', 'hidden'); hc.setAttribute('visibility', 'hidden'); tip.hidden = true; };
  hit.addEventListener('pointermove', move); hit.addEventListener('pointerdown', move); hit.addEventListener('pointerleave', leave);
}
const ro = new ResizeObserver(() => { if ($('dlg').open) drawChart(); });
ro.observe($('dFig'));

// ---------- events ----------
let qt;
$('q').addEventListener('input', () => { clearTimeout(qt); qt = setTimeout(() => { shown = PAGE; render(); }, 150); });
for (const id of ['fAmc','fSub','fPlan','fOpt','fType','sort']) $(id).addEventListener('change', () => { shown = PAGE; render(); });
$('fGroup').addEventListener('change', () => { fillSub(); shown = PAGE; render(); });
$('reset').addEventListener('click', () => {
  $('q').value = ''; for (const id of ['fAmc','fGroup','fPlan','fOpt']) $(id).value = '';
  $('fType').value = 'Open Ended'; $('sort').value = 'desc'; fillSub(); $('fSub').value = ''; st.preset = ''; shown = PAGE; render();
});
$('periods').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; st.period = b.dataset.p; shown = PAGE; render(); });
$('thead').addEventListener('click', e => {
  const th = e.target.closest('th.p'); if (!th) return;
  if (st.period === th.dataset.p) $('sort').value = $('sort').value === 'desc' ? 'asc' : 'desc';
  else { st.period = th.dataset.p; if (!['desc','asc'].includes($('sort').value)) $('sort').value = 'desc'; }
  render();
});
document.querySelector('.charts').addEventListener('click', e => {
  const mv = e.target.closest('[data-mv]'); if (mv) { st.mv = mv.dataset.mv; render(); return; }
  const b = e.target.closest('.bar'); if (!b) return;
  if (b.dataset.code) openFund(b.dataset.code);
  else if (b.dataset.group != null) { $('fGroup').value = b.dataset.group; fillSub(); shown = PAGE; render(); }
  else if (b.dataset.sub != null) { $('fSub').value = b.dataset.sub; shown = PAGE; render(); }
});
$('tbody').addEventListener('click', e => { const tr = e.target.closest('tr[data-code]'); if (tr) openFund(tr.dataset.code); });
$('tbody').addEventListener('keydown', e => { if (e.key === 'Enter') { const tr = e.target.closest('tr[data-code]'); if (tr) openFund(tr.dataset.code); } });
$('presets').addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b) setPreset(b.dataset.k); });
$('presetNote').addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b) setPreset(b.dataset.k); });
$('more').addEventListener('click', () => { shown += PAGE * 2; renderTable(P.indexOf(st.period)); });
$('dRanges').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; curRange = b.dataset.r; drawChart(); });
$('dClose').addEventListener('click', () => $('dlg').close());
$('dlg').addEventListener('click', e => { if (e.target === $('dlg')) $('dlg').close(); });

// Run after every script on the page has registered its listeners.
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', load); else setTimeout(load);
}

// ---------- Fund size, cost, risk, SIP returns, rolling returns and fund comparison ----------
{
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pct = v => v == null ? '–' : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(2) + '%';
const cls = v => v == null ? 'na' : v > 0 ? 'up' : v < 0 ? 'dn' : '';
const cr = v => v == null ? '–' : '₹' + (v >= 100 ? Math.round(v).toLocaleString('en-IN') : v.toLocaleString('en-IN', { maximumFractionDigits: 1 })) + ' Cr';
const rupee = v => v >= 1e7 ? '₹' + (v / 1e7).toFixed(2) + ' Cr' : v >= 1e5 ? '₹' + (v / 1e5).toFixed(2) + ' L' : '₹' + Math.round(v).toLocaleString('en-IN');
const num = (v, d = 2) => v == null ? '–' : v.toFixed(d);
const avg = a => { a = a.filter(v => v != null && Number.isFinite(v)); return a.length ? a.reduce((x, y) => x + y, 0) / a.length : null; };
const q = (a, p) => { a = a.filter(v => v != null).sort((x, y) => x - y); return a.length ? a[Math.min(a.length - 1, Math.floor(p * a.length))] : null; };
const RISK = [
  ['Volatility', 0, '%', 'low', 'How much the fund’s returns swing up and down in a year. Lower means a smoother ride.'],
  ['Sharpe ratio', 1, '', 'high', 'Return earned for each unit of risk, above what a safe overnight fund pays. Higher is better.'],
  ['Sortino ratio', 2, '', 'high', 'Like Sharpe, but only counts the falls, not the rises. Higher is better.'],
  ['Beta', 3, '', 'info', 'How much the fund moves when the Nifty 50 moves 1%. Below 1 means it moves less than the market.'],
];
const COLORS = ['#1f6feb', '#d9480f', '#2b8a3e'];
const MFX = window.MFX = { mode: 'nav', rowFacts: () => '', draw, cat: new Map() };
let funds = [];

// Category benchmarks: average risk numbers (growth option, one per plan) and expense-ratio quartiles per category and plan.
window.addEventListener('mf:data', e => {
  funds = e.detail;
  const by = new Map();
  for (const f of funds) {
    if (f.type !== 'Open Ended') continue;
    const k = f.sub; if (!by.has(k)) by.set(k, []); by.get(k).push(f);
  }
  for (const [k, a] of by) {
    const g = a.filter(f => f.opt === 'Growth');
    const terOf = plan => a.filter(f => f.plan === plan && f.ter != null && f.opt === 'Growth').map(f => f.ter);
    MFX.cat.set(k, {
      n: g.length,
      risk: [0, 1, 2, 3].map(i => avg(g.map(f => f.risk?.[i]))),
      ter: { Direct: { avg: avg(terOf('Direct')), q25: terOf('Direct').length >= 8 ? q(terOf('Direct'), .25) : null },
             Regular: { avg: avg(terOf('Regular')), q25: terOf('Regular').length >= 8 ? q(terOf('Regular'), .25) : null } },
      aumQ75: q(g.map(f => f.aum), .75),
    });
  }
});
const lowCost = f => { const c = MFX.cat.get(f.sub)?.ter[f.plan]; return f.ter != null && c?.q25 != null && f.ter <= c.q25; };
MFX.rowFacts = f => (f.aum != null || f.ter != null)
  ? `<span class="facts">${f.aum != null ? 'Size ' + cr(f.aum) : ''}${f.aum != null && f.ter != null ? ' · ' : ''}${f.ter != null ? 'Expense ' + f.ter.toFixed(2) + '%' : ''}${lowCost(f) ? ' <em class="badge">Low cost</em>' : ''}</span>` : '';

// ---------- fund managers: who runs the fund, and how their other funds have done ----------
// Names come from data/managers.json (Kuvera's fund data matched to AMFI schemes by ISIN, refreshed weekly).
let MG = null, mgLoad = null;
const skey = f => f.amc + '|' + f.name;
function loadMgr() {
  return mgLoad ||= fetch(window.MF.BASE + 'data/managers.json').then(r => r.ok ? r.json() : null).then(j => {
    if (!j) return null;
    const by = new Map(), who = new Map();
    for (const [c, ix] of Object.entries(j.s)) {
      const f = window.MF.byCode.get(+c); if (!f) continue;
      const ns = ix.map(i => j.names[i]); by.set(skey(f), ns);
      for (const n of ns) { if (!who.has(n)) who.set(n, []); who.get(n).push(f); }
    }
    return MG = { by, who, asOf: j.asOf };
  }).catch(() => null);
}
const mgrOf = f => MG?.by.get(skey(f)) || null;
MFX.managers = f => loadMgr().then(() => mgrOf(f));
const typical = new Map(); // category typical (median) return, direct growth funds
function typ(sub, i) {
  const k = sub + '|' + i; if (typical.has(k)) return typical.get(k);
  const v = window.MF.median(funds.filter(x => x.sub === sub && x.plan === 'Direct' && x.opt === 'Growth' && x.ret[i] != null).map(x => x.ret[i]).sort((a, b) => a - b));
  typical.set(k, v); return v;
}
function fillMgr(f) {
  const box = $('dMgr'); if (!box) return;
  loadMgr().then(() => {
    if ($('dMgr') !== box) return; // another fund was opened meanwhile
    const ns = mgrOf(f);
    box.innerHTML = ns
      ? `<span>Fund manager${ns.length > 1 ? 's' : ''}</span><b class="mgrs">${ns.map(n => `<button type="button" class="link" data-mgr="${esc(n)}">${esc(n)}</button>`).join('<i>, </i>')}</b><small>Tap a name to see how their other funds did</small>`
      : `<span>Fund managers</span><b>–</b><small>${MG ? 'Not available for this fund' : 'Could not load right now'}</small>`;
  });
}
function showMgr(name, cur) {
  const M = window.MF, P = M.P, i3 = P.indexOf('3Y'), i5 = P.indexOf('5Y');
  const list = (MG?.who.get(name) || []).slice().sort((a, b) => (b.ret[i3] ?? -1e9) - (a.ret[i3] ?? -1e9));
  const rated = list.filter(f => f.ret[i3] != null && typ(f.sub, i3) != null);
  const beat = rated.filter(f => f.ret[i3] > typ(f.sub, i3)).length;
  const p = $('dMgrP');
  p.innerHTML = `<h3 class="gfh">Funds managed by ${esc(name)} <span class="na">(${list.length} fund${list.length > 1 ? 's' : ''}, Direct plan shown)</span></h3>
    ${rated.length ? `<p class="mgsum"><b>${beat} of ${rated.length}</b> funds with a 3-year record did better than the typical fund in their category.${rated.length >= 3 ? (beat / rated.length >= .6 ? ' A strong record.' : beat / rated.length <= .4 ? ' A weaker record than most.' : ' A mixed record.') : ''}</p>` : '<p class="meta">None of these funds has a 3-year record yet.</p>'}
    <div class="tw"><table class="rtab mgtab"><thead><tr><th>Fund</th><th class="n">3Y a year</th><th class="n">Category typical</th><th class="n">5Y a year</th></tr></thead><tbody>
    ${list.slice(0, 30).map(f => { const t = typ(f.sub, i3), v = f.ret[i3];
      return `<tr${f === cur || skey(f) === skey(cur) ? ' class="me"' : ''}><td><button type="button" class="link" data-code="${f.code}">${esc(M.shortName(f.name))}</button><small>${esc(f.sub)}${(mgrOf(f) || []).length > 1 ? ' · with ' + (mgrOf(f).length - 1) + ' other' + (mgrOf(f).length > 2 ? 's' : '') : ''}</small></td>
        <td class="n ${v == null || t == null ? '' : v > t ? 'up' : 'dn'}"><b>${v == null ? '–' : pct(v)}</b></td><td class="n">${t == null ? '–' : pct(t)}</td><td class="n">${f.ret[i5] == null ? '–' : pct(f.ret[i5])}</td></tr>`; }).join('')}
    </tbody></table></div>
    ${list.length > 30 ? `<p class="meta">Showing 30 of ${list.length}.</p>` : ''}
    <p class="meta">Green = better than the typical (median) Direct growth fund in the same category over 3 years. Most funds have more than one manager, some only handle a part (such as overseas shares), and managers move, so a fund's past return is not all down to one person. Names from Kuvera's fund data, matched to AMFI by ISIN, as of ${MG?.asOf ? M.dmy(MG.asOf.slice(0, 10)) : '–'}. Past performance does not guarantee future returns. Not investment advice.</p>`;
  p.hidden = false;
  p.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  window.dispatchEvent(new CustomEvent('mf:count', { detail: { p: 'fund-manager-view', t: 'Looked at a fund manager' } }));
}
MFX.mgrList = () => loadMgr().then(() => MG ? [...MG.who] : []);
MFX.openManager = name => loadMgr().then(() => {
  const fs = MG?.who.get(name); if (!fs?.length) return;
  const f = fs.slice().sort((a, b) => (b.aum || 0) - (a.aum || 0))[0];
  window.MF.openFund(f.code);
  setTimeout(() => { if ($('dMgrP')) showMgr(name, f); }, 60);
});
let mgrCur = null;
$('dFacts').addEventListener('click', e => {
  const m = e.target.closest('[data-mgr]'); if (m) { showMgr(m.dataset.mgr, mgrCur); return; }
  const c = e.target.closest('#dMgrP [data-code]'); if (c) window.MF.openFund(+c.dataset.code);
});

// ---------- facts + risk in the fund dialog ----------
window.addEventListener('mf:fundopen', e => {
  const f = e.detail, M = window.MF, c = MFX.cat.get(f.sub), X = M.D.extras || {};
  setModeButtons();
  updateCmpButton();
  const badges = [];
  if (lowCost(f)) badges.push(['Low cost', 'Among the cheapest 25% of ' + f.sub + ' funds (' + f.plan + ' plan)']);
  if (f.aum != null && c?.aumQ75 != null && f.aum >= c.aumQ75) badges.push(['Large fund', 'Among the biggest 25% in its category by money managed']);
  if (f.risk && c && f.risk[0] != null && c.risk[0] != null && f.risk[0] < c.risk[0] * 0.9) badges.push(['Steadier than peers', 'Its returns swing less than the category average']);
  if (f.risk && c && f.risk[1] != null && c.risk[1] != null && f.risk[1] > c.risk[1] && f.risk[1] > 0) badges.push(['Good risk-adjusted return', 'Better Sharpe ratio than the category average']);
  const terAvg = c?.ter[f.plan]?.avg;
  const showBeta = /Equity|Hybrid|Index|ETF|Solution/i.test(f.group) && !/debt|gilt|liquid|money|overnight|bond|duration|credit|floater|arbitrage/i.test(f.sub);
  $('dFacts').innerHTML = `
    ${badges.length ? `<div class="badges">${badges.map(([b, t]) => `<span class="badge" title="${esc(t)}">${esc(b)}</span>`).join('')}</div>` : ''}
    <div class="kv">
      <div><span>Fund size (AUM)</span><b>${cr(f.aum)}</b><small>${f.aum != null ? 'Average, ' + esc(X.aum?.period || '') + ' · all plans' : 'Not reported'}</small></div>
      <div><span>Expense ratio</span><b>${f.ter != null ? f.ter.toFixed(2) + '% a year' : '–'}</b><small>${f.ter != null ? (terAvg != null ? `Category average ${terAvg.toFixed(2)}% (${esc(f.plan)})` : esc(f.plan) + ' plan') : 'Not reported'}</small></div>
      <div><span>Category</span><b>${esc(f.sub)}</b><small>${c ? c.n + ' funds to compare with' : ''}</small></div>
      <div id="dMgr" class="mgr"><span>Fund managers</span><b>…</b><small>Loading</small></div>
    </div>
    <div id="dMgrP" class="mgrp" hidden></div>
    ${f.risk ? `<h3 class="gfh">Risk over 3 years <span class="na">(fund vs ${esc(f.sub)} average)</span></h3>
    <table class="rtab risk"><thead><tr><th>Measure</th><th class="n">This fund</th><th class="n">Category avg.</th><th>What it means</th></tr></thead><tbody>
      ${RISK.filter(r => r[1] !== 3 || showBeta).map(([name, i, unit, better, why]) => {
        const v = f.risk[i], a = c?.risk[i];
        const good = v == null || a == null || better === 'info' ? '' : (better === 'low' ? v < a : v > a) ? 'up' : 'dn';
        return `<tr><td><b>${name}</b></td><td class="n ${good}"><b>${num(v)}${v != null ? unit : ''}</b></td><td class="n">${num(a)}${a != null ? unit : ''}</td><td class="why">${why}</td></tr>`;
      }).join('')}
    </tbody></table>
    <p class="meta">Calculated from monthly NAVs, ${esc(X.risk?.from ? M.dmy(X.risk.from) : '')} to ${esc(X.risk?.to ? M.dmy(X.risk.to) : '')}. Safe rate used: ${X.risk?.riskFree ?? '–'}% (overnight funds). Beta is measured against the Nifty 50. Green = better than the category average. Past risk can change.</p>`
    : '<p class="meta">Risk numbers need 3 years of NAV history; this fund doesn’t have that yet.</p>'}`;
  mgrCur = f; fillMgr(f);
});

// ---------- chart modes: NAV / SIP returns / rolling returns ----------
const MODE_RANGES = { sip: ['1Y', '3Y', '5Y', '10Y'], roll: ['1Y', '3Y', '5Y'] };
function setModeButtons() { document.querySelectorAll('#dMode button').forEach(b => b.classList.toggle('on', b.dataset.m === MFX.mode)); }
$('dMode').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const M = window.MF, { cur, curRange } = M.getChart();
  MFX.mode = b.dataset.m; setModeButtons();
  const list = MFX.mode === 'nav' ? [...M.P.filter(p => p !== '1D'), 'Max'] : MODE_RANGES[MFX.mode];
  $('dRanges').innerHTML = list.map(p => `<button data-r="${p}">${p}</button>`).join('');
  M.setRange(list.includes(curRange) ? curRange : MFX.mode === 'nav' ? '1Y' : MFX.mode === 'sip' ? '3Y' : '1Y');
  M.drawChart();
});

function navAt(pts, t) { // first NAV on or after t
  let lo = 0, hi = pts.length - 1; if (t > pts[hi][0]) return null;
  while (lo < hi) { const m = (lo + hi) >> 1; pts[m][0] < t ? lo = m + 1 : hi = m; }
  return pts[lo];
}
function navBefore(pts, t) { // last NAV on or before t
  let lo = 0, hi = pts.length - 1; if (t < pts[0][0]) return null;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; pts[m][0] <= t ? lo = m : hi = m - 1; }
  return pts[lo];
}
const addMonths = (t, n) => { const d = new Date(t); const day = d.getUTCDate(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + n); d.setUTCDate(Math.min(day, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate())); return d.getTime(); };
const YRS = { '1Y': 1, '3Y': 3, '5Y': 5, '10Y': 10 };

function xirr(flows) { // [[t, amount]] — negative = invested
  const t0 = flows[0][0], f = r => flows.reduce((s, [t, a]) => s + a / Math.pow(1 + r, (t - t0) / (365.25 * 864e5)), 0);
  let lo = -0.99, hi = 10;
  if (f(lo) * f(hi) > 0) return null;
  for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; (f(lo) * f(m) <= 0) ? hi = m : lo = m; }
  return (lo + hi) / 2;
}

function sipCalc(pts, years, amount = 10000) {
  const end = pts[pts.length - 1][0], start = addMonths(end, -12 * years);
  if (pts[0][0] > start + 15 * 864e5) return null;
  let units = 0, invested = 0; const buys = [], flows = [];
  for (let t = start; t <= end; t = addMonths(t, 1)) {
    const p = navAt(pts, t); if (!p) break;
    units += amount / p[1]; invested += amount; buys.push([p[0], units, invested]); flows.push([p[0], -amount]);
  }
  const last = pts[pts.length - 1], value = units * last[1];
  flows.push([last[0], value]);
  // Value and amount invested over time (sampled for speed).
  const val = [], inv = []; let k = 0;
  const step = Math.max(1, Math.floor(pts.length / 400));
  for (let i = 0; i < pts.length; i++) {
    const [t, nav] = pts[i]; if (t < buys[0][0]) continue;
    if ((i % step) && i !== pts.length - 1) continue;
    while (k + 1 < buys.length && buys[k + 1][0] <= t) k++;
    val.push([t, buys[k][1] * nav]); inv.push([t, buys[k][2]]);
  }
  return { invested, value, xirr: xirr(flows), val, inv, n: buys.length, amount };
}

function rolling(pts, years) {
  const out = [], end = pts[pts.length - 1][0];
  const step = Math.max(1, Math.floor(pts.length / 500));
  for (let i = pts.length - 1; i >= 0; i -= step) {
    const [t, nav] = pts[i], p = navBefore(pts, addMonths(t, -12 * years));
    if (!p || t - p[0] > 12 * years * 31 * 864e5 + 10 * 864e5) break;
    if (p === pts[0] && pts[0][0] < addMonths(t, -12 * years) - 10 * 864e5) break;
    const r = years > 1 ? Math.pow(nav / p[1], 1 / years) - 1 : nav / p[1] - 1;
    out.push([t, r * 100]);
  }
  return out.reverse();
}

function draw(f, pts, range) {
  const svg = $('dSvg'), tip = $('dTip');
  const msg = t => { svg.innerHTML = `<text x="12" y="40" style="fill:var(--mute)">${esc(t)}</text>`; };
  if (!pts) { msg('Loading full NAV history…'); return; }
  const yrs = YRS[range] || 1;
  if (MFX.mode === 'sip') {
    const s = sipCalc(pts, yrs);
    if (!s) { msg(`This fund doesn’t have ${yrs} year${yrs > 1 ? 's' : ''} of history yet.`); $('dChartNote').textContent = ''; return; }
    const gain = s.value / s.invested - 1;
    MFT.lineChart(svg, tip, [
      { pts: s.inv, color: 'var(--mute)', dash: true, width: 1.5 },
      { pts: s.val, color: gain >= 0 ? 'var(--upbar)' : 'var(--dnbar)', width: 2.2 },
    ], { fmtY: v => rupee(Math.max(0, v)), title: `SIP of ₹10,000 a month for ${yrs} year${yrs > 1 ? 's' : ''}`,
         tipFmt: (t, near) => `${new Date(t).toLocaleDateString('en-IN', { month: 'short', year: 'numeric', timeZone: 'UTC' })}: worth ${rupee(near[1][1])} · invested ${rupee(near[0][1])}` });
    $('dChartNote').innerHTML = `Invested <b>${rupee(s.invested)}</b> in ${s.n} instalments → worth <b class="${cls(gain)}">${rupee(s.value)}</b> today (${pct(gain * 100)}). `
      + `SIP return (XIRR): <b class="${cls(s.xirr)}">${s.xirr == null ? '–' : pct(s.xirr * 100)}</b> a year. Dashed line = amount invested.`;
    return;
  }
  const r = rolling(pts, yrs);
  if (r.length < 5) { msg(`Needs more than ${yrs} year${yrs > 1 ? 's' : ''} of history to show rolling returns.`); $('dChartNote').textContent = ''; return; }
  const v = r.map(p => p[1]).sort((a, b) => a - b), neg = v.filter(x => x < 0).length / v.length;
  const zero = [[r[0][0], 0], [r[r.length - 1][0], 0]];
  MFT.lineChart(svg, tip, [{ pts: zero, color: 'var(--mute)', dash: true, width: 1 }, { pts: r, color: 'var(--ink)', width: 1.8 }],
    { fmtY: v => v.toFixed(0) + '%', title: `${yrs}-year rolling return${yrs > 1 ? ' (a year)' : ''}`,
      tipFmt: (t, near) => `${yrs}Y ending ${new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}: ${pct(near[1][1])}` });
  $('dChartNote').innerHTML = `If you had held for any ${yrs} year${yrs > 1 ? 's' : ''} in this fund’s history: worst <b class="${cls(v[0])}">${pct(v[0])}</b>, `
    + `typical <b class="${cls(v[v.length >> 1])}">${pct(v[v.length >> 1])}</b>, best <b class="${cls(v[v.length - 1])}">${pct(v[v.length - 1])}</b>${yrs > 1 ? ' a year' : ''}. `
    + `You would have lost money in <b>${Math.round(neg * 100)}%</b> of those periods.`;
}

// ---------- compare up to 3 funds ----------
const MAXC = 3;
let cmp = [];
try { cmp = (JSON.parse(localStorage.getItem('mft:cmp')) || []).filter(Number.isFinite).slice(0, MAXC); } catch {}
const saveCmp = () => { try { localStorage.setItem('mft:cmp', JSON.stringify(cmp)); } catch {} renderTray(); updateCmpButton(); };
function updateCmpButton() {
  const f = window.MF?.getChart().cur, b = $('dCmp'); if (!f || !b) return;
  const on = cmp.includes(f.code);
  b.textContent = on ? '✓ In comparison' : cmp.length >= MAXC ? 'Compare (full: remove one first)' : '+ Compare';
  b.disabled = !on && cmp.length >= MAXC; b.classList.toggle('on', on);
}
$('dCmp').addEventListener('click', () => {
  const f = window.MF.getChart().cur; if (!f) return;
  cmp = cmp.includes(f.code) ? cmp.filter(c => c !== f.code) : [...cmp, f.code].slice(0, MAXC);
  saveCmp();
});
function renderTray() {
  const M = window.MF, bar = $('cmpBar'); if (!M) return;
  const fs = cmp.map(c => M.byCode.get(c)).filter(Boolean);
  bar.hidden = !fs.length;
  bar.innerHTML = `<span class="cmplab">Compare</span>${fs.map((f, i) => `<span class="cchip"><i style="background:${COLORS[i]}"></i><span class="cn">${esc(M.shortName(f.name))}</span> <small>${esc(f.plan)}</small><button data-x="${f.code}" aria-label="Remove ${esc(f.name)}">×</button></span>`).join('')}
    <button class="cgo" ${fs.length < 2 ? 'disabled title="Add at least 2 funds"' : ''}>${fs.length < 2 ? 'Add 1 more fund' : 'Compare ' + fs.length + ' funds'}</button>`;
}
$('cmpBar').addEventListener('click', e => {
  const x = e.target.closest('[data-x]'); if (x) { cmp = cmp.filter(c => c !== +x.dataset.x); saveCmp(); return; }
  if (e.target.closest('.cgo') && cmp.length >= 2) openCompare();
});
window.addEventListener('mf:ready', renderTray);

let cRange = '3Y';
function openCompare() {
  const M = window.MF;
  if ($('dlg').open) $('dlg').close();
  $('cRanges').innerHTML = [...M.P.filter(p => p !== '1D' && p !== '1W'), 'Max'].map(p => `<button data-r="${p}">${p}</button>`).join('');
  renderCompare();
  if (!$('cdlg').open) $('cdlg').showModal();
  const fs = cmp.map(c => M.byCode.get(c)).filter(Boolean);
  Promise.allSettled(fs.map(f => M.fetchHistory(f.code))).then(() => { if ($('cdlg').open) renderCompare(); });
}
function renderCompare() {
  if (!MG) loadMgr().then(m => { if (m && $('cdlg').open) renderCompare(); });
  const M = window.MF, fs = cmp.map(c => M.byCode.get(c)).filter(Boolean);
  document.querySelectorAll('#cRanges button').forEach(b => b.classList.toggle('on', b.dataset.r === cRange));
  // Chart: growth of ₹100 from the common start date.
  const hs = fs.map(f => M.histCache.get(f.code));
  const svg = $('cSvg');
  if (hs.some(h => !h)) { svg.innerHTML = `<text x="12" y="40" style="fill:var(--mute)">Loading NAV history…</text>`; $('cNote').textContent = ''; }
  else {
    const end = Math.min(...hs.map(h => h[h.length - 1][0]));
    let start = Math.max(...hs.map(h => h[0][0]));
    const want = cRange === 'Max' ? -Infinity : addMonths(end, -12 * ({ '1M': 1 / 12, '3M': .25, '6M': .5 }[cRange] || YRS[cRange]));
    const clipped = want < start && cRange !== 'Max';
    start = Math.max(start, want);
    const series = hs.map((h, i) => {
      const b = navAt(h, start)[1], pts = h.filter(p => p[0] >= start && p[0] <= end);
      const step = Math.max(1, Math.floor(pts.length / 500));
      return { pts: pts.filter((p, k) => k % step === 0 || k === pts.length - 1).map(p => [p[0], p[1] / b * 100]), color: COLORS[i], width: 2 };
    });
    MFT.lineChart(svg, $('cTip'), series, { fmtY: v => '₹' + v.toFixed(0), title: 'What ₹100 grew to',
      tipFmt: (t, near) => new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) + ': ' + near.map((p, i) => '₹' + p[1].toFixed(1)).join(' · ') });
    $('cNote').textContent = (clipped ? `Shown from ${M.dmy(new Date(start).toISOString().slice(0, 10))}, when the youngest fund started. ` : '')
      + 'All funds start at ₹100 on the same day, so the highest line grew the most.';
  }
  $('cLegend').innerHTML = fs.map((f, i) => `<span><i style="background:${COLORS[i]}"></i><span class="cn">${esc(M.shortName(f.name))}</span> <small>${esc(f.plan)} · ${esc(f.opt)}</small></span>`).join('');
  // Table
  const idx = p => M.P.indexOf(p);
  const rows = [
    ['Category', f => esc(f.sub)],
    ['Plan', f => esc(f.plan + ' · ' + f.opt)],
    ...['1Y', '3Y', '5Y', '10Y'].map(p => [`Return ${p}${M.CAGR.has(p) ? ' (a year)' : ''}`, f => f.ret[idx(p)], 'high', v => `<span class="${cls(v)}">${pct(v)}</span>`]),
    ['Fund size', f => f.aum, 'info', cr],
    ['Expense ratio', f => f.ter, 'low', v => v == null ? '–' : v.toFixed(2) + '%'],
    ['Fund managers', f => MG ? esc((mgrOf(f) || ['–']).join(', ')) : 'Loading…'],
    ['Volatility (3Y)', f => f.risk?.[0] ?? null, 'low', v => v == null ? '–' : v.toFixed(2) + '%'],
    ['Sharpe ratio (3Y)', f => f.risk?.[1] ?? null, 'high', v => num(v)],
    ['Sortino ratio (3Y)', f => f.risk?.[2] ?? null, 'high', v => num(v)],
    ['Beta vs Nifty 50', f => f.risk?.[3] ?? null, 'info', v => num(v)],
    ['NAV', f => f.nav, 'info', v => '₹' + M.inr(v)],
  ];
  $('cTable').innerHTML = `<thead><tr><th></th>${fs.map((f, i) => `<th><i class="dot" style="background:${COLORS[i]}"></i><button class="link" data-code="${f.code}">${esc(M.shortName(f.name))}</button></th>`).join('')}</tr></thead><tbody>`
    + rows.map(([lab, get, better, fmt]) => {
      const vals = fs.map(get);
      const nums = vals.filter(v => typeof v === 'number');
      const best = !better || better === 'info' || nums.length < 2 ? null : better === 'high' ? Math.max(...nums) : Math.min(...nums);
      return `<tr><td>${lab}</td>${vals.map(v => `<td class="${best != null && v === best ? 'best' : ''}">${fmt ? fmt(v) : v}</td>`).join('')}</tr>`;
    }).join('') + '</tbody>';
}
$('cRanges').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; cRange = b.dataset.r; renderCompare(); });
$('cTable').addEventListener('click', e => { const b = e.target.closest('[data-code]'); if (!b) return; $('cdlg').close(); window.MF.openFund(b.dataset.code); });
$('cClose').addEventListener('click', () => $('cdlg').close());
$('cdlg').addEventListener('click', e => { if (e.target === $('cdlg')) $('cdlg').close(); });
new ResizeObserver(() => { if ($('cdlg').open) renderCompare(); }).observe($('cFig'));
}

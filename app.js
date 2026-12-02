{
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
const st = { period: '1Y', mv: 'top' };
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
  funds = D.rows.map(r => ({ code: r[0], name: r[1], amc: r[2], type: r[3], group: r[4], sub: r[5], plan: r[6], opt: r[7], nav: r[8], date: r[9], ret: r[10], base: r[11],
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
  render();
  window.MF = { BASE, D, P, funds, byCode: new Map(funds.map(f => [f.code, f])), openFund, LABEL, CAGR, pct, cls, inr, dmy, esc, shortName, store, median, HISTORY_API, histCache, fetchHistory };
  window.dispatchEvent(new Event('mf:ready'));
  route();
}

// ---------- views (#performance, #stocks, #global, #commodities, #news, #plan, #baskets) ----------
const VIEWS = { performance: 'vPerf', stocks: 'vStk', global: 'vGlob', commodities: 'vGlob', news: 'vNews', plan: 'vPlan', baskets: 'vBask' };
function route() {
  const v = (location.hash || '#performance').slice(1);
  const view = VIEWS[v] ? v : 'performance';
  for (const id of new Set(Object.values(VIEWS))) $(id).hidden = id !== VIEWS[view];
  $('periods').hidden = view !== 'performance';
  document.querySelectorAll('.tabs a').forEach(a => a.classList.toggle('on', a.dataset.v === view));
  window.dispatchEvent(new CustomEvent('mf:view', { detail: view }));
}
window.addEventListener('hashchange', route);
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
  const amc = $('fAmc').value, g = $('fGroup').value, sub = $('fSub').value, plan = $('fPlan').value, opt = $('fOpt').value, type = $('fType').value;
  const base = funds.filter(f => (!amc || f.amc === amc) && (!g || f.group === g) && (!sub || f.sub === sub) && (!plan || f.plan === plan)
    && (!opt || f.opt === opt) && (!type || f.type === type) && q.every(w => f.hay.includes(w)));
  const i = P.indexOf(st.period), s = $('sort').value;
  const r = f => f.ret[i];
  const sorters = {
    desc: (a, b) => (r(b) ?? -Infinity) - (r(a) ?? -Infinity),
    asc: (a, b) => (r(a) ?? Infinity) - (r(b) ?? Infinity),
    name: (a, b) => a.name.localeCompare(b.name),
    nav: (a, b) => b.nav - a.nav,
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
    <td class="name"><b>${esc(f.name)}</b><span>${esc(f.amc.replace(/ Mutual Fund$/, ''))} · ${esc(f.sub)} · ${esc(f.plan)} · ${esc(f.opt)}</span></td>
    <td class="n nav">${inr(f.nav)}</td>
    ${f.ret.map((v, k) => `<td class="n p ${cls(v)} ${k === i ? 'sel' : ''}">${pct(v)}</td>`).join('')}</tr>`).join('')
    : `<tr><td colspan="${P.length + 2}" class="empty">No schemes match. Try clearing a filter.</td></tr>`;
  $('count').textContent = `Showing ${Math.min(shown, view.length).toLocaleString('en-IN')} of ${view.length.toLocaleString('en-IN')} schemes · ranked by ${LABEL[st.period]} return${CAGR.has(st.period) ? ' (CAGR)' : ''}`;
  $('more').hidden = shown >= view.length;
}

// ---------- fund detail ----------
const histCache = new Map();
let cur = null, curPts = null, curRange = '1Y';

function openFund(code) {
  const f = funds.find(x => x.code === +code); if (!f) return;
  cur = f;
  $('dName').textContent = f.name;
  $('dSub').textContent = `${f.amc} · ${f.group} › ${f.sub} · ${f.plan} · ${f.opt} · ${f.type} · AMFI code ${f.code}`;
  $('dNav').textContent = '₹' + inr(f.nav);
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
  $('fType').value = 'Open Ended'; $('sort').value = 'desc'; fillSub(); $('fSub').value = ''; shown = PAGE; render();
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
$('more').addEventListener('click', () => { shown += PAGE * 2; renderTable(P.indexOf(st.period)); });
$('dRanges').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; curRange = b.dataset.r; drawChart(); });
$('dClose').addEventListener('click', () => $('dlg').close());
$('dlg').addEventListener('click', e => { if (e.target === $('dlg')) $('dlg').close(); });

// Run after every script on the page has registered its listeners.
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', load); else setTimeout(load);
}

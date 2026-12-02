// Global markets: world indices and country ETFs (data/global.json), plus Indian funds that invest abroad.
{
const $ = id => document.getElementById(id);
const GLOBAL_URL = 'data/global.json';
let G = null, M = null, loading = null;
const st = { per: '1Y', cur: 'inr', kind: 'index', reg: '' };
const REG_COL = { Americas: '#1f5fbf', Europe: '#7a4cc2', 'Asia-Pacific': '#0a8a7a', Global: '#c99400' };
const DAY = 864e5;

// ---- Indian funds that invest abroad, grouped by where they invest ----
const BUCKETS = [
  ['United States', /nasdaq|s&p ?500|\bus\b|u\.s\.|usa\b|american|nyse|fang|dow jones/i],
  ['China & Hong Kong', /china|hang seng|hong kong/i],
  ['Japan', /japan/i],
  ['Taiwan', /taiwan/i],
  ['South Korea', /korea/i],
  ['Europe', /europe|euro\b|eurozone|german|france/i],
  ['Brazil & Latin America', /brazil|latin/i],
  ['Global & emerging markets', /global|world|international|overseas|emerging|asean|asia/i],
];
const MARKET_BUCKET = c => ({ 'United States': 'United States', China: 'China & Hong Kong', 'Hong Kong': 'China & Hong Kong', Japan: 'Japan', Taiwan: 'Taiwan',
  'South Korea': 'South Korea', 'United Kingdom': 'Europe', Germany: 'Europe', France: 'Europe', Eurozone: 'Europe', Switzerland: 'Europe', Brazil: 'Brazil & Latin America' }[c] || 'Global & emerging markets');
const OVERSEAS_SUBS = new Set(['Overseas FoF', 'ETFs investing overseas']);
const MAYBE_SUBS = new Set(['Domestic FoF', 'Equity Index', 'Other ETF', 'Sectoral / Thematic', 'Equity ETF']);
let byBucket = null;
function buildBuckets() {
  byBucket = new Map(BUCKETS.map(([b]) => [b, []]));
  for (const f of M.funds) {
    if (f.plan !== 'Direct' || f.opt !== 'Growth' || f.type !== 'Open Ended') continue;
    const overseas = OVERSEAS_SUBS.has(f.sub);
    if (!overseas && !MAYBE_SUBS.has(f.sub)) continue;
    if (/magnum global|\bmnc\b|india/i.test(f.name) && !overseas) continue;
    const hit = BUCKETS.find(([, rx]) => rx.test(f.name));
    if (hit && (overseas || hit[0] !== 'Global & emerging markets' || f.sub === 'Domestic FoF')) byBucket.get(hit[0]).push(f);
    else if (overseas) byBucket.get('Global & emerging markets').push(f);
  }
}

// ---- load ----
function load() {
  if (loading) return loading;
  loading = (async () => {
    const urls = [window.MF_REMOTE_GLOBAL_URL, window.MF_GLOBAL_EMBEDDED ? null : GLOBAL_URL].filter(Boolean);
    for (const u of urls) { try { const r = await fetch(u, { cache: 'no-cache' }); if (r.ok) { const j = await r.json(); if (!G || j.generatedAt > G.generatedAt) G = j; break; } } catch {} }
    if (window.MF_GLOBAL_EMBEDDED && (!G || window.MF_GLOBAL_EMBEDDED.generatedAt > G.generatedAt)) G = window.MF_GLOBAL_EMBEDDED;
    if (!G) { $('gMeta').textContent = 'World market data is not available yet. Run build-global.mjs to create data/global.json.'; return; }
    $('gPer').innerHTML = G.periods.map(p => `<button data-p="${p}">${p}<span>${M.CAGR.has(p) ? 'CAGR' : 'abs'}</span></button>`).join('');
    const regs = ['', ...new Set(G.markets.map(m => m.region))];
    $('gReg').innerHTML = regs.map(r => `<button data-r="${r}">${r || 'All regions'}</button>`).join('');
    const d = G.markets.reduce((a, m) => m.date > a ? m.date : a, '');
    $('gMeta').textContent = `${G.markets.filter(m => m.kind === 'index').length} stock market indices and ${G.markets.filter(m => m.kind === 'etf').length} country ETFs · prices to ${M.dmy(d)} · updated ${new Date(G.generatedAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}`;
    $('gSrc').textContent = 'Source: Yahoo Finance closing prices and exchange rates (an unofficial free feed; the latest value can be a live price while that market is open). “In ₹” converts every price to rupees on each date, which is what an Indian investor actually earns. Index returns exclude dividends; ETF returns include them.';
    render();
  })();
  return loading;
}

// ---- render ----
const val = m => (st.cur === 'inr' && m.retInr ? m.retInr : m.ret)[G.periods.indexOf(st.per)];
function render() {
  if (!G) return;
  const { pct, cls, esc, LABEL, CAGR } = M;
  document.querySelectorAll('#gPer button').forEach(b => b.classList.toggle('on', b.dataset.p === st.per));
  document.querySelectorAll('#gCur button').forEach(b => b.classList.toggle('on', b.dataset.c === st.cur));
  document.querySelectorAll('#gKind button').forEach(b => b.classList.toggle('on', b.dataset.k === st.kind));
  document.querySelectorAll('#gReg button').forEach(b => b.classList.toggle('on', b.dataset.r === st.reg));
  const list = G.markets.filter(m => m.kind === st.kind && (!st.reg || m.region === st.reg));
  const ranked = list.filter(m => val(m) != null).sort((a, b) => val(b) - val(a));
  // bars
  $('gBarTitle').textContent = `${LABEL[st.per]} ${CAGR.has(st.per) ? 'annualised ' : ''}return, ${st.cur === 'inr' ? 'in ₹' : 'local currency'}`;
  const vs = ranked.map(val), max = Math.max(0, ...vs), min = Math.min(0, ...vs), span = (max - min) || 1, zero = -min / span * 100;
  $('gBars').innerHTML = ranked.map(m => { const v = val(m), w = Math.abs(v) / span * 100, left = v >= 0 ? zero : zero - w;
    return `<button class="bar" data-sym="${esc(m.sym)}"><span class="lab"><i class="dot" style="background:${REG_COL[m.region]}"></i>${esc(m.kind === 'index' ? m.country : m.sym)}<small>${esc(m.kind === 'index' ? m.name : m.country)}</small></span><span class="v ${cls(v)}">${pct(v)}</span>
      <span class="trk"><i style="left:${left}%;width:${Math.max(w, .4)}%;background:var(${v >= 0 ? '--upbar' : '--dnbar'})"></i></span></button>`; }).join('') || '<p class="empty">No data.</p>';
  // India routes
  const i = M.P.indexOf(st.per);
  $('gIndia').innerHTML = [...byBucket].filter(([, fs]) => fs.length).map(([b, fs]) => {
    const vals = fs.map(f => f.ret[i]).filter(v => v != null).sort((x, y) => x - y), med = M.median(vals);
    return `<details class="bucket"><summary><span class="lab">${esc(b)}<small>${fs.length} Direct Growth funds</small></span><span class="v ${cls(med)}" title="Median ${LABEL[st.per]} return">${med == null ? '–' : 'median ' + pct(med)}</span></summary>
      ${fs.slice().sort((x, y) => (y.ret[i] ?? -1e9) - (x.ret[i] ?? -1e9)).map(f => `<button class="frow" data-code="${f.code}"><span>${esc(f.name)}</span><b class="${cls(f.ret[i])}">${pct(f.ret[i])}</b></button>`).join('')}</details>`;
  }).join('');
  // table
  const P = G.periods, pi = P.indexOf(st.per);
  $('gHead').innerHTML = `<th>${st.kind === 'index' ? 'Market' : 'ETF'}</th><th class="n">Last</th>` + P.map((p, k) => `<th class="n p ${k === pi ? 'sel' : ''}" data-p="${p}">${p}</th>`).join('');
  $('gBody').innerHTML = list.slice().sort((a, b) => (val(b) ?? -1e9) - (val(a) ?? -1e9)).map(m => {
    const r = st.cur === 'inr' && m.retInr ? m.retInr : m.ret;
    return `<tr tabindex="0" data-sym="${esc(m.sym)}"><td class="name"><b>${esc(m.kind === 'index' ? m.name : m.sym + ' · ' + m.name)}</b><span>${esc(m.country)} · ${esc(m.region)} · ${esc(m.cur)}</span></td>
      <td class="n nav0">${m.last.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</td>${r.map((v, k) => `<td class="n p ${cls(v)} ${k === pi ? 'sel' : ''}">${pct(v)}</td>`).join('')}</tr>`;
  }).join('');
}

// ---- market detail ----
let curM = null, gRange = '1Y';
function inrSeries(m) {
  if (m.cur === 'INR') return m.series;
  const fx = G.fx[m.cur]; if (!fx) return null;
  let j = 0, last = null; const out = [];
  for (const [d, v] of m.series) { while (j < fx.length && fx[j][0] <= d) last = fx[j++][1]; if (last) out.push([d, v * last]); }
  return out;
}
function openMarket(sym) {
  const m = G.markets.find(x => x.sym === sym); if (!m) return;
  curM = m;
  const { pct, cls, LABEL, CAGR, esc } = M;
  $('gName').textContent = m.kind === 'index' ? `${m.name} · ${m.country}` : `${m.sym} · ${m.name}`;
  $('gSub').textContent = `${m.kind === 'index' ? 'Stock market index' : 'US-listed ETF giving exposure to ' + m.country} · ${m.region} · priced in ${m.cur} · Yahoo symbol ${m.sym}`;
  $('gLast').textContent = m.last.toLocaleString('en-IN', { maximumFractionDigits: 2 });
  $('gLastNote').textContent = `${m.cur} on ${M.dmy(m.date)}`;
  $('gRanges').innerHTML = ['1M', '6M', '1Y', '3Y', '5Y', '10Y'].map(r => `<button data-r="${r}">${r}</button>`).join('');
  $('gRet').innerHTML = G.periods.map((p, k) => `<tr><td>${LABEL[p]}${CAGR.has(p) ? ' <span class="na">(CAGR)</span>' : ''}</td><td class="n ${cls(m.ret[k])}">${pct(m.ret[k])}</td><td class="n ${cls(m.retInr?.[k])}"><b>${pct(m.retInr?.[k])}</b></td></tr>`).join('');
  const b = MARKET_BUCKET(m.country), fs = byBucket.get(b) || [], i = M.P.indexOf('1Y');
  $('gFundsH').textContent = m.country === 'India' ? '' : `Indian mutual funds investing in ${b === 'Global & emerging markets' ? 'global markets' : b} (${fs.length})`;
  $('gFunds').innerHTML = m.country === 'India' ? '' : fs.length ? fs.slice().sort((x, y) => (y.ret[i] ?? -1e9) - (x.ret[i] ?? -1e9)).map(f => `<button class="frow" data-code="${f.code}"><span>${esc(f.name)}</span><b class="${cls(f.ret[i])}">1Y ${pct(f.ret[i])}</b></button>`).join('')
    : '<p class="meta">No Indian mutual fund focuses on this market yet. Global funds below cover it partly.</p>';
  if (!$('gdlg').open) $('gdlg').showModal();
  drawMarket();
}
function drawMarket() {
  const m = curM; if (!m) return;
  document.querySelectorAll('#gRanges button').forEach(b => b.classList.toggle('on', b.dataset.r === gRange));
  const s = st.cur === 'inr' ? inrSeries(m) || m.series : m.series;
  const end = s[s.length - 1][0], d = new Date(end * DAY); d.setUTCMonth(d.getUTCMonth() - { '1M': 1, '6M': 6, '1Y': 12, '3Y': 36, '5Y': 60, '10Y': 120 }[gRange]);
  const pts = s.filter(p => p[0] * DAY >= d.getTime()).map(([dd, v]) => [dd * DAY, v]);
  if (pts.length < 2) return;
  const chg = pts[pts.length - 1][1] / pts[0][1] - 1, inr = st.cur === 'inr' && m.cur !== 'INR';
  window.MFT.lineChart($('gSvg'), $('gTip'), [{ pts, color: chg >= 0 ? 'var(--upbar)' : 'var(--dnbar)' }], {
    fmtY: v => (inr ? '₹' : '') + (v >= 1000 ? Math.round(v).toLocaleString('en-IN') : v.toFixed(2)),
    title: `${gRange}: ${M.pct(chg * 100)} ${inr ? 'in ₹' : 'in ' + m.cur}${gRange === '1Y' || gRange === '1M' || gRange === '6M' ? '' : ' (total, not annualised)'}`,
    tipFmt: (t, n) => `${new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })} · ${inr ? '₹' : ''}${n[0][1].toLocaleString('en-IN', { maximumFractionDigits: 2 })}` });
}

// ---- events ----
function init() {
  M = window.MF; buildBuckets();
  const pick = (id, key, attr) => $(id).addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; st[key] = b.dataset[attr]; render(); if (key === 'cur' && $('gdlg').open) drawMarket(); });
  pick('gPer', 'per', 'p'); pick('gCur', 'cur', 'c'); pick('gKind', 'kind', 'k'); pick('gReg', 'reg', 'r');
  $('gHead').addEventListener('click', e => { const th = e.target.closest('th.p'); if (th) { st.per = th.dataset.p; render(); } });
  const openFrom = e => { const s = e.target.closest('[data-sym]'); if (s) openMarket(s.dataset.sym); const f = e.target.closest('[data-code]'); if (f) { if ($('gdlg').open) $('gdlg').close(); M.openFund(f.dataset.code); } };
  $('gBars').addEventListener('click', openFrom); $('gBody').addEventListener('click', openFrom); $('gIndia').addEventListener('click', openFrom); $('gFunds').addEventListener('click', openFrom);
  $('gBody').addEventListener('keydown', e => { if (e.key === 'Enter') openFrom(e); });
  $('gRanges').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { gRange = b.dataset.r; drawMarket(); } });
  $('gClose').addEventListener('click', () => $('gdlg').close());
  $('gdlg').addEventListener('click', e => { if (e.target === $('gdlg')) $('gdlg').close(); });
  new ResizeObserver(() => { if ($('gdlg').open) drawMarket(); }).observe($('gFig'));
}
window.addEventListener('mf:ready', init);
window.addEventListener('mf:view', e => { if (e.detail === 'global') load(); });
}

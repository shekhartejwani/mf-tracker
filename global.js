// Global markets and Commodities: world indices, leading stocks by country, country ETFs, commodity futures and
// commodity ETFs (data/global.json), plus the Indian funds that give exposure to each.
{
const $ = id => document.getElementById(id);
let G = null, M = null, loading = null, mode = 'global';
const st = { per: '1Y', cur: 'inr', kind: { global: 'index', commodities: 'commodity' }, grp: { global: '', commodities: '' } };
const KINDS = { global: [['index', 'Indices'], ['stock', 'Stocks by country'], ['etf', 'Country ETFs']], commodities: [['commodity', 'Futures'], ['cetf', 'Commodity ETFs']] };
const PAL = ['#1f5fbf', '#7a4cc2', '#0a8a7a', '#c99400', '#c2410c', '#0e7490', '#9d174d', '#4d7c0f'];
const DAY = 864e5;

// ---- Indian funds giving exposure abroad / to commodities ----
const BUCKETS = [
  ['United States', /nasdaq|s&p ?500|\bus\b|u\.s\.|usa\b|american|nyse|fang|dow jones/i], ['China & Hong Kong', /china|hang seng|hong kong/i],
  ['Japan', /japan/i], ['Taiwan', /taiwan/i], ['South Korea', /korea/i], ['Europe', /europe|euro\b|eurozone|german|france/i],
  ['Brazil & Latin America', /brazil|latin/i], ['Global & emerging markets', /global|world|international|overseas|emerging|asean|asia/i],
];
const CBUCKETS = [['Gold'], ['Silver'], ['Multi-commodity & metals']];
const MARKET_BUCKET = c => ({ 'United States': 'United States', China: 'China & Hong Kong', 'Hong Kong': 'China & Hong Kong', Japan: 'Japan', Taiwan: 'Taiwan', 'South Korea': 'South Korea',
  'United Kingdom': 'Europe', Germany: 'Europe', France: 'Europe', Eurozone: 'Europe', Switzerland: 'Europe', Netherlands: 'Europe', Brazil: 'Brazil & Latin America' }[c] || 'Global & emerging markets');
const OVERSEAS_SUBS = new Set(['Overseas FoF', 'ETFs investing overseas']);
const MAYBE_SUBS = new Set(['Domestic FoF', 'Equity Index', 'Other ETF', 'Sectoral / Thematic', 'Equity ETF']);
let byBucket = null, byCBucket = null;
function buildBuckets() {
  byBucket = new Map(BUCKETS.map(([b]) => [b, []])); byCBucket = new Map(CBUCKETS.map(([b]) => [b, []]));
  for (const f of M.funds) {
    if (f.plan !== 'Direct' || f.opt !== 'Growth' || f.type !== 'Open Ended') continue;
    // Commodity funds: gold, silver (not mining-company equity funds), and funds named after commodities.
    const cb = /mining|miners/i.test(f.name) ? null : /gold/i.test(f.name) ? 'Gold' : /silver/i.test(f.name) ? 'Silver' : /commodit/i.test(f.name) ? 'Multi-commodity & metals' : null;
    if (cb) byCBucket.get(cb).push(f);
    const overseas = OVERSEAS_SUBS.has(f.sub);
    if (!overseas && !MAYBE_SUBS.has(f.sub)) continue;
    if (/magnum global|\bmnc\b|india|gold|silver/i.test(f.name) && !overseas) continue;
    const hit = BUCKETS.find(([, rx]) => rx.test(f.name));
    if (hit && (overseas || hit[0] !== 'Global & emerging markets' || f.sub === 'Domestic FoF')) byBucket.get(hit[0]).push(f);
    else if (overseas) byBucket.get('Global & emerging markets').push(f);
  }
}

// ---- load ----
function load() {
  if (loading) return loading;
  loading = (async () => {
    const url = (M.BASE || '') + 'data/global.json';
    if (!window.MF_GLOBAL_EMBEDDED || M.BASE) { try { const r = await fetch(url, { cache: 'no-cache' }); if (r.ok) G = await r.json(); } catch {} }
    if (window.MF_GLOBAL_EMBEDDED && (!G || window.MF_GLOBAL_EMBEDDED.generatedAt > G.generatedAt)) G = window.MF_GLOBAL_EMBEDDED;
    if (!G) { $('gMeta').textContent = 'World market data is not available yet. Run build-global.mjs to create data/global.json.'; return; }
    $('gPer').innerHTML = G.periods.map(p => `<button data-p="${p}">${p}<span>${M.CAGR.has(p) ? 'CAGR' : 'abs'}</span></button>`).join('');
    render();
  })();
  return loading;
}

const val = m => (st.cur === 'inr' && m.retInr ? m.retInr : m.ret)[G.periods.indexOf(st.per)];
const label = m => m.kind === 'index' ? m.country : m.kind === 'etf' || m.kind === 'cetf' ? m.sym : m.name;

function header() {
  const g = mode === 'global', kind = st.kind[mode];
  $('gTitle').textContent = g ? 'World stock markets' : 'Commodities';
  $('gKind').innerHTML = KINDS[mode].map(([k, l]) => `<button data-k="${k}" class="${k === kind ? 'on' : ''}">${l}</button>`).join('');
  const list = G.markets.filter(m => KINDS[mode].some(([k]) => k === m.kind));
  const d = list.reduce((a, m) => m.date > a ? m.date : a, '');
  const n = k => G.markets.filter(m => m.kind === k).length;
  $('gMeta').textContent = (g ? `${n('index')} indices, ${n('stock')} leading stocks across ${new Set(G.markets.filter(m => m.kind === 'stock').map(m => m.country)).size} countries and ${n('etf')} country ETFs`
    : `${n('commodity')} commodity futures (COMEX, NYMEX, ICE, CBOT) and ${n('cetf')} commodity ETFs`) + ` · prices to ${M.dmy(d)} · updated ${new Date(G.generatedAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}`;
  $('gIndiaTitle').textContent = g ? 'Invest from India' : 'Commodity funds in India';
  $('gIndiaNote').textContent = g
    ? "Two common routes for Indian residents: (1) Indian mutual funds that invest abroad, listed by country below (some have paused new investments because of SEBI's industry-wide overseas limit, so check with the fund house); (2) the RBI's Liberalised Remittance Scheme, which lets you send up to US$250,000 a year abroad, for example to buy US-listed stocks and ETFs through an international broker."
    : 'Indian gold, silver and commodity mutual funds (Direct Growth), from AMFI data. Gold and silver ETFs also trade on BSE and NSE under the Stocks tab. Prices here are international futures in US dollars; Indian prices also include import duty and GST.';
  $('gSrc').textContent = g
    ? 'Source: Yahoo Finance closing prices and exchange rates (an unofficial free feed; the latest value can be a live price while that market is open). “In ₹” converts each price to rupees on each date, which is what an Indian investor earns. Index and stock returns exclude dividends; ETF returns include them. Stock lists are the largest companies in each market.'
    : 'Source: Yahoo Finance front-month futures prices (COMEX/NYMEX for metals and US energy, ICE for Brent and soft commodities, CBOT for grains) and US-listed commodity ETFs. Futures roll from one contract month to the next, so long-period returns are approximate. The LBMA gold and silver benchmark prices are not freely redistributable, so COMEX gold and silver futures are shown instead.';
}

function render() {
  if (!G) return;
  header();
  const { pct, cls, esc, LABEL, CAGR } = M, kind = st.kind[mode];
  document.querySelectorAll('#gPer button').forEach(b => b.classList.toggle('on', b.dataset.p === st.per));
  document.querySelectorAll('#gCur button').forEach(b => b.classList.toggle('on', b.dataset.c === st.cur));
  const all = G.markets.filter(m => m.kind === kind);
  const groupOf = m => kind === 'stock' ? m.country : m.region;
  const groups = [...new Set(all.map(groupOf))];
  if (st.grp[mode] && !groups.includes(st.grp[mode])) st.grp[mode] = '';
  const col = new Map([...new Set(all.map(m => m.region))].map((r, i) => [r, PAL[i % PAL.length]]));
  $('gReg').innerHTML = ['', ...groups].map(r => `<button data-r="${esc(r)}" class="${r === st.grp[mode] ? 'on' : ''}">${esc(r || (kind === 'stock' ? 'All countries' : kind === 'commodity' ? 'All commodities' : 'All'))}</button>`).join('');
  const list = all.filter(m => !st.grp[mode] || groupOf(m) === st.grp[mode]);
  const ranked = list.filter(m => val(m) != null).sort((a, b) => val(b) - val(a));
  $('gBarTitle').textContent = `${LABEL[st.per]} ${CAGR.has(st.per) ? 'annualised ' : ''}return, ${st.cur === 'inr' ? 'in ₹' : 'local currency'}`;
  const top = ranked.length > 24 ? [...ranked.slice(0, 12), ...ranked.slice(-12)] : ranked;
  const vs = top.map(val), max = Math.max(0, ...vs), min = Math.min(0, ...vs), span = (max - min) || 1, zero = -min / span * 100;
  $('gBars').innerHTML = (ranked.length > 24 ? '<p class="meta">Top 12 and bottom 12 shown; the table below has all.</p>' : '') + top.map(m => { const v = val(m), w = Math.abs(v) / span * 100, left = v >= 0 ? zero : zero - w;
    return `<button class="bar" data-sym="${esc(m.sym)}"><span class="lab"><i class="dot" style="background:${col.get(m.region)}"></i>${esc(label(m))}<small>${esc(m.kind === 'index' ? m.name : m.kind === 'commodity' ? m.country : m.kind === 'stock' ? m.country : m.name)}</small></span><span class="v ${cls(v)}">${pct(v)}</span>
      <span class="trk"><i style="left:${left}%;width:${Math.max(w, .4)}%;background:var(${v >= 0 ? '--upbar' : '--dnbar'})"></i></span></button>`; }).join('') || '<p class="empty">No data.</p>';
  // Indian funds panel
  const i = M.P.indexOf(st.per), buckets = mode === 'global' ? byBucket : byCBucket;
  $('gIndia').innerHTML = [...buckets].filter(([, fs]) => fs.length).map(([b, fs]) => {
    const vals = fs.map(f => f.ret[i]).filter(v => v != null).sort((x, y) => x - y), med = M.median(vals);
    return `<details class="bucket"><summary><span class="lab">${esc(b)}<small>${fs.length} Direct Growth funds</small></span><span class="v ${cls(med)}" title="Median ${LABEL[st.per]} return">${med == null ? '–' : 'median ' + pct(med)}</span></summary>
      ${fs.slice().sort((x, y) => (y.ret[i] ?? -1e9) - (x.ret[i] ?? -1e9)).map(f => `<button class="frow" data-code="${f.code}"><span>${esc(f.name)}</span><b class="${cls(f.ret[i])}">${pct(f.ret[i])}</b></button>`).join('')}</details>`;
  }).join('');
  // table
  const P = G.periods, pi = P.indexOf(st.per);
  const first = { index: 'Market', stock: 'Company', etf: 'ETF', commodity: 'Commodity', cetf: 'ETF' }[kind];
  $('gHead').innerHTML = `<th>${first}</th><th class="n">Last</th>` + P.map((p, k) => `<th class="n p ${k === pi ? 'sel' : ''}" data-p="${p}">${p}</th>`).join('');
  $('gBody').innerHTML = list.slice().sort((a, b) => (val(b) ?? -1e9) - (val(a) ?? -1e9)).map(m => {
    const r = st.cur === 'inr' && m.retInr ? m.retInr : m.ret;
    const line = m.kind === 'commodity' ? `${m.country} · ${m.region} · ${m.unit}` : m.kind === 'cetf' ? `${m.sym} · ${m.region}` : `${m.kind === 'etf' ? m.sym + ' · ' : m.kind === 'stock' ? m.sym + ' · ' : ''}${m.country} · ${m.region} · ${m.cur}`;
    return `<tr tabindex="0" data-sym="${esc(m.sym)}"><td class="name"><b>${esc(m.kind === 'etf' || m.kind === 'cetf' ? m.name : m.kind === 'index' ? m.name : m.name)}</b><span>${esc(line)}</span></td>
      <td class="n nav0">${m.last.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</td>${r.map((v, k) => `<td class="n p ${cls(v)} ${k === pi ? 'sel' : ''}">${pct(v)}</td>`).join('')}</tr>`;
  }).join('');
}

// ---- detail dialog ----
let curM = null, gRange = '1Y';
const seriesCache = new Map();
async function series(key) {
  if (!seriesCache.has(key)) seriesCache.set(key, fetch((M.BASE || '') + `data/s/${key}.json`).then(r => r.ok ? r.json() : null).catch(() => null));
  return seriesCache.get(key);
}
function toInr(m, s) {
  if (m.cur === 'INR' || !s) return s;
  const fx = G.fx[m.cur]; if (!fx) return null;
  let j = 0, last = null; const out = [];
  for (const [d, v] of s) { while (j < fx.length && fx[j][0] <= d) last = fx[j++][1]; if (last) out.push([d, v * last]); }
  return out;
}
const NEWSWORDS = m => m.kind === 'index' ? [m.name, m.country] : m.kind === 'stock' ? [m.name.replace(/\s*\(.*\)$/, '')] : m.kind === 'commodity' ? [m.name.replace(/\s*\(.*\)$/, '').replace('Crude oil', 'crude')] : m.kind === 'cetf' ? [m.region] : [m.country];
function openMarket(sym) {
  const m = G.markets.find(x => x.sym === sym); if (!m) return;
  curM = m;
  window.dispatchEvent(new CustomEvent('mf:globalopen', { detail: m }));
  const { pct, cls, LABEL, CAGR, esc } = M;
  $('gName').textContent = m.kind === 'index' ? `${m.name} · ${m.country}` : m.kind === 'commodity' ? `${m.name} futures` : `${m.name}`;
  $('gSub').textContent = m.kind === 'commodity' ? `${m.country} · ${m.region} · priced in ${m.unit} · Yahoo symbol ${m.sym}`
    : m.kind === 'cetf' ? `US-listed ETF tracking ${m.region} · ${m.sym}` : m.kind === 'etf' ? `US-listed ETF giving exposure to ${m.country} · ${m.sym}`
    : `${m.kind === 'stock' ? 'Stock' : 'Stock market index'} · ${m.country} · ${m.region} · priced in ${m.cur} · Yahoo symbol ${m.sym}`;
  $('gLast').textContent = m.last.toLocaleString('en-IN', { maximumFractionDigits: 2 });
  $('gLastNote').textContent = `${m.kind === 'commodity' ? 'USD' : m.cur} on ${M.dmy(m.date)}`;
  $('gRanges').innerHTML = ['1M', '6M', '1Y', '3Y', '5Y', '10Y'].map(r => `<button data-r="${r}">${r}</button>`).join('');
  $('gRet').innerHTML = G.periods.map((p, k) => `<tr><td>${LABEL[p]}${CAGR.has(p) ? ' <span class="na">(CAGR)</span>' : ''}</td><td class="n ${cls(m.ret[k])}">${pct(m.ret[k])}</td><td class="n ${cls(m.retInr?.[k])}"><b>${pct(m.retInr?.[k])}</b></td></tr>`).join('');
  let fs = [], head = '';
  if (m.kind === 'commodity' || m.kind === 'cetf') { const b = /gold/i.test(m.name + m.region) ? 'Gold' : /silver/i.test(m.name + m.region) ? 'Silver' : null; if (b) { fs = byCBucket.get(b); head = `Indian ${b.toLowerCase()} funds (${fs.length})`; } }
  else if (m.country !== 'India') { const b = MARKET_BUCKET(m.country); fs = byBucket.get(b) || []; head = `Indian mutual funds investing in ${b === 'Global & emerging markets' ? 'global markets' : b} (${fs.length})`; }
  const i = M.P.indexOf('1Y');
  $('gFundsH').textContent = head;
  $('gFunds').innerHTML = fs.slice().sort((x, y) => (y.ret[i] ?? -1e9) - (x.ret[i] ?? -1e9)).map(f => `<button class="frow" data-code="${f.code}"><span>${esc(f.name)}</span><b class="${cls(f.ret[i])}">1Y ${pct(f.ret[i])}</b></button>`).join('');
  window.MFN?.fill($('gNews'), NEWSWORDS(m), $('gNewsH'), { tag: m.country === 'India' ? 'Markets' : m.kind === 'commodity' || m.kind === 'cetf' ? 'Commodities' : 'Global' });
  if (!$('gdlg').open) $('gdlg').showModal();
  drawMarket();
}
async function drawMarket() {
  const m = curM; if (!m) return;
  document.querySelectorAll('#gRanges button').forEach(b => b.classList.toggle('on', b.dataset.r === gRange));
  const raw = await series(m.series); if (m !== curM) return;
  if (!raw) { $('gSvg').innerHTML = ''; return; }
  const inr = st.cur === 'inr' && m.cur !== 'INR';
  const s = inr ? toInr(m, raw) || raw : raw;
  const end = s[s.length - 1][0], d = new Date(end * DAY); d.setUTCMonth(d.getUTCMonth() - { '1M': 1, '6M': 6, '1Y': 12, '3Y': 36, '5Y': 60, '10Y': 120 }[gRange]);
  const pts = s.filter(p => p[0] * DAY >= d.getTime()).map(([dd, v]) => [dd * DAY, v]);
  if (pts.length < 2) return;
  const chg = pts[pts.length - 1][1] / pts[0][1] - 1;
  window.MFT.lineChart($('gSvg'), $('gTip'), [{ pts, color: chg >= 0 ? 'var(--upbar)' : 'var(--dnbar)' }], {
    fmtY: v => (inr ? '₹' : '') + (v >= 1000 ? Math.round(v).toLocaleString('en-IN') : v.toFixed(2)),
    title: `${gRange}: ${M.pct(chg * 100)} ${inr ? 'in ₹' : 'in ' + m.cur}${['1M', '6M', '1Y'].includes(gRange) ? '' : ' (total, not annualised)'}`,
    tipFmt: (t, n) => `${new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })} · ${inr ? '₹' : ''}${n[0][1].toLocaleString('en-IN', { maximumFractionDigits: 2 })}` });
}

// ---- events ----
function init() {
  M = window.MF; buildBuckets();
  $('gPer').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { st.per = b.dataset.p; render(); } });
  $('gCur').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { st.cur = b.dataset.c; render(); if ($('gdlg').open) drawMarket(); } });
  $('gKind').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { st.kind[mode] = b.dataset.k; st.grp[mode] = b.dataset.k === 'stock' ? 'United States' : ''; render(); } }); // stocks open on one country
  $('gReg').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { st.grp[mode] = b.dataset.r; render(); } });
  $('gHead').addEventListener('click', e => { const th = e.target.closest('th.p'); if (th) { st.per = th.dataset.p; render(); } });
  const openFrom = e => { const s = e.target.closest('[data-sym]'); if (s) openMarket(s.dataset.sym); const f = e.target.closest('[data-code]'); if (f) { if ($('gdlg').open) $('gdlg').close(); M.openFund(f.dataset.code); } };
  for (const id of ['gBars', 'gBody', 'gIndia', 'gFunds']) $(id).addEventListener('click', openFrom);
  $('gBody').addEventListener('keydown', e => { if (e.key === 'Enter') openFrom(e); });
  $('gRanges').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { gRange = b.dataset.r; drawMarket(); } });
  $('gClose').addEventListener('click', () => $('gdlg').close());
  $('gdlg').addEventListener('click', e => { if (e.target === $('gdlg')) $('gdlg').close(); });
  new ResizeObserver(() => { if ($('gdlg').open) drawMarket(); }).observe($('gFig'));
}
window.addEventListener('mf:ready', init);
window.addEventListener('mf:view', e => { if (e.detail === 'global' || e.detail === 'commodities') { mode = e.detail; load().then(render); } });
window.MFG = { load: () => load().then(() => G), open: s => load().then(() => openMarket(s)) };
}

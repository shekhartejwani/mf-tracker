// Indian stocks: every BSE-listed equity (data/stocks.json), with returns, sector view and per-stock charts.
{
const $ = id => document.getElementById(id);
let M = null, S = null, rows = [], loading = null, view = [], shown = 50, curS = null, sRange = '1Y';
const st = { per: '1Y', mv: 'top' };
const DAY = 864e5;

function load() {
  if (loading) return loading;
  loading = (async () => {
    if (!window.MF) await new Promise(r => window.addEventListener('mf:ready', r, { once: true })); // asked for before the fund data is ready (the home page draws early)
    M = M || window.MF;
    const base = window.MF?.BASE ?? window.MF_BASE ?? '';
    if (!window.MF_STOCKS_EMBEDDED || base) { try { const r = await fetch(base + 'data/stocks.json', { cache: 'no-cache' }); if (r.ok) S = await r.json(); } catch {} }
    if (window.MF_STOCKS_EMBEDDED && (!S || window.MF_STOCKS_EMBEDDED.generatedAt > S.generatedAt)) S = window.MF_STOCKS_EMBEDDED;
    if (!S) { loading = null; $('sMeta').textContent = 'Stock data is not available yet. Run build-stocks.mjs to create data/stocks.json.'; return; }
    rows = S.rows.map(r => ({ code: r[0], tk: r[1], name: r[2], grp: r[3], sec: r[4], close: r[5], vol: r[6], turn: r[7], ret: r[8], series: r[9], isin: r[10], hi: r[11] ?? null, lo: r[12] ?? null, prev: r[13] ?? null,
      hay: (r[1] + ' ' + r[2] + ' ' + r[0]).toLowerCase() }));
    const secs = [...new Set(rows.map(r => r.sec))].sort((a, b) => a === 'Other' ? 1 : b === 'Other' ? -1 : a.localeCompare(b));
    $('sSec').innerHTML = '<option value="">All sectors</option>' + secs.map(s => `<option>${M.esc(s)}</option>`).join('');
    const gl = { A: 'Group A (large, most traded)', AB: 'Groups A + B', MAIN: 'All main-board (A, B, T, X, XT, Z)', SME: 'SME platform', '': 'All groups' };
    $('sGrp').innerHTML = Object.entries(gl).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
    $('sGrp').value = 'A';
    $('sPer').innerHTML = S.periods.map(p => `<button data-p="${p}">${p}<span>${M.CAGR.has(p) ? 'CAGR' : 'abs'}</span></button>`).join('');
    $('sMeta').textContent = `${rows.length.toLocaleString('en-IN')} listed stocks · BSE close on ${M.dmy(S.asOf)} · updated ${new Date(S.generatedAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}`;
    render();
  })();
  return loading;
}

const GRP = { A: g => g === 'A', AB: g => g === 'A' || g === 'B', MAIN: g => g !== 'M' && g !== 'MT', SME: g => g === 'M' || g === 'MT', '': () => true };
function apply() {
  const q = $('sQ').value.trim().toLowerCase().split(/\s+/).filter(Boolean), sec = $('sSec').value, grp = GRP[$('sGrp').value] || GRP[''];
  const base = rows.filter(r => grp(r.grp) && (!sec || r.sec === sec) && q.every(w => r.hay.includes(w)));
  const i = S.periods.indexOf(st.per), s = $('sSort').value, v = r => r.ret[i];
  const sorters = { desc: (a, b) => (v(b) ?? -Infinity) - (v(a) ?? -Infinity), asc: (a, b) => (v(a) ?? Infinity) - (v(b) ?? Infinity), turn: (a, b) => b.turn - a.turn, name: (a, b) => a.name.localeCompare(b.name) };
  return { base, sorted: base.slice().sort(sorters[s]) };
}
const crore = v => v >= 1e7 ? '₹' + (v / 1e7).toLocaleString('en-IN', { maximumFractionDigits: 1 }) + ' Cr' : '₹' + (v / 1e5).toLocaleString('en-IN', { maximumFractionDigits: 1 }) + ' L';

function bars(items, label, attr) {
  const vs = items.map(x => x.v), max = Math.max(0, ...vs), min = Math.min(0, ...vs), span = (max - min) || 1, zero = -min / span * 100;
  return items.map(x => { const w = Math.abs(x.v) / span * 100, left = x.v >= 0 ? zero : zero - w;
    return `<button class="bar" ${attr(x)}><span class="lab">${label(x)}</span><span class="v ${M.cls(x.v)}">${M.pct(x.v)}</span>
      <span class="trk"><i style="left:${left}%;width:${Math.max(w, .4)}%;background:var(${x.v >= 0 ? '--upbar' : '--dnbar'})"></i></span></button>`; }).join('');
}

function render() {
  if (!S) return;
  const { pct, cls, esc, LABEL, CAGR, median } = M;
  document.querySelectorAll('#sPer button').forEach(b => b.classList.toggle('on', b.dataset.p === st.per));
  document.querySelectorAll('#sMv button').forEach(b => b.classList.toggle('on', b.dataset.mv === st.mv));
  const { base, sorted } = apply(); view = sorted;
  const i = S.periods.indexOf(st.per), vals = base.map(r => r.ret[i]).filter(v => v != null).sort((a, b) => a - b);
  const up = vals.filter(v => v > 0).length, med = median(vals);
  const best = base.reduce((b, r) => r.ret[i] != null && (!b || r.ret[i] > b.ret[i]) ? r : b, null);
  $('sStats').innerHTML = `<div class="stat"><b>${base.length.toLocaleString('en-IN')}</b><span>stocks match · ${vals.length.toLocaleString('en-IN')} with ${LABEL[st.per]} history</span></div>
    <div class="stat"><b class="${cls(med)}">${pct(med)}</b><span>median ${LABEL[st.per]} ${CAGR.has(st.per) ? 'annualised' : 'return'}</span></div>
    <div class="stat"><b>${vals.length ? Math.round(up / vals.length * 100) + '%' : '–'}</b><span>of stocks are up over ${LABEL[st.per]}</span></div>
    <div class="stat">${best ? `<b class="up">${pct(best.ret[i])}</b><span>best: </span><span class="sm" style="display:block;color:var(--ink)">${esc(best.name)}</span>` : '<b>–</b><span>best stock</span>'}</div>`;
  const mv = base.filter(r => r.ret[i] != null).sort((a, b) => st.mv === 'top' ? b.ret[i] - a.ret[i] : a.ret[i] - b.ret[i]).slice(0, 10);
  $('sMovTitle').textContent = `${st.mv === 'top' ? 'Top gainers' : 'Top losers'} · ${LABEL[st.per]}`;
  $('sMovers').innerHTML = mv.length ? bars(mv.map(r => ({ r, v: r.ret[i] })), x => `${esc(x.r.name)}<small>${esc(x.r.tk)} · ${esc(x.r.sec)}</small>`, x => `data-code="${x.r.code}"`) : '<p class="empty">No stocks match.</p>';
  const bySec = new Map();
  for (const r of base) if (r.ret[i] != null) (bySec.get(r.sec) || bySec.set(r.sec, []).get(r.sec)).push(r.ret[i]);
  const secItems = [...bySec].filter(([, a]) => a.length >= 3).map(([k, a]) => ({ k, n: a.length, v: median(a.sort((x, y) => x - y)) })).sort((a, b) => b.v - a.v);
  $('sSecTitle').textContent = `Median ${LABEL[st.per]} return by sector`;
  $('sSectors').innerHTML = secItems.length ? bars(secItems, x => `${esc(x.k)}<small>${x.n} stocks</small>`, x => `data-sec="${esc(x.k)}"`) : '<p class="empty">Not enough stocks to compare.</p>';
  $('sHead').innerHTML = `<th>Company</th><th class="n">Price (₹)</th><th class="n">Traded today</th>` + S.periods.map((p, k) => `<th class="n p ${k === i ? 'sel' : ''}" data-p="${p}">${p}</th>`).join('');
  $('sBody').innerHTML = view.slice(0, shown).map(r => `<tr tabindex="0" data-code="${r.code}"><td class="name"><b>${esc(r.name)}</b><span>${esc(r.tk)} · BSE ${r.code} · ${esc(r.sec)} · group ${esc(r.grp)}</span></td>
    <td class="n nav0">${r.close.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</td><td class="n tv">${crore(r.turn)}</td>
    ${r.ret.map((v, k) => `<td class="n p ${cls(v)} ${k === i ? 'sel' : ''}">${pct(v)}</td>`).join('')}</tr>`).join('')
    || `<tr><td colspan="${S.periods.length + 3}" class="empty">No stocks match. Try another group or sector.</td></tr>`;
  $('sCount').textContent = `Showing ${Math.min(shown, view.length).toLocaleString('en-IN')} of ${view.length.toLocaleString('en-IN')} stocks`;
  $('sMore').hidden = shown >= view.length;
}

// ---- detail ----
const cache = new Map();
const getSeries = key => { if (!cache.has(key)) cache.set(key, fetch((M.BASE || '') + `data/s/${key}.json`).then(r => r.ok ? r.json() : null).catch(() => null)); return cache.get(key); };
function words(r) {
  const named = S.names?.[r.tk];
  if (named?.length) return named;
  const n = r.name.replace(/\b(ltd|limited|india|industries|corporation|company|co|the|and|&)\b\.?/gi, ' ').replace(/\s+/g, ' ').trim().split(' ');
  return [n.slice(0, 2).join(' ')].filter(w => w.length >= 5);
}
function openStock(code) {
  const r = rows.find(x => x.code === +code); if (!r) return;
  curS = r;
  window.dispatchEvent(new CustomEvent('mf:stockopen', { detail: r }));
  const { pct, cls, LABEL, CAGR } = M;
  $('sName').textContent = r.name;
  $('sSub').textContent = `${r.tk} · BSE code ${r.code} · ISIN ${r.isin} · ${r.sec} · BSE group ${r.grp}`;
  $('sLast').textContent = '₹' + r.close.toLocaleString('en-IN', { maximumFractionDigits: 2 });
  $('sLastNote').textContent = `BSE close on ${M.dmy(S.asOf)} · ${r.vol.toLocaleString('en-IN')} shares (${crore(r.turn)}) traded`;
  $('sRanges').innerHTML = ['1M', '6M', '1Y', '3Y', '5Y', '10Y'].map(x => `<button data-r="${x}">${x}</button>`).join('');
  $('sRet').innerHTML = S.periods.map((p, k) => `<tr><td>${LABEL[p]}${CAGR.has(p) ? ' <span class="na">(CAGR)</span>' : ''}</td><td class="n ${cls(r.ret[k])}"><b>${pct(r.ret[k])}</b></td></tr>`).join('');
  window.MFN?.fill($('sNews'), words(r), null, { sec: r.sec });
  if (!$('sdlg').open) $('sdlg').showModal();
  draw();
}
async function draw() {
  const r = curS; if (!r) return;
  document.querySelectorAll('#sRanges button').forEach(b => b.classList.toggle('on', b.dataset.r === sRange));
  if (!r.series) { $('sSvg').innerHTML = ''; $('sChartNote').textContent = 'No price history available for this stock.'; return; }
  const s = await getSeries(r.series); if (r !== curS) return;
  if (!s) { $('sSvg').innerHTML = ''; $('sChartNote').textContent = 'Chart unavailable right now.'; return; }
  const end = s[s.length - 1][0], d = new Date(end * DAY); d.setUTCMonth(d.getUTCMonth() - { '1M': 1, '6M': 6, '1Y': 12, '3Y': 36, '5Y': 60, '10Y': 120 }[sRange]);
  const pts = s.filter(p => p[0] * DAY >= d.getTime()).map(([dd, v]) => [dd * DAY, v]);
  if (pts.length < 2) { $('sSvg').innerHTML = ''; $('sChartNote').textContent = 'Not enough history for this range.'; return; }
  const chg = pts[pts.length - 1][1] / pts[0][1] - 1;
  $('sChartNote').textContent = 'Split- and bonus-adjusted prices; daily for the last year, weekly before that.';
  window.MFT.lineChart($('sSvg'), $('sTip'), [{ pts, color: chg >= 0 ? 'var(--upbar)' : 'var(--dnbar)' }], {
    fmtY: v => '₹' + (v >= 1000 ? Math.round(v).toLocaleString('en-IN') : v.toFixed(2)),
    title: `${sRange}: ${M.pct(chg * 100)}${['1M', '6M', '1Y'].includes(sRange) ? '' : ' (total, not annualised)'}`,
    tipFmt: (t, n) => `${new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })} · ₹${n[0][1].toLocaleString('en-IN', { maximumFractionDigits: 2 })}` });
}

function init() {
  M = window.MF;
  $('sPer').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { st.per = b.dataset.p; shown = 50; render(); } });
  $('sMv').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { st.mv = b.dataset.mv; render(); } });
  let qt; $('sQ').addEventListener('input', () => { clearTimeout(qt); qt = setTimeout(() => { shown = 50; render(); }, 150); });
  for (const id of ['sSec', 'sGrp', 'sSort']) $(id).addEventListener('change', () => { shown = 50; render(); });
  $('sReset').addEventListener('click', () => { $('sQ').value = ''; $('sSec').value = ''; $('sGrp').value = 'A'; $('sSort').value = 'desc'; shown = 50; render(); });
  $('sHead').addEventListener('click', e => { const th = e.target.closest('th.p'); if (th) { st.per = th.dataset.p; render(); } });
  const open = e => { const c = e.target.closest('[data-code]'); if (c) openStock(c.dataset.code); const s = e.target.closest('[data-sec]'); if (s) { $('sSec').value = s.dataset.sec; shown = 50; render(); } };
  $('sMovers').addEventListener('click', open); $('sSectors').addEventListener('click', open); $('sBody').addEventListener('click', open);
  $('sBody').addEventListener('keydown', e => { if (e.key === 'Enter') open(e); });
  $('sMore').addEventListener('click', () => { shown += 100; render(); });
  $('sRanges').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { sRange = b.dataset.r; draw(); } });
  $('sClose').addEventListener('click', () => $('sdlg').close());
  $('sdlg').addEventListener('click', e => { if (e.target === $('sdlg')) $('sdlg').close(); });
  new ResizeObserver(() => { if ($('sdlg').open) draw(); }).observe($('sFig'));
}
window.addEventListener('mf:ready', init);
window.addEventListener('mf:view', e => { if (e.detail === 'stocks') load(); });
window.MFS = { load: () => load().then(() => S), open: c => load().then(() => openStock(c)), rows: () => rows };
}

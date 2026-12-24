// Markets home page, live ticker, site-wide search, watchlist, portfolio tracker and app install.
// Index and commodity prices come from the news job's price snapshot (refreshed every few minutes on the live-data branch);
// rupee exchange rates refresh in the browser every 30 seconds from Coinbase's public exchange-rate feed.
{
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pct = v => v == null || !Number.isFinite(v) ? '–' : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(2) + '%';
const cls = v => v == null ? '' : v > 0 ? 'up' : v < 0 ? 'dn' : '';
const arrow = v => v > 0 ? '▲' : v < 0 ? '▼' : '';
const inr0 = v => '₹' + Math.round(v).toLocaleString('en-IN');
const rupee = v => { const a = Math.abs(v), s = v < 0 ? '−' : ''; return a >= 1e7 ? s + '₹' + (a / 1e7).toFixed(2) + ' Cr' : a >= 1e5 ? s + '₹' + (a / 1e5).toFixed(2) + ' L' : s + '₹' + Math.round(a).toLocaleString('en-IN'); };
const store = { get(k, d) { try { const v = JSON.parse(localStorage.getItem('mft:' + k)); return v ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('mft:' + k, JSON.stringify(v)); } catch {} window.dispatchEvent(new Event('mft:saved')); } };
let M = null, N = null;

// ---------------- prices: snapshot + live rupee rates ----------------
const FX = { 'INR=X': 'USD', 'EURINR=X': 'EUR', 'GBPINR=X': 'GBP', 'JPYINR=X': 'JPY', 'AEDINR=X': 'AED', 'SGDINR=X': 'SGD', 'AUDINR=X': 'AUD', 'CNYINR=X': 'CNY' };
const FXNAME = { USD: 'US dollar', EUR: 'Euro', GBP: 'British pound', JPY: 'Japanese yen', AED: 'UAE dirham', SGD: 'Singapore dollar', AUD: 'Australian dollar', CNY: 'Chinese yuan' };
const live = { fx: null, fxAt: 0 }; // fx: { USD: rupees per 1 USD, … }
const lastShown = new Map();       // symbol -> last price shown, to flash changes
const Q = () => (N?.quotes || []).map(q => {
  const c = FX[q.sym], r = c && live.fx?.[c];
  // Use the live rate only when it agrees with the snapshot (guards against a bad feed).
  if (r && Math.abs(r / q.price - 1) < 0.03) return { ...q, price: r, chg: q.prev ? (r / q.prev - 1) * 100 : q.chg, live: true };
  return q;
});
const bySym = () => new Map(Q().map(q => [q.sym, q]));
const fmtP = q => q.group === 'Bond' ? q.price.toFixed(2) + '%' : q.price.toLocaleString('en-IN', { maximumFractionDigits: q.price < 10 ? 4 : q.price < 1000 ? 2 : 0, minimumFractionDigits: q.price < 1000 ? 2 : 0 });
const chgTxt = q => q.group === 'Bond' && q.prev ? `${arrow(q.price - q.prev)}${Math.abs((q.price - q.prev) * 100).toFixed(0)} bps` : q.chg == null ? '' : `${arrow(q.chg)}${Math.abs(q.chg).toFixed(2)}%`;
const qcls = q => q.group === 'Bond' && q.prev ? cls(q.price - q.prev) : cls(q.chg);
function flash(q) { const p = lastShown.get(q.sym); lastShown.set(q.sym, q.price); return p == null || p === q.price ? '' : q.price > p ? ' fl-up' : ' fl-dn'; }

async function pullFx() {
  if (document.visibilityState !== 'visible') return;
  try {
    const r = await fetch('https://api.coinbase.com/v2/exchange-rates?currency=INR', { cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const rates = (await r.json()).data?.rates || {};
    const fx = {}; for (const c of Object.values(FX)) if (+rates[c] > 0) fx[c] = 1 / +rates[c];
    if (Object.keys(fx).length) { live.fx = fx; live.fxAt = Date.now(); paintPrices(); }
  } catch { /* keep the snapshot rates */ }
}

const TICK = ['^NSEI', '^BSESN', '^NSEBANK', 'NIFTY_MIDCAP_100.NS', '^INDIAVIX', 'INR=X', 'EURINR=X', 'GBPINR=X', 'AEDINR=X', 'GC=F', 'SI=F', 'BZ=F', '^TNX', '^GSPC', '^IXIC', '^DJI', '^N225', '^HSI', '^FTSE', '^GDAXI', '^CNXIT', 'NIFTY_FIN_SERVICE.NS'];
function renderTicker() {
  const map = bySym(), qs = TICK.map(s => map.get(s)).filter(Boolean);
  const wrap = $('tickwrap'); if (!qs.length) { wrap.hidden = true; return; }
  wrap.hidden = false;
  const item = q => `<span class="tq${flash(q)}" data-sym="${esc(q.sym)}"><b>${esc(q.name)}</b> ${fmtP(q)} <span class="${qcls(q)}">${chgTxt(q)}</span></span>`;
  const one = qs.map(item).join('');
  lastShown.clear(); qs.forEach(q => lastShown.set(q.sym, q.price));
  const el = $('ticker');
  el.innerHTML = `<div class="tkseg">${one}</div><div class="tkseg" aria-hidden="true">${one}</div>`;
  el.style.setProperty('--dur', Math.max(40, qs.length * 4) + 's');
  const t = Math.max(...(N.quotes || []).map(q => q.t || 0)) * 1000;
  $('liveDot').title = `Indices: as of ${new Date(t || Date.parse(N.generatedAt)).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}, refreshed about every 5 minutes (exchange data can be delayed). Rupee rates: every 30 seconds.`;
}
// Update numbers in place between full ticker renders, so the scroll doesn't jump.
function paintPrices() {
  const map = bySym();
  document.querySelectorAll('#ticker .tq[data-sym]').forEach(el => {
    const q = map.get(el.dataset.sym); if (!q) return;
    const prev = +el.dataset.p || null; el.dataset.p = q.price;
    el.innerHTML = `<b>${esc(q.name)}</b> ${fmtP(q)} <span class="${qcls(q)}">${chgTxt(q)}</span>`;
    if (prev && prev !== q.price) { el.classList.remove('fl-up', 'fl-dn'); void el.offsetWidth; el.classList.add(q.price > prev ? 'fl-up' : 'fl-dn'); }
  });
  if (!$('vHome').hidden) { renderCards(); renderFx(); }
}

// ---------------- Markets home ----------------
const spark = (pts, up, w = 120, h = 36) => {
  if (!pts || pts.length < 2) return '';
  const lo = Math.min(...pts), hi = Math.max(...pts), span = hi - lo || 1;
  const d = pts.map((v, i) => `${(i / (pts.length - 1) * w).toFixed(1)},${(h - 2 - (v - lo) / span * (h - 4)).toFixed(1)}`).join(' ');
  return `<svg class="spk" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${d}" fill="none" stroke="var(${up ? '--upbar' : '--dnbar'})" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`;
};
// The exchange's own live page for each Indian index card, so visitors can check the official number.
const EXLINK = { '^NSEI': ['NSE', 'https://www.nseindia.com/market-data/live-market-indices'], '^NSEBANK': ['NSE', 'https://www.nseindia.com/market-data/live-market-indices'],
  'NIFTY_MIDCAP_100.NS': ['NSE', 'https://www.nseindia.com/market-data/live-market-indices'], '^INDIAVIX': ['NSE', 'https://www.nseindia.com/market-data/live-market-indices'],
  '^BSESN': ['BSE', 'https://www.bseindia.com/sensex/code/16'] };
const CARDS = ['^NSEI', '^BSESN', '^NSEBANK', 'NIFTY_MIDCAP_100.NS', '^INDIAVIX', 'INR=X', 'GC=F', '^GSPC'];
function marketStatus() {
  const now = new Date(Date.now() + 5.5 * 3600e3), d = now.getUTCDay(), m = now.getUTCHours() * 60 + now.getUTCMinutes();
  const open = d > 0 && d < 6 && m >= 555 && m < 930;
  $('mStatus').className = 'mstat ' + (open ? 'open' : 'closed');
  $('mStatus').textContent = open ? 'NSE open · 9:15 am–3:30 pm' : 'NSE closed · opens 9:15 am on weekdays';
}
function renderCards() {
  const map = bySym();
  $('hIdx').innerHTML = CARDS.map(s => map.get(s)).filter(Boolean).map(q => { const x = EXLINK[q.sym]; return `<div class="icw">
    <button class="icard" data-sym="${esc(q.sym)}"><span class="in">${esc(q.name)}${q.live ? ' <i class="ld" title="Live"></i>' : ''}</span>
      <b>${q.sym === 'GC=F' ? '$' : FX[q.sym] ? '₹' : ''}${fmtP(q)}</b><span class="ic ${qcls(q)}">${chgTxt(q)}</span>${spark(q.pts && q.live ? [...q.pts, q.price] : q.pts, (q.chg ?? 0) >= 0)}</button>${x ? `
    <a class="xlive" href="${x[1]}" target="_blank" rel="noopener" title="See the live ${esc(q.name)} on the ${x[0]} website"><span class="xl-full">See live on </span>${x[0]} ↗</a>` : ''}</div>`; }).join('');
  const t = Math.max(...(N.quotes || []).map(q => q.t || 0)) * 1000;
  $('hMeta').textContent = `Prices as of ${new Date(t || Date.parse(N.generatedAt)).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })} · refreshed automatically · exchange data may be delayed`;
}
function renderFx() {
  const map = bySym();
  const rows = Object.keys(FX).map(s => map.get(s)).filter(Boolean);
  $('hFx').innerHTML = rows.map(q => { const c = FX[q.sym]; return `<a class="qrow" href="https://www.xe.com/currencyconverter/convert/?Amount=1&From=${c}&To=INR" target="_blank" rel="noopener" title="Open ${c} to INR on XE">
    <span class="qn"><b>${c}/INR</b><small>${FXNAME[c]}</small></span><span class="qv">₹${q.price.toFixed(c === 'JPY' ? 4 : 2)}</span><span class="qc ${qcls(q)}">${chgTxt(q)}</span></a>`; }).join('');
  $('fxLive').hidden = !live.fx;
  $('fxNote').textContent = live.fx ? `Live mid-market rates, updated ${new Date(live.fxAt).toLocaleTimeString('en-IN')} (Coinbase exchange-rate feed). Change is against the previous close. Banks and card networks add their own margin.` : 'Rates from the latest price snapshot.';
}
function renderOther() {
  const map = bySym();
  const groups = [['Commodities', ['GC=F', 'SI=F', 'BZ=F', 'CL=F', 'NG=F', 'HG=F']], ['US bond yields', ['^FVX', '^TNX', '^TYX']], ['World markets', ['^GSPC', '^IXIC', '^DJI', '^FTSE', '^GDAXI', '^N225', '^HSI']]];
  $('hOther').innerHTML = groups.map(([g, syms]) => `<div class="qg">${g}</div>` + syms.map(s => map.get(s)).filter(Boolean).map(q =>
    `<button class="qrow" data-sym="${esc(q.sym)}"><span class="qn"><b>${esc(q.name)}</b>${q.group === 'Commodity' ? '<small>US$ futures</small>' : ''}</span><span class="qv">${fmtP(q)}</span><span class="qc ${qcls(q)}">${chgTxt(q)}</span></button>`).join('')).join('');
}
const SECMAP = { 'Nifty IT': 'IT', 'Nifty Financial': 'Financial Services', 'Nifty Auto': 'Automobile', 'Nifty Pharma': 'Pharma & Healthcare', 'Nifty FMCG': 'FMCG', 'Nifty Metal': 'Metals & Mining',
  'Nifty Realty': 'Realty', 'Nifty Energy': 'Oil & Gas', 'Nifty PSU Bank': 'Banking', 'Nifty Infra': 'Capital Goods', 'Nifty Healthcare': 'Pharma & Healthcare', 'Nifty Consumption': 'FMCG', 'Nifty Bank': 'Banking' };
function renderSectors() {
  const qs = Q().filter(q => q.group === 'Sector' || q.sym === '^NSEBANK').sort((a, b) => (b.chg ?? -99) - (a.chg ?? -99));
  const max = Math.max(1, ...qs.map(q => Math.abs(q.chg || 0)));
  $('hSec').innerHTML = qs.map(q => { const a = Math.min(1, Math.abs(q.chg || 0) / max) * .85 + .1;
    return `<button class="tile ${cls(q.chg)}" style="--a:${a.toFixed(2)}" data-sec="${esc(SECMAP[q.name] || '')}" title="${esc(q.name)}: see these stocks"><span>${esc(q.name.replace('Nifty ', ''))}</span><b>${pct(q.chg)}</b></button>`; }).join('');
}
let mvK = 'gain';
async function renderMovers() {
  const S = await window.MFS?.load().catch(() => null); if (!S) { $('mvList').innerHTML = '<p class="meta">Stock data not available.</p>'; return; }
  const rows = window.MFS.rows().filter(r => r.grp === 'A' && r.ret[0] != null);
  $('mvMeta').textContent = `BSE group A · close ${M.dmy(S.asOf)}`;
  let list;
  if (mvK === 'gain') list = rows.slice().sort((a, b) => b.ret[0] - a.ret[0]);
  else if (mvK === 'lose') list = rows.slice().sort((a, b) => a.ret[0] - b.ret[0]);
  else if (mvK === 'active') list = rows.slice().sort((a, b) => b.turn - a.turn);
  else if (mvK === 'hi') list = rows.filter(r => r.hi && r.close >= r.hi * 0.995).sort((a, b) => b.ret[0] - a.ret[0]);
  else list = rows.filter(r => r.lo && r.close <= r.lo * 1.005).sort((a, b) => a.ret[0] - b.ret[0]);
  list = list.slice(0, 8);
  $('mvList').innerHTML = list.length ? list.map(r => `<button class="mv" data-stock="${r.code}"><span class="mn"><b>${esc(r.name)}</b><small>${esc(r.tk)} · ${esc(r.sec)}${mvK === 'active' ? ' · ₹' + (r.turn / 1e7).toFixed(0) + ' Cr traded' : mvK === 'hi' ? ' · 52-week high ₹' + r.hi.toLocaleString('en-IN') : mvK === 'lo' ? ' · 52-week low ₹' + r.lo.toLocaleString('en-IN') : ''}</small></span>
    <span class="mp">₹${r.close.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span><span class="mc ${cls(r.ret[0])}">${pct(r.ret[0])}</span></button>`).join('')
    : `<p class="meta">No large stocks are ${mvK === 'hi' ? 'at a 52-week high' : 'at a 52-week low'} today.</p>`;
}
function renderTopFunds() {
  const i = M.P.indexOf('1Y'), seen = new Set(), out = [];
  for (const f of M.funds.filter(f => f.group === 'Equity' && f.plan === 'Direct' && f.opt === 'Growth' && f.ret[i] != null && f.type === 'Open Ended').sort((a, b) => b.ret[i] - a.ret[i])) {
    const k = M.shortName(f.name).toLowerCase(); if (seen.has(k)) continue; seen.add(k); out.push(f); if (out.length === 6) break;
  }
  $('hFunds').innerHTML = out.map(f => `<button class="mv" data-fund="${f.code}"><span class="mn"><b>${esc(M.shortName(f.name))}</b><small>${esc(f.sub)}${f.ter != null ? ' · expense ' + f.ter.toFixed(2) + '%' : ''}</small></span><span class="mp">1 year</span><span class="mc ${cls(f.ret[i])}">${pct(f.ret[i])}</span></button>`).join('');
}
async function renderHome() {
  marketStatus();
  N = await window.MFN?.load(); if (!N) return;
  renderCards(); renderFx(); renderOther(); renderSectors();
  if (M) { renderTopFunds(); renderWatchMini(); renderMovers(); } // these need the fund data; drawn again once it arrives
}
$('mvSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; mvK = b.dataset.k; document.querySelectorAll('#mvSeg button').forEach(x => x.classList.toggle('on', x === b)); renderMovers(); });
async function openSym(sym) {
  const G = await window.MFG?.load().catch(() => null);
  if (G?.markets?.some(m => m.sym === sym)) window.MFG.open(sym);
  else if (sym === 'INR=X' || FX[sym]) window.open(`https://www.xe.com/currencyconverter/convert/?Amount=1&From=${FX[sym]}&To=INR`, '_blank', 'noopener');
}
$('vHome').addEventListener('click', async e => {
  const t = e.target.closest('[data-sym],[data-stock],[data-fund],[data-sec],[data-preset]'); if (!t) return;
  if (t.dataset.preset) { e.preventDefault(); location.hash = '#performance'; setTimeout(() => M.setPreset(t.dataset.preset), 0); return; }
  if (t.dataset.stock) window.MFS.open(t.dataset.stock);
  else if (t.dataset.fund) M.openFund(t.dataset.fund);
  else if (t.dataset.sec != null) {
    location.hash = '#stocks'; await window.MFS.load();
    const sel = $('sSec'); if ([...sel.options].some(o => o.value === t.dataset.sec)) { sel.value = t.dataset.sec; $('sGrp').value = 'AB'; sel.dispatchEvent(new Event('change', { bubbles: true })); }
  } else if (t.dataset.sym) openSym(t.dataset.sym);
});
$('ticker').addEventListener('click', e => { const t = e.target.closest('[data-sym]'); if (t) openSym(t.dataset.sym); });

// ---------------- site-wide search ----------------
let idx = null;
async function buildIndex() {
  if (idx) return idx;
  const items = [];
  const seen = new Map();
  for (const f of M.funds) {
    if (f.type !== 'Open Ended' && f.type !== 'Interval') continue;
    const k = f.amc + '|' + M.shortName(f.name).toLowerCase();
    const score = (f.plan === 'Direct' ? 2 : 0) + (f.opt === 'Growth' ? 1 : 0);
    const prev = seen.get(k); if (prev && prev.score >= score) continue;
    const it = { t: 'f', id: f.code, name: M.shortName(f.name), sub: `${f.sub} · ${f.plan} · ${f.opt}`, hay: (f.name + ' ' + f.amc + ' ' + f.sub).toLowerCase(), score, size: f.aum || 0 };
    if (prev) Object.assign(prev, it); else { seen.set(k, it); items.push(it); }
  }
  idx = items;
  window.MFS?.load().then(() => { for (const r of window.MFS.rows()) idx.push({ t: 's', id: r.code, name: r.name, sub: `${r.tk} · ${r.sec} · ₹${r.close.toLocaleString('en-IN')}`, hay: (r.name + ' ' + r.tk + ' ' + r.code).toLowerCase(), size: r.turn / 1e5 }); }).catch(() => {});
  window.MFG?.load().then(G => { for (const m of G?.markets || []) idx.push({ t: 'g', id: m.sym, name: m.name, sub: `${{ index: 'Index', stock: 'Stock', etf: 'ETF', commodity: 'Commodity', cetf: 'Commodity ETF', betf: 'Bond ETF' }[m.kind] || m.kind} · ${m.country || m.region || ''}`, hay: (m.name + ' ' + m.sym + ' ' + (m.country || '')).toLowerCase(), size: m.kind === 'index' ? 1e9 : 0 }); }).catch(() => {});
  window.MFX?.mgrList?.().then(L => { for (const [n, fs] of L) idx.push({ t: 'm', id: n, name: n, sub: `Fund manager · ${fs.length} fund${fs.length > 1 ? 's' : ''}`, hay: n.toLowerCase(), size: 1e6 + fs.length }); }).catch(() => {});
  return idx;
}
const TYPE = { f: 'Fund', s: 'Stock', g: 'Market', m: 'Manager' };
function search(q, types = 'fsgm', limit = 12) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean); if (!words.length || !idx) return [];
  const hits = idx.filter(x => types.includes(x.t) && words.every(w => x.hay.includes(w)));
  const first = words[0];
  hits.sort((a, b) => (b.name.toLowerCase().startsWith(first) - a.name.toLowerCase().startsWith(first)) || (b.t === 'g') - (a.t === 'g') || b.size - a.size);
  // Mix types so stocks and indices are not buried under funds.
  const out = [], per = { f: 7, s: 5, g: 4, m: 3 };
  for (const h of hits) { if (per[h.t]-- > 0) out.push(h); if (out.length >= limit) break; }
  return out;
}
function openItem(it) { if (it.t === 'f') M.openFund(it.id); else if (it.t === 'm') window.MFX.openManager(it.id); else if (it.t === 's') window.MFS.open(it.id); else window.MFG.open(it.id); }
let sel = -1, res = [];
function showRes() {
  const box = $('gres');
  box.hidden = !$('gq').value.trim();
  box.innerHTML = res.length ? res.map((r, i) => `<button role="option" class="gr${i === sel ? ' on' : ''}" data-i="${i}"><span class="gt t${r.t}">${TYPE[r.t]}</span><span class="gn"><b>${esc(r.name)}</b><small>${esc(r.sub)}</small></span></button>`).join('')
    : `<p class="meta">No matches yet${idx && idx.length < 9000 ? ' (stocks and markets are still loading)' : ''}.</p>`;
}
$('gq').addEventListener('focus', buildIndex);
$('gq').addEventListener('input', async () => { await buildIndex(); res = search($('gq').value); sel = -1; showRes(); });
$('gq').addEventListener('keydown', e => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(-1, Math.min(res.length - 1, sel + (e.key === 'ArrowDown' ? 1 : -1))); showRes(); }
  else if (e.key === 'Enter') { const it = res[sel >= 0 ? sel : 0]; if (it) { openItem(it); $('gres').hidden = true; } }
  else if (e.key === 'Escape') $('gres').hidden = true;
});
$('gres').addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (!b) return; openItem(res[+b.dataset.i]); $('gres').hidden = true; $('gq').blur(); });
document.addEventListener('click', e => { if (!e.target.closest('.gsearch')) $('gres').hidden = true; });

// ---------------- sub-navigation for grouped sections ----------------
const SUB = { plan: [['plan', 'Investment plan'], ['calc', 'Calculators']], calc: [['plan', 'Investment plan'], ['calc', 'Calculators']],
  watch: [['watch', 'Watchlist'], ['portfolio', 'Portfolio'], ['baskets', 'Baskets']], portfolio: [['watch', 'Watchlist'], ['portfolio', 'Portfolio'], ['baskets', 'Baskets']], baskets: [['watch', 'Watchlist'], ['portfolio', 'Portfolio'], ['baskets', 'Baskets']] };
function subnav(view) {
  const s = SUB[view], el = $('subnav'); el.hidden = !s;
  if (s) el.innerHTML = s.map(([k, n]) => `<a href="#${k}" class="${k === view ? 'on' : ''}">${n}</a>`).join('');
}

// ---------------- watchlist ----------------
let watch = store.get('watch', []);
const wkey = (t, id) => t + ':' + id;
const inWatch = (t, id) => watch.some(w => wkey(w.t, w.id) === wkey(t, id));
function toggleWatch(t, id) { watch = inWatch(t, id) ? watch.filter(w => wkey(w.t, w.id) !== wkey(t, id)) : [...watch, { t, id }]; store.set('watch', watch); }
const cur = { dlg: null, sdlg: null, gdlg: null };
for (const [dlg, t] of [['dlg', 'f'], ['sdlg', 's'], ['gdlg', 'g']]) {
  const head = document.querySelector(`#${dlg} .dlg-h`), b = document.createElement('button');
  b.className = 'star'; b.type = 'button'; b.dataset.dlg = dlg; b.textContent = '☆'; b.setAttribute('aria-label', 'Add to watchlist');
  head.insertBefore(b, head.querySelector('.x'));
  b.addEventListener('click', () => { const c = cur[dlg]; if (!c) return; toggleWatch(t, c); paintStar(dlg, t); if (!$('vWatch').hidden) renderWatch(); else wToast(dlg, inWatch(t, c)); });
}
function paintStar(dlg, t) { const b = document.querySelector(`#${dlg} .star`), on = inWatch(t, cur[dlg]); b.textContent = on ? '★' : '☆'; b.classList.toggle('on', on); b.title = on ? 'Remove from watchlist' : 'Add to watchlist'; }
window.addEventListener('mf:fundopen', e => { cur.dlg = e.detail.code; paintStar('dlg', 'f'); });
window.addEventListener('mf:stockopen', e => { cur.sdlg = e.detail.code; paintStar('sdlg', 's'); });
window.addEventListener('mf:globalopen', e => { cur.gdlg = e.detail.sym; paintStar('gdlg', 'g'); });

// After ☆ on a fund, stock or index opened from another tab: a note with a quick way back to the watchlist.
function wToast(dlg, on) {
  const box = $(dlg); let n = box.querySelector('.wtoast'); if (n) n.remove();
  n = document.createElement('div'); n.className = 'wtoast'; n.setAttribute('role', 'status');
  n.innerHTML = on ? '<span>★ Added to your watchlist</span><a href="#watch">Go to watchlist →</a>' : '<span>Removed from your watchlist</span>';
  box.appendChild(n);
  n.querySelector('a')?.addEventListener('click', () => { for (const d of document.querySelectorAll('dialog[open]')) d.close(); });
  clearTimeout(wToast.t); wToast.t = setTimeout(() => n.remove(), 6000);
}

async function watchRows() {
  const needS = watch.some(w => w.t === 's'), needG = watch.some(w => w.t === 'g');
  const [, G] = await Promise.all([needS ? window.MFS.load().catch(() => null) : null, needG ? window.MFG.load().catch(() => null) : null]);
  const srows = needS ? new Map(window.MFS.rows().map(r => [r.code, r])) : new Map();
  const i1 = M.P.indexOf('1D'), iM = M.P.indexOf('1M'), iY = M.P.indexOf('1Y');
  return watch.map(w => {
    if (w.t === 'f') { const f = M.byCode.get(+w.id); return f && { w, name: M.shortName(f.name), sub: `${f.sub} · ${f.plan} · ${f.opt}`, last: '₹' + M.inr(f.nav), d: f.ret[i1], m: f.ret[iM], y: f.ret[iY] }; }
    if (w.t === 's') { const r = srows.get(+w.id); return r && { w, name: r.name, sub: `${r.tk} · ${r.sec}`, last: '₹' + r.close.toLocaleString('en-IN', { maximumFractionDigits: 2 }), d: r.ret[0], m: r.ret[2], y: r.ret[5] }; }
    const m = G?.markets.find(x => x.sym === w.id); return m && { w, name: m.name, sub: `${m.country || m.region} · ${m.kind}`, last: m.last.toLocaleString('en-IN', { maximumFractionDigits: 2 }), d: m.ret[0], m: m.ret[2], y: m.ret[5] };
  }).filter(Boolean);
}
async function renderWatch() {
  if (!watch.length) { $('wList').innerHTML = '<div class="emptyc"><b>Your watchlist is empty</b><p>Tap <b>+ Add</b> above to search for a fund, stock or index, or tap ☆ on any of them.</p><button type="button" class="ghost sm" data-wadd>+ Add to watchlist</button></div>'; return; }
  const rows = await watchRows();
  $('wList').innerHTML = `<div class="tablewrap"><table class="wtab"><thead><tr><th>Name</th><th class="n">Price / NAV</th><th class="n">1 day</th><th class="n">1 month</th><th class="n">1 year</th><th></th></tr></thead><tbody>${rows.map(r => `<tr>
    <td><button class="link" data-open="${r.w.t}:${esc(r.w.id)}"><b>${esc(r.name)}</b></button><small>${TYPE[r.w.t]} · ${esc(r.sub)}</small></td><td class="n" data-l="Price">${r.last}</td>
    <td class="n ${cls(r.d)}" data-l="1 day">${pct(r.d)}</td><td class="n ${cls(r.m)}" data-l="1 month">${pct(r.m)}</td><td class="n ${cls(r.y)}" data-l="1 year">${pct(r.y)}</td>
    <td class="n wx"><button class="xb" data-rm="${r.w.t}:${esc(r.w.id)}" aria-label="Remove">×</button></td></tr>`).join('')}</tbody></table></div>`;
}
async function renderWatchMini() {
  if (!watch.length) { $('hWatch').innerHTML = '<p class="meta">Tap ☆ on any fund, stock or index to follow it here.</p>'; return; }
  const rows = (await watchRows()).slice(0, 6);
  $('hWatch').innerHTML = rows.map(r => `<button class="mv" data-open="${r.w.t}:${esc(r.w.id)}"><span class="mn"><b>${esc(r.name)}</b><small>${TYPE[r.w.t]} · ${esc(r.sub)}</small></span><span class="mp">${r.last}</span><span class="mc ${cls(r.d)}">${pct(r.d)}</span></button>`).join('');
}
document.addEventListener('click', e => {
  const o = e.target.closest('[data-open]'), rm = e.target.closest('[data-rm]');
  if (o) { const [t, ...rest] = o.dataset.open.split(':'), id = rest.join(':'); openItem({ t, id: t === 'g' ? id : +id }); }
  if (rm) { const [t, ...rest] = rm.dataset.rm.split(':'); toggleWatch(t, t === 'g' ? rest.join(':') : +rest.join(':')); renderWatch(); }
});

// "+ Add": search and add to the watchlist without leaving this page.
// With nothing typed, it shows ready-made lists to pick from: popular funds by category, the most traded stocks, indices and commodities.
let wres = [], wkind = 'f', wcat = '';
const WKINDS = [['f', 'Mutual funds'], ['s', 'Stocks'], ['i', 'Indices'], ['c', 'Commodities']];
const WBIG = 'RELIANCE HDFCBANK ICICIBANK INFY TCS BHARTIARTL LT ITC SBIN AXISBANK KOTAKBANK HINDUNILVR BAJFINANCE MARUTI M&M SUNPHARMA HCLTECH TITAN NTPC ULTRACEMCO POWERGRID TATASTEEL ASIANPAINT NESTLEIND BAJAJFINSV TECHM WIPRO ADANIPORTS ADANIENT ONGC COALINDIA JSWSTEEL HAL BEL ETERNAL TRENT DMART TMPV'.split(' ');
const WSCATS = [['big', 'Well-known large companies'], ['traded', 'Most traded today']];
const WCATS = [['', 'Most popular'], ['^Large Cap', 'Large cap'], ['^Flexi Cap', 'Flexi cap'], ['^Mid Cap', 'Mid cap'], ['^Small Cap', 'Small cap'], ['ELSS', 'Tax saver (ELSS)'], ['Index Funds|ETF', 'Index funds'], ['Hybrid|Balanced|Multi Asset', 'Hybrid'], ['Gold|Silver', 'Gold & silver'], ['Liquid|Overnight|Money Market|Debt|Bond|Gilt|Duration', 'Debt & liquid']];
function wAddOpen(open) {
  $('wAdd').hidden = !open; $('wAddBtn').setAttribute('aria-expanded', open);
  if (open) { $('wq').value = ''; wBrowse(); }
}
async function wBrowse() {
  $('wChips').hidden = false;
  $('wChips').innerHTML = `<div class="wkinds">${WKINDS.map(([k, n]) => `<button type="button" data-wk="${k}" class="${k === wkind ? 'on' : ''}">${n}</button>`).join('')}</div>`
    + (wkind === 'f' || wkind === 's' ? `<div class="wcats">${(wkind === 'f' ? WCATS : WSCATS).map(([k, n]) => `<button type="button" data-wc="${esc(k)}" class="${k === wcat ? 'on' : ''}">${n}</button>`).join('')}</div>` : '');
  $('wRes').innerHTML = '<p class="meta">Loading…</p>';
  await buildIndex();
  if (wkind === 's') await window.MFS?.load().catch(() => null); else if (wkind !== 'f') await window.MFG?.load().catch(() => null);
  await new Promise(r => setTimeout(r, 0)); // let the stock and market lists join the search index
  const rx = wkind === 'f' && wcat ? new RegExp(wcat, 'i') : null;
  const ok = wkind === 'f' ? x => x.t === 'f' && (!rx || rx.test(x.sub)) : wkind === 's' ? x => x.t === 's' : wkind === 'i' ? x => x.t === 'g' && x.sub.startsWith('Index') : x => x.t === 'g' && /^Commodity/.test(x.sub);
  wres = idx.filter(ok).sort((a, b) => b.size - a.size);
  if (wkind === 's' && wcat === 'big') { const at = x => WBIG.indexOf(x.sub.split(' · ')[0]); wres = wres.filter(x => at(x) >= 0).sort((a, b) => at(a) - at(b)); }
  wres = wres.slice(0, 40);
  if (wkind === 'i') wres.sort((a, b) => (b.sub.includes('India') - a.sub.includes('India')));
  wPaint(wkind === 'f' ? 'Biggest funds by money invested. Or type a name above.' : wkind === 's' ? (wcat === 'big' ? 'Some of India\'s largest listed companies. Or type a name above.' : 'Stocks with the most money traded on BSE in the last session. Or type a name above.') : 'Or type a name above.');
}
function wPaint(note) {
  $('wRes').innerHTML = (note ? `<p class="meta wnote">${note}</p>` : '') + (wres.length ? wres.map((r, i) => { const on = inWatch(r.t, r.id); return `<div class="gr wr"><span class="gt t${r.t}">${TYPE[r.t]}</span><span class="gn"><b>${esc(r.name)}</b><small>${esc(r.sub)}</small></span><button type="button" class="wpick${on ? ' on' : ''}" data-wi="${i}" aria-label="${on ? 'Remove ' : 'Add '}${esc(r.name)}">${on ? '✓ Added' : '+ Add'}</button></div>`; }).join('')
    : `<p class="meta">No matches yet${idx && idx.length < 9000 ? ' (stocks and markets are still loading)' : ''}.</p>`);
}
$('wAddBtn').addEventListener('click', () => wAddOpen($('wAdd').hidden));
$('wAddClose').addEventListener('click', () => wAddOpen(false));
$('wChips').addEventListener('click', e => { const k = e.target.closest('[data-wk]'), c = e.target.closest('[data-wc]'); if (k) { wkind = k.dataset.wk; wcat = wkind === 's' ? 'big' : ''; } else if (c) wcat = c.dataset.wc; else return; $('wq').value = ''; wBrowse(); });
$('wq').addEventListener('input', async () => { await buildIndex(); const q = $('wq').value.trim(); if (!q) { wBrowse(); return; } $('wChips').hidden = true; wres = search(q, 'fsg', 15); wPaint(); });
$('wq').addEventListener('keydown', e => { if (e.key === 'Escape') wAddOpen(false); });
$('wRes').addEventListener('click', e => { const b = e.target.closest('[data-wi]'); if (!b) return; const r = wres[+b.dataset.wi]; toggleWatch(r.t, r.id); wPaint(); renderWatch(); renderWatchMini(); });
document.addEventListener('click', e => { if (e.target.closest('[data-wadd]')) { wAddOpen(true); $('wAdd').scrollIntoView({ block: 'nearest' }); } });

// ---------------- portfolio ----------------
let port = store.get('portfolio', []);
let pType = 'f', pPick = null;
const today = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
function addForm() {
  $('pAdd').innerHTML = `<h3>Add a holding</h3>
    <div class="seg" id="pType" role="group"><button type="button" data-t="f" class="${pType === 'f' ? 'on' : ''}">Mutual fund</button><button type="button" data-t="s" class="${pType === 's' ? 'on' : ''}">Stock</button></div>
    <label class="pick"><span>${pType === 'f' ? 'Fund' : 'Stock'}</span><input id="pQ" type="search" placeholder="${pType === 'f' ? 'Type a fund name, e.g. Parag Parikh Flexi' : 'Type a company, e.g. Infosys'}" value="${pPick ? esc(pPick.name) : ''}"><div class="gres" id="pRes" hidden></div></label>
    <label><span>Date bought</span><input id="pDate" type="date" max="${today()}" value="${today()}"></label>
    ${pType === 'f' ? `<label><span>Amount invested (₹)</span><input id="pAmt" type="number" min="1" step="1" inputmode="decimal" placeholder="e.g. 50000"></label>
      <label><span>or units held</span><input id="pUnits" type="number" min="0" step="any" inputmode="decimal" placeholder="optional"></label>`
    : `<label><span>Quantity (shares)</span><input id="pQty" type="number" min="1" step="1" inputmode="numeric" placeholder="e.g. 10"></label>
      <label><span>Buy price per share (₹)</span><input id="pPrice" type="number" min="0" step="any" inputmode="decimal" placeholder="e.g. 1450"></label>`}
    <button class="cgo" type="submit">Add to portfolio</button><p class="meta" id="pMsg" aria-live="polite"></p>`;
}
$('pAdd').addEventListener('click', e => {
  const b = e.target.closest('#pType button'); if (b) { pType = b.dataset.t; pPick = null; addForm(); return; }
  const r = e.target.closest('#pRes [data-i]'); if (r) { pPick = pres[+r.dataset.i]; $('pQ').value = pPick.name; $('pRes').hidden = true; }
});
let pres = [];
$('pAdd').addEventListener('input', async e => {
  if (e.target.id !== 'pQ') return;
  await buildIndex(); pPick = null; pres = search(e.target.value, pType, 8);
  $('pRes').hidden = !e.target.value.trim();
  $('pRes').innerHTML = pres.map((r, i) => `<button type="button" class="gr" data-i="${i}"><span class="gn"><b>${esc(r.name)}</b><small>${esc(r.sub)}</small></span></button>`).join('') || '<p class="meta">No matches.</p>';
});
$('pAdd').addEventListener('submit', async e => {
  e.preventDefault();
  const msg = t => { $('pMsg').textContent = t; };
  if (!pPick) return msg(`Pick a ${pType === 'f' ? 'fund' : 'stock'} from the list first.`);
  const date = $('pDate').value || today();
  if (pType === 'f') {
    const amt = +$('pAmt').value, units = +$('pUnits').value;
    if (!(amt > 0) && !(units > 0)) return msg('Enter the amount invested or the units you hold.');
    msg('Looking up the NAV on that date…');
    let nav = null;
    try { const pts = await M.fetchHistory(pPick.id), t = Date.parse(date + 'T00:00:00Z'); for (const p of pts) { if (p[0] <= t) nav = p[1]; else break; } if (!nav) nav = pts[0]?.[1]; } catch {}
    if (!nav) { const f = M.byCode.get(pPick.id); nav = f?.nav; if (!(units > 0)) return msg('Could not find that day’s NAV right now. Enter the units you hold instead.'); }
    const u = units > 0 ? units : amt / nav;
    port.push({ id: Date.now().toString(36), t: 'f', code: pPick.id, date, units: +u.toFixed(4), amount: Math.round((amt > 0 ? amt : u * nav) * 100) / 100 });
  } else {
    const qty = +$('pQty').value, price = +$('pPrice').value;
    if (!(qty > 0) || !(price > 0)) return msg('Enter the quantity and your buy price.');
    port.push({ id: Date.now().toString(36), t: 's', code: pPick.id, date, qty, price, amount: Math.round(qty * price * 100) / 100 });
  }
  store.set('portfolio', port); pPick = null; addForm(); msg('Added.'); renderPort();
});
function xirr(flows) {
  if (flows.length < 2) return null;
  const t0 = Math.min(...flows.map(f => f[0])), f = r => flows.reduce((s, [t, a]) => s + a / Math.pow(1 + r, (t - t0) / (365.25 * 864e5)), 0);
  let lo = -0.99, hi = 10; if (f(lo) * f(hi) > 0) return null;
  for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; f(lo) * f(m) <= 0 ? hi = m : lo = m; }
  return (lo + hi) / 2;
}
async function renderPort() {
  if (!port.length) {
    $('pStats').innerHTML = ''; $('pList').innerHTML = '<div class="emptyc"><b>No holdings yet</b><p>Add the funds and shares you own above. You will see what they are worth today, your gain and your yearly return (XIRR).</p></div>';
    return;
  }
  const needS = port.some(p => p.t === 's');
  if (needS) await window.MFS.load().catch(() => null);
  const srows = needS ? new Map(window.MFS.rows().map(r => [r.code, r])) : new Map();
  const i1 = M.P.indexOf('1D'), now = Date.now();
  let inv = 0, val = 0, day = 0, xval = 0; const flows = [], alloc = {};
  const rows = port.map(p => {
    let name, sub, price, d1, value, grp;
    if (p.t === 'f') { const f = M.byCode.get(p.code); if (!f) return { p, missing: true }; name = M.shortName(f.name); sub = `${f.sub} · ${f.plan} · ${f.opt} · ${p.units} units`; price = f.nav; d1 = f.ret[i1]; value = p.units * f.nav; grp = f.group; }
    else { const r = srows.get(p.code); if (!r) return { p, missing: true }; name = r.name; sub = `${r.tk} · ${p.qty} shares @ ₹${p.price}`; price = r.close; d1 = r.ret[0]; value = p.qty * r.close; grp = 'Stocks'; }
    const t = Date.parse(p.date + 'T00:00:00Z'), gain = value - p.amount;
    inv += p.amount; val += value; if (d1 != null) day += value - value / (1 + d1 / 100);
    // Imported holdings keep each remaining purchase as [date, amount], so XIRR uses the real dates.
    const cf = p.lots?.length ? p.lots.map(([d, a]) => [Date.parse(d + 'T00:00:00Z'), -a]) : [[t, -p.amount]];
    // A holding whose purchase date is unknown (statement without transactions) is left out of XIRR.
    if (!p.nodate) { flows.push(...cf); xval += value; } alloc[grp] = (alloc[grp] || 0) + value;
    const x = p.nodate ? null : xirr([...cf, [now, value]]);
    return { p, name, sub, value, gain, gp: gain / p.amount * 100, x: (now - t) > 30 * 864e5 ? x : null, d1 };
  });
  flows.push([now, xval]);
  const X = xirr(flows), g = val - inv;
  $('pStats').innerHTML = `<div class="pstat"><span>Invested</span><b>${rupee(inv)}</b></div><div class="pstat"><span>Value today</span><b>${rupee(val)}</b></div>
    <div class="pstat"><span>Total gain</span><b class="${cls(g)}">${rupee(g)}</b><small class="${cls(g)}">${pct(g / inv * 100)}</small></div>
    <div class="pstat"><span>Yearly return (XIRR)</span><b class="${cls(X)}">${X == null ? '–' : pct(X * 100)}</b></div>
    <div class="pstat"><span>Today</span><b class="${cls(day)}">${rupee(day)}</b></div>`;
  const COL = { Equity: '#1f6feb', Debt: '#0e9f8e', Hybrid: '#7a4cc2', 'Index Fund': '#3b82f6', ETF: '#c99400', 'Fund of Funds': '#d9480f', Stocks: '#0b1f44', 'Solution Oriented': '#9d174d', Other: '#6b7280' };
  $('pList').innerHTML = `<div class="mixbar">${Object.entries(alloc).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<span style="flex:${v};background:${COL[k] || '#6b7280'}" title="${esc(k)} ${(v / val * 100).toFixed(0)}%">${v / val > .12 ? esc(k) + ' ' + (v / val * 100).toFixed(0) + '%' : ''}</span>`).join('')}</div>
    <div class="tablewrap"><table class="wtab"><thead><tr><th>Holding</th><th class="n">Invested</th><th class="n">Value</th><th class="n">Gain</th><th class="n">XIRR</th><th class="n">Today</th><th></th></tr></thead><tbody>
    ${rows.map(r => r.missing ? `<tr><td colspan="6" class="meta">A holding is no longer in the data (code ${r.p.code}).</td><td class="n"><button class="xb" data-prm="${r.p.id}">×</button></td></tr>` : `<tr>
      <td><button class="link" data-open="${r.p.t}:${r.p.code}"><b>${esc(r.name)}</b></button><small>${esc(r.sub)} · ${r.p.nodate ? 'purchase date not in statement' : r.p.lots?.length > 1 ? `${r.p.lots.length} purchases since ${M.dmy(r.p.date)}` : 'bought ' + M.dmy(r.p.date)}${r.p.src === 'cas' ? ' · from statement' : ''}</small></td>
      <td class="n">${inr0(r.p.amount)}</td><td class="n"><b>${inr0(r.value)}</b></td><td class="n ${cls(r.gain)}">${inr0(r.gain)}<small>${pct(r.gp)}</small></td>
      <td class="n ${cls(r.x)}">${r.x == null ? '–' : pct(r.x * 100)}</td><td class="n ${cls(r.d1)}">${pct(r.d1)}</td>
      <td class="n"><button class="xb" data-prm="${r.p.id}" aria-label="Remove">×</button></td></tr>`).join('')}</tbody></table></div>
    <p class="meta">Values use the latest NAV and BSE closing price. XIRR shows for holdings older than a month. Fund units are worked out from the NAV on the date you bought.</p>`;
}
$('pList').addEventListener('click', e => { const b = e.target.closest('[data-prm]'); if (!b) return; port = port.filter(p => p.id !== b.dataset.prm); store.set('portfolio', port); renderPort(); });
// Used by cas.js (statement import) to read and replace holdings.
window.MFP = { get: () => port.slice(), set: p => { port = p; store.set('portfolio', port); renderPort(); } };
$('pExport').addEventListener('click', () => {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ portfolio: port, watchlist: watch }, null, 1)], { type: 'application/json' }));
  a.download = 'mf-tracker-portfolio.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});
$('pImport').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return;
  try { const j = JSON.parse(await f.text()); if (Array.isArray(j.portfolio)) { port = j.portfolio; store.set('portfolio', port); } if (Array.isArray(j.watchlist)) { watch = j.watchlist; store.set('watch', watch); } renderPort(); }
  catch { alert('That file is not a portfolio backup from this site.'); }
  e.target.value = '';
});

// ---------------- views ----------------
window.addEventListener('mf:view', e => {
  const v = e.detail; subnav(v);
  if (v === 'home') renderHome();
  if (v === 'watch') renderWatch();
  if (v === 'portfolio') { addForm(); renderPort(); }
});
window.addEventListener('mf:ready', () => {
  M = window.MF;
  if (!$('vHome').hidden) renderHome();
  pullFx(); setInterval(pullFx, 30000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') pullFx(); });
  setInterval(() => { if (!$('vHome').hidden) marketStatus(); }, 60000);
});
window.MFL = { quotes(n) { N = n; renderTicker(); if (!$('vHome').hidden) { renderCards(); renderFx(); renderOther(); renderSectors(); } } };

// ---------------- install as an app ----------------
let deferred = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; $('installBtn').hidden = false; });
$('installBtn').addEventListener('click', async () => { if (!deferred) return; deferred.prompt(); await deferred.userChoice.catch(() => {}); deferred = null; $('installBtn').hidden = true; });
window.addEventListener('appinstalled', () => { $('installBtn').hidden = true; });
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol) && !window.MF_EMBEDDED) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}

// ---------------- daily data check (data/checks.json, written by check-data.mjs) ----------------
(async () => {
  try {
    const r = await fetch((window.MF_BASE || '') + 'data/checks.json', { cache: 'no-cache' }); if (!r.ok) return;
    const c = await r.json(), el = $('dataCheck'); if (!c?.checks?.length) return;
    const when = new Date(c.generatedAt), live = c.checks.filter(x => x.status !== 'skip'), bad = live.filter(x => x.status !== 'ok');
    const t = when.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
    const mark = s => ({ ok: '✓', warn: '!', fail: '✕', skip: '–' })[s];
    el.innerHTML = `<summary><span class="${bad.length ? 'dw' : 'dok'}">${bad.length ? '!' : '✓'}</span> Data checked ${t}: <b>${c.matched.toLocaleString('en-IN')} of ${c.checked.toLocaleString('en-IN')}</b> values match official sources (AMFI, BSE, NSE)${bad.length ? ` · ${bad.length} flagged below` : ''}. <u>Details</u></summary>
      <table><tr><th>What</th><th>Checked against</th><th class="n">Matched</th></tr>${c.checks.map(x => `<tr><td><span class="ds ${x.status}">${mark(x.status)}</span> ${esc(x.name)}</td><td>${esc(x.source)}${x.note ? ` <small>(${esc(x.note)})</small>` : ''}</td><td class="n">${x.checked ? `${x.matched.toLocaleString('en-IN')} / ${x.checked.toLocaleString('en-IN')}` : '–'}</td></tr>`).join('')}</table>
      <p class="meta">Every day, before publishing, FundVaani compares its numbers with AMFI's NAV file, BSE's end-of-day prices and NSE's index closes, and checks world prices and IPO data for freshness. Differences are listed here, not hidden.</p>`;
    el.hidden = false;
  } catch {}
})();
}

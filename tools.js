// Planner + Baskets. Uses window.MF, set up by app.js once fund data has loaded.
{
const $ = id => document.getElementById(id);
let M; // window.MF
const rupee = v => '₹' + Math.round(v).toLocaleString('en-IN');
const lakhCr = v => v >= 1e7 ? '₹' + (v / 1e7).toFixed(2) + ' Cr' : v >= 1e5 ? '₹' + (v / 1e5).toFixed(2) + ' L' : rupee(v);

// ======================= shared line chart =======================
// series: [{ pts:[[t,v]...], color, name, dash }]
function lineChart(svg, tip, series, { fmtY = v => v.toFixed(2), title = '', xYears = false, tipFmt } = {}) {
  const W = svg.clientWidth, H = svg.clientHeight; if (!W || !H) return;
  const all = series.flatMap(s => s.pts); if (!all.length) { svg.innerHTML = ''; return; }
  const padL = 64, padR = 12, padT = 28, padB = 26;
  const t0 = Math.min(...all.map(p => p[0])), t1 = Math.max(...all.map(p => p[0]));
  let lo = Math.min(...all.map(p => p[1])), hi = Math.max(...all.map(p => p[1]));
  const pad = (hi - lo) * 0.08 || Math.abs(hi) * 0.02 || 1; lo -= pad; hi += pad;
  if (xYears) lo = Math.min(lo, 0) < 0 && all.every(p => p[1] >= 0) ? 0 : lo;
  const x = t => padL + (t - t0) / ((t1 - t0) || 1) * (W - padL - padR);
  const y = v => padT + (hi - v) / (hi - lo) * (H - padT - padB);
  const nx = W < 520 ? 3 : 5;
  const xt = Array.from({ length: nx }, (_, k) => t0 + (t1 - t0) * k / (nx - 1));
  const spanDays = (t1 - t0) / 864e5;
  const fx = t => xYears ? 'Year ' + Math.round(t) : new Date(t).toLocaleDateString('en-IN', spanDays > 400 ? { year: 'numeric', timeZone: 'UTC' } : { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const ticks = [0, 1, 2, 3].map(k => lo + (hi - lo) * (k + .5) / 4);
  const path = pts => pts.map((p, k) => (k ? 'L' : 'M') + x(p[0]).toFixed(1) + ',' + y(p[1]).toFixed(1)).join('');
  svg.innerHTML = `${title ? `<text x="${padL}" y="14" style="fill:var(--ink);font-weight:700">${title}</text>` : ''}
    ${ticks.map(v => `<line x1="${padL}" x2="${W - padR}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${padL - 6}" y="${y(v) + 4}" text-anchor="end">${fmtY(v)}</text>`).join('')}
    ${xt.map((t, k) => `<text x="${x(t)}" y="${H - 6}" text-anchor="${k === 0 ? 'start' : k === nx - 1 ? 'end' : 'middle'}">${fx(t)}</text>`).join('')}
    ${series.map(s => `<path d="${path(s.pts)}" fill="none" stroke="${s.color}" stroke-width="${s.width || 2}" ${s.dash ? 'stroke-dasharray="5 4"' : ''} stroke-linejoin="round"/>`).join('')}
    <line class="hx" y1="${padT}" y2="${H - padB}" stroke="var(--mute)" stroke-dasharray="3 3" visibility="hidden"/>
    <rect class="hit" x="${padL}" y="0" width="${W - padL - padR}" height="${H}" fill="transparent"/>`;
  const main = series.find(s => !s.dash) || series[0];
  const hit = svg.querySelector('.hit'), hx = svg.querySelector('.hx');
  const move = e => {
    const r = svg.getBoundingClientRect(), t = t0 + (e.clientX - r.left - padL) / (W - padL - padR) * (t1 - t0);
    const near = s => s.pts.reduce((b, p) => Math.abs(p[0] - t) < Math.abs(b[0] - t) ? p : b, s.pts[0]);
    const p = near(main), px = x(p[0]);
    hx.setAttribute('x1', px); hx.setAttribute('x2', px); hx.setAttribute('visibility', 'visible');
    tip.hidden = false; tip.style.left = Math.min(Math.max(px, 90), W - 90) + 'px'; tip.style.top = '18px';
    tip.textContent = tipFmt ? tipFmt(p[0], series.map(near)) : `${fx(p[0])} · ${fmtY(p[1])}`;
  };
  hit.addEventListener('pointermove', move); hit.addEventListener('pointerdown', move);
  hit.addEventListener('pointerleave', () => { hx.setAttribute('visibility', 'hidden'); tip.hidden = true; });
}

// ======================= planner =======================
// Category "slots" used by the planner. pick() filters to the funds that belong to the slot.
const SLOTS = {
  large:  { name: 'Large cap / Nifty index', asset: 'Equity', pick: f => f.sub === 'Large Cap Fund' || (f.sub === 'Equity Index' && /nifty\s*50\b|sensex/i.test(f.name) && !/next|junior|equal|momentum|quality|value|low vol|alpha|lowvol/i.test(f.name)) },
  flexi:  { name: 'Flexi cap', asset: 'Equity', pick: f => f.sub === 'Flexi Cap Fund' },
  mid:    { name: 'Mid cap', asset: 'Equity', pick: f => f.sub === 'Mid Cap Fund' },
  small:  { name: 'Small cap', asset: 'Equity', pick: f => f.sub === 'Small Cap Fund' },
  hybrid: { name: 'Balanced advantage', asset: 'Hybrid', pick: f => f.sub === 'Balanced Advantage' },
  liquid: { name: 'Liquid', asset: 'Debt', pick: f => f.sub === 'Liquid Fund' },
  corp:   { name: 'Corporate bond', asset: 'Debt', pick: f => f.sub === 'Corporate Bond Fund' },
  psu:    { name: 'Banking & PSU debt', asset: 'Debt', pick: f => f.sub === 'Banking and PSU Fund' },
  gold:   { name: 'Gold', asset: 'Gold', pick: f => /gold/i.test(f.name) && (f.sub === 'Domestic FoF' || f.group === 'Index Fund') && !/silver|multi|equity|mining|world/i.test(f.name) }, // funds and funds of funds (not ETFs) so no demat account is needed
  // Extra categories a visitor can add to the mix (not used in the automatic suggestion).
  lmid:   { name: 'Large & mid cap', asset: 'Equity', extra: 1, pick: f => f.sub === 'Large & Mid Cap Fund' },
  multi:  { name: 'Multi cap', asset: 'Equity', extra: 1, pick: f => f.sub === 'Multi Cap Fund' },
  value:  { name: 'Value / contra', asset: 'Equity', extra: 1, pick: f => f.sub === 'Value Fund' || f.sub === 'Contra Fund' },
  elss:   { name: 'Tax saver (ELSS)', asset: 'Equity', extra: 1, note: 'Money is locked in for 3 years; qualifies for tax deduction only under the old tax regime.', pick: f => f.sub === 'ELSS' },
  intl:   { name: 'International shares', asset: 'Global', extra: 1, note: 'Invests abroad through fund of funds; some may pause new money because of overseas investment limits.', pick: f => f.sub === 'Overseas FoF' && !/gold|silver|mining|commodit|bond|treasury|debt/i.test(f.name) },
  aggr:   { name: 'Aggressive hybrid', asset: 'Hybrid', extra: 1, pick: f => f.sub === 'Aggressive Hybrid Fund' },
  masset: { name: 'Multi-asset', asset: 'Hybrid', extra: 1, pick: f => f.sub === 'Multi Asset Allocation' },
  arb:    { name: 'Arbitrage', asset: 'Hybrid', extra: 1, note: 'Low-risk, debt-like returns; taxed like equity when held over a year.', pick: f => f.sub === 'Arbitrage Fund' },
  money:  { name: 'Money market', asset: 'Debt', extra: 1, pick: f => f.sub === 'Money Market Fund' },
  short:  { name: 'Short duration debt', asset: 'Debt', extra: 1, pick: f => f.sub === 'Short Term Fund' || f.sub === 'Short Duration Fund' },
  gilt:   { name: 'Government bonds (gilt)', asset: 'Debt', extra: 1, note: 'No credit risk, but prices move a lot when interest rates change.', pick: f => f.sub === 'Gilt Fund' || f.sub === '10-year Constant Maturity Gilt Fund' },
  silver: { name: 'Silver', asset: 'Silver', extra: 1, note: 'Prices swing more than gold.', pick: f => /silver/i.test(f.name) && (f.sub === 'Domestic FoF' || f.group === 'Index Fund') && !/gold|multi|equity/i.test(f.name) },
};
const ASSET_COL = { Equity: '#1f5fbf', Global: '#3b8fd9', Hybrid: '#7a4cc2', Debt: '#0a8a7a', Gold: '#c99400', Silver: '#8a94a6' };
const ASSET_ORDER = ['Equity', 'Global', 'Hybrid', 'Debt', 'Gold', 'Silver'];
const RISK_NOTE = {
  1: 'Capital safety first. Mostly debt; equity kept small.',
  2: 'Steady growth with limited falls.',
  3: 'Balanced. Can sit through a 15–20% fall without selling.',
  4: 'Growth-focused. Comfortable seeing 25–30% falls in bad years.',
  5: 'Maximum growth. Ready for 35%+ falls along the way.',
};

const autoGold = (risk, years) => years < 3 ? 0 : risk <= 3 ? 10 : 5;
const eqTarget = (risk, years) => Math.min([20, 35, 55, 70, 85][risk - 1], years <= 1 ? 0 : years <= 3 ? 20 : years <= 5 ? 50 : years <= 7 ? 70 : 90);
function allocate(risk, years) {
  let eq = eqTarget(risk, years);
  const gold = autoGold(risk, years);
  const hyb = risk >= 2 && risk <= 3 && years >= 3 ? 10 : 0;
  let debt = 100 - eq - gold - hyb;
  if (debt < 0) { eq += debt; debt = 0; }
  const split = { 1: { large: 70, flexi: 30 }, 2: { large: 70, flexi: 30 }, 3: { large: 40, flexi: 35, mid: 25 }, 4: { large: 30, flexi: 30, mid: 25, small: 15 }, 5: { large: 20, flexi: 30, mid: 25, small: 25 } }[risk];
  const dsplit = years <= 1 ? { liquid: 100 } : years <= 3 ? { liquid: 30, corp: 70 } : { corp: 50, psu: 50 };
  const out = {};
  const add = (k, v) => { if (v > 0) out[k] = (out[k] || 0) + v; };
  for (const [k, w] of Object.entries(split)) add(k, eq * w / 100);
  for (const [k, w] of Object.entries(dsplit)) add(k, debt * w / 100);
  add('gold', gold); add('hybrid', hyb);
  // round to whole % and keep the total at 100
  const keys = Object.keys(out); let tot = 0;
  keys.forEach(k => { out[k] = Math.round(out[k]); tot += out[k]; });
  if (tot !== 100 && keys.length) { const big = keys.reduce((a, b) => out[a] > out[b] ? a : b); out[big] += 100 - tot; }
  return Object.entries(out).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
}

let slotStats = {};
function computeSlotStats() {
  const i5 = M.P.indexOf('5Y'), i3 = M.P.indexOf('3Y');
  for (const [k, s] of Object.entries(SLOTS)) {
    const pool = M.funds.filter(f => f.plan === 'Direct' && f.opt === 'Growth' && f.type === 'Open Ended' && s.pick(f));
    const r5 = pool.map(f => f.ret[i5]).filter(v => v != null).sort((a, b) => a - b);
    const r3 = pool.map(f => f.ret[i3]).filter(v => v != null).sort((a, b) => a - b);
    const use5 = r5.length >= 3;
    // Fund that pre-fills a basket: best 5-year CAGR (3-year if too few), among funds with at least 3 years of history.
    const ix = use5 ? i5 : i3;
    // Alternatives: funds with enough history and (where known) at least ₹100 Cr under management, scored on
    // past return (50%), risk-adjusted return / Sharpe (30%) and low cost (20%), each as a rank within the category.
    const cand = pool.filter(f => f.ret[ix] != null && (f.aum == null || f.aum >= 100));
    const rank = (val, better) => { const v = cand.map(val).filter(x => x != null).sort((a, b) => a - b); return f => { const x = val(f); if (x == null || v.length < 2) return 0.5; const i = v.findIndex(y => y >= x); const r = i / (v.length - 1); return better === 'high' ? r : 1 - r; }; };
    const rR = rank(f => f.ret[ix], 'high'), rS = rank(f => f.risk?.[1] ?? null, 'high'), rC = rank(f => f.ter, 'low');
    const score = f => 0.5 * rR(f) + 0.3 * rS(f) + 0.2 * rC(f);
    const by = fn => cand.slice().sort(fn)[0];
    const medRet = M.median(cand.map(f => f.ret[ix]).sort((a, b) => a - b));
    const picks = [
      ['Top scored', by((a, b) => score(b) - score(a))],
      ['Highest return', by((a, b) => b.ret[ix] - a.ret[ix])],
      ['Best risk-adjusted', by((a, b) => (b.risk?.[1] ?? -9) - (a.risk?.[1] ?? -9))],
      ['Lowest cost', cand.filter(f => f.ter != null && f.ret[ix] >= (medRet ?? -99)).sort((a, b) => a.ter - b.ter)[0]],
      ['Largest fund', by((a, b) => (b.aum ?? 0) - (a.aum ?? 0))],
    ];
    const opts = [];
    for (const [tag, f] of picks) { if (!f) continue; const o = opts.find(x => x.f === f); if (o) o.tags.push(tag); else opts.push({ f, tags: [tag] }); }
    const best = opts[0]?.f;
    slotStats[k] = { n: pool.length, exp: M.median(use5 ? r5 : r3), basis: use5 ? '5Y' : '3Y', ix, best, opts: opts.slice(0, 4) };
  }
}
const chosen = k => { const s = slotStats[k]; return s?.opts?.find(o => o.f.code === plan.pick[k])?.f || s?.best; };

// plan.custom is null while the visitor uses the suggested mix; once they change anything it holds
// { slotKey: weight% } and stays as they set it until they press "Back to suggested".
const plan = { risk: 3, custom: null, pick: {}, g: { on: false, share: null, route: 'lrs' } };
function readPlan() {
  return { sip: Math.max(0, +$('pSip').value || 0), lump: Math.max(0, +$('pLump').value || 0), years: +$('pYears').value, risk: plan.risk, goal: Math.max(0, +$('pGoal').value || 0), custom: plan.custom, pick: plan.pick, g: plan.g };
}
const mixOf = p => p.custom ? Object.entries(p.custom).filter(([k, w]) => SLOTS[k] && w > 0).sort((a, b) => b[1] - a[1]) : allocate(p.risk, p.years);
// Whole percentages that add up to exactly 100 (largest remainders get the leftover points).
function to100(obj) {
  const ks = Object.keys(obj), tot = ks.reduce((a, k) => a + obj[k], 0) || 1;
  const raw = ks.map(k => [k, obj[k] * 100 / tot]), out = {};
  raw.forEach(([k, v]) => out[k] = Math.floor(v));
  let left = 100 - Object.values(out).reduce((a, b) => a + b, 0);
  raw.sort((a, b) => (b[1] % 1) - (a[1] % 1)).forEach(([k]) => { if (left > 0) { out[k]++; left--; } });
  return out;
}
// Set one category's share; the others grow or shrink in proportion so the total stays 100%.
function setShare(k, v) {
  const p = readPlan(), cur = Object.fromEntries(mixOf(p));
  v = Math.max(0, Math.min(100, Math.round(v)));
  const others = Object.keys(cur).filter(x => x !== k);
  if (!others.length) { plan.custom = { [k]: 100 }; return; }
  if (v >= 100) { plan.custom = { [k]: 100 }; return; }
  const rest = others.reduce((a, x) => a + cur[x], 0), out = { [k]: v };
  others.forEach(x => out[x] = rest > 0 ? cur[x] * (100 - v) / rest : (100 - v) / others.length);
  plan.custom = Object.fromEntries(Object.entries(to100(out)).filter(([, w]) => w > 0));
}
function removeSlot(k) {
  const cur = Object.fromEntries(mixOf(readPlan())); delete cur[k];
  if (Object.keys(cur).length) plan.custom = to100(cur);
}
function addSlot(k) {
  const cur = Object.fromEntries(mixOf(readPlan()));
  if (!Object.keys(cur).length) { plan.custom = { [k]: 100 }; return; }
  plan.custom = cur; setShare(k, 10);
}
function renderMixEditor(p, mix) {
  const w = Object.fromEntries(mix), lbl = ['Very low', 'Low', 'Moderate', 'High', 'Very high'][p.risk - 1];
  const byA = {}; mix.forEach(([k, v]) => byA[SLOTS[k].asset] = (byA[SLOTS[k].asset] || 0) + v);
  const eqNow = (byA.Equity || 0) + (byA.Global || 0), eqSug = eqTarget(p.risk, p.years);
  const warn = [];
  if (p.custom && eqNow > eqSug + 15) warn.push(`Your mix has ${eqNow}% in shares, more than the ${eqSug}% usually suggested for ${lbl.toLowerCase()} risk over ${p.years} years. Expect bigger falls along the way.`);
  if (p.custom && p.years < 3 && ((byA.Gold || 0) + (byA.Silver || 0)) > 10) warn.push('Gold and silver prices can swing a lot over periods under 3 years.');
  if (w.elss && p.years < 3) warn.push('Tax saver (ELSS) money is locked in for 3 years, longer than your plan.');
  const row = k => `<div class="mrow"><span class="mname"><i class="dot" style="background:${ASSET_COL[SLOTS[k].asset]}"></i>${SLOTS[k].name}</span>
      <span class="mstep"><button type="button" class="ms" data-k="${k}" data-d="-5" aria-label="Less ${SLOTS[k].name}">−</button><input type="number" class="mpct" data-k="${k}" min="0" max="100" step="1" value="${w[k]}" aria-label="${SLOTS[k].name} share %"><span class="pc">%</span><button type="button" class="ms" data-k="${k}" data-d="5" aria-label="More ${SLOTS[k].name}">+</button></span>
      <button type="button" class="mx" data-rm="${k}" ${mix.length < 2 ? 'disabled' : ''} aria-label="Remove ${SLOTS[k].name}" title="Remove">×</button></div>`;
  const groups = ASSET_ORDER.filter(a => byA[a]).map(a => `<div class="mgrp"><div class="mgh"><span>${a === 'Global' ? 'International' : a}</span><b>${byA[a]}%</b></div>${mix.filter(([k]) => SLOTS[k].asset === a).map(([k]) => row(k)).join('')}</div>`).join('');
  const avail = Object.keys(SLOTS).filter(k => !w[k] && slotStats[k]?.n);
  const addList = ASSET_ORDER.map(a => { const ks = avail.filter(k => SLOTS[k].asset === a); return ks.length ? `<div class="maddg"><span>${a === 'Global' ? 'International' : a}</span>${ks.map(k => `<button type="button" class="chip" data-add="${k}">+ ${SLOTS[k].name}</button>`).join('')}</div>` : ''; }).join('');
  $('pEdit').innerHTML = `<div class="medit-h"><span>${p.custom ? '<b>Your own mix.</b> Change anything below.' : `<b>Suggested for ${lbl.toLowerCase()} risk, ${p.years} ${p.years === 1 ? 'year' : 'years'}.</b> Switch off, add or resize any part.`}</span>
      ${p.custom ? '<button type="button" class="ghost sm" id="pReset">Back to suggested</button>' : ''}</div>
    <div class="mgrid">${groups}</div>
    ${avail.length ? `<details class="madd"><summary>+ Add another category</summary>${addList}</details>` : ''}
    ${warn.map(t => `<p class="warn">${t}</p>`).join('')}`;
  $('pMixTitle').textContent = p.custom ? 'Your mix' : 'Suggested mix';
}
function fv(sip, lump, rate, years) { // monthly SIP at start of month, compounding monthly
  const i = Math.pow(1 + rate, 1 / 12) - 1, n = Math.round(years * 12);
  const s = i === 0 ? sip * n : sip * ((Math.pow(1 + i, n) - 1) / i) * (1 + i);
  return s + lump * Math.pow(1 + rate, years);
}
function sipFor(target, lump, rate, years) {
  const rest = target - lump * Math.pow(1 + rate, years);
  if (rest <= 0) return 0;
  const i = Math.pow(1 + rate, 1 / 12) - 1, n = Math.round(years * 12);
  return i === 0 ? rest / n : rest / (((Math.pow(1 + i, n) - 1) / i) * (1 + i));
}

// ======================= global part of the plan =======================
// A share of the SIP / lump sum can go abroad, either through Indian international funds (no LRS) or directly
// through the RBI's Liberalised Remittance Scheme (LRS), as overseas portfolio investment in foreign ETFs.
const GBLOCKS = {
  vt:   { name: 'Whole world shares', sym: 'VT', what: 'About 9,000 companies in developed and emerging markets', ucits: 'VWRA (Vanguard FTSE All-World)', kind: 'eq' },
  voo:  { name: 'US large companies (S&P 500)', sym: 'VOO', what: 'The 500 largest US companies', ucits: 'CSPX (iShares Core S&P 500)', kind: 'eq' },
  qqq:  { name: 'US technology-heavy (Nasdaq 100)', sym: 'QQQ', what: '100 largest non-financial Nasdaq companies', ucits: 'CNDX (iShares Nasdaq 100)', kind: 'eq' },
  vxus: { name: 'Shares outside the US', sym: 'VXUS', what: 'Europe, Japan, Asia and emerging markets', ucits: 'VEVE + EIMI (developed + emerging)', kind: 'eq' },
  vwo:  { name: 'Emerging markets', sym: 'VWO', what: 'China, Taiwan, Brazil and others (India too)', ucits: 'EIMI (iShares Core MSCI EM IMI)', kind: 'eq' },
  bnd:  { name: 'US bonds', sym: 'BND', what: 'US government and company bonds', ucits: 'AGGU (iShares Global Aggregate Bond, USD hedged)', kind: 'debt' },
  bil:  { name: 'US Treasury bills', sym: 'BIL', what: '1–3 month US government bills; close to cash in dollars', ucits: 'IB01 (iShares $ Treasury 0-1yr)', kind: 'debt' },
};
const GMIX = { 1: { bil: 50, bnd: 30, vt: 20 }, 2: { bil: 25, bnd: 30, vt: 45 }, 3: { vt: 45, voo: 25, bnd: 20, bil: 10 }, 4: { voo: 45, vxus: 25, qqq: 15, bnd: 15 }, 5: { voo: 40, qqq: 25, vxus: 20, vwo: 15 } };
const G_SHARE = { 1: 5, 2: 10, 3: 15, 4: 20, 5: 25 }; // starting share abroad when the visitor turns it on
const LRS = { usd: 250000, tcsFree: 1000000, tcs: 0.2 };
let GD = null, gdLoading = null;
function loadGlobal() {
  if (GD || gdLoading) return gdLoading;
  gdLoading = fetch((M?.BASE ?? window.MF_BASE ?? '') + 'data/global.json').then(r => r.ok ? r.json() : null).catch(() => null)
    .then(d => { GD = d || { markets: [], fx: {} }; if (!$('vPlan').hidden) renderPlan(); });
  return gdLoading;
}
const gMkt = sym => GD?.markets?.find(m => m.sym === sym);
const gRet = (sym, per) => { // a year, in rupees; total return (with dividends / interest) where the data has it
  const m = gMkt(sym); if (!m) return null;
  const t = m.tr?.per?.indexOf(per) ?? -1; if (t >= 0 && m.tr.inr[t] != null) return m.tr.inr[t];
  const i = GD?.periods?.indexOf(per) ?? -1; return i >= 0 ? m.retInr?.[i] ?? null : null;
};
const gMixFor = (risk, years) => GMIX[years <= 3 ? Math.min(risk, 1) : years <= 5 ? Math.min(risk, 2) : risk];
function globalPart(p) {
  const g = plan.g || {}; if (!g.on) return { on: false, share: 0 };
  const share = (g.share ?? G_SHARE[p.risk]) / 100, route = g.route || 'lrs';
  if (route === 'mf') { const s = slotStats.intl; return { on: true, share, route, exp: (s?.exp ?? 10) / 100, basis: s?.basis }; }
  const mix = gMixFor(p.risk, p.years);
  let tot = 0, wsum = 0;
  for (const [k, w] of Object.entries(mix)) { // the lower of the 5- and 10-year figures, to stay on the careful side
    const a = [gRet(GBLOCKS[k].sym, '5Y'), gRet(GBLOCKS[k].sym, '10Y')].filter(v => v != null); if (a.length) { tot += w * Math.min(...a); wsum += w; } }
  return { on: true, share, route, mix, exp: wsum ? tot / wsum / 100 : 0.08, known: wsum > 0 };
}
function usdInr() { const s = GD?.fx?.USD; return s?.length ? s[s.length - 1][1] : null; }
function rupeeTrend(years) { const s = GD?.fx?.USD; if (!s?.length) return null; const [d, v] = s[s.length - 1]; const old = s.find(q => q[0] >= d - years * 365.25); return old ? (Math.pow(v / old[1], 1 / years) - 1) * 100 : null; }
// ---- currency chain for the global part: rupees -> US dollars -> the currency of the chosen market ----
const GCUR = [['USD', 'USA', '$', 'VOO'], ['EUR', 'Europe (euro)', '€', 'VGK'], ['GBP', 'United Kingdom', '£', 'EWU'], ['JPY', 'Japan', '¥', 'EWJ'], ['HKD', 'Hong Kong', 'HK$', 'EWH'],
  ['CNY', 'China', 'CN¥', 'MCHI'], ['TWD', 'Taiwan', 'NT$', 'EWT'], ['KRW', 'South Korea', '₩', 'EWY'], ['AUD', 'Australia', 'A$', 'EWA'], ['SGD', 'Singapore', 'S$', 'EWS'],
  ['CAD', 'Canada', 'C$', 'EWC'], ['CHF', 'Switzerland', 'CHF ', null], ['BRL', 'Brazil', 'R$', 'EWZ'], ['IDR', 'Indonesia', 'Rp ', null]];
const CURNAME = {"USD": "US dollar", "EUR": "euro", "GBP": "British pound", "JPY": "Japanese yen", "HKD": "Hong Kong dollar", "CNY": "Chinese yuan", "TWD": "Taiwan dollar", "KRW": "Korean won", "AUD": "Australian dollar", "SGD": "Singapore dollar", "CAD": "Canadian dollar", "CHF": "Swiss franc", "BRL": "Brazilian real", "IDR": "Indonesian rupiah"};
const LIVEFX = { r: null, at: 0, busy: false };
async function pullLiveFx() { // reference (mid-market) rates, the same feed as the home page's rupee rates
  if (LIVEFX.busy || Date.now() - LIVEFX.at < 60000) return; LIVEFX.busy = true;
  try { const r = await fetch('https://api.coinbase.com/v2/exchange-rates?currency=INR', { cache: 'no-store' }); if (r.ok) { const rates = (await r.json()).data?.rates || {}; const fx = {}; for (const [c] of GCUR) if (+rates[c] > 0) fx[c] = 1 / +rates[c]; if (fx.USD) { LIVEFX.r = fx; LIVEFX.at = Date.now(); } } } catch {}
  LIVEFX.busy = false; if (!$('vPlan').hidden && plan.g.on) renderGFx();
}
const inrPer = c => LIVEFX.r?.[c] ?? (GD?.fx?.[c]?.length ? GD.fx[c][GD.fx[c].length - 1][1] : null);
function fxChange(c, years = 1) { // % change in rupees per unit of c over the period (positive = rupee weaker)
  const s = GD?.fx?.[c]; if (!s?.length) return null; const [d, v] = s[s.length - 1]; const old = s.find(q => q[0] >= d - years * 365.25); return old ? (v / old[1] - 1) * 100 : null;
}
const fmtCur = (v, sym, c) => v == null ? '–' : sym + v.toLocaleString('en-IN', { maximumFractionDigits: v >= 1000 || ['JPY', 'KRW', 'IDR'].includes(c) ? 0 : 2, minimumFractionDigits: v >= 1000 || ['JPY', 'KRW', 'IDR'].includes(c) ? 0 : 2 });
function renderGFx() {
  const box = $('pGFx'); if (!box) return;
  const g = plan.g, c = g.fxCur || 'USD', row = GCUR.find(x => x[0] === c) || GCUR[0], [, , sym, etf] = row;
  const amt = Math.max(0, +($('pGFxAmt')?.value ?? g.fxAmt ?? 0));
  const usd = inrPer('USD'), loc = inrPer(c);
  if (!usd || !loc) { box.querySelector('.gfxout').innerHTML = '<p class="meta">Exchange rates are loading…</p>'; return; }
  const inUsd = amt / usd, inLoc = amt / loc, locPerUsd = usd / loc;
  const ch = (k, y) => { const v = fxChange(k, y); return v == null ? null : v; };
  const ru = ch('USD', 1), rl = c === 'USD' ? ru : ch(c, 1);
  const pcs = v => v == null ? '–' : (v > 0 ? '+' : '') + v.toFixed(1) + '%';
  // ru / rl = change in rupees per unit: positive means the rupee got weaker
  const mv = v => v == null ? 'moved (no data)' : Math.abs(v) < 0.05 ? 'was unchanged' : v > 0 ? `<b class="neg">fell ${(v / (1 + v / 100)).toFixed(1)}%</b>` : `<b class="pos">rose ${(-v / (1 + v / 100)).toFixed(1)}%</b>`;
  const m = etf && gMkt(etf);
  box.querySelector('.gfxout').innerHTML = `<div class="gchain">
      <div><span class="meta">You pay</span><b>${rupee(amt)}</b></div><i aria-hidden="true">→</i>
      <div><span class="meta">Sent as US dollars</span><b>${fmtCur(inUsd, '$', 'USD')}</b></div>${c !== 'USD' ? `<i aria-hidden="true">→</i>
      <div><span class="meta">Worth in ${row[1]}</span><b>${fmtCur(inLoc, sym, c)}</b></div>` : ''}</div>
    <p class="meta">Rates: $1 = ₹${usd.toFixed(2)}${c !== 'USD' ? ` · $1 = ${fmtCur(locPerUsd, sym, c)} · ${sym.trim()}1 = ₹${loc < 1 ? loc.toFixed(4) : loc.toFixed(2)}` : ''}. </p>
    <p class="gfxnote"><b>Exchange rate disclaimer:</b> The rates shown are indicative mid-market reference rates${LIVEFX.r ? ' (refreshed about every minute)' : ' as of ' + (GD?.fx?.USD ? new Date(GD.fx.USD[GD.fx.USD.length - 1][0] * 864e5).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : 'the last daily update')}, sourced from third-party data providers, and are provided for information only. They are not a quote or an offer to buy or sell any currency. The rate applied to your transaction will be set by your bank, authorised dealer or investment platform, will usually include a mark-up and charges, and may differ materially from the rate shown. Rates may be delayed and can change without notice. India MF Tracker does not provide foreign exchange or remittance services and accepts no liability for decisions made on the basis of these rates.</p>
    <ul class="gcheck">
      <li><b>In the last year</b> the rupee ${mv(ru)} against the US dollar${c !== 'USD' ? ` and ${mv(rl)} against the ${CURNAME[c]}` : ''}. ${ru != null && ru > 0 ? 'A weaker rupee makes money held abroad worth more in rupees.' : ru != null ? 'A stronger rupee makes money held abroad worth less in rupees.' : ''}</li>
      <li><b>What if the rupee moves 5%?</b> Your ${fmtCur(inUsd, '$', 'USD')} would be worth <b>${rupee(inUsd * usd * 1.05)}</b> if the rupee weakens 5%, or <b>${rupee(inUsd * usd * 0.95)}</b> if it strengthens 5%, before any change in the investment itself.</li>
      ${c !== 'USD' ? `<li>Most platforms for Indians take money in dollars. Shares in ${row[1].replace(/ \(.*\)/, '')} are priced in ${c}, so a US-listed fund holding them moves with both that market and the ${CURNAME[c]}–dollar rate.</li>` : ''}
      ${m ? `<li><b>${row[1]} market</b> through ${m.sym} (${M.esc(m.name)}): <span class="${M.cls(gRet(m.sym, '1Y'))}">${pcs(gRet(m.sym, '1Y'))}</span> in 1 year, <span class="${M.cls(gRet(m.sym, '5Y'))}">${pcs(gRet(m.sym, '5Y'))}</span> a year over 5 years, in rupees.</li>` : ''}
    </ul>`;
}
function renderGlobalPlan(p, gl) {
  const box = $('pGlobal'), g = plan.g || {};
  const share = g.share ?? G_SHARE[p.risk];
  $('pGShareO').textContent = share + '%'; $('pGShare').value = share;
  document.querySelectorAll('#pGlo button').forEach(b => b.classList.toggle('on', (b.dataset.g === 'on') === !!g.on));
  document.querySelectorAll('#pGRoute button').forEach(b => b.classList.toggle('on', b.dataset.route === (g.route || 'lrs')));
  $('pGOpts').hidden = !g.on;
  if (!gl.on) { box.innerHTML = ''; return; }
  if (!GD) { loadGlobal(); box.innerHTML = '<p class="meta">Loading world market data…</p>'; return; }
  const pc = v => v == null ? '–' : (v > 0 ? '+' : '') + v.toFixed(1) + '%';
  const sipG = p.sip * gl.share, lumpG = p.lump * gl.share, yr1 = sipG * 12 + lumpG, fx = usdInr();
  let body = '';
  if (gl.route === 'mf') {
    const s = slotStats.intl, opts = s?.opts || [];
    body = `<p>Your ${Math.round(gl.share * 100)}% abroad goes into <b>Indian international funds</b>: you invest in rupees through any mutual fund app; the fund house invests abroad. No LRS, no TCS, no foreign account and nothing extra to report in Schedule FA.</p>
      <p class="warn">Indian funds as a whole have an overseas investment limit set by SEBI and RBI, so some international funds pause new money or SIPs from time to time. Check that the fund accepts new investments before you start.</p>
      ${opts.length ? `<div class="alts">${opts.map(o => `<button type="button" class="alt" data-gfund="${o.f.code}"><span class="tags">${o.tags.map(t => `<em>${t}</em>`).join('')}</span><b>${M.esc(M.shortName(o.f.name))}</b><span class="am">${M.P[s.ix] || s.basis} ${pc(o.f.ret[s.ix])} a year${o.f.ter != null ? ' · cost ' + o.f.ter.toFixed(2) + '%' : ''}</span><span class="view">Details ›</span></button>`).join('')}</div>` : '<p class="meta">No international fund data yet.</p>'}
      <p class="meta">Tax: gains on units held over 24 months are taxed at 12.5%; within 24 months, at your income-tax slab.</p>`;
  } else {
    const rows = Object.entries(gl.mix).map(([k, w]) => { const b = GBLOCKS[k], m = gMkt(b.sym);
      return `<tr><td><b>${b.name}</b><small>${b.sym}${m ? '' : ''} · ${b.what}. Ireland-listed alternative: ${b.ucits}</small></td><td class="n"><b>${w}%</b><small>${rupee(sipG * w / 100)}/mo</small></td><td class="n ${M.cls(gRet(b.sym, '5Y'))}">${pc(gRet(b.sym, '5Y'))}</td><td class="n ${M.cls(gRet(b.sym, '10Y'))}">${pc(gRet(b.sym, '10Y'))}</td></tr>`; }).join('');
    const over = Math.max(0, yr1 - LRS.tcsFree), tcs = over * LRS.tcs, usd = fx ? yr1 / fx : null, rt = rupeeTrend(10);
    body = `<p>Your ${Math.round(gl.share * 100)}% abroad is invested <b>directly in foreign ETFs</b> through an international investing account (a global broker, or an Indian app that partners with one, or a GIFT City platform). Money goes out under the <b>Liberalised Remittance Scheme (LRS)</b>; buying listed foreign shares and ETFs this way is "overseas portfolio investment" (OPI).</p>
      <div class="tw"><table class="rtab btab gptab"><thead><tr><th>Building block (US-listed ETF)</th><th class="n">Share</th><th class="n">5 yrs, ₹</th><th class="n">10 yrs, ₹</th></tr></thead><tbody>${rows}</tbody></table></div>
      <p class="meta">Past returns a year in rupees, including dividends and interest, so they also include the rupee's fall against the dollar${rt != null ? ` (about ${rt.toFixed(1)}% a year over the last 10 years)` : ''}. A falling rupee adds to returns from abroad; a rising rupee would cut them. Past returns are not a promise.</p>
      <h3 class="iph3">Your LRS check, first year</h3>
      <ul class="gcheck">
        <li>Money sent abroad: <b>${lakhCr(yr1)}</b>${usd ? ` (about $${Math.round(usd).toLocaleString('en-IN')})` : ''} a year. The LRS limit is <b>$2,50,000 per person per financial year</b>, counting all purposes (travel, education, gifts and investment together). ${usd != null ? (usd > LRS.usd ? '<b class="neg">This is above the limit.</b>' : '✓ Within the limit.') : ''}</li>
        <li>Tax collected at source (TCS): none on the first <b>₹10 lakh</b> sent abroad in a financial year (all LRS remittances together); <b>20%</b> on the part above that for investment. ${over > 0 ? `<b>Your plan: about ${rupee(tcs)} TCS</b> on ${lakhCr(over)}. It is not an extra tax: it is credited against your income tax (or refunded) when you file your return, but the money is held until then.` : '✓ Your plan stays under ₹10 lakh a year, so no TCS (if you send nothing else abroad).'}</li>
        <li>Not allowed under LRS: margin trading or derivatives (futures and options) on foreign exchanges.</li>
      </ul>
      <h3 class="iph3">Tax and reporting in India</h3>
      <ul class="gcheck">
        <li><b>Capital gains:</b> foreign shares and ETFs held over 24 months: 12.5% (no indexation, and no ₹1.25 lakh exemption). Sold within 24 months: taxed at your slab.</li>
        <li><b>Dividends:</b> taxed at your slab in India. The US keeps 25% of dividends for Indian residents under the tax treaty; you can claim credit for it in India by filing Form 67.</li>
        <li><b>Schedule FA:</b> list your foreign holdings in your income-tax return every year (for the calendar year, January–December). Not reporting can lead to a ₹10 lakh penalty under the Black Money Act; for foreign assets other than property worth up to ₹20 lakh in total, there is no penalty or prosecution, but they should still be reported.</li>
        <li><b>US estate tax:</b> people who are not US citizens or residents can owe US estate tax (up to 40%) on US-listed shares and ETFs above $60,000 if they die holding them. The Ireland-listed (UCITS) alternatives shown above are not US assets, and pay 15% US tax on dividends inside the fund instead of 25%.</li>
      </ul>`;
  }
  box.innerHTML = `<div class="panel-h"><h2>Your global part · ${Math.round(gl.share * 100)}%</h2></div>
    <div class="rgrid gsplit"><div><span class="meta">India each month</span><b>${rupee(p.sip - sipG)}</b></div><div><span class="meta">Abroad each month</span><b>${rupee(sipG)}</b></div>${lumpG ? `<div><span class="meta">One-time abroad</span><b>${lakhCr(lumpG)}</b></div>` : ''}<div><span class="meta">Abroad: return assumed${gl.route === 'lrs' ? ' (lower of 5 and 10 yrs)' : ''}</span><b>${(gl.exp * 100).toFixed(1)}% a year</b></div></div>
    <div class="gfx" id="pGFx"><h3 class="iph3">Your rupees in other currencies</h3>
      <div class="gfxin"><label><span>Amount (₹)</span><input id="pGFxAmt" type="number" inputmode="numeric" min="0" step="500" value="${Math.round(g.fxAmt ?? sipG)}"></label>
      <label><span>Market</span><select id="pGFxCur">${GCUR.map(([c, n]) => `<option value="${c}"${c === (g.fxCur || 'USD') ? ' selected' : ''}>${n} · ${c}</option>`).join('')}</select></label></div>
      <div class="gfxout"></div></div>
    ${body}
    <p class="meta gdisc"><b>Disclaimer:</b> This section is general and educational information. It is not investment, tax, legal or foreign-exchange advice, and not a recommendation or solicitation to buy or sell any security or fund. The ETFs and funds named are examples of broad market building blocks, not endorsements. Overseas investments carry market, currency, liquidity, regulatory and tax risks, and past returns do not indicate future returns. Limits and rules under FEMA, the Liberalised Remittance Scheme, the Overseas Investment Rules and the Income-tax Act may change. Please consult a SEBI-registered investment adviser and a chartered accountant, and confirm current requirements with your authorised dealer bank, before investing abroad.</p>`;
  renderGFx(); pullLiveFx();
}

function renderPlan() {
  if (!M) return;
  const p = readPlan();
  $('pYearsO').textContent = p.years + (p.years === 1 ? ' year' : ' years');
  document.querySelectorAll('#pRisk button').forEach(b => b.classList.toggle('on', +b.dataset.r === p.risk));
  $('pRiskNote').textContent = RISK_NOTE[p.risk];
  const mix = mixOf(p);
  renderMixEditor(p, mix);
  const expIn = mix.reduce((a, [k, w]) => a + w / 100 * (slotStats[k].exp ?? 6), 0) / 100, gl = globalPart(p);
  const exp = gl.on ? (1 - gl.share) * expIn + gl.share * gl.exp : expIn;
  const lo = Math.max(exp - 0.03, 0), hi = exp + 0.03;
  const invested = p.sip * 12 * p.years + p.lump;
  const mid = fv(p.sip, p.lump, exp, p.years);
  let goalTxt = '';
  if (p.goal > 0) {
    const need = sipFor(p.goal, p.lump, exp, p.years);
    goalTxt = mid >= p.goal
      ? `<p class="ok">On track for your ${lakhCr(p.goal)} target at the expected rate.</p>`
      : `<p class="warn">To reach ${lakhCr(p.goal)} in ${p.years} years, you would need about <b>${rupee(Math.ceil(need / 100) * 100)}/month</b> at the expected rate.</p>`;
  }
  $('pResult').innerHTML = `
    <div class="rgrid">
      <div><span class="meta">You invest</span><b>${lakhCr(invested)}</b></div>
      <div><span class="meta">Could grow to (expected)</span><b class="up">${lakhCr(mid)}</b></div>
      <div><span class="meta">Range</span><b class="rng">${lakhCr(fv(p.sip, p.lump, lo, p.years))} – ${lakhCr(fv(p.sip, p.lump, hi, p.years))}</b></div>
      <div><span class="meta">Expected return</span><b>${(exp * 100).toFixed(1)}% a year</b>${gl.on ? `<small class="meta">India ${(expIn * 100).toFixed(1)}% · abroad ${(gl.exp * 100).toFixed(1)}%</small>` : ''}</div>
    </div>${goalTxt}`;
  // projection chart by year
  const yrs = Array.from({ length: p.years + 1 }, (_, k) => k);
  const ser = r => yrs.map(k => [k, fv(p.sip, p.lump, r, k)]);
  lineChart($('pSvg'), $('pTip'), [
    { pts: yrs.map(k => [k, p.sip * 12 * k + p.lump]), color: 'var(--mute)', dash: true, width: 1.5 },
    { pts: ser(lo), color: 'var(--upbar)', dash: true, width: 1.2 },
    { pts: ser(hi), color: 'var(--upbar)', dash: true, width: 1.2 },
    { pts: ser(exp), color: 'var(--upbar)', width: 2.5 },
  ], { xYears: true, fmtY: v => lakhCr(Math.max(v, 0)), title: 'Projected value · dashed grey = amount invested',
       tipFmt: (t, near) => `Year ${t}: ${lakhCr(near[3][1])} (invested ${lakhCr(near[0][1])})` });
  // mix
  const byAsset = {};
  mix.forEach(([k, w]) => byAsset[SLOTS[k].asset] = (byAsset[SLOTS[k].asset] || 0) + w);
  $('pMixBar').innerHTML = ASSET_ORDER.filter(a => byAsset[a]).map(a => [a, byAsset[a]]).map(([a, w]) => { const n = a === 'Global' ? 'International' : a; return `<span style="flex:${w};background:${ASSET_COL[a]}" title="${n} ${w}%">${w >= 9 ? `${w >= 18 ? n + ' ' : ''}${w}%` : ''}</span>`; }).join('');
  const pc = v => v == null ? '–' : (v > 0 ? '+' : '') + v.toFixed(1) + '%';
  $('pMix').innerHTML = mix.map(([k, w]) => { const s = slotStats[k], ch = chosen(k), per = M.P[s.ix] || s.basis;
    return `<div class="slot"><div class="slot-h"><span><i class="dot" style="background:${ASSET_COL[SLOTS[k].asset]}"></i><b>${SLOTS[k].name}</b></span>
      <span class="slot-n"><b>${w}%</b> · ${rupee(p.sip * w / 100)}/month · past median ${s.exp == null ? '–' : s.exp.toFixed(1) + '% a year (' + s.basis + ')'}</span></div>
      ${SLOTS[k].note ? `<p class="meta snote">${SLOTS[k].note}</p>` : ''}
      ${s.opts?.length ? `<p class="meta">Pick a fund for this part. ${s.n} funds in this category; these stand out:</p><div class="alts">${s.opts.map(o => { const f = o.f;
        return `<button type="button" class="alt${f === ch ? ' on' : ''}" data-slot="${k}" data-pick="${f.code}" aria-pressed="${f === ch}">
          <span class="tags">${o.tags.map(t => `<em>${t}</em>`).join('')}</span><b>${M.esc(M.shortName(f.name))}</b>
          <span class="am">${per} ${pc(f.ret[s.ix])} a year${f.ter != null ? ' · cost ' + f.ter.toFixed(2) + '%' : ''}${f.risk?.[1] != null ? ' · Sharpe ' + f.risk[1].toFixed(2) : ''}${f.aum ? ' · ₹' + Math.round(f.aum).toLocaleString('en-IN') + ' Cr' : ''}</span>
          <span class="view" data-code="${f.code}">Details ›</span></button>`; }).join('')}</div>` : '<p class="meta">No fund with enough history in this category yet.</p>'}</div>`; }).join('')
    + '<p class="meta">Past returns are not a promise. "Top scored" is a mechanical score of past return, return for the risk taken and cost (<a href="about.html">how</a>), not a recommendation. Tap a fund to choose it; "Details" opens its full page.</p>';
  renderGlobalPlan(p, gl);
  try { localStorage.setItem('mft:plan', JSON.stringify(p)); } catch {}
}

function initPlan() {
  try { const p = JSON.parse(localStorage.getItem('mft:plan')); if (p) { $('pSip').value = p.sip; $('pLump').value = p.lump; $('pYears').value = p.years; plan.risk = p.risk || 3; $('pGoal').value = p.goal || ''; plan.custom = p.custom && typeof p.custom === 'object' ? p.custom : null; plan.pick = p.pick || {}; if (p.g && typeof p.g === 'object') plan.g = { on: !!p.g.on, share: p.g.share ?? null, route: p.g.route === 'mf' ? 'mf' : 'lrs', fxCur: p.g.fxCur || 'USD' }; } } catch {}
  if (plan.g.on) loadGlobal();
  $('planForm').addEventListener('input', renderPlan);
  $('planForm').addEventListener('submit', e => e.preventDefault());
  $('pRisk').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { plan.risk = +b.dataset.r; renderPlan(); } });
  $('pGlo').addEventListener('click', e => { const b = e.target.closest('[data-g]'); if (!b) return; plan.g.on = b.dataset.g === 'on'; if (plan.g.on) loadGlobal(); renderPlan(); });
  $('pGRoute').addEventListener('click', e => { const b = e.target.closest('[data-route]'); if (!b) return; plan.g.route = b.dataset.route; if (plan.g.route === 'lrs') loadGlobal(); renderPlan(); });
  $('pGShare').addEventListener('input', e => { plan.g.share = +e.target.value; });
  $('pGlobal').addEventListener('click', e => { const b = e.target.closest('[data-gfund]'); if (b) M.openFund(b.dataset.gfund); });
  $('pGlobal').addEventListener('input', e => { if (e.target.id === 'pGFxAmt') { plan.g.fxAmt = Math.max(0, +e.target.value || 0); renderGFx(); } });
  $('pGlobal').addEventListener('change', e => { if (e.target.id === 'pGFxCur') { plan.g.fxCur = e.target.value; renderGFx(); } });
  const ed = $('pEdit');
  ed.addEventListener('click', e => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.id === 'pReset') plan.custom = null;
    else if (t.dataset.rm) removeSlot(t.dataset.rm);
    else if (t.dataset.add) addSlot(t.dataset.add);
    else if (t.dataset.d) { const cur = Object.fromEntries(mixOf(readPlan())); if (!plan.custom) plan.custom = cur; setShare(t.dataset.k, (cur[t.dataset.k] || 0) + +t.dataset.d); }
    else return;
    const keepOpen = !!t.dataset.add;
    renderPlan();
    if (keepOpen) ed.querySelector('.madd')?.setAttribute('open', '');
  });
  ed.addEventListener('change', e => {
    const i = e.target.closest('.mpct'); if (!i) return;
    if (!plan.custom) plan.custom = Object.fromEntries(mixOf(readPlan()));
    setShare(i.dataset.k, +i.value || 0); renderPlan();
  });
  ed.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.closest('.mpct')) { e.preventDefault(); e.target.blur(); } });
  $('pMix').addEventListener('click', e => {
    const v = e.target.closest('.view[data-code]'); if (v) { M.openFund(v.dataset.code); return; }
    const b = e.target.closest('[data-pick]'); if (b) { plan.pick[b.dataset.slot] = +b.dataset.pick; renderPlan(); }
  });
  $('pMake').addEventListener('click', () => {
    const p = readPlan();
    const items = mixOf(p).map(([k, w]) => chosen(k) ? { code: chosen(k).code, w } : null).filter(Boolean);
    const label = ['Very low', 'Low', 'Moderate', 'High', 'Very high'][p.risk - 1];
    const b = newBasket(p.custom ? `My ${p.years}y plan` : `${label} risk · ${p.years}y plan`, items);
    b.note = 'Pre-filled with the fund you picked in each category of your plan. Swap any fund you prefer.';
    saveBaskets(); location.hash = '#baskets'; selectBasket(b.id);
  });
  new ResizeObserver(() => { if (!$('vPlan').hidden) renderPlan(); }).observe($('pFig'));
}

// ======================= baskets =======================
let baskets = [], cur = null, bRange = '3Y';
const uid = () => Math.random().toString(36).slice(2, 9);
function loadBaskets() { try { baskets = JSON.parse(localStorage.getItem('mft:baskets')) || []; } catch { baskets = []; } }
function saveBaskets() { try { localStorage.setItem('mft:baskets', JSON.stringify(baskets)); } catch {} renderList(); }
function newBasket(name, items = []) { const b = { id: uid(), name, items }; baskets.unshift(b); return b; }
const total = b => b.items.reduce((a, x) => a + (+x.w || 0), 0);

// Basket return for each period: buy-and-hold with the chosen weights at the period start.
function basketReturns(b) {
  const t = total(b) || 1;
  return M.P.map((p, i) => {
    let abs = 0;
    for (const it of b.items) {
      const f = M.byCode.get(it.code); if (!f || f.base[i] == null) return null;
      abs += (it.w / t) * (f.nav / f.base[i] - 1);
    }
    if (!b.items.length) return null;
    if (M.CAGR.has(p)) { const yrs = { '3Y': 3, '5Y': 5, '10Y': 10 }[p]; return (Math.pow(1 + abs, 1 / yrs) - 1) * 100; }
    return abs * 100;
  });
}

function encode(b) { return btoa(unescape(encodeURIComponent(JSON.stringify({ n: b.name, i: b.items.map(x => [x.code, x.w]) })))).replace(/=+$/, ''); }
function decode(s) { const o = JSON.parse(decodeURIComponent(escape(atob(s)))); return { name: String(o.n || 'Shared basket').slice(0, 80), items: (o.i || []).map(([c, w]) => ({ code: +c, w: +w })).filter(x => M.byCode.has(x.code)) }; }

function renderList() {
  $('bCount').textContent = baskets.length ? `(${baskets.length})` : '';
  $('bList').innerHTML = baskets.length ? baskets.map(b => {
    const r = basketReturns(b)[M.P.indexOf('1Y')];
    return `<button class="bitem ${cur && cur.id === b.id ? 'on' : ''}" data-id="${b.id}"><b>${M.esc(b.name)}</b><span>${b.items.length} funds · 1Y <span class="${M.cls(r)}">${M.pct(r)}</span></span></button>`;
  }).join('') : '<p class="meta">No baskets yet.</p>';
  const sel = $('dBasket');
  if (sel) sel.innerHTML = baskets.map(b => `<option value="${b.id}">${M.esc(b.name)}</option>`).join('') + '<option value="__new">+ New basket</option>';
}

function selectBasket(id) { cur = baskets.find(b => b.id === id) || null; renderList(); renderEditor(); }

function renderEditor() {
  const ed = $('bEd');
  if (!cur) {
    ed.innerHTML = `<div class="empty-b"><h2>Build a basket of funds</h2>
      <p>Group funds you like, give each a weight, and see how the combination has performed over every period, as one portfolio.</p>
      <p>Start with <b>+ New basket</b>, use <a href="#plan">Plan</a> to get a ready mix, or open any fund and choose <b>Add to basket</b>.</p></div>`;
    return;
  }
  const t = total(cur), rets = basketReturns(cur);
  ed.innerHTML = `
    <div class="bhead"><input id="bName" class="bname" value="${M.esc(cur.name)}" aria-label="Basket name" maxlength="80">
      <div class="bact"><button class="ghost sm" id="bShare">Copy share link</button><button class="ghost sm danger" id="bDel">Delete</button></div></div>
    ${cur.note ? `<p class="meta">${M.esc(cur.note)}</p>` : ''}
    <div class="adder"><input id="bSearch" type="search" placeholder="Add a fund: type a name, e.g. nifty 50 index direct" autocomplete="off" aria-label="Search fund to add"><div id="bSug" class="sug" hidden></div></div>
    <div class="items">${cur.items.length ? cur.items.map((it, k) => { const f = M.byCode.get(it.code); return `<div class="item" data-k="${k}">
        <button class="link iname" data-code="${it.code}">${M.esc(f ? f.name : 'Scheme ' + it.code)}<small>${f ? M.esc(f.sub + ' · ' + f.plan + ' · ' + f.opt) : 'No longer listed'}</small></button>
        <label class="w"><input type="number" min="0" max="100" step="1" value="${it.w}" data-k="${k}" aria-label="Weight %"><span>%</span></label>
        <button class="rm" data-rm="${k}" aria-label="Remove">×</button></div>`; }).join('') : '<p class="meta">No funds yet. Search above to add some.</p>'}</div>
    <div class="tot"><span class="${t === 100 ? 'ok' : 'warn'}">Total ${t}%${t === 100 ? '' : ' · weights are scaled to 100% in the results'}</span>${cur.items.length > 1 ? '<button class="ghost sm" id="bEq">Equal weights</button>' : ''}</div>
    ${cur.items.length ? `
    <h3>Basket returns</h3>
    <div class="chips">${M.P.map((p, i) => `<div class="chip"><span>${p}${M.CAGR.has(p) ? ' CAGR' : ''}</span><b class="${M.cls(rets[i])}">${M.pct(rets[i])}</b></div>`).join('')}</div>
    <p class="meta">₹1,00,000 invested in this basket would now be: ${M.P.filter(p => ['1Y', '3Y', '5Y'].includes(p)).map(p => { const i = M.P.indexOf(p), r = rets[i]; if (r == null) return null; const yrs = { '1Y': 1, '3Y': 3, '5Y': 5 }[p]; const v = 1e5 * (M.CAGR.has(p) ? Math.pow(1 + r / 100, yrs) : 1 + r / 100); return `<b>${rupee(v)}</b> after ${M.LABEL[p]}`; }).filter(Boolean).join(' · ') || 'not enough history yet'}.</p>
    <div class="panel-h"><h3>Growth of the basket</h3><div class="seg" id="bRanges">${['1M', '6M', '1Y', '3Y', '5Y', '10Y'].map(r => `<button data-r="${r}" class="${r === bRange ? 'on' : ''}">${r}</button>`).join('')}</div></div>
    <div class="fig" id="bFig"><svg id="bSvg" role="img" aria-label="Basket growth chart"></svg><div class="tip" id="bTip" hidden></div></div>
    <p class="meta" id="bNote"></p>` : ''}`;
  if (cur.items.length) drawBasket();
}

const RANGE_M = { '1M': 1, '6M': 6, '1Y': 12, '3Y': 36, '5Y': 60, '10Y': 120 };
let drawSeq = 0;
async function drawBasket() {
  const b = cur, seq = ++drawSeq, t = total(b) || 1;
  const svg = $('bSvg'), note = $('bNote'); if (!svg) return;
  const end = Date.parse(M.D.asOf + 'T00:00:00Z');
  const s = new Date(end); s.setUTCMonth(s.getUTCMonth() - RANGE_M[bRange]); let start = s.getTime();
  note.textContent = 'Loading daily NAV history…';
  let pts = null;
  try {
    const hs = await Promise.all(b.items.map(it => M.fetchHistory(it.code)));
    if (seq !== drawSeq) return;
    const launch = Math.max(...hs.map(h => h[0][0]));
    if (launch > start) start = launch;
    // dates: union of all funds' dates in range; NAV carried forward per fund
    const dates = [...new Set(hs.flatMap(h => h.filter(p => p[0] >= start).map(p => p[0])))].sort((a, c) => a - c);
    const idx = hs.map(() => 0), last = hs.map(() => null), base = hs.map(() => null);
    pts = [];
    for (const d of dates) {
      hs.forEach((h, k) => { while (idx[k] < h.length && h[idx[k]][0] <= d) last[k] = h[idx[k]++][1]; });
      if (last.some(v => v == null)) continue;
      if (base[0] == null) last.forEach((v, k) => base[k] = v);
      pts.push([d, 100 * b.items.reduce((a, it, k) => a + (it.w / t) * last[k] / base[k], 0)]);
    }
    note.textContent = `Value of ₹100 invested ${launch > s.getTime() ? 'when the youngest fund launched (' + M.dmy(new Date(launch).toISOString().slice(0, 10)) + ')' : M.LABEL[bRange] + ' ago'}, no rebalancing. Daily NAVs via mfapi.in.`;
  } catch (err) {
    console.warn('basket history', err);
    if (seq !== drawSeq) return;
    // Fallback: period-start NAVs from our own data (exact at those dates).
    const anchors = M.P.map((p, i) => [Date.parse(M.D.anchors[p] + 'T00:00:00Z'), i]).filter(([d]) => d >= start - 10 * 864e5).sort((a, c) => a[0] - c[0]);
    const ok = anchors.filter(([, i]) => b.items.every(it => M.byCode.get(it.code)?.base[i] != null));
    if (ok.length) {
      const [, i0] = ok[0];
      const val = get => 100 * b.items.reduce((a, it) => { const f = M.byCode.get(it.code); return a + (it.w / t) * get(f) / f.base[i0]; }, 0);
      pts = ok.map(([d, i]) => [d, val(f => f.base[i])]);
      pts.push([end, val(f => f.nav)]);
    }
    note.textContent = 'Live daily history unavailable here, so the line joins the period-start values only.';
  }
  if (seq !== drawSeq) return;
  if (!pts || pts.length < 2) { svg.innerHTML = ''; note.textContent = 'Not enough shared history for this range. Try a shorter one.'; return; }
  const chg = pts[pts.length - 1][1] / pts[0][1] - 1;
  lineChart(svg, $('bTip'), [{ pts, color: chg >= 0 ? 'var(--upbar)' : 'var(--dnbar)' }],
    { fmtY: v => '₹' + v.toFixed(0), title: `₹100 → ₹${pts[pts.length - 1][1].toFixed(1)} (${M.pct(chg * 100)})`,
      tipFmt: (d, n) => `${new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })} · ₹${n[0][1].toFixed(2)}` });
}

function suggest(q) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const i1 = M.P.indexOf('1Y');
  return M.funds.filter(f => words.every(w => f.hay.includes(w))).sort((a, b) =>
    (b.plan === 'Direct') - (a.plan === 'Direct') || (b.opt === 'Growth') - (a.opt === 'Growth') || (b.ret[i1] ?? -1e9) - (a.ret[i1] ?? -1e9)).slice(0, 8);
}

function addFund(b, code) {
  if (b.items.some(x => x.code === +code)) return false;
  const n = b.items.length + 1;
  // keep weights summing to 100: the new fund takes an equal share
  b.items.forEach(x => x.w = Math.round(x.w * (n - 1) / n));
  b.items.push({ code: +code, w: 100 - b.items.reduce((a, x) => a + x.w, 0) });
  return true;
}

function initBaskets() {
  loadBaskets();
  // shared link: ?b=...
  try {
    const s = new URLSearchParams(location.search).get('b');
    if (s) { const d = decode(s); const b = newBasket(d.name, d.items); saveBaskets(); history.replaceState(null, '', location.pathname + '#baskets'); cur = b; }
  } catch {}
  if (!cur && baskets.length) cur = baskets[0];
  renderList(); renderEditor();
  $('bList').addEventListener('click', e => { const b = e.target.closest('[data-id]'); if (b) selectBasket(b.dataset.id); });
  $('bNew').addEventListener('click', () => { const b = newBasket('My basket ' + (baskets.length + 1)); saveBaskets(); selectBasket(b.id); $('bSearch')?.focus(); });
  const ed = $('bEd');
  ed.addEventListener('input', e => {
    if (e.target.id === 'bName') { cur.name = e.target.value || 'Untitled basket'; saveBaskets(); }
    else if (e.target.dataset.k != null && e.target.type === 'number') { cur.items[+e.target.dataset.k].w = Math.max(0, Math.min(100, +e.target.value || 0)); saveBaskets(); clearTimeout(ed._t); ed._t = setTimeout(() => { const f = document.activeElement?.dataset.k; renderEditor(); if (f != null) { const el = ed.querySelector(`input[data-k="${f}"]`); el?.focus(); el?.select?.(); } }, 700); }
    else if (e.target.id === 'bSearch') {
      const list = suggest(e.target.value), box = $('bSug');
      box.hidden = !list.length;
      box.innerHTML = list.map(f => `<button data-add="${f.code}"><b>${M.esc(f.name)}</b><span>${M.esc(f.sub)} · ${f.plan} · ${f.opt} · 1Y ${M.pct(f.ret[M.P.indexOf('1Y')])}</span></button>`).join('');
    }
  });
  ed.addEventListener('click', e => {
    const a = e.target.closest('[data-add]'); if (a) { addFund(cur, a.dataset.add); saveBaskets(); renderEditor(); $('bSearch').focus(); return; }
    const rm = e.target.closest('[data-rm]'); if (rm) { cur.items.splice(+rm.dataset.rm, 1); saveBaskets(); renderEditor(); return; }
    const op = e.target.closest('[data-code]'); if (op) { M.openFund(op.dataset.code); return; }
    const r = e.target.closest('#bRanges button'); if (r) { bRange = r.dataset.r; ed.querySelectorAll('#bRanges button').forEach(x => x.classList.toggle('on', x === r)); drawBasket(); return; }
    if (e.target.id === 'bEq') { const n = cur.items.length; cur.items.forEach((x, k) => x.w = Math.floor(100 / n) + (k < 100 % n ? 1 : 0)); saveBaskets(); renderEditor(); }
    if (e.target.id === 'bDel') {
      if (e.target.dataset.sure) { baskets = baskets.filter(b => b !== cur); cur = baskets[0] || null; saveBaskets(); renderEditor(); }
      else { e.target.dataset.sure = 1; e.target.textContent = 'Tap again to delete'; }
    }
    if (e.target.id === 'bShare') {
      const url = location.origin + location.pathname + '?b=' + encode(cur);
      const done = ok => { e.target.textContent = ok ? 'Link copied' : 'Copy failed'; setTimeout(() => e.target.textContent = 'Copy share link', 2000); };
      if (location.protocol === 'file:') { e.target.textContent = 'Sharing works on the hosted site'; setTimeout(() => e.target.textContent = 'Copy share link', 2500); return; }
      navigator.clipboard.writeText(url).then(() => done(true), () => done(false));
    }
  });
  new ResizeObserver(() => { if (!$('vBask').hidden && cur?.items.length) drawBasket(); }).observe($('bEd'));

  // Fund detail: "Add to basket"
  $('dAdd').addEventListener('click', () => {
    const f = window.__curFund; if (!f) return;
    let b = baskets.find(x => x.id === $('dBasket').value);
    if (!b) { b = newBasket('My basket ' + (baskets.length + 1)); cur = b; }
    const ok = addFund(b, f.code); saveBaskets(); if (cur === b) renderEditor();
    $('dAddMsg').textContent = ok ? `Added to “${b.name}”.` : 'Already in that basket.';
  });
}

window.addEventListener('mf:fundopen', e => { window.__curFund = e.detail; $('dAddMsg').textContent = ''; renderList(); if (cur) $('dBasket').value = cur.id; });
window.addEventListener('mf:view', e => {
  if (e.detail === 'plan') renderPlan();
  if (e.detail === 'baskets') { renderList(); renderEditor(); }
});
window.MFT = { lineChart };
window.addEventListener('mf:ready', () => { M = window.MF; computeSlotStats(); initPlan(); initBaskets(); });
}

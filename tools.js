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
const plan = { risk: 3, custom: null, pick: {}, tab: 'in', g: { share: 0, picks: null, mk: 'us', type: null, per: '5Y', fxAmt: null } };
function readPlan() {
  return { sip: Math.max(0, +$('pSip').value || 0), lump: Math.max(0, +$('pLump').value || 0), years: +$('pYears').value, risk: plan.risk, goal: Math.max(0, +$('pGoal').value || 0), custom: plan.custom, pick: plan.pick, g: plan.g, tab: plan.tab };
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
// A share of the SIP / lump sum can go abroad. Visitors pick, market by market, from stocks, ETFs and bonds listed
// abroad (bought through an overseas account under the RBI's Liberalised Remittance Scheme, LRS) and from Indian
// mutual funds that invest in that market (bought in rupees, no LRS). Data: data/global.json (daily) and funds.json.
const GMARKETS = [
  { k: 'us', name: 'USA', cur: 'USD', countries: ['United States'], etfs: ['VOO', 'VTI', 'QQQ'], bonds: ['BND', 'BIL', 'TLT', 'LQD'], fund: /nasdaq|s&p ?500|\bus\b|u\.s\.|usa\b|american|nyse|fang|dow jones/i },
  { k: 'world', name: 'Whole world', cur: 'USD', countries: [], etfs: ['VT', 'VXUS', 'VWO'], bonds: ['BNDX', 'EMB'], fund: /global|world|international|overseas|emerging|asean|asia/i },
  { k: 'eu', name: 'Europe', cur: 'EUR', countries: ['Germany', 'France', 'Netherlands'], etfs: ['VGK', 'EWG', 'EWQ'], bonds: [], fund: /europe|euro\b|eurozone|german|france/i },
  { k: 'uk', name: 'UK', cur: 'GBP', countries: ['United Kingdom'], etfs: ['EWU'], bonds: [], fund: null },
  { k: 'jp', name: 'Japan', cur: 'JPY', countries: ['Japan'], etfs: ['EWJ'], bonds: [], fund: /japan/i },
  { k: 'cn', name: 'China & HK', cur: 'HKD', countries: ['China', 'Hong Kong'], etfs: ['MCHI', 'FXI', 'EWH'], bonds: [], fund: /china|hang seng|hong kong/i },
  { k: 'tw', name: 'Taiwan', cur: 'TWD', countries: ['Taiwan'], etfs: ['EWT'], bonds: [], fund: /taiwan/i },
  { k: 'kr', name: 'South Korea', cur: 'KRW', countries: ['South Korea'], etfs: ['EWY'], bonds: [], fund: /korea/i },
  { k: 'au', name: 'Australia', cur: 'AUD', countries: ['Australia'], etfs: ['EWA'], bonds: [], fund: null },
  { k: 'ca', name: 'Canada', cur: 'CAD', countries: ['Canada'], etfs: ['EWC'], bonds: [], fund: null },
  { k: 'sg', name: 'Singapore', cur: 'SGD', countries: ['Singapore'], etfs: ['EWS'], bonds: [], fund: null },
  { k: 'ch', name: 'Switzerland', cur: 'CHF', countries: ['Switzerland'], etfs: [], bonds: [], fund: null },
  { k: 'br', name: 'Brazil', cur: 'BRL', countries: ['Brazil'], etfs: ['EWZ'], bonds: [], fund: /brazil|latin/i },
  { k: 'id', name: 'Indonesia', cur: 'IDR', countries: ['Indonesia'], etfs: [], bonds: [], fund: null },
];
const GTYPES = [['stock', 'Stocks'], ['etf', 'ETFs'], ['bond', 'Bonds'], ['fund', 'Indian funds']];
const BROAD = new Set(['VTI', 'VT', 'VOO', 'VGK', 'EWJ', 'EWU', 'MCHI', 'EWT', 'EWY', 'EWA', 'EWC', 'EWS', 'EWZ']);
const BOND_NOTE = {
  BIL: ['Lowest price swings', 'US government bills maturing in 1–3 months. Behaves like cash in dollars and earns close to the US short-term interest rate.'],
  BND: ['Whole US bond market', 'Thousands of US government and company bonds in one fund. Moderate price swings when interest rates move.'],
  TLT: ['Long-term US government bonds', 'No default risk, but prices swing a lot (like shares) when interest rates change. Suits only long holding periods.'],
  LQD: ['US company bonds (investment grade)', 'Bonds of large, highly rated US companies. A little more interest than government bonds, and a little more risk.'],
  BNDX: ['Bonds outside the US', 'Government and company bonds from other developed countries, with currency risk hedged back to the dollar.'],
  EMB: ['Emerging-market government bonds', 'Dollar bonds issued by emerging-market governments. Higher interest, with higher risk of losses.'],
};
// Starting global picks for each risk level (used until the visitor changes them).
const GSUGGEST = { 1: { BIL: 50, BND: 30, VT: 20 }, 2: { BIL: 25, BND: 30, VT: 45 }, 3: { VT: 45, VOO: 25, BND: 20, BIL: 10 }, 4: { VOO: 45, VXUS: 25, QQQ: 15, BND: 15 }, 5: { VOO: 40, QQQ: 25, VXUS: 20, VWO: 15 } };
const gSuggestFor = (risk, years) => GSUGGEST[years <= 3 ? Math.min(risk, 1) : years <= 5 ? Math.min(risk, 2) : risk];
const G_SHARE = { 1: 5, 2: 10, 3: 15, 4: 20, 5: 25 };
const LRS = { usd: 250000, tcsFree: 1000000, tcs: 0.2 };
const ITEM_CAP = 15; // projections never assume more than this % a year for any single choice
let GD = null, gdLoading = null;
function loadGlobal() {
  if (GD || gdLoading) return gdLoading;
  gdLoading = fetch((M?.BASE ?? window.MF_BASE ?? '') + 'data/global.json').then(r => r.ok ? r.json() : null).catch(() => null)
    .then(d => { GD = d || { markets: [], fx: {}, periods: [] }; if (!$('vPlan').hidden) renderPlan(); });
  return gdLoading;
}
const gMkt = sym => GD?.markets?.find(m => m.sym === sym);
const PI = per => GD?.periods?.indexOf(per) ?? -1;
function fxAnn(years) { const s = GD?.fx?.USD; if (!s?.length) return 0; const [d, v] = s[s.length - 1]; const o = s.find(q => q[0] >= d - years * 365.25); return o ? (Math.pow(v / o[1], 1 / years) - 1) * 100 : 0; }
const YRS = { '1Y': 1, '3Y': 3, '5Y': 5, '10Y': 10 };
// Returns a year for one period in three currencies: the listing currency, US dollars and rupees.
function gRets(m, per) {
  const t = m.tr?.per?.indexOf(per) ?? -1, i = PI(per);
  const inr = t >= 0 && m.tr.inr[t] != null ? m.tr.inr[t] : m.retInr?.[i] ?? null;
  const usd = t >= 0 && m.tr.usd[t] != null ? m.tr.usd[t] : inr == null ? null : ((1 + inr / 100) / (1 + fxAnn(YRS[per]) / 100) - 1) * 100;
  const loc = m.cur === 'USD' ? usd : m.ret?.[i] ?? null;
  return { loc, usd, inr };
}
const gRet = (sym, per) => { const m = gMkt(sym); return m ? gRets(m, per).inr : null; };
// Fund helpers (Indian funds investing in a market)
const fundsFor = mk => !mk.fund || !M ? [] : M.funds.filter(f => f.plan === 'Direct' && f.opt === 'Growth' && f.type === 'Open Ended'
  && (f.sub === 'Overseas FoF' || f.sub === 'ETFs investing overseas' || ((f.sub === 'Domestic FoF' || f.sub === 'Equity Index') && mk.k !== 'world'))
  && mk.fund.test(f.name) && !/gold|silver|mining|commodit|india\b/i.test(f.name) && !/\bex[-\s]*(japan|us\b|usa|china)/i.test(f.name)
  && (mk.k !== 'world' || !GMARKETS.some(o => o.k !== 'world' && o.fund && o.fund.test(f.name))));
const fRet = (f, per) => { const i = M.P.indexOf(per); return i >= 0 ? f.ret[i] ?? null : null; };
// One item of a pick list, whatever its kind.
function gItem(key) {
  if (key.startsWith('mf:')) { const f = M?.byCode.get(+key.slice(3)); if (!f) return null; const r5 = fRet(f, '5Y'), r3 = fRet(f, '3Y');
    return { key, kind: 'fund', name: M.shortName(f.name), sub: 'Indian fund · buy in rupees, no LRS', cur: 'INR', lrs: false, assumed: Math.min(r5 ?? r3 ?? 8, ITEM_CAP), f }; }
  const m = gMkt(key); if (!m) return null;
  const a = [gRets(m, '5Y').inr, gRets(m, '10Y').inr].filter(v => v != null);
  return { key, kind: m.kind === 'betf' ? 'bond' : m.kind, name: m.name, sub: m.sym, cur: m.cur, lrs: true, assumed: a.length ? Math.min(...a, ITEM_CAP) : 6, m };
}
function gPicks(p) { // { key: weight% } adding to 100
  const g = plan.g; let picks = g.picks && Object.keys(g.picks).length ? g.picks : gSuggestFor(p.risk, p.years);
  picks = Object.fromEntries(Object.entries(picks).filter(([k, w]) => w > 0 && (!GD || gItem(k))));
  return Object.keys(picks).length ? to100(picks) : {};
}
function globalPart(p) {
  const share = (plan.g.share ?? 0) / 100; if (!share) return { on: false, share: 0 };
  if (!GD) { loadGlobal(); return { on: true, share, exp: 0.08, picks: {} }; }
  const picks = gPicks(p); let exp = 0;
  for (const [k, w] of Object.entries(picks)) exp += w / 100 * (gItem(k)?.assumed ?? 6);
  return { on: true, share, picks, exp: exp / 100 };
}
// ---- picks shown as suggestions (1, 2, 3, 4) with the reason for each ----
function rankBy(list, val) { const v = list.map(val).filter(x => x != null).sort((a, b) => a - b); return x => { const y = val(x); if (y == null || v.length < 2) return 0.5; return v.findIndex(z => z >= y) / (v.length - 1); }; }
function gSuggest(mk, type, risk) {
  const pc = v => v == null ? '–' : (v > 0 ? '+' : '') + v.toFixed(1) + '%';
  if (type === 'bond') {
    const order = risk <= 2 ? ['BIL', 'BND', 'BNDX', 'LQD', 'EMB', 'TLT'] : risk === 3 ? ['BND', 'BIL', 'BNDX', 'LQD', 'EMB', 'TLT'] : ['BND', 'LQD', 'EMB', 'BIL', 'BNDX', 'TLT'];
    return order.filter(s => mk.bonds.includes(s) && gMkt(s)).map((s, i) => ({ key: s, tags: [i === 0 ? 'Suits your risk level' : BOND_NOTE[s][0]], why: BOND_NOTE[s][1] + ` 5-year return in rupees: ${pc(gRet(s, '5Y'))} a year.` }));
  }
  if (type === 'fund') {
    const pool = fundsFor(mk).filter(f => fRet(f, '3Y') != null || fRet(f, '5Y') != null), per = pool.filter(f => fRet(f, '5Y') != null).length >= 3 ? '5Y' : '3Y';
    if (!pool.length) return [];
    const rR = rankBy(pool, f => fRet(f, per)), rC = rankBy(pool, f => f.ter == null ? null : -f.ter), rA = rankBy(pool, f => f.aum ?? null);
    const sc = f => 0.6 * rR(f) + 0.25 * rC(f) + 0.15 * rA(f), by = fn => pool.slice().sort(fn)[0], out = [];
    const add = (f, tag, why) => { if (!f) return; const o = out.find(x => x.key === 'mf:' + f.code); if (o) { o.tags.push(tag); return; } out.push({ key: 'mf:' + f.code, tags: [tag], why }); };
    const t = by((a, b) => sc(b) - sc(a)); add(t, 'Top scored', `Best balance of past return (60%), low cost (25%) and size (15%) among ${pool.length} funds. ${per} return ${pc(fRet(t, per))} a year${t.ter != null ? ', cost ' + t.ter.toFixed(2) + '%' : ''}.`);
    const h = by((a, b) => (fRet(b, per) ?? -99) - (fRet(a, per) ?? -99)); add(h, 'Highest return', `Highest ${per} return: ${pc(fRet(h, per))} a year.`);
    const c = pool.filter(f => f.ter != null).sort((a, b) => a.ter - b.ter)[0]; add(c, 'Lowest cost', c ? `Lowest yearly cost: ${c.ter.toFixed(2)}%. Cost is taken every year, whatever the return.` : '');
    const l = by((a, b) => (b.aum ?? 0) - (a.aum ?? 0)); add(l, 'Largest', l?.aum ? `Largest fund: ₹${Math.round(l.aum).toLocaleString('en-IN')} Cr invested.` : '');
    return out.slice(0, 4);
  }
  const pool = (type === 'etf' ? mk.etfs.map(gMkt).filter(Boolean) : GD.markets.filter(m => m.kind === 'stock' && mk.countries.includes(m.country))).filter(m => gRets(m, '1Y').inr != null);
  if (!pool.length) return [];
  const r = per => m => gRets(m, per).inr, r5 = rankBy(pool, r('5Y')), r3 = rankBy(pool, r('3Y')), r1 = rankBy(pool, r('1Y'));
  const sc = m => 0.5 * r5(m) + 0.3 * r3(m) + 0.2 * r1(m), out = [];
  const add = (m, tag, why) => { if (!m) return; const o = out.find(x => x.key === m.sym); if (o) { o.tags.push(tag); o.why += ' ' + why; return; } out.push({ key: m.sym, tags: [tag], why }); };
  const top = pool.slice().sort((a, b) => sc(b) - sc(a));
  add(top[0], 'Top scored', `Ranks first when 5-, 3- and 1-year returns in rupees are weighed together (50/30/20): ${pc(r('5Y')(top[0]))}, ${pc(r('3Y')(top[0]))} and ${pc(r('1Y')(top[0]))}.`);
  const h = pool.slice().sort((a, b) => (r('5Y')(b) ?? -99) - (r('5Y')(a) ?? -99))[0]; add(h, 'Highest 5-yr return', `Best 5-year return in rupees among ${pool.length}: ${pc(r('5Y')(h))} a year.`);
  const cons = pool.filter(m => ['1Y', '3Y', '5Y'].every(p => (r(p)(m) ?? -1) > 0)).sort((a, b) => { const s = m => Math.max(r('1Y')(m), r('3Y')(m), r('5Y')(m)) - Math.min(r('1Y')(m), r('3Y')(m), r('5Y')(m)); return s(a) - s(b); })[0];
  add(cons, 'Most consistent', 'Positive over 1, 3 and 5 years, with the smallest gap between those returns.');
  if (type === 'etf') { const b = pool.find(m => BROAD.has(m.sym)); add(b, 'Broadest', 'Covers the widest spread of companies in this market, so one company matters less.'); }
  for (const m of top) { if (out.length >= 4) break; if (!out.some(x => x.key === m.sym)) add(m, 'Also strong', `Next best overall score: 5 years ${pc(r('5Y')(m))} a year.`); }
  return out.slice(0, 4);
}
// ---- currency chain: rupees -> US dollars -> the currency of the chosen market ----
const CURINFO = { USD: ['$', 'US dollar'], EUR: ['€', 'euro'], GBP: ['£', 'British pound'], JPY: ['¥', 'Japanese yen'], HKD: ['HK$', 'Hong Kong dollar'], CNY: ['CN¥', 'Chinese yuan'],
  TWD: ['NT$', 'Taiwan dollar'], KRW: ['₩', 'Korean won'], AUD: ['A$', 'Australian dollar'], SGD: ['S$', 'Singapore dollar'], CAD: ['C$', 'Canadian dollar'], CHF: ['CHF ', 'Swiss franc'],
  BRL: ['R$', 'Brazilian real'], IDR: ['Rp ', 'Indonesian rupiah'], INR: ['₹', 'Indian rupee'] };
const LIVEFX = { r: null, at: 0, busy: false };
async function pullLiveFx() { // reference (mid-market) rates, the same feed as the home page's rupee rates
  if (LIVEFX.busy || Date.now() - LIVEFX.at < 60000) return; LIVEFX.busy = true;
  try { const r = await fetch('https://api.coinbase.com/v2/exchange-rates?currency=INR', { cache: 'no-store' }); if (r.ok) { const rates = (await r.json()).data?.rates || {}; const fx = {}; for (const c of Object.keys(CURINFO)) if (+rates[c] > 0) fx[c] = 1 / +rates[c]; if (fx.USD) { LIVEFX.r = fx; LIVEFX.at = Date.now(); } } } catch {}
  LIVEFX.busy = false; if (!$('vPlan').hidden && plan.tab === 'gl') renderPlan();
}
const inrPer = c => c === 'INR' ? 1 : LIVEFX.r?.[c] ?? (GD?.fx?.[c]?.length ? GD.fx[c][GD.fx[c].length - 1][1] : null);
function fxChange(c, years = 1) { const s = GD?.fx?.[c]; if (!s?.length) return null; const [d, v] = s[s.length - 1]; const old = s.find(q => q[0] >= d - years * 365.25); return old ? (v / old[1] - 1) * 100 : null; }
const fmtCur = (v, c) => { if (v == null || !isFinite(v)) return '–'; const z = v >= 1000 || ['JPY', 'KRW', 'IDR'].includes(c); return CURINFO[c][0] + v.toLocaleString('en-IN', { maximumFractionDigits: z ? 0 : 2, minimumFractionDigits: z ? 0 : 2 }); };
const fxNote = () => `<p class="gfxnote"><b>Exchange rate disclaimer:</b> The rates shown are indicative mid-market reference rates${LIVEFX.r ? ' (refreshed about every minute)' : GD?.fx?.USD ? ' as of ' + new Date(GD.fx.USD[GD.fx.USD.length - 1][0] * 864e5).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : ''}, sourced from third-party data providers, and are provided for information only. They are not a quote or an offer to buy or sell any currency. The rate applied to your transaction will be set by your bank, authorised dealer or investment platform, will usually include a mark-up and charges, and may differ materially from the rate shown. Rates may be delayed and can change without notice. FundVaani does not provide foreign exchange or remittance services and accepts no liability for decisions made on the basis of these rates.</p>`;
function fxChain(amt, c) {
  const usd = inrPer('USD'), loc = inrPer(c); if (!usd || !loc) return '<p class="meta">Exchange rates are loading…</p>';
  const mv = v => v == null ? 'moved (no data)' : Math.abs(v) < 0.05 ? 'was unchanged' : v > 0 ? `<b class="neg">fell ${(v / (1 + v / 100)).toFixed(1)}%</b>` : `<b class="pos">rose ${(-v / (1 + v / 100)).toFixed(1)}%</b>`;
  const inUsd = amt / usd;
  return `<div class="gchain"><div><span class="meta">You pay</span><b>${rupee(amt)}</b></div><i aria-hidden="true">→</i><div><span class="meta">In US dollars</span><b>${fmtCur(inUsd, 'USD')}</b></div>${c !== 'USD' ? `<i aria-hidden="true">→</i><div><span class="meta">In ${CURINFO[c][1]}</span><b>${fmtCur(amt / loc, c)}</b></div>` : ''}</div>
    <p class="meta">$1 = ₹${usd.toFixed(2)}${c !== 'USD' ? ` · $1 = ${fmtCur(usd / loc, c)} · ${CURINFO[c][0].trim()}1 = ₹${loc < 1 ? loc.toFixed(4) : loc.toFixed(2)}` : ''}. In the last year the rupee ${mv(fxChange('USD'))} against the US dollar${c !== 'USD' ? ` and ${mv(fxChange(c))} against the ${CURINFO[c][1]}` : ''}. A weaker rupee makes money held abroad worth more in rupees; a stronger rupee, less. If the rupee moves 5%, ${fmtCur(inUsd, 'USD')} is worth ${rupee(inUsd * usd * 1.05)} (weaker) or ${rupee(inUsd * usd * 0.95)} (stronger).</p>`;
}
// ---- the Global tab ----
function renderGlobalTab(p, gl) {
  const box = $('pGlobal'); if (!box) return;
  if (!GD) { loadGlobal(); box.innerHTML = '<p class="meta">Loading world market data…</p>'; return; }
  pullLiveFx();
  const g = plan.g, mk = GMARKETS.find(x => x.k === (g.mk || 'us')) || GMARKETS[0];
  const types = GTYPES.filter(([t]) => t === 'stock' ? GD.markets.some(m => m.kind === 'stock' && mk.countries.includes(m.country)) : t === 'etf' ? mk.etfs.some(gMkt) : t === 'bond' ? mk.bonds.some(gMkt) : fundsFor(mk).length);
  const type = types.some(([t]) => t === g.type) ? g.type : (types.find(([t]) => t === 'etf') || types[0])?.[0]; // ETFs first: the simplest way in
  const sipG = p.sip * gl.share, lumpG = p.lump * gl.share, picks = gl.on ? gl.picks : gPicks(p), per = g.per || '5Y';
  const pc = v => v == null ? '–' : (v > 0 ? '+' : '') + v.toFixed(1) + '%';
  const inPicks = k => picks[k] != null;
  const btn = k => `<button type="button" class="gadd${inPicks(k) ? ' on' : ''}" data-gadd="${k}">${inPicks(k) ? '✓ Added' : '+ Add'}</button>`;
  // header: share and currency chain for this market
  let head = gl.on ? `<div class="rgrid gsplit"><div><span class="meta">India each month</span><b>${rupee(p.sip - sipG)}</b></div><div><span class="meta">Abroad each month</span><b>${rupee(sipG)}</b></div>${lumpG ? `<div><span class="meta">One-time abroad</span><b>${lakhCr(lumpG)}</b></div>` : ''}<div><span class="meta">Abroad: return assumed</span><b>${(gl.exp * 100).toFixed(1)}% a year</b></div></div>`
    : `<p class="ginfo">Move <b>Share abroad</b> (left) above 0% to put part of your plan into the markets below. You can explore them and the currency converter now; items marked ✓ are the suggested starting picks for your risk level.</p>`;
  const fxc = mk.cur;
  const fxBox = `<div class="gfx"><h3 class="iph3">Your rupees in ${mk.name}</h3><div class="gfxin"><label><span>Amount (₹)</span><input id="pGFxAmt" type="number" inputmode="numeric" min="0" step="500" value="${Math.round(g.fxAmt ?? (sipG || 10000))}"></label></div><div class="gfxout">${fxChain(Math.max(0, g.fxAmt ?? (sipG || 10000)), fxc)}</div>${fxNote()}</div>`;
  // market tabs, type tabs
  const nIn = m => Object.keys(picks).filter(k => { const it = gItem(k); if (!it) return false; if (it.kind === 'fund') return m.fund && m.fund.test(it.f.name); return m.countries.includes(it.m.country) || m.etfs.includes(k) || m.bonds.includes(k); }).length;
  const mtabs = `<div class="gmk" role="tablist" aria-label="Market">${GMARKETS.filter(m => m.countries.length || m.etfs.length).map(m => `<button type="button" data-gmk="${m.k}" class="${m === mk ? 'on' : ''}">${m.name}${nIn(m) ? ` <em>${nIn(m)}</em>` : ''}</button>`).join('')}</div>`;
  const ttabs = `<div class="seg gty" role="tablist">${types.map(([t, l]) => `<button type="button" data-gty="${t}" class="${t === type ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  // suggestions
  const sug = type ? gSuggest(mk, type, p.risk) : [];
  const cardOf = s => { const it = gItem(s.key); if (!it) return ''; const R = it.m ? gRets(it.m, per) : null;
    return `<div class="gcard"><span class="tags">${s.tags.map(t => `<em>${t}</em>`).join('')}</span><b>${M.esc(it.name)}</b><small>${M.esc(it.sub)}${it.m ? ' · ' + it.m.cur : ''}</small>
      ${R ? `<span class="g3">${per}: <span class="${M.cls(R.loc)}">${pc(R.loc)}</span> ${it.m.cur} · <span class="${M.cls(R.usd)}">${pc(R.usd)}</span> $ · <b class="${M.cls(R.inr)}">${pc(R.inr)}</b> ₹ a year</span>` : `<span class="g3">${['1Y', '3Y', '5Y'].map(q => `${q} <b class="${M.cls(fRet(it.f, q))}">${pc(fRet(it.f, q))}</b>`).join(' · ')} in ₹</span>`}
      <p class="gwhy">${M.esc(s.why)}</p>${btn(s.key)}${it.kind === 'fund' ? ` <button type="button" class="link" data-gfund="${it.f.code}">Details ›</button>` : ''}</div>`; };
  const sugHtml = sug.length ? `<h3 class="iph3">Suggestions</h3>${type === 'stock' ? '<p class="warn">A single company can fall much further than a fund. If you buy individual shares, keep each one a small part of your plan.</p>' : ''}<div class="gcards">${sug.map(cardOf).join('')}</div>` : '';
  // full list
  let rows = [];
  if (type === 'fund') rows = fundsFor(mk).sort((a, b) => (fRet(b, '5Y') ?? fRet(b, '3Y') ?? -99) - (fRet(a, '5Y') ?? fRet(a, '3Y') ?? -99)).map(f => `<tr><td><b>${M.esc(M.shortName(f.name))}</b><small>${M.esc(f.sub)}${f.ter != null ? ' · cost ' + f.ter.toFixed(2) + '%' : ''}</small></td>${['1Y', '3Y', '5Y'].map(q => `<td class="n ${M.cls(fRet(f, q))}">${pc(fRet(f, q))}</td>`).join('')}<td class="n">${btn('mf:' + f.code)}</td></tr>`);
  else if (type) {
    const list = type === 'stock' ? GD.markets.filter(m => m.kind === 'stock' && mk.countries.includes(m.country)) : (type === 'etf' ? mk.etfs : mk.bonds).map(gMkt).filter(Boolean);
    rows = list.sort((a, b) => (gRets(b, per).inr ?? -99) - (gRets(a, per).inr ?? -99)).map(m => { const R = gRets(m, per);
      return `<tr><td><b>${M.esc(m.name)}</b><small>${m.sym} · ${m.country}${type === 'bond' && BOND_NOTE[m.sym] ? ' · ' + BOND_NOTE[m.sym][0] : ''} · last ${fmtCur(m.last, m.cur)}</small></td><td class="n ${M.cls(R.loc)}">${pc(R.loc)}</td><td class="n ${M.cls(R.usd)}">${pc(R.usd)}</td><td class="n ${M.cls(R.inr)}"><b>${pc(R.inr)}</b></td><td class="n">${btn(m.sym)}</td></tr>`; });
  }
  const perSel = type === 'fund' ? '' : `<div class="seg gper" role="group" aria-label="Period">${['1Y', '3Y', '5Y', '10Y'].map(q => `<button type="button" data-gper="${q}" class="${q === per ? 'on' : ''}">${q}</button>`).join('')}</div>`;
  const thead = type === 'fund' ? '<th class="n">1Y</th><th class="n">3Y</th><th class="n">5Y</th>' : `<th class="n">${mk.cur === 'USD' ? '$' : 'Local'}</th><th class="n">$</th><th class="n">₹</th>`;
  const listHtml = rows.length ? `<h3 class="iph3">All ${GTYPES.find(t => t[0] === type)[1].toLowerCase()} for ${mk.name} ${perSel}</h3><div class="tw"><table class="rtab btab gtab"><thead><tr><th>Name</th>${thead}<th></th></tr></thead><tbody>${rows.join('')}</tbody></table></div>
    <p class="meta">${type === 'fund' ? 'Indian mutual funds that invest in this market: you invest in rupees through any mutual fund app. No LRS, no TCS, nothing to report in Schedule FA. Some pause new money because of the industry\'s overseas investment limit; check before you start.' : `Returns a year over ${per}: in the listing currency, in US dollars and in rupees. ${type === 'stock' ? 'Shares are price returns before dividends.' : 'ETFs and bonds include dividends and interest where the data has them.'} Bought through an overseas account under LRS.`}</p>`
    : `<p class="meta">Nothing in our data for this part of ${mk.name}.${type === 'bond' ? ' See USA or Whole world for bond funds.' : ''}</p>`;
  // the visitor's global picks
  let mine = '';
  if (gl.on && Object.keys(picks).length) {
    const usdR = inrPer('USD'); let lrsMonth = 0;
    const prow = Object.entries(picks).sort((a, b) => b[1] - a[1]).map(([k, w]) => { const it = gItem(k); if (!it) return ''; const amt = sipG * w / 100; if (it.lrs) lrsMonth += amt; const loc = inrPer(it.cur);
      return `<div class="mrow"><span class="mname"><b>${M.esc(it.name)}</b><small>${M.esc(it.sub)} · assumes ${it.assumed.toFixed(1)}% a year</small></span>
        <span class="gamt">${rupee(amt)}${usdR ? ` · ${fmtCur(amt / usdR, 'USD')}` : ''}${it.cur !== 'USD' && it.cur !== 'INR' && loc ? ` · ${fmtCur(amt / loc, it.cur)}` : ''}<small>a month → could be ${lakhCr(fv(amt, lumpG * w / 100, it.assumed / 100, p.years))} in ${p.years} yrs</small></span>
        <span class="mstep"><button type="button" class="ms" data-gk="${k}" data-gd="-5" aria-label="Less">−</button><input type="number" class="gpct" data-gk="${k}" min="0" max="100" value="${w}" aria-label="Share %"><span class="pc">%</span><button type="button" class="ms" data-gk="${k}" data-gd="5" aria-label="More">+</button></span>
        <button type="button" class="mx" data-grm="${k}" aria-label="Remove">×</button></div>`; }).join('');
    const yrs = p.years, fvG = fv(sipG, lumpG, gl.exp, yrs), inv = sipG * 12 * yrs + lumpG;
    const yr1 = lrsMonth * 12 + lumpG * (Object.entries(picks).filter(([k]) => gItem(k)?.lrs).reduce((a, [, w]) => a + w, 0) / 100);
    const over = Math.max(0, yr1 - LRS.tcsFree), usdYr = usdR ? yr1 / usdR : null;
    mine = `<div class="gmine"><div class="medit-h"><span><b>${g.picks && Object.keys(g.picks).length ? 'Your global picks' : 'Suggested global picks'}</b> · ${Object.keys(picks).length} choices. Add from any market below; shares rebalance to 100%.</span>${g.picks && Object.keys(g.picks).length ? '<button type="button" class="ghost sm" id="pGReset">Back to suggested</button>' : ''}</div>${prow}
      <div class="rgrid gproj"><div><span class="meta">Abroad: you invest</span><b>${lakhCr(inv)}</b></div><div><span class="meta">Could grow to</span><b class="up">${lakhCr(fvG)}</b>${usdR ? `<small class="meta">about ${fmtCur(fvG / usdR, 'USD')} at today's rate</small>` : ''}</div><div><span class="meta">Range</span><b class="rng">${lakhCr(fv(sipG, lumpG, Math.max(gl.exp - 0.03, 0), yrs))} – ${lakhCr(fv(sipG, lumpG, gl.exp + 0.03, yrs))}</b></div></div>
      <p class="meta">Each choice assumes the lower of its 5- and 10-year returns in rupees, capped at ${ITEM_CAP}% a year (exceptional past runs rarely repeat). Past returns are not a promise.</p>
      <h3 class="iph3">LRS check, first year</h3><ul class="gcheck">
        <li>Sent abroad under LRS (stocks, ETFs, bonds): <b>${lakhCr(yr1)}</b>${usdYr != null ? ` (about ${fmtCur(usdYr, 'USD')})` : ''} a year. Limit: <b>$2,50,000 per person per financial year</b>, all purposes together. ${usdYr != null ? (usdYr > LRS.usd ? '<b class="neg">Above the limit.</b>' : '✓ Within the limit.') : ''}</li>
        <li>TCS: none on the first <b>₹10 lakh</b> a financial year (all LRS remittances together); <b>20%</b> above that for investment. ${over > 0 ? `<b>About ${rupee(over * LRS.tcs)}</b> on ${lakhCr(over)}; adjusted against your income tax (or refunded) when you file your return.` : '✓ Under ₹10 lakh, so no TCS (if you send nothing else abroad).'} Indian funds are not counted: they need no LRS.</li>
      </ul></div>`;
  }
  const rules = `<details class="grules"><summary>Rules, tax and reporting for investing abroad</summary><ul class="gcheck">
      <li><b>How:</b> open an international investing account (a global broker, an Indian app that partners with one, or a GIFT City platform). Money goes out under the Liberalised Remittance Scheme; buying listed foreign shares, ETFs and bonds is "overseas portfolio investment" under the Overseas Investment Rules, 2022. Margin trading and derivatives on foreign exchanges are not allowed.</li>
      <li><b>Capital gains:</b> foreign shares and ETFs held over 24 months: 12.5% (no indexation, no ₹1.25 lakh exemption). Within 24 months: your slab rate. Indian international funds: also 12.5% after 24 months.</li>
      <li><b>Dividends:</b> taxed at your slab. The US keeps 25% for Indian residents under the tax treaty; claim credit in India with Form 67.</li>
      <li><b>Schedule FA:</b> report foreign holdings in your income-tax return every year (calendar year). Non-disclosure can attract a ₹10 lakh penalty under the Black Money Act; foreign assets other than property worth up to ₹20 lakh in total face no penalty or prosecution, but should still be reported.</li>
      <li><b>US estate tax:</b> non-US persons can owe US estate tax (up to 40%) on US-listed assets above $60,000. Ireland-listed (UCITS) versions of the same index funds, listed in London, are not US assets and pay 15% US tax on dividends inside the fund instead of 25%. Examples: VWRA (world), CSPX (S&P 500), CNDX (Nasdaq 100), EIMI (emerging markets), IB01 (US T-bills).</li></ul></details>`;
  box.innerHTML = head + mine + fxBox + `<h2 class="gh2">Choose by market</h2>` + mtabs + ttabs + sugHtml + listHtml + rules +
    `<p class="meta gdisc"><b>Disclaimer:</b> This section is general and educational information. It is not investment, tax, legal or foreign-exchange advice, and not a recommendation or solicitation to buy or sell any security or fund. "Suggestions" are mechanical rankings of past data with the stated reasons, not endorsements. Overseas investments carry market, currency, liquidity, regulatory and tax risks, and past returns do not indicate future returns. Limits and rules under FEMA, the Liberalised Remittance Scheme, the Overseas Investment Rules and the Income-tax Act may change. Please consult a SEBI-registered investment adviser and a chartered accountant, and confirm current requirements with your authorised dealer bank, before investing abroad.</p>`;
}
function setGPick(k, v, p) { // set one pick's share; the others rebalance to 100
  const cur = { ...gPicks(p) }; v = Math.max(0, Math.min(100, Math.round(v)));
  if (v === 0) { delete cur[k]; plan.g.picks = Object.keys(cur).length ? to100(cur) : {}; return; }
  const others = Object.keys(cur).filter(x => x !== k), rest = others.reduce((a, x) => a + cur[x], 0), out = { [k]: v };
  if (v >= 100 || !others.length) { plan.g.picks = { [k]: 100 }; return; }
  others.forEach(x => out[x] = rest > 0 ? cur[x] * (100 - v) / rest : (100 - v) / others.length);
  plan.g.picks = Object.fromEntries(Object.entries(to100(out)).filter(([, w]) => w > 0));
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
      <span class="slot-n"><b>${w}%</b> · ${rupee(p.sip * (1 - (plan.g.share || 0) / 100) * w / 100)}/month · past median ${s.exp == null ? '–' : s.exp.toFixed(1) + '% a year (' + s.basis + ')'}</span></div>
      ${SLOTS[k].note ? `<p class="meta snote">${SLOTS[k].note}</p>` : ''}
      ${s.opts?.length ? `<p class="meta">Pick a fund for this part. ${s.n} funds in this category; these stand out:</p><div class="alts">${s.opts.map(o => { const f = o.f;
        return `<button type="button" class="alt${f === ch ? ' on' : ''}" data-slot="${k}" data-pick="${f.code}" aria-pressed="${f === ch}">
          <span class="tags">${o.tags.map(t => `<em>${t}</em>`).join('')}</span><b>${M.esc(M.shortName(f.name))}</b>
          <span class="am">${per} ${pc(f.ret[s.ix])} a year${f.ter != null ? ' · cost ' + f.ter.toFixed(2) + '%' : ''}${f.risk?.[1] != null ? ' · Sharpe ' + f.risk[1].toFixed(2) : ''}${f.aum ? ' · ₹' + Math.round(f.aum).toLocaleString('en-IN') + ' Cr' : ''}</span>
          <span class="view" data-code="${f.code}">Details ›</span></button>`; }).join('')}</div>` : '<p class="meta">No fund with enough history in this category yet.</p>'}</div>`; }).join('')
    + '<p class="meta">Past returns are not a promise. "Top scored" is a mechanical score of past return, return for the risk taken and cost (<a href="about.html">how</a>), not a recommendation. Tap a fund to choose it; "Details" opens its full page.</p>';
  // India / Global tabs
  $('pTabs').querySelectorAll('[data-pt]').forEach(b => { const on = b.dataset.pt === plan.tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
  $('pTabInAmt').textContent = rupee(p.sip * (1 - gl.share)) + '/mo'; $('pTabGlAmt').textContent = gl.on ? rupee(p.sip * gl.share) + '/mo' : 'explore';
  $('pTabIn').hidden = plan.tab !== 'in'; $('pTabGl').hidden = plan.tab !== 'gl';
  $('pGShareO').textContent = (plan.g.share || 0) ? plan.g.share + '%' : '0% (India only)'; $('pGShare').value = plan.g.share || 0;
  if (plan.tab === 'gl') renderGlobalTab(p, gl);
  try { localStorage.setItem('mft:plan', JSON.stringify(p)); } catch {}
}

function initPlan() {
  try { const p = JSON.parse(localStorage.getItem('mft:plan')); if (p) { $('pSip').value = p.sip; $('pLump').value = p.lump; $('pYears').value = p.years; plan.risk = p.risk || 3; $('pGoal').value = p.goal || ''; plan.custom = p.custom && typeof p.custom === 'object' ? p.custom : null; plan.pick = p.pick || {}; if (p.g && typeof p.g === 'object') plan.g = { share: Math.max(0, Math.min(50, +p.g.share || 0)), picks: p.g.picks && typeof p.g.picks === 'object' ? p.g.picks : null, mk: p.g.mk || 'us', type: p.g.type || null, per: p.g.per || '5Y', fxAmt: null }; if (p.tab === 'gl') plan.tab = 'gl'; } } catch {}
  if (plan.g.share || plan.tab === 'gl') loadGlobal();
  $('planForm').addEventListener('input', renderPlan);
  $('planForm').addEventListener('submit', e => e.preventDefault());
  $('pRisk').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { plan.risk = +b.dataset.r; renderPlan(); } });
  $('pTabs').addEventListener('click', e => { const b = e.target.closest('[data-pt]'); if (!b) return; plan.tab = b.dataset.pt; if (plan.tab === 'gl') loadGlobal(); renderPlan(); });
  $('pGShare').addEventListener('input', e => { plan.g.share = +e.target.value; if (plan.g.share) loadGlobal(); });
  const gp = $('pGlobal');
  gp.addEventListener('click', e => {
    const t = e.target.closest('button'); if (!t) return; const p = readPlan();
    if (t.dataset.gfund) { M.openFund(t.dataset.gfund); return; }
    if (t.dataset.gmk) { plan.g.mk = t.dataset.gmk; plan.g.type = null; }
    else if (t.dataset.gty) plan.g.type = t.dataset.gty;
    else if (t.dataset.gper) plan.g.per = t.dataset.gper;
    else if (t.dataset.gadd) { const k = t.dataset.gadd, cur = gPicks(p), was = plan.g.share; if (!was) plan.g.share = G_SHARE[p.risk];
      if (cur[k] != null) { if (was) setGPick(k, 0, p); } else { plan.g.picks = { ...cur }; setGPick(k, Object.keys(cur).length ? 10 : 100, p); } }
    else if (t.dataset.grm) setGPick(t.dataset.grm, 0, p);
    else if (t.dataset.gd) { const cur = gPicks(p); plan.g.picks = { ...cur }; setGPick(t.dataset.gk, (cur[t.dataset.gk] || 0) + +t.dataset.gd, p); }
    else if (t.id === 'pGReset') plan.g.picks = null;
    else return;
    const y = scrollY; renderPlan(); scrollTo(0, y);
  });
  gp.addEventListener('change', e => { const i = e.target.closest('.gpct'); if (!i) return; const p = readPlan(); plan.g.picks = { ...gPicks(p) }; setGPick(i.dataset.gk, +i.value || 0, p); renderPlan(); });
  gp.addEventListener('input', e => { if (e.target.id !== 'pGFxAmt') return; plan.g.fxAmt = Math.max(0, +e.target.value || 0); const mk = GMARKETS.find(x => x.k === (plan.g.mk || 'us')) || GMARKETS[0]; gp.querySelector('.gfxout').innerHTML = fxChain(plan.g.fxAmt, mk.cur); });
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

// The number beside "My money": everything saved there (watchlist, holdings, baskets).
function mmCount() {
  const n = k => { try { const v = JSON.parse(localStorage.getItem('mft:' + k)); return Array.isArray(v) ? v.length : 0; } catch { return 0; } };
  const c = n('watch') + n('portfolio') + n('baskets');
  const el = $('bCount'); if (el) el.textContent = c ? `(${c})` : '';
}
addEventListener('mft:saved', mmCount);
addEventListener('storage', mmCount);
function renderList() {
  mmCount();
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

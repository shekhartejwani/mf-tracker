// Calculators: SIP with yearly step-up, lump sum, retirement corpus, SWP (monthly withdrawals) and goal planner.
// All maths runs in the browser. Returns entered are assumptions, not predictions.
{
const $ = id => document.getElementById(id);
const rupee = v => { const a = Math.abs(v), s = v < 0 ? '−' : ''; return a >= 1e7 ? s + '₹' + (a / 1e7).toFixed(2) + ' Cr' : a >= 1e5 ? s + '₹' + (a / 1e5).toFixed(2) + ' L' : s + '₹' + Math.round(a).toLocaleString('en-IN'); };
const mrate = r => Math.pow(1 + r / 100, 1 / 12) - 1; // yearly % -> monthly rate
const store = { get(k) { try { return JSON.parse(localStorage.getItem('mft:' + k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem('mft:' + k, JSON.stringify(v)); } catch {} } };

const F = (id, label, val, opt = {}) => ({ id, label, val, ...opt });
const CALCS = {
  sip: { name: 'SIP', fields: [F('amt', 'Monthly SIP (₹)', 10000, { step: 500 }), F('yrs', 'Years', 15, { min: 1, max: 40 }), F('ret', 'Expected return (% a year)', 12, { step: 0.5 }), F('step', 'Increase SIP every year by (%)', 10, { step: 1, min: 0 })],
    run(v) {
      const r = mrate(v.ret); let bal = 0, inv = 0, amt = v.amt; const val = [[0, 0]], invs = [[0, 0]];
      for (let m = 1; m <= v.yrs * 12; m++) { bal = (bal + amt) * (1 + r); inv += amt; if (m % 12 === 0) { val.push([m / 12, bal]); invs.push([m / 12, inv]); amt *= 1 + v.step / 100; } }
      return { cards: [['You invest', rupee(inv)], ['Value after ' + v.yrs + ' years', rupee(bal), 'big'], ['Gain', rupee(bal - inv), 'up']],
        series: [{ pts: invs, color: 'var(--mute)', dash: true, width: 1.5 }, { pts: val, color: 'var(--upbar)', width: 2.5 }], fmt: 'Year {t}: {1} (invested {0})',
        note: v.step ? `Your SIP starts at ${rupee(v.amt)} a month and rises ${v.step}% each year, reaching ${rupee(v.amt * Math.pow(1 + v.step / 100, v.yrs - 1))} in the last year.` : 'A fixed monthly SIP. Try a yearly step-up: raising the SIP with your salary makes a big difference.' };
    } },
  lump: { name: 'Lump sum', fields: [F('amt', 'One-time amount (₹)', 100000, { step: 1000 }), F('yrs', 'Years', 10, { min: 1, max: 40 }), F('ret', 'Expected return (% a year)', 12, { step: 0.5 })],
    run(v) {
      const pts = [], inv = []; for (let y = 0; y <= v.yrs; y++) { pts.push([y, v.amt * Math.pow(1 + v.ret / 100, y)]); inv.push([y, v.amt]); }
      const fv = pts[pts.length - 1][1];
      return { cards: [['You invest', rupee(v.amt)], ['Value after ' + v.yrs + ' years', rupee(fv), 'big'], ['Gain', rupee(fv - v.amt), 'up']],
        series: [{ pts: inv, color: 'var(--mute)', dash: true, width: 1.5 }, { pts, color: 'var(--upbar)', width: 2.5 }], fmt: 'Year {t}: {1}',
        note: `Money grows about ${(fv / v.amt).toFixed(1)}× at ${v.ret}% a year. At this rate it doubles roughly every ${(72 / v.ret).toFixed(1)} years (rule of 72).` };
    } },
  retire: { name: 'Retirement', fields: [F('age', 'Your age now', 30, { min: 18, max: 70 }), F('rage', 'Retire at age', 60, { min: 30, max: 80 }), F('life', 'Plan until age', 85, { min: 60, max: 100 }),
      F('exp', 'Monthly expenses today (₹)', 50000, { step: 1000 }), F('inf', 'Inflation (% a year)', 6, { step: 0.5 }), F('ret', 'Return before retiring (% a year)', 11, { step: 0.5 }),
      F('ret2', 'Return after retiring (% a year)', 7, { step: 0.5 }), F('have', 'Savings you already have (₹)', 500000, { step: 10000, min: 0 })],
    run(v) {
      const n = Math.max(1, v.rage - v.age), m = Math.max(1, v.life - v.rage);
      const expR = v.exp * Math.pow(1 + v.inf / 100, n) * 12; // first-year expenses at retirement
      const r = v.ret2 / 100, g = v.inf / 100;
      const corpus = Math.abs(r - g) < 1e-6 ? expR * m : expR * (1 - Math.pow((1 + g) / (1 + r), m)) / (r - g) * (1 + r);
      const haveFV = v.have * Math.pow(1 + v.ret / 100, n), gap = Math.max(0, corpus - haveFV), rm = mrate(v.ret);
      const sip = gap > 0 ? gap * rm / ((Math.pow(1 + rm, n * 12) - 1) * (1 + rm)) : 0;
      // Path: build-up with the SIP, then withdrawals that rise with inflation.
      const pts = []; let bal = v.have, need = expR;
      for (let y = 0; y <= n + m; y++) {
        pts.push([y, Math.max(0, bal)]);
        if (y < n) for (let k = 0; k < 12; k++) bal = (bal + sip) * (1 + rm); else { bal = (bal - need) * (1 + r); need *= 1 + g; }
      }
      return { cards: [['Corpus needed at ' + v.rage, rupee(corpus), 'big'], ['Monthly SIP needed from today', rupee(sip), 'up'], ['Expenses at retirement', rupee(expR / 12) + ' a month']],
        series: [{ pts, color: 'var(--upbar)', width: 2.5 }], fmt: 'Year {t} from now: {0}',
        note: `Your ${rupee(v.exp)} monthly expenses become about ${rupee(expR / 12)} a month by age ${v.rage} at ${v.inf}% inflation. The corpus pays that, rising with inflation, until age ${v.life}. ${v.have ? `Your current savings grow to about ${rupee(haveFV)} by then.` : ''}` };
    } },
  swp: { name: 'SWP', fields: [F('corp', 'Amount invested (₹)', 5000000, { step: 10000 }), F('wd', 'Monthly withdrawal (₹)', 30000, { step: 1000 }), F('ret', 'Expected return (% a year)', 8, { step: 0.5 }), F('yrs', 'Show for years', 25, { min: 1, max: 50 }), F('inc', 'Raise withdrawal every year by (%)', 0, { step: 1, min: 0 })],
    run(v) {
      const r = mrate(v.ret); let bal = v.corp, wd = v.wd, total = 0, endM = null; const pts = [[0, bal]];
      for (let mo = 1; mo <= v.yrs * 12; mo++) { if (bal <= 0) { endM ??= mo; bal = 0; } else { const w = Math.min(wd, bal); bal = (bal - w) * (1 + r); total += w; } if (mo % 12 === 0) { pts.push([mo / 12, bal]); wd *= 1 + v.inc / 100; } }
      return { cards: [['Total withdrawn', rupee(total)], ['Left after ' + v.yrs + ' years', rupee(bal), 'big'], ['Money lasts', endM ? `${Math.floor((endM - 1) / 12)} y ${(endM - 1) % 12} m` : `${v.yrs}+ years`, endM ? 'dn' : 'up']],
        series: [{ pts, color: 'var(--upbar)', width: 2.5 }], fmt: 'Year {t}: {0} left',
        note: `A systematic withdrawal plan (SWP) pays you a fixed amount each month from your investment. Withdrawing ${(v.wd * 12 / v.corp * 100).toFixed(1)}% a year against an expected ${v.ret}% return.` };
    } },
  goal: { name: 'Goal', fields: [F('tgt', 'Goal amount in today’s money (₹)', 2500000, { step: 10000 }), F('yrs', 'Years to goal', 10, { min: 1, max: 40 }), F('inf', 'Inflation (% a year)', 6, { step: 0.5 }), F('ret', 'Expected return (% a year)', 12, { step: 0.5 })],
    run(v) {
      const fut = v.tgt * Math.pow(1 + v.inf / 100, v.yrs), rm = mrate(v.ret), n = v.yrs * 12;
      const sip = fut * rm / ((Math.pow(1 + rm, n) - 1) * (1 + rm)), lump = fut / Math.pow(1 + v.ret / 100, v.yrs);
      const pts = [], inv = []; let bal = 0;
      for (let mo = 0; mo <= n; mo++) { if (mo % 12 === 0) { pts.push([mo / 12, bal]); inv.push([mo / 12, sip * mo]); } bal = (bal + sip) * (1 + rm); }
      return { cards: [['Goal in future money', rupee(fut)], ['Monthly SIP needed', rupee(sip), 'big'], ['Or one-time amount today', rupee(lump)]],
        series: [{ pts: inv, color: 'var(--mute)', dash: true, width: 1.5 }, { pts, color: 'var(--upbar)', width: 2.5 }], fmt: 'Year {t}: {1} (invested {0})',
        note: `${rupee(v.tgt)} today will cost about ${rupee(fut)} in ${v.yrs} years at ${v.inf}% inflation.` };
    } },
  dvr: { name: 'Direct vs Regular', fields: [F('sip', 'Monthly SIP (₹)', 10000, { step: 500, min: 0 }), F('lump', 'One-time amount (₹)', 0, { step: 1000, min: 0 }), F('yrs', 'Years', 20, { min: 1, max: 40 }),
      F('ret', 'Fund return before costs (% a year)', 13, { step: 0.5 }), F('ted', 'Direct plan expense ratio (%)', 0.7, { step: 0.05, min: 0 }), F('ter', 'Regular plan expense ratio (%)', 1.7, { step: 0.05, min: 0 })],
    run(v) {
      // Same fund, same portfolio: the only difference is the yearly cost taken out of the NAV.
      const grow = c => { const r = mrate(v.ret - c); let bal = v.lump; const pts = [[0, bal]]; for (let m = 1; m <= v.yrs * 12; m++) { bal = (bal + v.sip) * (1 + r); if (m % 12 === 0) pts.push([m / 12, bal]); } return pts; };
      const d = grow(v.ted), r = grow(v.ter), dv = d.at(-1)[1], rv = r.at(-1)[1], inv = v.lump + v.sip * 12 * v.yrs, gap = dv - rv;
      return { cards: [['Direct plan grows to', rupee(dv), 'up'], ['Regular plan grows to', rupee(rv)], ['You lose with Regular', rupee(gap), gap > 0 ? 'dn' : '']],
        series: [{ pts: r, color: 'var(--mute)', dash: true, width: 1.8 }, { pts: d, color: 'var(--upbar)', width: 2.5 }], fmt: 'Year {t}: Direct {1}, Regular {0}',
        note: `You invest ${rupee(inv)} in total. A ${(v.ter - v.ted).toFixed(2)}% higher yearly cost takes ${dv > inv ? Math.round(gap / (dv - inv) * 100) + '% of your gains' : rupee(gap)} over ${v.yrs} years. Regular plans pay this extra as commission to the distributor or agent; the fund and its holdings are the same.${dvrTypical()} Switching an existing investment counts as selling, so check the tax first.` };
    } },
  tax: { name: 'Tax on selling', fields: [F('kind', 'Type of fund', 'eq', { opts: [['eq', 'Equity, ELSS, arbitrage (65%+ in shares)'], ['debt', 'Debt or liquid, bought from Apr 2023'], ['oth', 'Gold, silver, international, 35–65% hybrid'], ['old', 'Debt fund bought before Apr 2023']] }),
      F('cost', 'Amount you invested (₹)', 200000, { step: 1000, min: 0 }), F('val', 'Value when you sell (₹)', 300000, { step: 1000, min: 0 }), F('mon', 'Months held', 18, { min: 0, max: 600 }),
      F('slab', 'Your income tax slab (%)', 30, { opts: [0, 5, 10, 15, 20, 25, 30].map(x => [x, x + '%']) }), F('used', 'Equity long-term gains already taken this year (₹)', 0, { step: 1000, min: 0 })],
    run(v) {
      // FY 2026-27 rules (unchanged by Budget 2026). Plus 4% health and education cess; surcharge ignored.
      const gain = v.val - v.cost, slab = +v.slab, exLeft = Math.max(0, 125000 - v.used);
      const calc = mon => {
        if (gain <= 0) return { t: 0, kind: 'Loss', how: 'No tax on a loss. A capital loss can be set off against other capital gains and carried forward up to 8 years if you file your return on time.' };
        if (v.kind === 'eq') return mon > 12 ? { t: Math.max(0, gain - exLeft) * 0.125, kind: 'Long-term (held over 12 months)', how: `12.5% on the gain above the ₹1.25 lakh yearly exemption (₹${Math.round(exLeft).toLocaleString('en-IN')} of it left).` }
          : { t: gain * 0.20, kind: 'Short-term (held 12 months or less)', how: '20% of the gain.' };
        if (v.kind === 'debt') return { t: gain * slab / 100, kind: 'Taxed at your slab', how: `Added to your income and taxed at your slab (${slab}%), however long you hold.` };
        return mon > 24 ? { t: gain * 0.125, kind: 'Long-term (held over 24 months)', how: '12.5% of the gain, no exemption and no indexation.' }
          : { t: gain * slab / 100, kind: 'Short-term (held 24 months or less)', how: `Added to your income and taxed at your slab (${slab}%).` };
      };
      const now = calc(v.mon), tax = now.t * 1.04;
      const lim = v.kind === 'eq' ? 12 : v.kind === 'debt' ? null : 24;
      let wait = '';
      if (gain > 0 && lim && v.mon <= lim) { const later = calc(lim + 1).t * 1.04; if (later < tax) wait = ` If you wait ${lim + 1 - v.mon} more month${lim + 1 - v.mon === 1 ? '' : 's'} (until it is held over ${lim} months), the tax would be about ${rupee(later)} instead, assuming the same value.`; }
      return { cards: [['Gain', rupee(gain), gain >= 0 ? 'up' : 'dn'], ['Estimated tax', rupee(tax), 'big'], ['You keep', rupee(v.val - tax)]], series: null,
        note: `${now.kind}: ${now.how} Includes 4% cess; surcharge for very high incomes is not included.${wait} For SIPs, each instalment has its own holding period and the oldest units are sold first. Rules as of FY 2026-27; check with a tax professional before selling.` };
    } },
};
// Typical extra cost of Regular plans, from the expense ratios of funds that have both plans.
function dvrTypical() {
  const M = window.MF; if (!M) return '';
  const by = new Map(), gaps = [];
  for (const f of M.funds) if (f.opt === 'Growth' && f.ter != null && f.group === 'Equity') { const k = f.amc + '|' + f.name + '|' + f.sub; (by.get(k) || by.set(k, {}).get(k))[f.plan] = f.ter; }
  for (const x of by.values()) if (x.Direct != null && x.Regular != null) gaps.push(x.Regular - x.Direct);
  return gaps.length > 20 ? ` For equity funds, Regular plans cost a median ${M.median(gaps.sort((a, b) => a - b)).toFixed(2)}% a year more than Direct.` : '';
}
let cur = 'sip';
const vals = store.get('calc') || {};
function form() {
  const c = CALCS[cur], v = vals[cur] || {};
  $('cTabs').innerHTML = Object.entries(CALCS).map(([k, x]) => `<button role="tab" data-k="${k}" class="${k === cur ? 'on' : ''}" aria-selected="${k === cur}">${x.name}</button>`).join('');
  $('calcForm').innerHTML = `<h2>${c.name === 'SWP' ? 'SWP: monthly withdrawals' : c.name === 'Goal' ? 'Goal planner' : c.name === 'Tax on selling' ? 'Tax when you sell' : c.name + ' calculator'}</h2>` + c.fields.map(f =>
    f.opts ? `<label><span>${f.label}</span><select id="cf_${f.id}">${f.opts.map(([k, t]) => `<option value="${k}" ${String(v[f.id] ?? f.val) === String(k) ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`
    : `<label><span>${f.label}</span><input id="cf_${f.id}" type="number" inputmode="decimal" value="${v[f.id] ?? f.val}" step="${f.step ?? 1}" ${f.min != null ? `min="${f.min}"` : ''} ${f.max != null ? `max="${f.max}"` : ''}></label>`).join('');
  run();
}
function run() {
  const c = CALCS[cur], v = {};
  for (const f of c.fields) { if (f.opts) { v[f.id] = $('cf_' + f.id).value; continue; } const x = parseFloat($('cf_' + f.id).value); v[f.id] = Number.isFinite(x) ? x : f.val; }
  vals[cur] = v; store.set('calc', vals);
  const o = c.run(v);
  $('calcResult').innerHTML = o.cards.map(([k, val, cl]) => `<div class="pstat"><span>${k}</span><b class="${cl === 'big' ? '' : cl || ''}">${val}</b></div>`).join('');
  $('calcNote').textContent = o.note + (cur === 'tax' ? ' This is an estimate, not tax advice.' : ' This is an estimate, not advice; real returns go up and down.');
  $('calcFig').hidden = !o.series; if (!o.series) return;
  const fmt = (t, near) => o.fmt.replace('{t}', Math.round(t)).replace('{0}', rupee(near[0][1])).replace('{1}', near[1] ? rupee(near[1][1]) : '');
  requestAnimationFrame(() => window.MFT && MFT.lineChart($('calcSvg'), $('calcTip'), o.series, { xYears: true, fmtY: v => rupee(Math.max(0, v)), tipFmt: fmt,
    title: cur === 'retire' ? 'Your savings over the years (build-up, then withdrawals)' : cur === 'swp' ? 'Money left over the years' : cur === 'dvr' ? 'Direct plan (solid) vs Regular plan (dashed)' : 'Growth over time' }));
}
$('cTabs').addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (!b) return; cur = b.dataset.k; form(); });
$('calcForm').addEventListener('input', run);
$('calcForm').addEventListener('submit', e => e.preventDefault());
// #calc?dvr or #calc?tax opens that calculator directly (used by links from fund pages).
window.addEventListener('mf:view', e => { if (e.detail !== 'calc') return; const q = location.hash.split('?')[1]; if (CALCS[q]) cur = q; form(); });
new ResizeObserver(() => { if (!$('vCalc').hidden) run(); }).observe($('calcFig'));
}

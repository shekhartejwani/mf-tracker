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
};
let cur = 'sip';
const vals = store.get('calc') || {};
function form() {
  const c = CALCS[cur], v = vals[cur] || {};
  $('cTabs').innerHTML = Object.entries(CALCS).map(([k, x]) => `<button role="tab" data-k="${k}" class="${k === cur ? 'on' : ''}" aria-selected="${k === cur}">${x.name}</button>`).join('');
  $('calcForm').innerHTML = `<h2>${c.name === 'SWP' ? 'SWP: monthly withdrawals' : c.name === 'Goal' ? 'Goal planner' : c.name + ' calculator'}</h2>` + c.fields.map(f =>
    `<label><span>${f.label}</span><input id="cf_${f.id}" type="number" inputmode="decimal" value="${v[f.id] ?? f.val}" step="${f.step ?? 1}" ${f.min != null ? `min="${f.min}"` : ''} ${f.max != null ? `max="${f.max}"` : ''}></label>`).join('');
  run();
}
function run() {
  const c = CALCS[cur], v = {};
  for (const f of c.fields) { const x = parseFloat($('cf_' + f.id).value); v[f.id] = Number.isFinite(x) ? x : f.val; }
  vals[cur] = v; store.set('calc', vals);
  const o = c.run(v);
  $('calcResult').innerHTML = o.cards.map(([k, val, cl]) => `<div class="pstat"><span>${k}</span><b class="${cl === 'big' ? '' : cl || ''}">${val}</b></div>`).join('');
  $('calcNote').textContent = o.note + ' This is an estimate, not advice; real returns go up and down.';
  const fmt = (t, near) => o.fmt.replace('{t}', Math.round(t)).replace('{0}', rupee(near[0][1])).replace('{1}', near[1] ? rupee(near[1][1]) : '');
  requestAnimationFrame(() => window.MFT && MFT.lineChart($('calcSvg'), $('calcTip'), o.series, { xYears: true, fmtY: v => rupee(Math.max(0, v)), tipFmt: fmt,
    title: cur === 'retire' ? 'Your savings over the years (build-up, then withdrawals)' : cur === 'swp' ? 'Money left over the years' : 'Growth over time' }));
}
$('cTabs').addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (!b) return; cur = b.dataset.k; form(); });
$('calcForm').addEventListener('input', run);
$('calcForm').addEventListener('submit', e => e.preventDefault());
window.addEventListener('mf:view', e => { if (e.detail === 'calc') form(); });
new ResizeObserver(() => { if (!$('vCalc').hidden) run(); }).observe($('calcFig'));
}

// Builds data/funds.json from AMFI's official NAV files.
// Run: node build-data.mjs   (Node 18+, no dependencies)
//
// Sources (Association of Mutual Funds in India — official):
//   Latest NAVs : https://portal.amfiindia.com/spages/NAVAll.txt
//   Past NAVs   : https://portal.amfiindia.com/DownloadNAVHistoryReport_Po.aspx?frmdt=..&todt=..

import { writeFile, mkdir } from 'node:fs/promises';

const LATEST_URL = 'https://portal.amfiindia.com/spages/NAVAll.txt';
const HIST_URL = (from, to) =>
  `https://portal.amfiindia.com/DownloadNAVHistoryReport_Po.aspx?frmdt=${fmt(from)}&todt=${fmt(to)}`;

// Period key -> how far back the anchor date is. "days" for short, "months" for calendar periods.
const PERIODS = [
  ['1D', null],          // previous published NAV
  ['1W', { days: 7 }],
  ['1M', { months: 1 }],
  ['3M', { months: 3 }],
  ['6M', { months: 6 }],
  ['1Y', { months: 12 }],
  ['3Y', { months: 36 }],
  ['5Y', { months: 60 }],
  ['10Y', { months: 120 }],
];
const LOOKBACK_DAYS = 7; // anchor window: catches weekends + market holidays
const STALE_DAYS = 10;   // schemes whose latest NAV is older than this are treated as inactive

const MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function fmt(d) { return `${String(d.getUTCDate()).padStart(2,'0')}-${MON[d.getUTCMonth()]}-${d.getUTCFullYear()}`; }
function parseDate(s) {
  const m = /^(\d{2})-([A-Za-z]{3})-(\d{4})$/.exec(s.trim());
  if (!m) return null;
  const mi = MON.findIndex(x => x.toLowerCase() === m[2].toLowerCase());
  return mi < 0 ? null : new Date(Date.UTC(+m[3], mi, +m[1]));
}
const iso = d => d.toISOString().slice(0, 10);
const addDays = (d, n) => new Date(d.getTime() + n * 864e5);
function subMonths(d, n) {
  const r = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - n, 1));
  const last = new Date(Date.UTC(r.getUTCFullYear(), r.getUTCMonth() + 1, 0)).getUTCDate();
  r.setUTCDate(Math.min(d.getUTCDate(), last));
  return r;
}

async function get(url, tries = 4) {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'mf-tracker/1.0' }, signal: AbortSignal.timeout(120000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      if (!text.includes(';')) throw new Error('Unexpected response body');
      return text;
    } catch (e) {
      if (i >= tries) throw new Error(`${url} -> ${e.message}`);
      console.warn(`  retry ${i} for ${url}: ${e.message}`);
      await new Promise(r => setTimeout(r, 3000 * i));
    }
  }
}

// ---- Category clean-up (AMFI uses different labels across scheme vintages) ----
const SUB_ALIAS = {
  'ELSS- Tax Saver Fund': 'ELSS',
  'Sectoral/ Thematic': 'Sectoral / Thematic', 'Sectoral Fund': 'Sectoral / Thematic', 'Thematic Fund': 'Sectoral / Thematic',
  'Balanced Advantage Fund/ Dynamic Asset Allocation': 'Balanced Advantage',
  'Dynamic Asset Allocation or Balanced Advantage': 'Balanced Advantage',
  'Equity Savings Fund': 'Equity Savings', 'Multi Asset Allocation Fund': 'Multi Asset Allocation',
  'Banking and PSU Debt Fund': 'Banking and PSU Fund',
  'Fund of Funds Scheme (Domestic)': 'Domestic FoF', 'FoF Domestic': 'Domestic FoF',
  'Fund of Funds Scheme (Overseas)': 'Overseas FoF', 'FoF Overseas': 'Overseas FoF',
  'Fund of Funds investing overseas': 'Overseas FoF',
  'Other  ETFs': 'Other ETF', 'Other ETFs': 'Other ETF',
  'Equity Funds': 'Equity Index', 'Debt Funds': 'Debt Index', 'Hybrid Fund': 'Hybrid Index', 'Index Funds': 'Equity Index',
};
// Legacy single-word headers, e.g. "Open Ended Schemes(Income)"
const LEGACY = { Income: ['Debt', 'Income (legacy)'], Gilt: ['Debt', 'Gilt Fund'], Growth: ['Equity', 'Growth (legacy)'], ELSS: ['Equity', 'ELSS'] };
function parseHeader(h) {
  // "Open Ended Schemes(Equity Schemes - Small Cap Fund)"
  const m = /^(.*?(?:Schemes?|Fund Schemes?))\s*\(\s*(.*)\s*\)\s*$/.exec(h.trim());
  if (!m || !/ended|interval/i.test(m[1])) return null;
  const type = /interval/i.test(m[1]) ? 'Interval' : /close/i.test(m[1]) ? 'Close Ended' : 'Open Ended';
  const inner = m[2].replace(/[\u2018\u2019]/g, "'").trim();
  const i = inner.indexOf(' - ');
  if (i < 0) { const [group, sub] = LEGACY[inner] || ['Other', inner]; return { type, group, sub }; }
  const g = inner.slice(0, i).trim();
  let sub = inner.slice(i + 3).trim();
  sub = SUB_ALIAS[sub] || sub;
  let group;
  if (/^Equity/i.test(g)) group = 'Equity';
  else if (/^Debt|^Income/i.test(g)) group = 'Debt';
  else if (/^Hybrid/i.test(g)) group = 'Hybrid';
  else if (/^Exchange Traded/i.test(g) || /ETF/.test(sub)) group = 'ETF';
  else if (/^Index Funds/i.test(g) || /Index/.test(sub)) group = 'Index Fund';
  else if (/Fund of Funds|FoF/i.test(g + ' ' + sub)) group = 'Fund of Funds';
  else if (/Solution|Children|Retirement|Life Cycle/i.test(g)) group = 'Solution Oriented';
  else group = 'Other';
  if (/Children/i.test(sub)) sub = "Children's Fund";
  if (/Retirement/i.test(sub)) sub = 'Retirement Fund';
  return { type, group, sub };
}

function planOf(plan, name) {
  if (/direct/i.test(plan)) return 'Direct';
  if (/regular|retail|institution/i.test(plan)) return 'Regular';
  return /direct/i.test(name) ? 'Direct' : 'Regular';
}
function optionOf(opt, name) {
  const s = `${opt} ${name}`;
  if (/idcw|dividend|payout|reinvest|bonus/i.test(opt)) return 'IDCW';
  if (/growth/i.test(opt)) return 'Growth';
  if (/idcw|dividend|payout|reinvest/i.test(s)) return 'IDCW';
  return 'Growth';
}

// ---- Parse NAVAll.txt (latest NAV for every scheme) ----
function parseLatest(text) {
  const out = [];
  let cat = null, amc = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('Scheme Code')) continue;
    if (!line.includes(';')) {
      const c = parseHeader(line);
      if (c) cat = c; else amc = line;
      continue;
    }
    const f = line.split(';');
    if (f.length < 8) continue;
    const [code, isin1, isin2, name, plan, opt, navS, dateS] = f;
    const nav = parseFloat(navS), date = parseDate(dateS);
    if (!/^\d+$/.test(code) || !(nav > 0) || !date || !cat) continue;
    out.push({
      code: +code, name: name.trim(), amc: amc || '', type: cat.type, group: cat.group, sub: cat.sub,
      plan: planOf(plan, name), opt: optionOf(opt, name),
      isin: isin1 && isin1 !== '-' ? isin1 : '', nav, date,
    });
  }
  return out;
}

// ---- Parse a history report into Map<code, [[time, nav], ...]> ----
function parseHistory(text, into = new Map()) {
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || !line.includes(';') || line.startsWith('Scheme Code')) continue;
    const f = line.split(';');
    if (f.length < 4) continue;
    const code = f[0], nav = parseFloat(f[f.length - 2]), date = parseDate(f[f.length - 1]);
    if (!/^\d+$/.test(code) || !(nav > 0) || !date) continue;
    let arr = into.get(+code);
    if (!arr) into.set(+code, arr = []);
    arr.push([date.getTime(), nav]);
  }
  return into;
}

// Last NAV on or before `t` within the window.
function navAtOrBefore(arr, t) {
  let best = null;
  for (const p of arr || []) if (p[0] <= t && (!best || p[0] > best[0])) best = p;
  return best;
}

async function pool(items, n, fn) {
  const res = new Array(items.length); let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; res[k] = await fn(items[k], k); } }));
  return res;
}

async function main() {
  console.log('Fetching latest NAVs…');
  const latest = parseLatest(await get(LATEST_URL));
  const maxT = Math.max(...latest.map(s => s.date.getTime()));
  const asOf = new Date(maxT);
  const active = latest.filter(s => (maxT - s.date.getTime()) / 864e5 <= STALE_DAYS);
  console.log(`  ${latest.length} schemes, ${active.length} active, NAV date ${iso(asOf)}`);

  // Anchor dates for each period
  const anchors = PERIODS.map(([key, back]) => {
    if (!back) return { key, to: addDays(asOf, -1) };
    return { key, to: back.days ? addDays(asOf, -back.days) : subMonths(asOf, back.months) };
  });

  console.log('Fetching historical NAVs at each period anchor…');
  const hist = await pool(anchors, 3, async a => {
    const from = addDays(a.to, -LOOKBACK_DAYS);
    const map = parseHistory(await get(HIST_URL(from, a.to)));
    console.log(`  ${a.key}: ${fmt(from)} → ${fmt(a.to)}  (${map.size} schemes)`);
    return map;
  });

  const keys = PERIODS.map(p => p[0]);
  const rows = active.map(s => {
    const t = s.date.getTime();
    const r = [], base = [];
    anchors.forEach((a, i) => {
      // 1D uses the scheme's own previous NAV; others use the anchor date.
      const p = a.key === '1D' ? navAtOrBefore(hist[i].get(s.code), t - 864e5) : navAtOrBefore(hist[i].get(s.code), a.to.getTime());
      if (!p) { r.push(null); base.push(null); return; }
      const years = (t - p[0]) / (365.25 * 864e5);
      const abs = s.nav / p[1] - 1;
      // Up to 1 year: absolute return. Longer: annualised (CAGR), the industry convention.
      const v = years > 1.05 ? Math.pow(1 + abs, 1 / years) - 1 : abs;
      r.push(Math.round(v * 1e4) / 100); // percent, 2dp
      base.push(Math.round(p[1] * 1e4) / 1e4);
    });
    return [s.code, s.name, s.amc, s.type, s.group, s.sub, s.plan, s.opt, s.nav, iso(s.date), r, base];
  });

  const out = {
    source: 'AMFI (amfiindia.com) — official daily NAVs',
    generatedAt: new Date().toISOString(),
    asOf: iso(asOf),
    periods: keys,
    anchors: Object.fromEntries(anchors.map(a => [a.key, iso(a.to)])),
    cagrFrom: '3Y',
    fields: ['code','name','amc','type','group','sub','plan','opt','nav','date','ret','baseNav'],
    rows,
  };
  await mkdir(new URL('./data/', import.meta.url), { recursive: true });
  await writeFile(new URL('./data/funds.json', import.meta.url), JSON.stringify(out));
  console.log(`Wrote data/funds.json — ${rows.length} schemes`);
}

main().catch(e => { console.error(e); process.exit(1); });

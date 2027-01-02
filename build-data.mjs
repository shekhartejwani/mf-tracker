// Builds data/funds.json from AMFI's official NAV files.
// Run: node build-data.mjs   (Node 18+, no dependencies)
//
// Sources (Association of Mutual Funds in India — official):
//   Latest NAVs : https://portal.amfiindia.com/spages/NAVAll.txt
//   Past NAVs   : https://portal.amfiindia.com/DownloadNAVHistoryReport_Po.aspx?frmdt=..&todt=..
//   Fund size   : https://www.amfiindia.com/api/average-aum-schemewise (quarterly average AUM)
//   Expense     : https://www.amfiindia.com/api/populate-te-rdata-revised (total expense ratio)

import { writeFile, mkdir } from 'node:fs/promises';
import { inflateRawSync } from 'node:zlib';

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
      isin: isin1 && isin1 !== '-' ? isin1 : '', isin2: isin2 && isin2 !== '-' ? isin2.trim() : '', nav, date,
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

// ---------- Extras ----------
const AMFI_API = 'https://www.amfiindia.com/api/';
async function getJson(url) {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'mf-tracker/1.0', Accept: 'application/json' }, signal: AbortSignal.timeout(120000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (e) {
      if (i >= 3) throw new Error(`${url} -> ${e.message}`);
      await new Promise(r => setTimeout(r, 3000 * i));
    }
  }
}
async function getBuffer(url) {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'mf-tracker/1.0' }, signal: AbortSignal.timeout(240000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    } catch (e) {
      if (i >= 3) throw new Error(`${url} -> ${e.message}`);
      await new Promise(r => setTimeout(r, 3000 * i));
    }
  }
}

// Scheme name without plan/option words, so all variants of one scheme share a key.
const PLAN_WORDS = /\b(direct|regular|retail|institutional|plan|growth|option|options|idcw|dividend|div|payout|pay out|reinvestment|re-investment|reinvest|bonus|daily|weekly|fortnightly|monthly|quarterly|half yearly|annual|yearly|cumulative|income distribution cum capital withdrawal)\b/g;
const normBase = n => String(n).toLowerCase().replace(/\((formerly|erstwhile)[^)]*\)/g, ' ').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
const normName = n => normBase(String(n).toLowerCase().replace(PLAN_WORDS, ' '));

// AMFI average AUM, latest quarter. Values are in ₹ lakh per plan/option; we add up all plans of a scheme.
async function fetchAum() {
  const years = (await getJson(AMFI_API + 'average-aum-schemewise?strType=Categorywise')).data || [];
  const quarters = []; // newest first, across two financial years
  for (const fy of years.slice(0, 2)) for (const p of (await getJson(AMFI_API + `average-aum-schemewise?strType=Categorywise&fyId=${fy.id}`)).data?.periods || []) quarters.push({ fy: fy.id, ...p });
  // AMFI opens a new quarter while only a few fund houses have reported. Use it once it covers nearly as many
  // schemes as the quarter before; until then keep the last complete one.
  let best = null;
  for (const q of quarters.slice(0, 3)) {
    const j = await getJson(AMFI_API + `average-aum-schemewise?strType=Categorywise&fyId=${q.fy}&periodId=${q.id}&MF_ID=0`);
    const byCode = new Map(), groups = new Map();
    for (const g of j.data || []) for (const s of g.schemes || []) {
      const v = Object.values(s.AverageAumForTheMonth || {}).reduce((a, b) => a + (+b || 0), 0);
      const key = g.Mfname + '|' + normName(s.SchemeNAVName);
      groups.set(key, (groups.get(key) || 0) + v);
      byCode.set(+s.AMFI_Code, key);
    }
    if (!byCode.size) continue;
    const map = new Map([...byCode].map(([c, k]) => [c, Math.round(groups.get(k) / 100 * 100) / 100])); // lakh -> crore
    console.log(`  AUM: ${q.period}, ${map.size} schemes`);
    if (best && best.map.size >= map.size * 0.9) return best;
    best = { map, period: q.period };
  }
  if (best) return best;
  throw new Error('no AUM data');
}

// Minimal .xlsx reader (zip + sheet XML), enough for AMFI's single-sheet export with inline strings.
function zipEntry(buf, name) {
  let eocd = buf.length - 22; while (eocd >= 0 && buf.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  if (eocd < 0) throw new Error('not a zip');
  let p = buf.readUInt32LE(eocd + 16); const n = buf.readUInt16LE(eocd + 10);
  for (let i = 0; i < n; i++) {
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), el = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const fname = buf.toString('utf8', p + 46, p + 46 + nl);
    if (fname === name) {
      const start = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28);
      const data = buf.subarray(start, start + csize);
      return method === 8 ? inflateRawSync(data) : data;
    }
    p += 46 + nl + el + cl;
  }
  throw new Error(name + ' not in zip');
}
function sheetRows(xml) {
  const unx = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  const rows = [];
  for (const m of xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const r = [];
    for (const c of m[1].matchAll(/<c r="([A-Z]+)\d+"[^>]*?(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const col = [...c[1]].reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1;
      const v = /<v>([\s\S]*?)<\/v>/.exec(c[2] || '') || /<t[^>]*>([\s\S]*?)<\/t>/.exec(c[2] || '');
      r[col] = v ? unx(v[1]) : '';
    }
    rows.push(r);
  }
  return rows;
}

// AMFI total expense ratio, latest disclosed day. One row per scheme with Regular and Direct TER.
async function fetchTer(asOf) {
  const y = asOf.getUTCMonth() >= 3 ? asOf.getUTCFullYear() : asOf.getUTCFullYear() - 1;
  for (const fy of [`${y}-${y + 1}`, `${y - 1}-${y}`]) {
    const months = await getJson(AMFI_API + `populate-ter-month?year=${fy}`).catch(() => []);
    // Merge the two latest months: early in a month not every fund house has reported yet.
    const best = new Map(); let maxDate = 0, used = [];
    for (const mo of (months || []).slice(0, 2)) {
      const buf = await getBuffer(AMFI_API + `populate-te-rdata-revised?MF_ID=All&Month=${mo.MonthNumber}&strCat=-1&strType=-1&excel=true`).catch(() => null);
      if (!buf) continue;
      const rows = sheetRows(zipEntry(buf, 'xl/worksheets/sheet1.xml').toString('utf8'));
      const h = rows.shift() || [];
      const ci = re => h.findIndex(x => re.test(x || ''));
      const iName = ci(/^Scheme Name/i), iDate = ci(/TER Date/i), iR = ci(/^Regular Plan - Total TER/i), iD = ci(/^Direct Plan - Total TER/i);
      if ([iName, iDate, iR, iD].some(i => i < 0)) continue;
      used.push(mo.MonthYear);
      for (const r of rows) {
        const d = +r[iDate] || 0, v = { d, r: parseFloat(r[iR]), dd: parseFloat(r[iD]) };
        for (const key of new Set([normBase(r[iName] || ''), normName(r[iName] || '')])) {
          if (!key) continue;
          const prev = best.get(key);
          if (!prev || d > prev.d) best.set(key, v);
        }
        if (d > maxDate) maxDate = d;
      }
    }
    if (!best.size) continue;
    const date = iso(new Date(Date.UTC(1899, 11, 30) + maxDate * 864e5)); // Excel serial date
    console.log(`  TER: ${used.join(' + ')}, ${best.size} name keys, latest ${date}`);
    const ok = v => Number.isFinite(v) && v > 0 && v < 5 ? Math.round(v * 100) / 100 : null;
    return { date, lookup: (name, plan) => { const t = best.get(normBase(name)) || best.get(normName(name)); return t ? ok(plan === 'Direct' ? t.dd : t.r) : null; } };
  }
  throw new Error('no TER data');
}

// 3-year risk from 36 monthly returns: volatility, Sharpe, Sortino and beta against a Nifty 50 index fund.
function riskTable(active, monthly, monthTo, rows, keys) {
  const series = s => {
    const v = [s.nav];
    for (let m = 1; m < monthly.length; m++) {
      const p = navAtOrBefore(monthly[m].get(s.code), monthTo[m].getTime());
      if (!p) return null; v.push(p[1]);
    }
    return v.reverse(); // oldest first
  };
  const rets = v => v.slice(1).map((x, i) => x / v[i] - 1);
  const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
  const sd = a => { const m = mean(a); return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1)); };
  const i3 = keys.indexOf('3Y');
  const med = a => { a = a.filter(Number.isFinite).sort((x, y) => x - y); return a.length ? a[a.length >> 1] : null; };
  // Risk-free rate: median 3-year return of overnight funds (direct, growth), else 6.5%.
  const rf = med(rows.filter(r => /overnight/i.test(r[5]) && r[6] === 'Direct' && r[7] === 'Growth').map(r => r[10][i3])) ?? 6.5;
  const pick = re => active.find(s => re.test(s.name) && s.plan === 'Direct' && s.opt === 'Growth' && series(s));
  const benchFund = pick(/UTI Nifty 50 Index Fund/i) || pick(/Nifty 50 Index Fund/i);
  const b = benchFund ? rets(series(benchFund)) : null;
  const bm = b ? mean(b) : 0, bv = b ? b.reduce((x, y) => x + (y - bm) ** 2, 0) : 0;
  const rfm = Math.pow(1 + rf / 100, 1 / 12) - 1;
  const map = new Map();
  for (const s of active) {
    const v = series(s); if (!v) continue;
    const r = rets(v), ann = Math.pow(v[v.length - 1] / v[0], 1 / 3) - 1;
    const vol = sd(r) * Math.sqrt(12);
    const down = Math.sqrt(r.reduce((x, y) => x + Math.min(0, y - rfm) ** 2, 0) / r.length) * Math.sqrt(12);
    const ex = ann - rf / 100;
    const beta = b && bv ? r.reduce((x, y, i) => x + (y - mean(r)) * (b[i] - bm), 0) / bv : null;
    const f = (x, d = 2) => Number.isFinite(x) ? Math.round(x * 10 ** d) / 10 ** d : null;
    map.set(s.code, [f(vol * 100), vol > 0.0005 ? f(ex / vol) : null, down > 0.0005 ? f(ex / down) : null, f(beta)]);
  }
  console.log(`  risk: ${map.size} schemes, risk-free ${rf.toFixed(2)}%, benchmark ${benchFund ? benchFund.name : 'none'}`);
  return { map, rf: Math.round(rf * 100) / 100, bench: benchFund ? benchFund.name : null };
}

async function main() {
  console.log('Fetching latest NAVs…');
  const latest = parseLatest(await get(LATEST_URL));
  const maxT = Math.max(...latest.map(s => s.date.getTime()));
  // The site's date is the day most schemes have published for. Liquid and overnight funds publish weekend and holiday
  // NAVs early, so the newest date alone can be a day that has not happened yet.
  const perDay = new Map(); for (const s of latest) if ((maxT - s.date.getTime()) / 864e5 <= STALE_DAYS) perDay.set(s.date.getTime(), (perDay.get(s.date.getTime()) || 0) + 1);
  const asOf = new Date([...perDay].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0]);
  const active = latest.filter(s => (maxT - s.date.getTime()) / 864e5 <= STALE_DAYS);
  console.log(`  ${latest.length} schemes, ${active.length} active, NAV date ${iso(asOf)}`);

  // Anchor dates for each period
  const anchors = PERIODS.map(([key, back]) => {
    if (!back) return { key, to: addDays(new Date(maxT), -1) }; // from the newest date, so funds with weekend NAVs find their own previous one
    return { key, to: back.days ? addDays(asOf, -back.days) : subMonths(asOf, back.months) };
  });

  // Month-end-style anchors for the last 36 months (same day of month as the latest NAV).
  // The period anchors (1M, 3M, 6M, 1Y, 3Y) are among them; the rest feed the 3-year risk numbers.
  const RISK_MONTHS = 36;
  const monthsOf = { '1M': 1, '3M': 3, '6M': 6, '1Y': 12, '3Y': 36 };
  const jobs = new Map(); // key -> { to, required }
  anchors.forEach(a => jobs.set(monthsOf[a.key] ? 'm' + monthsOf[a.key] : a.key, { to: a.to, required: true }));
  for (let m = 1; m <= RISK_MONTHS; m++) if (!jobs.has('m' + m)) jobs.set('m' + m, { to: subMonths(asOf, m), required: false });

  console.log(`Fetching historical NAVs (${jobs.size} date windows)…`);
  const maps = new Map();
  await pool([...jobs], 3, async ([key, j]) => {
    const from = addDays(j.to, -LOOKBACK_DAYS);
    try {
      const map = parseHistory(await get(HIST_URL(from, j.to)));
      maps.set(key, map);
      console.log(`  ${key}: ${fmt(from)} → ${fmt(j.to)}  (${map.size} schemes)`);
    } catch (e) {
      if (j.required) throw e;
      console.warn(`  ${key}: skipped (${e.message})`);
    }
  });
  const hist = anchors.map(a => maps.get(monthsOf[a.key] ? 'm' + monthsOf[a.key] : a.key));
  const monthly = Array.from({ length: RISK_MONTHS + 1 }, (_, m) => m === 0 ? null : maps.get('m' + m));
  const monthTo = Array.from({ length: RISK_MONTHS + 1 }, (_, m) => m === 0 ? asOf : jobs.get('m' + m).to);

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

  // ---- Extras: fund size (AUM), expense ratio (TER) and 3-year risk. Each is optional: on failure the column stays empty. ----
  const aum = await fetchAum().catch(e => { console.warn('AUM skipped: ' + e.message); return null; });
  const ter = await fetchTer(asOf).catch(e => { console.warn('TER skipped: ' + e.message); return null; });
  const risk = monthly.slice(1).every(Boolean) ? riskTable(active, monthly, monthTo, rows, keys) : (console.warn('Risk skipped: a monthly NAV window is missing'), null);
  let nA = 0, nT = 0, nR = 0;
  for (const row of rows) {
    const code = row[0], name = row[1], plan = row[6];
    const a = aum?.map.get(code) ?? null;
    const t = ter ? ter.lookup(name, plan) : null;
    const k = risk?.map.get(code) ?? null;
    row.push(a, t, k);
    nA += a != null; nT += t != null; nR += k != null;
  }
  console.log(`  extras: AUM ${nA}, expense ratio ${nT}, risk ${nR} of ${rows.length} schemes`);

  const out = {
    source: 'AMFI (amfiindia.com) — official daily NAVs',
    generatedAt: new Date().toISOString(),
    asOf: iso(asOf),
    periods: keys,
    anchors: Object.fromEntries(anchors.map(a => [a.key, iso(a.to)])),
    cagrFrom: '3Y',
    fields: ['code','name','amc','type','group','sub','plan','opt','nav','date','ret','baseNav','aumCr','ter','risk'],
    extras: {
      aum: aum ? { source: 'AMFI average AUM (quarterly), ₹ crore, total of all plans of the scheme', period: aum.period } : null,
      ter: ter ? { source: 'AMFI total expense ratio (TER), % a year, for this plan', date: ter.date } : null,
      risk: risk ? { source: 'Calculated from AMFI monthly NAVs over 3 years', fields: ['sd','sharpe','sortino','beta'], from: iso(monthTo[RISK_MONTHS]), to: iso(asOf), riskFree: risk.rf, benchmark: risk.bench } : null,
    },
    rows,
  };
  await mkdir(new URL('./data/', import.meta.url), { recursive: true });
  await writeFile(new URL('./data/funds.json', import.meta.url), JSON.stringify(out));
  console.log(`Wrote data/funds.json — ${rows.length} schemes`);
  // ISIN -> AMFI code, so a CAMS/KFintech account statement (which lists ISINs) can be matched to funds.
  const isin = {};
  for (const s of active) for (const i of [s.isin, s.isin2]) if (/^INF[0-9A-Z]{9}$/.test(i)) isin[i] = s.code;
  await writeFile(new URL('./data/isin.json', import.meta.url), JSON.stringify(isin));
  console.log(`Wrote data/isin.json — ${Object.keys(isin).length} ISINs`);
}

main().catch(e => { console.error(e); process.exit(1); });

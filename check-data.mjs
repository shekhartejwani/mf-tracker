// Daily data check: compares what the site is about to publish with official sources, and writes data/checks.json.
//   Mutual fund NAVs        → AMFI's NAV file (every fund)
//   Fund returns            → recalculated from full NAV history (mfapi.in, which republishes AMFI) for the largest funds
//   Indian stock prices     → BSE's official end-of-day file (every stock), and recent IPO listings too
//   NSE indices             → NSE's official daily index closing file
//   World indices, stocks, ETFs, bond ETFs, commodities → freshness and price against Yahoo's latest quote
//   Bonds and T-bills       → freshness and sanity of yields and dates
//   IPOs around the world   → price ranges, returns and current prices
// It never changes the data; it reports. Run after the data builds: node check-data.mjs
import { readFile, writeFile } from 'node:fs/promises';

const UA = 'FundVaani/1.0 (+https://fundvaani.in/; daily data check)';
const BROWSER = { 'User-Agent': 'mf-tracker/1.0 (+https://github.com/shekhartejwani/mf-tracker)' }; // the identity the build scripts already use with BSE, NSE and AMFI
const load = async f => { try { return JSON.parse(await readFile(new URL(`./data/${f}.json`, import.meta.url), 'utf8')); } catch { return null; } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const get = async (url, headers = { 'User-Agent': UA }, tries = 3) => {
  for (let k = 0; k < tries; k++) {
    try { const r = await fetch(url, { headers, signal: AbortSignal.timeout(60000), redirect: 'follow' }); if (r.ok) return r; if (r.status === 404) return null; } catch {}
    await sleep(3000 * (k + 1));
  }
  return null;
};
const today = new Date().toISOString().slice(0, 10);
const daysOld = d => d ? Math.round((Date.parse(today) - Date.parse(d)) / 864e5) : 999;
const ymd = d => d.replace(/-/g, '');
const dmy = d => `${d.slice(8, 10)}${d.slice(5, 7)}${d.slice(0, 4)}`;
const checks = [];
function add(id, name, source, checked, issues, note) {
  const status = checked === 0 ? 'skip' : issues.length === 0 ? 'ok' : issues.length <= Math.max(2, checked * 0.002) ? 'warn' : 'fail';
  checks.push({ id, name, source, checked, matched: Math.max(0, checked - Math.min(checked, issues.length)), status, issues: issues.slice(0, 12), more: Math.max(0, issues.length - 12), note: note || undefined });
  console.log(`${status.toUpperCase().padEnd(4)} ${name}: ${checked - issues.length}/${checked}${note ? ' (' + note + ')' : ''}`);
  for (const i of issues.slice(0, 5)) console.log('       ', i);
}

// ---------- Yahoo: latest quote for many symbols (spark, 20 per call) ----------
async function yahooLatest(syms) {
  const out = new Map();
  for (let i = 0; i < syms.length; i += 20) {
    const q = new URLSearchParams({ symbols: syms.slice(i, i + 20).join(','), range: '5d', interval: '1d' });
    const r = await get(`https://query1.finance.yahoo.com/v7/finance/spark?${q}`);
    if (r) { try { for (const x of (await r.json()).spark?.result || []) { const m = x.response?.[0]?.meta; if (m?.regularMarketPrice) out.set(x.symbol, { price: m.regularMarketPrice, day: new Date((m.regularMarketTime + (m.gmtoffset || 0)) * 1000).toISOString().slice(0, 10) }); } } catch {} }
    await sleep(500);
  }
  return out;
}

// ---------- 1. Mutual fund NAVs vs AMFI ----------
async function funds(F) {
  if (!F) return add('nav', 'Mutual fund NAVs', 'AMFI', 0, [], 'fund data missing');
  const r = await get('https://portal.amfiindia.com/spages/NAVAll.txt', BROWSER);
  if (!r) return add('nav', 'Mutual fund NAVs', 'AMFI', 0, [], 'AMFI file not reachable');
  const amfi = new Map();
  for (const l of (await r.text()).split(/\r?\n/)) { const c = l.split(';'); if (c.length >= 8 && /^\d+$/.test(c[0])) amfi.set(+c[0], [+c[6], c[7]]); }
  const fi = Object.fromEntries(F.fields.map((k, i) => [k, i])), issues = [];
  let n = 0;
  for (const row of F.rows) {
    const a = amfi.get(row[fi.code]); if (!a || !(a[0] > 0)) continue;
    if (Date.parse(a[1] + ' UTC') > Date.parse(row[fi.date])) continue; // AMFI has published a newer day since the build: the next update picks it up
    n++;
    if (Math.abs(a[0] - row[fi.nav]) > 1e-4) issues.push(`${row[fi.name]}: site ₹${row[fi.nav]}, AMFI ₹${a[0]} (${a[1]})`);
  }
  add('nav', 'Mutual fund NAVs', 'AMFI NAV file', n, issues);
}

// ---------- 2. Fund returns recalculated from NAV history ----------
async function returns(F) {
  if (!F?.anchors) return add('ret', 'Fund returns', 'NAV history', 0, [], 'fund data missing');
  const fi = Object.fromEntries(F.fields.map((k, i) => [k, i])), P = F.periods, issues = [];
  const big = F.rows.filter(r => r[fi.plan] === 'Direct' && r[fi.opt] === 'Growth' && r[fi.aumCr] > 0).sort((a, b) => b[fi.aumCr] - a[fi.aumCr]).slice(0, 12);
  let n = 0;
  for (const row of big) {
    const r = await get(`https://api.mfapi.in/mf/${row[fi.code]}`); if (!r) continue;
    let h; try { h = (await r.json()).data.map(x => [x.date.split('-').reverse().join('-'), +x.nav]); } catch { continue; }
    const navAt = d => h.find(p => p[0] <= d)?.[1];
    for (const [p, yrs] of [['1Y', 1], ['3Y', 3]]) {
      const k = P.indexOf(p), base = navAt(F.anchors[p]), site = row[fi.ret][k];
      if (base == null || site == null) continue;
      n++;
      const calc = yrs === 1 ? (row[fi.nav] / base - 1) * 100 : ((row[fi.nav] / base) ** (1 / yrs) - 1) * 100;
      if (Math.abs(calc - site) > 0.05) issues.push(`${row[fi.name]} ${p}: site ${site}%, recalculated ${calc.toFixed(2)}%`);
    }
    await sleep(300);
  }
  add('ret', 'Fund returns (largest funds, 1Y and 3Y)', 'Recalculated from AMFI NAV history', n, issues);
}

// ---------- 3. Stock prices and recent IPO listings vs BSE ----------
async function bse(S, I) {
  const day = S?.asOf; if (!day) return add('stocks', 'Indian stock prices', 'BSE', 0, [], 'stock data missing');
  const r = await get(`https://www.bseindia.com/download/BhavCopy/Equity/BhavCopy_BSE_CM_0_0_0_${ymd(day)}_F_0000.CSV`, BROWSER);
  if (!r) return add('stocks', 'Indian stock prices', 'BSE', 0, [], `BSE file for ${day} not reachable`);
  const lines = (await r.text()).split(/\r?\n/), head = lines[0].split(','), ci = head.indexOf('FinInstrmId'), cc = head.indexOf('ClsPric');
  const bse = new Map(lines.slice(1).map(l => l.split(',')).filter(c => /^\d+$/.test(c[ci])).map(c => [+c[ci], +c[cc]]));
  const fi = Object.fromEntries(S.fields.map((k, i) => [k, i])), issues = [];
  let n = 0;
  for (const row of S.rows) { const v = bse.get(row[fi.code]); if (v == null) continue; n++; if (Math.abs(v - row[fi.close]) > 0.006) issues.push(`${row[fi.name]}: site ₹${row[fi.close]}, BSE ₹${v}`); }
  add('stocks', 'Indian stock prices', `BSE end-of-day file, ${day}`, n, issues);
  if (I?.listed && I.asOf === day) {
    const iss = []; let m = 0;
    for (const x of I.listed) { const v = bse.get(x.code); if (v == null || x.close == null) continue; m++; if (Math.abs(v - x.close) > 0.006) iss.push(`${x.name}: site ₹${x.close}, BSE ₹${v}`); }
    add('ipo_in', 'Recent Indian IPO prices', `BSE end-of-day file, ${day}`, m, iss);
  }
}

// ---------- 4. NSE indices vs NSE's official closing file ----------
const NSE = { '^NSEI': 'Nifty 50', '^NSEBANK': 'Nifty Bank', '^NSMIDCP': 'Nifty Next 50', 'NIFTY_MIDCAP_100.NS': 'Nifty Midcap 100', '^INDIAVIX': 'India VIX',
  '^CNXIT': 'Nifty IT', 'NIFTY_FIN_SERVICE.NS': 'Nifty Financial Services', '^CNXAUTO': 'Nifty Auto', '^CNXPHARMA': 'Nifty Pharma', '^CNXFMCG': 'Nifty FMCG',
  '^CNXMETAL': 'Nifty Metal', '^CNXREALTY': 'Nifty Realty', '^CNXENERGY': 'Nifty Energy', '^CNXPSUBANK': 'Nifty PSU Bank', '^CNXINFRA': 'Nifty Infrastructure',
  '^CNXMEDIA': 'Nifty Media', 'NIFTY_HEALTHCARE.NS': 'Nifty Healthcare Index', '^CNXCONSUM': 'Nifty India Consumption' };
const nseCache = new Map();
async function nseFile(day) {
  if (nseCache.has(day)) return nseCache.get(day);
  const r = await get(`https://archives.nseindia.com/content/indices/ind_close_all_${dmy(day)}.csv`, BROWSER, 2);
  let m = null;
  if (r) { m = new Map(); for (const l of (await r.text()).split(/\r?\n/).slice(1)) { const c = l.split(','); if (c.length > 5 && +c[5] > 0) m.set(c[0].trim().toLowerCase(), +c[5]); } }
  nseCache.set(day, m); return m;
}
async function lastNseBefore(day) {
  for (let k = 1; k <= 8; k++) { const d = new Date(Date.parse(day) - k * 864e5).toISOString().slice(0, 10), m = await nseFile(d); if (m?.size) return [d, m]; }
  return [null, null];
}
async function nse(G, N) {
  const issues = []; let n = 0, waiting = 0;
  for (const m of (G?.markets || []).filter(x => NSE[x.sym])) {
    const f = await nseFile(m.date); if (!f) { waiting++; continue; }
    const v = f.get(NSE[m.sym].toLowerCase()); if (v == null) continue;
    n++; if (Math.abs(m.last / v - 1) > 0.0005) issues.push(`${m.name} on ${m.date}: site ${m.last}, NSE ${v}`);
  }
  // The live ticker's previous close and 1-day change.
  const qs = (N?.quotes || []).filter(q => NSE[q.sym] && q.t && q.prev);
  if (qs.length) {
    const day = new Date((Math.max(...qs.map(q => q.t)) + 19800) * 1000).toISOString().slice(0, 10), [pd, pm] = await lastNseBefore(day);
    if (pm) for (const q of qs) { const v = pm.get(NSE[q.sym].toLowerCase()); if (v == null) continue; n++; if (Math.abs(q.prev / v - 1) > 0.0005) issues.push(`${q.name} previous close: site ${q.prev}, NSE ${v} (${pd})`); }
  }
  add('nse', 'NSE indices (level and previous close)', "NSE's official daily index file", n, issues, waiting ? `${waiting} waiting for today's NSE file` : '');
}

// ---------- 5. World markets vs Yahoo's latest quote ----------
async function world(G) {
  const ms = (G?.markets || []).filter(m => !NSE[m.sym]); if (!ms.length) return add('world', 'World markets', 'Yahoo Finance', 0, [], 'data missing');
  const y = await yahooLatest(ms.map(m => m.sym)), groups = {};
  for (const m of ms) {
    const q = y.get(m.sym), g = { index: 'World indices', stock: 'World stocks', etf: 'ETFs', betf: 'Bond ETFs', commodity: 'Commodities', cetf: 'Commodity ETFs' }[m.kind] || 'Other';
    const o = groups[g] ||= { n: 0, issues: [] };
    if (!q) continue;
    o.n++;
    const r1 = m.ret?.[0];
    if (q.day > m.date) o.issues.push(`${m.name}: site shows ${m.date}, latest close is ${q.day}`);
    else if (q.day === m.date && Math.abs(m.last / q.price - 1) > (m.kind === 'commodity' ? 0.06 : 0.02)) // a commodity quote can be for a later contract month, which is priced a little differently
      o.issues.push(`${m.name} on ${m.date}: site ${m.last}, latest ${q.price}`);
    else if (daysOld(m.date) > 6) o.issues.push(`${m.name}: last price is from ${m.date}`);
    else if (r1 != null && Math.abs(r1) > (m.kind === 'stock' ? 40 : 15)) o.issues.push(`${m.name}: 1-day change ${r1}% looks wrong`);
  }
  for (const [g, o] of Object.entries(groups)) add('world_' + g.replace(/\W/g, '').toLowerCase(), g, 'Freshness and price vs Yahoo Finance latest quote', o.n, o.issues);
}

// ---------- 6. Bonds ----------
function bonds(B) {
  if (!B) return add('bonds', 'Bonds and T-bills', 'BSE and RBI', 0, [], 'data missing');
  const issues = []; let n = 0;
  n++; if (daysOld(B.date) > 6) issues.push(`Bond prices are from ${B.date}`);
  for (const b of [...(B.gsec || []), ...(B.corp || [])]) {
    n++;
    if (!(b.y > 0 && b.y < 25)) issues.push(`${b.name}: yield ${b.y}% is out of range`);
    else if (b.mat && b.mat < today) issues.push(`${b.name}: matured on ${b.mat}`);
    else if (b.px != null && b.cpn > 0 && !/strip/i.test(b.name) && !(b.px > 20 && b.px < 300)) issues.push(`${b.name}: price ${b.px} looks wrong`);
  }
  const t = B.rbi?.tbill; if (t) { n++; if (daysOld(t.date) > 15) issues.push(`T-bill auction result is from ${t.date}`); if (!(t.d91 > 0 && t.d91 < 20)) issues.push(`91-day T-bill yield ${t.d91}% looks wrong`); }
  const g10 = B.bench?.g10?.y; if (g10 != null) { n++; if (!(g10 > 3 && g10 < 15)) issues.push(`10-year government bond yield ${g10}% looks wrong`); }
  add('bonds', 'Bonds and T-bills', 'Freshness and sanity (BSE and RBI data)', n, issues);
}

// ---------- 7. IPOs around the world ----------
async function ipoGlobal(IG) {
  if (!IG?.markets) return add('ipo_world', 'IPOs around the world', 'SEC, JPX, HKEX, ASX', 0, [], 'data missing');
  const issues = [], live = []; let n = 0;
  for (const m of IG.markets) for (const x of m.list || []) {
    n++; const before = issues.length;
    if (x.lo != null && x.hi != null && x.lo > x.hi) issues.push(`${x.name}: price range ${x.lo}–${x.hi} is reversed`);
    if (x.price != null && !(x.price > 0)) issues.push(`${x.name}: IPO price ${x.price}`);
    if (x.price > 0 && x.now > 0 && x.ret != null && Math.abs((x.now / x.price - 1) * 100 - x.ret) > 0.6) issues.push(`${x.name}: return ${x.ret}% doesn't match price ${x.price} → ${x.now}`);
    if (x.upcoming && x.date && daysOld(x.date) > 5) issues.push(`${x.name}: still marked upcoming, date was ${x.date}`);
    if (issues.length > before + 1) issues.splice(before + 1);
    if (x.sym && x.now > 0 && !x.upcoming && daysOld(x.date) <= 120) live.push(x);
  }
  const y = await yahooLatest(live.slice(0, 120).map(x => x.sym));
  for (const x of live.slice(0, 120)) { const q = y.get(x.sym); if (!q) continue; n++; if (Math.abs(x.now / q.price - 1) > 0.05) issues.push(`${x.name}: site price ${x.now}, latest ${q.price}`); }
  add('ipo_world', 'IPOs around the world', 'Offer data (SEC, JPX, HKEX, ASX) and prices vs Yahoo Finance', n, issues);
}

// ---------- 8. Indian IPO pipeline ----------
function ipoIndia(I) {
  if (!I?.upcoming) return;
  const issues = []; let n = 0;
  for (const x of I.upcoming) { n++; if (x.latest && x.latest > today) issues.push(`${x.company}: document dated in the future (${x.latest})`); if (!x.docs?.length) issues.push(`${x.company}: no offer document link`); }
  add('ipo_pipe', 'Indian IPO pipeline', 'SEBI offer documents', n, issues);
}

const [F, S, G, N, B, I, IG] = await Promise.all(['funds', 'stocks', 'global', 'news', 'bonds', 'ipo', 'ipo-global'].map(load));
await funds(F); await returns(F); await bse(S, I); await nse(G, N); await world(G); bonds(B); await ipoGlobal(IG); ipoIndia(I);
const done = checks.filter(c => c.status !== 'skip');
const out = { generatedAt: new Date().toISOString(), checked: done.reduce((s, c) => s + c.checked, 0), matched: done.reduce((s, c) => s + c.matched, 0),
  ok: done.every(c => c.status === 'ok'), checks };
await writeFile(new URL('./data/checks.json', import.meta.url), JSON.stringify(out));
console.log(`\nData check: ${out.matched.toLocaleString('en-IN')} of ${out.checked.toLocaleString('en-IN')} values match (${done.filter(c => c.status !== 'ok').length} checks need attention).`);

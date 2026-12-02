// Builds data/global.json: world stock market indices and popular country ETFs,
// with returns in local currency and in Indian rupees.
// Run: node build-global.mjs   (Node 18+, no dependencies)
//
// Source: Yahoo Finance chart endpoint (free, no key; unofficial, so a ticker can occasionally fail —
// failed tickers are skipped and the rest still publish).

import { writeFile, mkdir } from 'node:fs/promises';

// [ticker, name, country, region, currency, kind]
const LIST = [
  ['^GSPC', 'S&P 500', 'United States', 'Americas', 'USD', 'index'],
  ['^NDX', 'Nasdaq 100', 'United States', 'Americas', 'USD', 'index'],
  ['^DJI', 'Dow Jones', 'United States', 'Americas', 'USD', 'index'],
  ['^GSPTSE', 'S&P/TSX Composite', 'Canada', 'Americas', 'CAD', 'index'],
  ['^BVSP', 'Bovespa', 'Brazil', 'Americas', 'BRL', 'index'],
  ['^FTSE', 'FTSE 100', 'United Kingdom', 'Europe', 'GBP', 'index'],
  ['^GDAXI', 'DAX 40', 'Germany', 'Europe', 'EUR', 'index'],
  ['^FCHI', 'CAC 40', 'France', 'Europe', 'EUR', 'index'],
  ['^STOXX50E', 'Euro Stoxx 50', 'Eurozone', 'Europe', 'EUR', 'index'],
  ['^SSMI', 'SMI', 'Switzerland', 'Europe', 'CHF', 'index'],
  ['^N225', 'Nikkei 225', 'Japan', 'Asia-Pacific', 'JPY', 'index'],
  ['^KS11', 'KOSPI', 'South Korea', 'Asia-Pacific', 'KRW', 'index'],
  ['000001.SS', 'Shanghai Composite', 'China', 'Asia-Pacific', 'CNY', 'index'],
  ['^HSI', 'Hang Seng', 'Hong Kong', 'Asia-Pacific', 'HKD', 'index'],
  ['^TWII', 'Taiwan Weighted', 'Taiwan', 'Asia-Pacific', 'TWD', 'index'],
  ['^AXJO', 'S&P/ASX 200', 'Australia', 'Asia-Pacific', 'AUD', 'index'],
  ['^STI', 'Straits Times', 'Singapore', 'Asia-Pacific', 'SGD', 'index'],
  ['^JKSE', 'Jakarta Composite', 'Indonesia', 'Asia-Pacific', 'IDR', 'index'],
  ['^NSEI', 'Nifty 50', 'India', 'Asia-Pacific', 'INR', 'index'],
  ['^BSESN', 'Sensex', 'India', 'Asia-Pacific', 'INR', 'index'],
  // Popular US-listed ETFs that give exposure to each market (priced in USD)
  ['VOO', 'Vanguard S&P 500 ETF', 'United States', 'Americas', 'USD', 'etf'],
  ['QQQ', 'Invesco QQQ (Nasdaq 100)', 'United States', 'Americas', 'USD', 'etf'],
  ['VTI', 'Vanguard Total US Stock Market', 'United States', 'Americas', 'USD', 'etf'],
  ['VT', 'Vanguard Total World Stock', 'World', 'Global', 'USD', 'etf'],
  ['VXUS', 'Vanguard Total International (ex-US)', 'World ex-US', 'Global', 'USD', 'etf'],
  ['VWO', 'Vanguard Emerging Markets', 'Emerging markets', 'Global', 'USD', 'etf'],
  ['EWC', 'iShares MSCI Canada', 'Canada', 'Americas', 'USD', 'etf'],
  ['EWZ', 'iShares MSCI Brazil', 'Brazil', 'Americas', 'USD', 'etf'],
  ['EWU', 'iShares MSCI United Kingdom', 'United Kingdom', 'Europe', 'USD', 'etf'],
  ['EWG', 'iShares MSCI Germany', 'Germany', 'Europe', 'USD', 'etf'],
  ['EWQ', 'iShares MSCI France', 'France', 'Europe', 'USD', 'etf'],
  ['VGK', 'Vanguard FTSE Europe', 'Eurozone', 'Europe', 'USD', 'etf'],
  ['EWJ', 'iShares MSCI Japan', 'Japan', 'Asia-Pacific', 'USD', 'etf'],
  ['EWY', 'iShares MSCI South Korea', 'South Korea', 'Asia-Pacific', 'USD', 'etf'],
  ['MCHI', 'iShares MSCI China', 'China', 'Asia-Pacific', 'USD', 'etf'],
  ['FXI', 'iShares China Large-Cap', 'China', 'Asia-Pacific', 'USD', 'etf'],
  ['EWH', 'iShares MSCI Hong Kong', 'Hong Kong', 'Asia-Pacific', 'USD', 'etf'],
  ['EWT', 'iShares MSCI Taiwan', 'Taiwan', 'Asia-Pacific', 'USD', 'etf'],
  ['EWA', 'iShares MSCI Australia', 'Australia', 'Asia-Pacific', 'USD', 'etf'],
  ['EWS', 'iShares MSCI Singapore', 'Singapore', 'Asia-Pacific', 'USD', 'etf'],
  ['INDA', 'iShares MSCI India', 'India', 'Asia-Pacific', 'USD', 'etf'],
];
const CURRENCIES = ['USD', 'CAD', 'BRL', 'GBP', 'EUR', 'CHF', 'JPY', 'KRW', 'CNY', 'HKD', 'TWD', 'AUD', 'SGD', 'IDR'];

const PERIODS = [['1D', null], ['1W', { days: 7 }], ['1M', { months: 1 }], ['3M', { months: 3 }], ['6M', { months: 6 }],
  ['1Y', { months: 12 }], ['3Y', { months: 36 }], ['5Y', { months: 60 }], ['10Y', { months: 120 }]];
const YEARS = { '3Y': 3, '5Y': 5, '10Y': 10 };

const sleep = ms => new Promise(r => setTimeout(r, ms));
const DAY = 864e5;
const dayOf = sec => Math.floor(sec / 86400); // UTC day number

async function chart(symbol) {
  const hosts = ['query1', 'query2'];
  for (let i = 0; i < 4; i++) {
    const now = Math.floor(Date.now() / 1000), from = now - Math.round((10 * 365.25 + 40) * 86400); // 10 years + a buffer
    const url = `https://${hosts[i % 2]}.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?period1=${from}&period2=${now}&interval=1d&includePrePost=false`;
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (mf-tracker)' }, signal: AbortSignal.timeout(30000) });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const j = await res.json();
      const r = j.chart?.result?.[0];
      const ts = r?.timestamp, cl = r?.indicators?.adjclose?.[0]?.adjclose || r?.indicators?.quote?.[0]?.close;
      if (!ts || !cl) throw new Error('no data');
      const m = new Map(); // one close per UTC day, last wins
      ts.forEach((t, k) => { if (cl[k] > 0) m.set(dayOf(t + (r.meta.gmtoffset || 0)), cl[k]); });
      const pts = [...m].sort((a, b) => a[0] - b[0]);
      if (pts.length < 20) throw new Error('too few points');
      return { pts, meta: r.meta };
    } catch (e) {
      if (i === 3) throw new Error(`${symbol}: ${e.message}`);
      await sleep(1500 * (i + 1));
    }
  }
}

// value on or before day d (carry forward)
function at(pts, d) {
  let lo = 0, hi = pts.length - 1, ans = null;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (pts[m][0] <= d) { ans = pts[m]; lo = m + 1; } else hi = m - 1; }
  return ans;
}
function anchorDay(lastDay, back) {
  if (back.days) return lastDay - back.days;
  const d = new Date(lastDay * DAY); const r = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - back.months, 1));
  const last = new Date(Date.UTC(r.getUTCFullYear(), r.getUTCMonth() + 1, 0)).getUTCDate();
  r.setUTCDate(Math.min(d.getUTCDate(), last)); return Math.floor(r.getTime() / DAY);
}
function returns(pts) {
  const last = pts[pts.length - 1];
  return PERIODS.map(([k, back]) => {
    const p = back ? at(pts, anchorDay(last[0], back)) : pts[pts.length - 2];
    if (!p || (back && anchorDay(last[0], back) - p[0] > 10)) return null; // no data that far back
    const abs = last[1] / p[1] - 1;
    const v = YEARS[k] ? Math.pow(1 + abs, 1 / YEARS[k]) - 1 : abs;
    return Math.round(v * 1e4) / 100;
  });
}
// Keep daily points for the last ~400 days and weekly before that, to keep the file small.
function thin(pts) {
  const cut = pts[pts.length - 1][0] - 400;
  const out = []; let lastWeek = null;
  for (const p of pts) {
    if (p[0] >= cut) { out.push(p); continue; }
    const wk = Math.floor((p[0] + 3) / 7);
    if (wk !== lastWeek) { out.push(p); lastWeek = wk; } else out[out.length - 1] = p;
  }
  return out;
}
const sig = v => +v.toPrecision(6);

async function main() {
  console.log('Fetching exchange rates…');
  const fx = {}; // currency -> pts of INR per 1 unit of currency
  const usdinr = (await chart('INR=X')).pts;
  fx.INR = usdinr.map(([d]) => [d, 1]);
  fx.USD = usdinr;
  for (const c of CURRENCIES.filter(c => c !== 'USD')) {
    try {
      const usdc = (await chart(`${c}=X`)).pts; // units of c per 1 USD
      fx[c] = usdc.map(([d, v]) => { const u = at(usdinr, d); return u ? [d, u[1] / v] : null; }).filter(Boolean);
    } catch (e) { console.warn('  skip FX', e.message); }
    await sleep(250);
  }

  console.log('Fetching markets…');
  const out = [];
  for (const [sym, name, country, region, cur, kind] of LIST) {
    try {
      const { pts } = await chart(sym);
      const f = fx[cur];
      const inr = f ? pts.map(([d, v]) => { const r = at(f, d); return r ? [d, v * r[1]] : null; }).filter(Boolean) : null;
      out.push({
        sym, name, country, region, cur, kind,
        last: sig(pts[pts.length - 1][1]), date: new Date(pts[pts.length - 1][0] * DAY).toISOString().slice(0, 10),
        ret: returns(pts), retInr: inr && inr.length > 20 ? returns(inr) : null,
        series: thin(pts).map(([d, v]) => [d, sig(v)]),
      });
      console.log(`  ${sym.padEnd(10)} ${name}`);
    } catch (e) { console.warn('  skip', e.message); }
    await sleep(250);
  }
  if (out.length < LIST.length / 2) throw new Error(`Only ${out.length} of ${LIST.length} markets loaded; not publishing.`);
  await mkdir(new URL('./data/', import.meta.url), { recursive: true });
  await writeFile(new URL('./data/global.json', import.meta.url), JSON.stringify({
    source: 'Yahoo Finance (exchange closing prices and exchange rates)',
    generatedAt: new Date().toISOString(),
    periods: PERIODS.map(p => p[0]),
    markets: out,
    // INR per 1 unit of each currency, for converting charts
    fx: Object.fromEntries(Object.entries(fx).filter(([c]) => c !== 'INR').map(([c, pts]) => [c, thin(pts).map(([d, v]) => [d, sig(v)])])),
  }));
  console.log(`Wrote data/global.json — ${out.length} markets`);
}
main().catch(e => { console.error(e); process.exit(1); });

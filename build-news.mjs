// Builds data/news.json: market-moving headlines from a fixed list of established publishers and
// official regulators (no aggregators, no social media), tagged by topic, plus a price snapshot for the ticker strip.
// Only headline, link, source and time are kept; article text stays with the publisher.
// Run: node build-news.mjs   (Node 18+, no dependencies). The live site refreshes this every ~15 minutes.

import { writeFile, mkdir } from 'node:fs/promises';

const UA = 'mf-tracker/1.0 (+https://github.com/shekhartejwani/mf-tracker)';
// [source, feed URL, official?, region]
const FEEDS = [
  ['RBI', 'https://www.rbi.org.in/pressreleases_rss.xml', true, 'India'],
  ['SEBI', 'https://www.sebi.gov.in/sebirss.xml', true, 'India'],
  ['BSE', 'https://www.bseindia.com/data/xml/notices.xml', true, 'India'],
  ['Economic Times', 'https://economictimes.indiatimes.com/markets/rssfeeds/1977021501.cms', false, 'India'],
  ['Economic Times', 'https://economictimes.indiatimes.com/markets/stocks/rssfeeds/2146842.cms', false, 'India'],
  ['Economic Times', 'https://economictimes.indiatimes.com/news/economy/policy/rssfeeds/1106944246.cms', false, 'India'],
  ['Economic Times', 'https://economictimes.indiatimes.com/markets/commodities/rssfeeds/1808152121.cms', false, 'India'],
  ['Mint', 'https://www.livemint.com/rss/markets', false, 'India'],
  ['Mint', 'https://www.livemint.com/rss/economy', false, 'India'],
  ['BusinessLine', 'https://www.thehindubusinessline.com/markets/feeder/default.rss', false, 'India'],
  ['BusinessLine', 'https://www.thehindubusinessline.com/economy/feeder/default.rss', false, 'India'],
  ['Moneycontrol', 'https://www.moneycontrol.com/rss/marketreports.xml', false, 'India'],
  ['Wall Street Journal', 'https://feeds.a.dj.com/rss/RSSMarketsMain.xml', false, 'Global'],
  ['Financial Times', 'https://www.ft.com/markets?format=rss', false, 'Global'],
  ['BBC', 'https://feeds.bbci.co.uk/news/business/rss.xml', false, 'Global'],
];

// Topic tags (case-insensitive). An item can carry several.
const TOPICS = [
  ['Markets', /\b(sensex|nifty|stock market|share market|markets?|stocks?|shares?|dalal street|equit(y|ies)|ipo|index|indices|rall(y|ies)|sell-?off|investors?|fii|dii|fpi)\b/i],
  ['Policy & Govt', /\b(rbi|reserve bank|sebi|government|govt|ministry|minister|budget|gst|tax(es|ation)?|policy|regulat\w*|cabinet|tariffs?|repo rate|monetary|fiscal|parliament|niti aayog|circular|pli|duty|subsid\w*|centre|lok sabha|rajya sabha|bill|norms?|guidelines?)\b/i],
  ['Economy', /\b(inflation|gdp|cpi|wpi|growth|iip|pmi|trade deficit|exports?|imports?|rupee|forex|economy|economic|jobs|unemployment|interest rates?)\b/i],
  ['Global', /\b(fed|federal reserve|u\.?s\.?|wall street|dow|nasdaq|s&p|china|chinese|japan|europe|ecb|global|world|trump|opec|treasur(y|ies)|dollar|yen|yuan|uk|britain|germany|korea|asia)\b/i],
  ['Commodities', /\b(gold|silver|crude|oil|brent|copper|commodit(y|ies)|natural gas|aluminium|aluminum|zinc|metals?)\b/i],
];
export const SECTORS = [
  ['Banking', /\b(banks?|banking|lenders?|npa|deposits?|loans?|credit)\b/i], ['IT', /\b(it services|software|tech|technology|infosys|tcs|wipro|hcl|ai)\b/i],
  ['Automobile', /\b(auto|automobile|cars?|vehicles?|ev|two-wheelers?|tractors?)\b/i], ['Pharma & Healthcare', /\b(pharma\w*|drugs?|usfda|fda|healthcare|hospitals?|vaccines?)\b/i],
  ['Metals & Mining', /\b(steel|metals?|aluminium|copper|mining|iron ore|coal)\b/i], ['Oil & Gas', /\b(oil|gas|crude|refin\w*|petrol|diesel|opec)\b/i],
  ['Power', /\b(power|electricity|renewable|solar|wind energy|discoms?)\b/i], ['FMCG', /\b(fmcg|consumer goods|food|beverages?|rural demand)\b/i],
  ['Realty', /\b(real estate|realty|housing|property|properties)\b/i], ['Telecom', /\b(telecom|5g|spectrum|tariff hike)\b/i], ['Defence', /\b(defen[cs]e|military|missiles?)\b/i],
  ['Cement & Construction', /\b(cement|construction|infrastructure|roads?|highways?|railways?)\b/i], ['Financial Services', /\b(nbfcs?|insurance|insurers?|mutual funds?|amcs?|fintech|brokers?)\b/i],
];

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'", rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', ndash: '–', mdash: '—', hellip: '…' };
const clean = s => (s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, '')
  .replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e.toLowerCase()] ?? m)
  .replace(/\s+/g, ' ').trim();
const tag = (x, t) => { const m = new RegExp(`<${t}(?:\\s[^>]*)?>([\\s\\S]*?)</${t}>`, 'i').exec(x); return m ? m[1] : ''; };

async function getFeed([source, url, official, region]) {
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/rss+xml, application/xml, text/xml' }, signal: AbortSignal.timeout(30000), redirect: 'follow' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const xml = await res.text();
    const items = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || [];
    return items.map(it => {
      const title = clean(tag(it, 'title')), link = clean(tag(it, 'link')) || clean(tag(it, 'guid'));
      const ts = Date.parse(clean(tag(it, 'pubDate')) || clean(tag(it, 'dc:date')) || '') || null;
      return { title, link, ts, source, official, region };
    }).filter(x => x.title && /^https?:\/\//.test(x.link) && x.ts);
  } catch (e) { console.warn(`  ${source} (${url}): ${e.message}`); return []; }
}

// Price snapshot for the ticker strip (Yahoo, delayed ~15 minutes during market hours).
// Prices for the ticker, the Markets home page and "Why markets moved": [symbol, name, group].
const QUOTES = [
  ['^NSEI', 'Nifty 50', 'India'], ['^BSESN', 'Sensex', 'India'], ['^NSEBANK', 'Nifty Bank', 'India'], ['^NSMIDCP', 'Nifty Next 50', 'India'],
  ['NIFTY_MIDCAP_100.NS', 'Nifty Midcap 100', 'India'], ['^INDIAVIX', 'India VIX', 'India'],
  ['^CNXIT', 'Nifty IT', 'Sector'], ['NIFTY_FIN_SERVICE.NS', 'Nifty Financial', 'Sector'], ['^CNXAUTO', 'Nifty Auto', 'Sector'], ['^CNXPHARMA', 'Nifty Pharma', 'Sector'],
  ['^CNXFMCG', 'Nifty FMCG', 'Sector'], ['^CNXMETAL', 'Nifty Metal', 'Sector'], ['^CNXREALTY', 'Nifty Realty', 'Sector'], ['^CNXENERGY', 'Nifty Energy', 'Sector'],
  ['^CNXPSUBANK', 'Nifty PSU Bank', 'Sector'], ['^CNXINFRA', 'Nifty Infra', 'Sector'], ['^CNXMEDIA', 'Nifty Media', 'Sector'], ['NIFTY_HEALTHCARE.NS', 'Nifty Healthcare', 'Sector'],
  ['^CNXCONSUM', 'Nifty Consumption', 'Sector'],
  ['^GSPC', 'S&P 500', 'World'], ['^IXIC', 'Nasdaq', 'World'], ['^DJI', 'Dow Jones', 'World'], ['^N225', 'Nikkei 225', 'World'], ['^HSI', 'Hang Seng', 'World'],
  ['^FTSE', 'FTSE 100', 'World'], ['^GDAXI', 'DAX', 'World'],
  ['INR=X', 'USD/INR', 'Currency'], ['EURINR=X', 'EUR/INR', 'Currency'], ['GBPINR=X', 'GBP/INR', 'Currency'], ['JPYINR=X', 'JPY/INR', 'Currency'],
  ['AEDINR=X', 'AED/INR', 'Currency'], ['SGDINR=X', 'SGD/INR', 'Currency'], ['AUDINR=X', 'AUD/INR', 'Currency'], ['CNYINR=X', 'CNY/INR', 'Currency'], ['DX-Y.NYB', 'US Dollar Index', 'Currency'],
  ['GC=F', 'Gold', 'Commodity'], ['SI=F', 'Silver', 'Commodity'], ['BZ=F', 'Brent crude', 'Commodity'], ['CL=F', 'WTI crude', 'Commodity'], ['NG=F', 'Natural gas', 'Commodity'], ['HG=F', 'Copper', 'Commodity'],
  ['^FVX', 'US 5-year yield', 'Bond'], ['^TNX', 'US 10-year yield', 'Bond'], ['^TYX', 'US 30-year yield', 'Bond'],
];
async function quotes() {
  const out = [];
  // Yahoo's spark endpoint takes up to 20 symbols per call.
  for (let i = 0; i < QUOTES.length; i += 20) {
    const part = QUOTES.slice(i, i + 20);
    try {
      const q = new URLSearchParams({ symbols: part.map(x => x[0]).join(','), range: '1d', interval: '5m' });
      const res = await fetch(`https://query1.finance.yahoo.com/v7/finance/spark?${q}`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30000) });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const j = await res.json(), by = new Map((j.spark?.result || []).map(r => [r.symbol, r.response?.[0]]));
      for (const [s, n, g] of part) {
        const r = by.get(s), m = r?.meta; if (!m?.regularMarketPrice) continue;
        const prev = m.chartPreviousClose || m.previousClose;
        const closes = (r.indicators?.quote?.[0]?.close || []).filter(v => v != null);
        const step = Math.max(1, Math.ceil(closes.length / 60));
        const pts = closes.filter((v, k) => k % step === 0 || k === closes.length - 1).map(v => +v.toPrecision(6));
        // Yahoo's headline price is sometimes stuck on an old value (around the close it has shown the
        // previous day's close). If the latest 5-minute bar is from the same day and clearly differs, trust the bar.
        let price = m.regularMarketPrice, t = m.regularMarketTime;
        const ts = r.timestamp || [], raw = r.indicators?.quote?.[0]?.close || [];
        let k = raw.length - 1; while (k >= 0 && raw[k] == null) k--;
        if (k >= 0 && ts[k]) {
          const off = m.gmtoffset || 0, day = x => new Date((x + off) * 1000).toISOString().slice(0, 10);
          if (day(ts[k]) === day(t || ts[k]) && Math.abs(raw[k] / price - 1) > 0.002) { price = +raw[k].toPrecision(8); t = Math.max(t || 0, ts[k]); }
        }
        out.push({ sym: s, name: n, group: g, price, prev: prev || null, chg: prev ? Math.round((price / prev - 1) * 1e4) / 100 : null, cur: m.currency, t, pts });
      }
    } catch (e) { console.warn('  quotes:', e.message); }
    await new Promise(r => setTimeout(r, 400));
  }
  await fixPrev(out);
  return out;
}

// Yahoo's "previous close" is sometimes days old (its daily history can skip a session), which made the
// 1-day change wrong. For exchange-traded indices, use the last price of the previous trading day from
// recent hourly data instead, and for NSE indices the official closing value from NSE's daily file.
const NSE_NAMES = { '^NSEI': 'Nifty 50', '^NSEBANK': 'Nifty Bank', '^NSMIDCP': 'Nifty Next 50', 'NIFTY_MIDCAP_100.NS': 'Nifty Midcap 100', '^INDIAVIX': 'India VIX',
  '^CNXIT': 'Nifty IT', 'NIFTY_FIN_SERVICE.NS': 'Nifty Financial Services', '^CNXAUTO': 'Nifty Auto', '^CNXPHARMA': 'Nifty Pharma', '^CNXFMCG': 'Nifty FMCG',
  '^CNXMETAL': 'Nifty Metal', '^CNXREALTY': 'Nifty Realty', '^CNXENERGY': 'Nifty Energy', '^CNXPSUBANK': 'Nifty PSU Bank', '^CNXINFRA': 'Nifty Infrastructure',
  '^CNXMEDIA': 'Nifty Media', 'NIFTY_HEALTHCARE.NS': 'Nifty Healthcare Index', '^CNXCONSUM': 'Nifty India Consumption' };
const ist = sec => new Date((sec + 19800) * 1000).toISOString().slice(0, 10); // YYYY-MM-DD in India time
async function nseCloses(beforeDay) {
  // NSE publishes one file per trading day with every index's official close; take the latest one before beforeDay.
  for (let k = 1; k <= 8; k++) {
    const d = new Date(Date.parse(beforeDay + 'T00:00:00Z') - k * 864e5), dd = d.toISOString().slice(0, 10);
    const name = `${dd.slice(8, 10)}${dd.slice(5, 7)}${dd.slice(0, 4)}`;
    try {
      const res = await fetch(`https://archives.nseindia.com/content/indices/ind_close_all_${name}.csv`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20000) });
      if (!res.ok) continue;
      const m = new Map();
      for (const line of (await res.text()).split(/\r?\n/).slice(1)) { const c = line.split(','); if (c.length > 5 && +c[5] > 0) m.set(c[0].trim().toLowerCase(), +c[5]); }
      if (m.size) return { day: dd, m };
    } catch {}
  }
  return null;
}
async function fixPrev(out) {
  const exch = out.filter(q => ['India', 'Sector', 'World'].includes(q.group) && q.t);
  for (let i = 0; i < exch.length; i += 20) {
    const part = exch.slice(i, i + 20);
    // Hourly bars first, then daily bars: a daily bar holds the official closing price (after the closing
    // session), which the last hourly bar can miss, so where it exists it wins.
    for (const interval of ['60m', '1d']) try {
      const q = new URLSearchParams({ symbols: part.map(x => x.sym).join(','), range: '5d', interval });
      const res = await fetch(`https://query1.finance.yahoo.com/v7/finance/spark?${q}`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30000) });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const j = await res.json(), by = new Map((j.spark?.result || []).map(r => [r.symbol, r.response?.[0]]));
      for (const x of part) {
        const r = by.get(x.sym); if (!r?.timestamp) continue;
        const off = r.meta?.gmtoffset || 0, day = s => new Date((s + off) * 1000).toISOString().slice(0, 10), today = day(x.t);
        const cl = r.indicators?.quote?.[0]?.close || []; let last = null;
        r.timestamp.forEach((t, k) => { if (cl[k] > 0 && day(t) < today) last = cl[k]; });
        if (last) x.prev = +last.toPrecision(7);
      }
    } catch (e) { console.warn('  previous close:', interval, e.message); }
    await new Promise(r => setTimeout(r, 400));
  }
  const nse = out.filter(q => NSE_NAMES[q.sym] && q.t);
  if (nse.length) {
    const f = await nseCloses(ist(Math.max(...nse.map(q => q.t))));
    if (f) for (const q of nse) { const v = f.m.get(NSE_NAMES[q.sym].toLowerCase()); if (v && f.day < ist(q.t)) q.prev = v; }
  }
  for (const q of out) if (q.prev) q.chg = Math.round((q.price / q.prev - 1) * 1e4) / 100;
}

async function main() {
  const all = (await Promise.all(FEEDS.map(getFeed))).flat();
  const cutoff = Date.now() - 4 * 864e5, seen = new Set(), items = [];
  for (const x of all.sort((a, b) => b.ts - a.ts)) {
    const k = x.title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 80);
    if (x.ts < cutoff || x.ts > Date.now() + 36e5 || seen.has(k)) continue;
    seen.add(k);
    const tags = TOPICS.filter(([, rx]) => rx.test(x.title)).map(t => t[0]);
    if (x.official && !tags.includes('Policy & Govt')) tags.unshift('Policy & Govt');
    const sectors = SECTORS.filter(([, rx]) => rx.test(x.title)).map(t => t[0]);
    items.push({ t: x.title, u: x.link, s: x.source, o: x.official || undefined, r: x.region, ts: x.ts, tags, sec: sectors.length ? sectors : undefined });
    if (items.length >= 400) break;
  }
  const out = { generatedAt: new Date().toISOString(), sources: [...new Set(FEEDS.map(f => f[0]))], quotes: await quotes(), items };
  await mkdir(new URL('./data/', import.meta.url), { recursive: true });
  await writeFile(new URL('./data/news.json', import.meta.url), JSON.stringify(out));
  console.log(`Wrote data/news.json — ${items.length} headlines from ${new Set(items.map(i => i.s)).size} sources, ${out.quotes.length} quotes`);
}
main().catch(e => { console.error(e); process.exit(1); });

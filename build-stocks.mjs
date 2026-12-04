// Builds data/stocks.json (every BSE-listed equity, which covers practically all NSE-listed companies too)
// and data/s/IN_<code>.json chart files.
// Sources: BSE official daily bhavcopy (price, previous close, volume, turnover, BSE group)
//          + Yahoo Finance split-adjusted history for returns over 1W–10Y.
// Run: node build-stocks.mjs   (Node 18+, no dependencies)

import { writeFile } from 'node:fs/promises';
import { UA, PERIODS, history, returns, keyOf, writeSeries, ensureDir, sleep, sig } from './yahoo.mjs';

const BHAV = d => `https://www.bseindia.com/download/BhavCopy/Equity/BhavCopy_BSE_CM_0_0_0_${d}_F_0000.CSV`;
const GROUPS = { A: 'A (large, most traded)', B: 'B', T: 'T (trade-to-trade)', X: 'X', XT: 'XT', Z: 'Z (non-compliant)', M: 'SME', MT: 'SME' };

// Sector and news names for the largest companies (BSE ticker → [sector, ...names used in headlines]).
export const BIG = {
  RELIANCE: ['Oil & Gas', 'Reliance Industries', 'RIL', 'Reliance'], TCS: ['IT', 'TCS', 'Tata Consultancy'], HDFCBANK: ['Banking', 'HDFC Bank'],
  ICICIBANK: ['Banking', 'ICICI Bank'], INFY: ['IT', 'Infosys'], SBIN: ['Banking', 'SBI', 'State Bank of India'], BHARTIARTL: ['Telecom', 'Bharti Airtel', 'Airtel'],
  ITC: ['FMCG', 'ITC'], LT: ['Capital Goods', 'Larsen & Toubro', 'L&T'], HINDUNILVR: ['FMCG', 'Hindustan Unilever', 'HUL'], KOTAKBANK: ['Banking', 'Kotak Mahindra Bank', 'Kotak Bank'],
  AXISBANK: ['Banking', 'Axis Bank'], BAJFINANCE: ['Financial Services', 'Bajaj Finance'], BAJAJFINSV: ['Financial Services', 'Bajaj Finserv'], ASIANPAINT: ['Consumer', 'Asian Paints'],
  MARUTI: ['Automobile', 'Maruti Suzuki', 'Maruti'], 'M&M': ['Automobile', 'Mahindra & Mahindra', 'M&M'], TMPV: ['Automobile', 'Tata Motors'], TMCV: ['Automobile', 'Tata Motors'],
  'BAJAJ-AUTO': ['Automobile', 'Bajaj Auto'], HEROMOTOCO: ['Automobile', 'Hero MotoCorp'], EICHERMOT: ['Automobile', 'Eicher Motors', 'Royal Enfield'], TVSMOTOR: ['Automobile', 'TVS Motor'],
  ASHOKLEY: ['Automobile', 'Ashok Leyland'], BOSCHLTD: ['Automobile', 'Bosch'], MRF: ['Automobile', 'MRF'],
  SUNPHARMA: ['Pharma & Healthcare', 'Sun Pharma'], DRREDDY: ['Pharma & Healthcare', "Dr Reddy's", 'Dr. Reddy'], CIPLA: ['Pharma & Healthcare', 'Cipla'], DIVISLAB: ["Pharma & Healthcare", "Divi's"],
  LUPIN: ['Pharma & Healthcare', 'Lupin'], AUROPHARMA: ['Pharma & Healthcare', 'Aurobindo Pharma'], ZYDUSLIFE: ['Pharma & Healthcare', 'Zydus'], TORNTPHARM: ['Pharma & Healthcare', 'Torrent Pharma'],
  APOLLOHOSP: ['Pharma & Healthcare', 'Apollo Hospitals'], TITAN: ['Consumer', 'Titan'], ULTRACEMCO: ['Cement & Construction', 'UltraTech Cement', 'UltraTech'],
  SHREECEM: ['Cement & Construction', 'Shree Cement'], AMBUJACEM: ['Cement & Construction', 'Ambuja Cements'], ACC: ['Cement & Construction', 'ACC'], GRASIM: ['Cement & Construction', 'Grasim'],
  NESTLEIND: ['FMCG', 'Nestle India'], BRITANNIA: ['FMCG', 'Britannia'], TATACONSUM: ['FMCG', 'Tata Consumer'], DABUR: ['FMCG', 'Dabur'], MARICO: ['FMCG', 'Marico'],
  GODREJCP: ['FMCG', 'Godrej Consumer'], COLPAL: ['FMCG', 'Colgate'], UNITDSPR: ['FMCG', 'United Spirits'], UBL: ['FMCG', 'United Breweries'],
  WIPRO: ['IT', 'Wipro'], HCLTECH: ['IT', 'HCLTech', 'HCL Tech'], TECHM: ['IT', 'Tech Mahindra'], PERSISTENT: ['IT', 'Persistent Systems'],
  COFORGE: ['IT', 'Coforge'], MPHASIS: ['IT', 'Mphasis'], NTPC: ['Power', 'NTPC'], POWERGRID: ['Power', 'Power Grid'], TATAPOWER: ['Power', 'Tata Power'],
  ADANIGREEN: ['Power', 'Adani Green'], ADANIPOWER: ['Power', 'Adani Power'], NHPC: ['Power', 'NHPC'], ONGC: ['Oil & Gas', 'ONGC'], BPCL: ['Oil & Gas', 'BPCL'],
  IOC: ['Oil & Gas', 'Indian Oil', 'IOC'], GAIL: ['Oil & Gas', 'GAIL'], COALINDIA: ['Metals & Mining', 'Coal India'], TATASTEEL: ['Metals & Mining', 'Tata Steel'],
  JSWSTEEL: ['Metals & Mining', 'JSW Steel'], HINDALCO: ['Metals & Mining', 'Hindalco'], VEDL: ['Metals & Mining', 'Vedanta'], SAIL: ['Metals & Mining', 'SAIL'],
  NMDC: ['Metals & Mining', 'NMDC'], HINDZINC: ['Metals & Mining', 'Hindustan Zinc'], ADANIENT: ['Infrastructure', 'Adani Enterprises'], ADANIPORTS: ['Infrastructure', 'Adani Ports'],
  HDFCLIFE: ['Insurance', 'HDFC Life'], SBILIFE: ['Insurance', 'SBI Life'], LICI: ['Insurance', 'LIC'],
  INDUSINDBK: ['Banking', 'IndusInd Bank'], PNB: ['Banking', 'Punjab National Bank', 'PNB'], BANKBARODA: ['Banking', 'Bank of Baroda'], CANBK: ['Banking', 'Canara Bank'],
  IDFCFIRSTB: ['Banking', 'IDFC First Bank'], YESBANK: ['Banking', 'Yes Bank'], SBICARD: ['Financial Services', 'SBI Card'], CHOLAFIN: ['Financial Services', 'Cholamandalam'],
  MUTHOOTFIN: ['Financial Services', 'Muthoot Finance'], JIOFIN: ['Financial Services', 'Jio Financial'], RECLTD: ['Financial Services', 'REC'], PFC: ['Financial Services', 'Power Finance Corporation', 'PFC'],
  IRFC: ['Financial Services', 'IRFC'], SHRIRAMFIN: ['Financial Services', 'Shriram Finance'], HAL: ['Defence', 'HAL', 'Hindustan Aeronautics'], BEL: ['Defence', 'Bharat Electronics', 'BEL'],
  MAZDOCK: ['Defence', 'Mazagon Dock'], SIEMENS: ['Capital Goods', 'Siemens'], ABB: ['Capital Goods', 'ABB India'], HAVELLS: ['Capital Goods', 'Havells'],
  VOLTAS: ['Consumer', 'Voltas'], DMART: ['Consumer', 'DMart', 'Avenue Supermarts'], TRENT: ['Consumer', 'Trent'], ETERNAL: ['Consumer', 'Eternal', 'Zomato'],
  IRCTC: ['Consumer', 'IRCTC'], INDIGO: ['Logistics', 'IndiGo', 'InterGlobe'], PIDILITIND: ['Chemicals', 'Pidilite'], UPL: ['Chemicals', 'UPL'], SRF: ['Chemicals', 'SRF'],
  DLF: ['Realty', 'DLF'], GODREJPROP: ['Realty', 'Godrej Properties'], OBEROIRLTY: ['Realty', 'Oberoi Realty'], LODHA: ['Realty', 'Lodha', 'Macrotech'],
  DIXON: ['Capital Goods', 'Dixon Technologies'], POLYCAB: ['Capital Goods', 'Polycab'], CUMMINSIND: ['Capital Goods', 'Cummins India'], BHEL: ['Capital Goods', 'BHEL'],
  IDEA: ['Telecom', 'Vodafone Idea'], INDUSTOWER: ['Telecom', 'Indus Towers'], PAYTM: ['Financial Services', 'Paytm', 'One97'], NYKAA: ['Consumer', 'Nykaa'],
  POLICYBZR: ['Financial Services', 'PB Fintech', 'Policybazaar'], NAUKRI: ['IT', 'Info Edge', 'Naukri'], MCX: ['Financial Services', 'MCX'],
};

// Keyword rules for everything else (first match wins). Names in the BSE file are upper case.
const RULES = [
  ['Banking', /\bBANK\b/], ['Insurance', /INSURANCE|ASSURANCE/], ['Financial Services', /FINANCE|FINANCIAL|FINSERV|CAPITAL|CREDIT|INVEST|LEASING|HOUSING FIN|SECURITIES|BROKING|FINCORP/],
  ['IT', /INFOTECH|INFOSYS|SOFTWARE|TECHNOLOG|SYSTEMS|DIGITAL|DATA|COMPUTER|INFORMATICS|CYBER/],
  ['Pharma & Healthcare', /PHARM|LAB|DRUG|HEALTH|HOSPITAL|MEDI|BIOTECH|LIFE ?SCIENCE|REMEDIES|DIAGNOSTIC/],
  ['Automobile', /MOTOR|AUTO|TYRE|TIRE|VEHICLE|FORGING/], ['Metals & Mining', /STEEL|METAL|ALLOY|IRON|ALUMIN|COPPER|ZINC|MINING|MINERAL|ISPAT|COAL/],
  ['Oil & Gas', /PETRO|OIL|GAS\b|REFIN/], ['Power', /POWER|ENERGY|ELECTRICITY|SOLAR|WIND|RENEWABLE/],
  ['Cement & Construction', /CEMENT|CONSTRUCT|BUILDCON|INFRA ?PROJ|ENGINEERING|PROJECTS/], ['Realty', /REALTY|REAL ESTATE|PROPERT|ESTATE|DEVELOPERS|HOUSING\b/],
  ['Chemicals', /CHEM|FERTILI|PESTICIDE|AGROCHEM|PAINT|POLYMER|PLAST/], ['Textiles', /TEXTILE|SPINNING|MILLS|FABRIC|COTTON|GARMENT|APPAREL|YARN|SILK|DENIM/],
  ['FMCG', /FOODS?\b|BEVERAGE|CONSUMER PRODUCTS|DAIRY|SUGAR|TEA\b|AGRO|EDIBLE|SPICE|BISCUIT/], ['Telecom', /TELECOM|COMMUNICATION|CABLE|BROADBAND/],
  ['Media', /MEDIA|ENTERTAINMENT|FILMS|BROADCAST|PUBLICATION|NEWS/], ['Logistics', /LOGISTIC|SHIPPING|TRANSPORT|AVIATION|AIRLINE|PORT\b|CARGO|COURIER/],
  ['Capital Goods', /ELECTRIC|CABLES|MACHIN|EQUIPMENT|INDUSTRIES|PUMP|VALVE|BEARING|TOOLS/],
  ['Consumer', /RETAIL|JEWEL|HOTEL|RESORT|TRAVEL|LEISURE|FOOTWEAR|FASHION|APPLIANCE/],
];
const sectorOf = (tk, name) => BIG[tk]?.[0] || (/\bETF\b|BEES\b/i.test(name + ' ' + tk) ? 'ETF' : null) || RULES.find(([, rx]) => rx.test(name))?.[0] || 'Other';
const titleCase = s => s.toLowerCase().replace(/\b([a-z])/g, c => c.toUpperCase()).replace(/\bLtd\.?$/i, 'Ltd').replace(/\b(Of|And|The)\b/g, w => w.toLowerCase());

function parseCsv(text) {
  const lines = text.trim().split(/\r?\n/), head = lines[0].split(',');
  return lines.slice(1).map(l => { const f = l.split(','); return Object.fromEntries(head.map((h, i) => [h, f[i]])); });
}

async function latestBhav() {
  // Walk back from today (IST) to the last trading day that has a published file.
  const now = new Date(Date.now() + 5.5 * 3600e3);
  for (let back = 0; back < 10; back++) {
    const d = new Date(now.getTime() - back * 864e5), ymd = d.toISOString().slice(0, 10).replace(/-/g, '');
    try {
      const res = await fetch(BHAV(ymd), { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(60000) });
      if (res.ok) { const t = await res.text(); if (t.startsWith('TradDt')) return { ymd, rows: parseCsv(t) }; }
    } catch {}
    await sleep(300);
  }
  throw new Error('No BSE bhavcopy found in the last 10 days');
}

async function main() {
  console.log('Fetching BSE bhavcopy…');
  const { ymd, rows } = await latestBhav();
  const eq = rows.filter(r => r.FinInstrmTp === 'STK' && GROUPS[r.SctySrs] && +r.ClsPric > 0)
    .sort((a, b) => (+b.TtlTrfVal || 0) - (+a.TtlTrfVal || 0)); // most traded first, so they are fetched first
  console.log(`  ${eq.length} equities on ${ymd}`);

  console.log('Fetching split-adjusted history (Yahoo)…');
  // Yahoo keeps full history for most BSE tickers (.BO); for some large companies it only has it under the NSE ticker (.NS).
  const sym = r => r.TckrSymb + '.BO';
  const bo = await history(eq.map(sym));
  const good = r => (bo.get(sym(r)) || []).length >= 20;
  const ns = await history(eq.filter(r => !good(r)).map(r => r.TckrSymb + '.NS'));
  const hist = new Map(eq.map(r => [sym(r), good(r) ? bo.get(sym(r)) : ns.get(r.TckrSymb + '.NS') || bo.get(sym(r))]).filter(([, v]) => v && v.length >= 2));
  console.log(`  history for ${hist.size} of ${eq.length} (${ns.size} via NSE ticker)`);

  const dir = new URL('./data/s/', import.meta.url); await ensureDir(dir);
  const out = [];
  for (const r of eq) {
    const pts = hist.get(sym(r)), close = +r.ClsPric, prev = +r.PrvsClsgPric;
    const key = 'IN_' + keyOf(r.FinInstrmId);
    let ret = PERIODS.map(() => null);
    if (pts) { ret = returns(pts); await writeSeries(dir, key, pts); }
    ret[0] = prev > 0 ? Math.round((close / prev - 1) * 1e4) / 100 : ret[0]; // 1 day: official BSE close vs previous close
    // 52-week high and low of daily closing prices (history plus today's BSE close).
    let hi = null, lo = null;
    if (pts?.length) {
      const from = pts[pts.length - 1][0] - 365;
      const yr = pts.filter(p => p[0] >= from).map(p => p[1]).concat(close);
      if (yr.length >= 150) { hi = sig(Math.max(...yr)); lo = sig(Math.min(...yr)); }
    }
    out.push([+r.FinInstrmId, r.TckrSymb, titleCase(r.FinInstrmNm), r.SctySrs, sectorOf(r.TckrSymb, r.FinInstrmNm), close, +r.TtlTradgVol || 0,
      Math.round(+r.TtlTrfVal || 0), ret, pts ? key : null, r.ISIN, hi, lo, prev > 0 ? prev : null]);
  }
  out.sort((a, b) => b[7] - a[7]); // most traded first
  await writeFile(new URL('./data/stocks.json', import.meta.url), JSON.stringify({
    source: 'BSE official bhavcopy (prices, volume) + Yahoo Finance split-adjusted history (returns)',
    generatedAt: new Date().toISOString(), asOf: `${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6)}`,
    periods: PERIODS.map(p => p[0]), groups: GROUPS,
    names: Object.fromEntries(Object.entries(BIG).map(([k, v]) => [k, v.slice(1)])),
    fields: ['code', 'ticker', 'name', 'group', 'sector', 'close', 'volume', 'turnover', 'ret', 'series', 'isin', 'high52', 'low52', 'prevClose'],
    rows: out,
  }));
  console.log(`Wrote data/stocks.json — ${out.length} stocks`);
}
main().catch(e => { console.error(e); process.exit(1); });

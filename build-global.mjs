// Builds data/global.json (world indices, leading stocks by country, commodity futures, commodity ETFs, country ETFs)
// with returns in local currency and in Indian rupees, plus data/s/<key>.json chart files.
// Source: Yahoo Finance (free, unofficial; a symbol that fails is skipped and the rest still publish).
// Run: node build-global.mjs   (Node 18+, no dependencies)

import { writeFile } from 'node:fs/promises';
import { history, returns, at, sig, keyOf, writeSeries, ensureDir, UA, sleep } from './yahoo.mjs';

// ---- Instruments: [symbol, name, country, region, currency, kind, extra] ----
const IDX = [
  ['^GSPC', 'S&P 500', 'United States', 'Americas', 'USD'], ['^NDX', 'Nasdaq 100', 'United States', 'Americas', 'USD'], ['^DJI', 'Dow Jones', 'United States', 'Americas', 'USD'],
  ['^GSPTSE', 'S&P/TSX Composite', 'Canada', 'Americas', 'CAD'], ['^BVSP', 'Bovespa', 'Brazil', 'Americas', 'BRL'],
  ['^FTSE', 'FTSE 100', 'United Kingdom', 'Europe', 'GBP'], ['^GDAXI', 'DAX 40', 'Germany', 'Europe', 'EUR'], ['^FCHI', 'CAC 40', 'France', 'Europe', 'EUR'],
  ['^STOXX50E', 'Euro Stoxx 50', 'Eurozone', 'Europe', 'EUR'], ['^SSMI', 'SMI', 'Switzerland', 'Europe', 'CHF'], ['^AEX', 'AEX', 'Netherlands', 'Europe', 'EUR'],
  ['^N225', 'Nikkei 225', 'Japan', 'Asia-Pacific', 'JPY'], ['^KS11', 'KOSPI', 'South Korea', 'Asia-Pacific', 'KRW'], ['000001.SS', 'Shanghai Composite', 'China', 'Asia-Pacific', 'CNY'],
  ['^HSI', 'Hang Seng', 'Hong Kong', 'Asia-Pacific', 'HKD'], ['^TWII', 'Taiwan Weighted', 'Taiwan', 'Asia-Pacific', 'TWD'], ['^AXJO', 'S&P/ASX 200', 'Australia', 'Asia-Pacific', 'AUD'],
  ['^STI', 'Straits Times', 'Singapore', 'Asia-Pacific', 'SGD'], ['^JKSE', 'Jakarta Composite', 'Indonesia', 'Asia-Pacific', 'IDR'],
  ['^NSEI', 'Nifty 50', 'India', 'Asia-Pacific', 'INR'], ['^BSESN', 'Sensex', 'India', 'Asia-Pacific', 'INR'], ['^NSEBANK', 'Nifty Bank', 'India', 'Asia-Pacific', 'INR'],
].map(r => [...r, 'index']);

// Largest listed companies per market (by market value, a curated list; reviewed occasionally).
const C = (country, region, cur, list) => list.map(([s, n]) => [s, n, country, region, cur, 'stock']);
const STOCKS = [
  ...C('United States', 'Americas', 'USD', [['AAPL', 'Apple'], ['MSFT', 'Microsoft'], ['NVDA', 'Nvidia'], ['AMZN', 'Amazon'], ['GOOGL', 'Alphabet (Google)'], ['META', 'Meta Platforms'],
    ['AVGO', 'Broadcom'], ['TSLA', 'Tesla'], ['BRK-B', 'Berkshire Hathaway'], ['JPM', 'JPMorgan Chase'], ['LLY', 'Eli Lilly'], ['V', 'Visa'], ['XOM', 'Exxon Mobil'], ['UNH', 'UnitedHealth'],
    ['MA', 'Mastercard'], ['COST', 'Costco'], ['WMT', 'Walmart'], ['PG', 'Procter & Gamble'], ['JNJ', 'Johnson & Johnson'], ['HD', 'Home Depot'], ['ORCL', 'Oracle'], ['NFLX', 'Netflix'],
    ['BAC', 'Bank of America'], ['KO', 'Coca-Cola'], ['PEP', 'PepsiCo'], ['CVX', 'Chevron'], ['ABBV', 'AbbVie'], ['AMD', 'AMD'], ['CRM', 'Salesforce'], ['ADBE', 'Adobe']]),
  ...C('Canada', 'Americas', 'CAD', [['RY.TO', 'Royal Bank of Canada'], ['TD.TO', 'Toronto-Dominion Bank'], ['SHOP.TO', 'Shopify'], ['ENB.TO', 'Enbridge'], ['CNR.TO', 'Canadian National Railway'],
    ['CP.TO', 'Canadian Pacific Kansas City'], ['BMO.TO', 'Bank of Montreal'], ['BN.TO', 'Brookfield'], ['CNQ.TO', 'Canadian Natural Resources'], ['SU.TO', 'Suncor Energy']]),
  ...C('Brazil', 'Americas', 'BRL', [['PETR4.SA', 'Petrobras'], ['VALE3.SA', 'Vale'], ['ITUB4.SA', 'Itaú Unibanco'], ['BBDC4.SA', 'Bradesco'], ['ABEV3.SA', 'Ambev'],
    ['WEGE3.SA', 'WEG'], ['BBAS3.SA', 'Banco do Brasil'], ['B3SA3.SA', 'B3']]),
  ...C('United Kingdom', 'Europe', 'GBP', [['AZN.L', 'AstraZeneca'], ['SHEL.L', 'Shell'], ['HSBA.L', 'HSBC'], ['ULVR.L', 'Unilever'], ['BP.L', 'BP'], ['RIO.L', 'Rio Tinto'],
    ['GSK.L', 'GSK'], ['REL.L', 'RELX'], ['DGE.L', 'Diageo'], ['BATS.L', 'British American Tobacco'], ['LSEG.L', 'London Stock Exchange Group'], ['BARC.L', 'Barclays'],
    ['LLOY.L', 'Lloyds Banking'], ['RR.L', 'Rolls-Royce'], ['NG.L', 'National Grid']]),
  ...C('Germany', 'Europe', 'EUR', [['SAP.DE', 'SAP'], ['SIE.DE', 'Siemens'], ['ALV.DE', 'Allianz'], ['DTE.DE', 'Deutsche Telekom'], ['MBG.DE', 'Mercedes-Benz'], ['BMW.DE', 'BMW'],
    ['BAS.DE', 'BASF'], ['MUV2.DE', 'Munich Re'], ['IFX.DE', 'Infineon'], ['DBK.DE', 'Deutsche Bank'], ['ADS.DE', 'Adidas'], ['RHM.DE', 'Rheinmetall'], ['VOW3.DE', 'Volkswagen'], ['DHL.DE', 'DHL Group']]),
  ...C('France', 'Europe', 'EUR', [['MC.PA', 'LVMH'], ['TTE.PA', 'TotalEnergies'], ['OR.PA', "L'Oréal"], ['SAN.PA', 'Sanofi'], ['AIR.PA', 'Airbus'], ['SU.PA', 'Schneider Electric'],
    ['BNP.PA', 'BNP Paribas'], ['RMS.PA', 'Hermès'], ['AI.PA', 'Air Liquide'], ['SAF.PA', 'Safran'], ['EL.PA', 'EssilorLuxottica'], ['CS.PA', 'AXA']]),
  ...C('Netherlands', 'Europe', 'EUR', [['ASML.AS', 'ASML'], ['ADYEN.AS', 'Adyen'], ['PRX.AS', 'Prosus'], ['INGA.AS', 'ING'], ['HEIA.AS', 'Heineken']]),
  ...C('Switzerland', 'Europe', 'CHF', [['NESN.SW', 'Nestlé'], ['NOVN.SW', 'Novartis'], ['UBSG.SW', 'UBS'], ['ZURN.SW', 'Zurich Insurance'], ['ABBN.SW', 'ABB'],
    ['CFR.SW', 'Richemont'], ['LONN.SW', 'Lonza']]),
  ...C('Japan', 'Asia-Pacific', 'JPY', [['7203.T', 'Toyota'], ['6758.T', 'Sony'], ['8306.T', 'Mitsubishi UFJ'], ['6861.T', 'Keyence'], ['9984.T', 'SoftBank Group'], ['6501.T', 'Hitachi'],
    ['9983.T', 'Fast Retailing (Uniqlo)'], ['8035.T', 'Tokyo Electron'], ['4063.T', 'Shin-Etsu Chemical'], ['7974.T', 'Nintendo'], ['9432.T', 'NTT'], ['8316.T', 'Sumitomo Mitsui'],
    ['6098.T', 'Recruit'], ['4502.T', 'Takeda'], ['7267.T', 'Honda'], ['8058.T', 'Mitsubishi Corp'], ['8001.T', 'Itochu'], ['7011.T', 'Mitsubishi Heavy']]),
  ...C('South Korea', 'Asia-Pacific', 'KRW', [['005930.KS', 'Samsung Electronics'], ['000660.KS', 'SK Hynix'], ['373220.KS', 'LG Energy Solution'], ['207940.KS', 'Samsung Biologics'],
    ['005380.KS', 'Hyundai Motor'], ['000270.KS', 'Kia'], ['005490.KS', 'POSCO Holdings'], ['035420.KS', 'NAVER'], ['035720.KS', 'Kakao'], ['051910.KS', 'LG Chem'],
    ['105560.KS', 'KB Financial'], ['012330.KS', 'Hyundai Mobis']]),
  ...C('China', 'Asia-Pacific', 'CNY', [['600519.SS', 'Kweichow Moutai'], ['300750.SZ', 'CATL'], ['601318.SS', 'Ping An Insurance (A)'], ['600036.SS', 'China Merchants Bank'],
    ['000858.SZ', 'Wuliangye'], ['601398.SS', 'ICBC (A)'], ['600900.SS', 'China Yangtze Power'], ['000333.SZ', 'Midea Group']]),
  ...C('Hong Kong', 'Asia-Pacific', 'HKD', [['0700.HK', 'Tencent'], ['9988.HK', 'Alibaba'], ['3690.HK', 'Meituan'], ['1299.HK', 'AIA Group'], ['0005.HK', 'HSBC (HK)'],
    ['0939.HK', 'China Construction Bank'], ['0941.HK', 'China Mobile'], ['1810.HK', 'Xiaomi'], ['9618.HK', 'JD.com'], ['1211.HK', 'BYD'], ['0388.HK', 'HKEX']]),
  ...C('Taiwan', 'Asia-Pacific', 'TWD', [['2330.TW', 'TSMC'], ['2317.TW', 'Hon Hai (Foxconn)'], ['2454.TW', 'MediaTek'], ['2308.TW', 'Delta Electronics'], ['2382.TW', 'Quanta Computer'],
    ['2881.TW', 'Fubon Financial'], ['2412.TW', 'Chunghwa Telecom'], ['3711.TW', 'ASE Technology'], ['2303.TW', 'UMC']]),
  ...C('Australia', 'Asia-Pacific', 'AUD', [['BHP.AX', 'BHP'], ['CBA.AX', 'Commonwealth Bank'], ['CSL.AX', 'CSL'], ['NAB.AX', 'National Australia Bank'], ['WBC.AX', 'Westpac'],
    ['ANZ.AX', 'ANZ'], ['WES.AX', 'Wesfarmers'], ['MQG.AX', 'Macquarie'], ['RIO.AX', 'Rio Tinto (AU)'], ['FMG.AX', 'Fortescue'], ['WDS.AX', 'Woodside'], ['TLS.AX', 'Telstra']]),
  ...C('Singapore', 'Asia-Pacific', 'SGD', [['D05.SI', 'DBS'], ['O39.SI', 'OCBC'], ['U11.SI', 'UOB'], ['Z74.SI', 'Singtel'], ['C6L.SI', 'Singapore Airlines'], ['S68.SI', 'SGX']]),
  ...C('Indonesia', 'Asia-Pacific', 'IDR', [['BBCA.JK', 'Bank Central Asia'], ['BBRI.JK', 'Bank Rakyat Indonesia'], ['BMRI.JK', 'Bank Mandiri'], ['TLKM.JK', 'Telkom Indonesia'], ['ASII.JK', 'Astra International']]),
];

// Commodity futures (front month, continuous). [symbol, name, exchange, unit]
const COMMODITIES = [
  ['GC=F', 'Gold', 'COMEX', 'USD per troy ounce', 'Precious metals'], ['SI=F', 'Silver', 'COMEX', 'USD per troy ounce', 'Precious metals'],
  ['PL=F', 'Platinum', 'NYMEX', 'USD per troy ounce', 'Precious metals'], ['PA=F', 'Palladium', 'NYMEX', 'USD per troy ounce', 'Precious metals'],
  ['HG=F', 'Copper', 'COMEX', 'USD per pound', 'Industrial metals'], ['ALI=F', 'Aluminium', 'COMEX', 'USD per tonne', 'Industrial metals'],
  ['CL=F', 'Crude oil (WTI)', 'NYMEX', 'USD per barrel', 'Energy'], ['BZ=F', 'Crude oil (Brent)', 'ICE', 'USD per barrel', 'Energy'],
  ['NG=F', 'Natural gas', 'NYMEX', 'USD per MMBtu', 'Energy'], ['RB=F', 'Gasoline (RBOB)', 'NYMEX', 'USD per gallon', 'Energy'], ['HO=F', 'Heating oil', 'NYMEX', 'USD per gallon', 'Energy'],
  ['ZC=F', 'Corn', 'CBOT', 'US cents per bushel', 'Agriculture'], ['ZW=F', 'Wheat', 'CBOT', 'US cents per bushel', 'Agriculture'], ['ZS=F', 'Soybeans', 'CBOT', 'US cents per bushel', 'Agriculture'],
  ['KC=F', 'Coffee', 'ICE', 'US cents per pound', 'Agriculture'], ['SB=F', 'Sugar', 'ICE', 'US cents per pound', 'Agriculture'], ['CT=F', 'Cotton', 'ICE', 'US cents per pound', 'Agriculture'],
  ['CC=F', 'Cocoa', 'ICE', 'USD per tonne', 'Agriculture'],
].map(([s, n, ex, unit, grp]) => [s, n, ex, grp, 'USD', 'commodity', unit]);

const CETFS = [['GLD', 'SPDR Gold Shares', 'Gold'], ['IAU', 'iShares Gold Trust', 'Gold'], ['SLV', 'iShares Silver Trust', 'Silver'], ['PPLT', 'abrdn Platinum ETF', 'Platinum'],
  ['PALL', 'abrdn Palladium ETF', 'Palladium'], ['CPER', 'US Copper Index Fund', 'Copper'], ['USO', 'United States Oil Fund', 'Crude oil'], ['BNO', 'United States Brent Oil Fund', 'Crude oil'],
  ['UNG', 'United States Natural Gas Fund', 'Natural gas'], ['DBA', 'Invesco DB Agriculture Fund', 'Agriculture'], ['DBB', 'Invesco DB Base Metals Fund', 'Industrial metals'],
  ['DBC', 'Invesco DB Commodity Index', 'Broad commodities'], ['PDBC', 'Invesco Optimum Yield Diversified Commodity', 'Broad commodities'], ['GSG', 'iShares S&P GSCI Commodity', 'Broad commodities']]
  .map(([s, n, what]) => [s, n, 'NYSE Arca / Nasdaq', what, 'USD', 'cetf']);

const ETFS = [['VOO', 'Vanguard S&P 500 ETF', 'United States', 'Americas'], ['QQQ', 'Invesco QQQ (Nasdaq 100)', 'United States', 'Americas'], ['VTI', 'Vanguard Total US Stock Market', 'United States', 'Americas'],
  ['VT', 'Vanguard Total World Stock', 'World', 'Global'], ['VXUS', 'Vanguard Total International (ex-US)', 'World ex-US', 'Global'], ['VWO', 'Vanguard Emerging Markets', 'Emerging markets', 'Global'],
  ['EWC', 'iShares MSCI Canada', 'Canada', 'Americas'], ['EWZ', 'iShares MSCI Brazil', 'Brazil', 'Americas'], ['EWU', 'iShares MSCI United Kingdom', 'United Kingdom', 'Europe'],
  ['EWG', 'iShares MSCI Germany', 'Germany', 'Europe'], ['EWQ', 'iShares MSCI France', 'France', 'Europe'], ['VGK', 'Vanguard FTSE Europe', 'Eurozone', 'Europe'],
  ['EWJ', 'iShares MSCI Japan', 'Japan', 'Asia-Pacific'], ['EWY', 'iShares MSCI South Korea', 'South Korea', 'Asia-Pacific'], ['MCHI', 'iShares MSCI China', 'China', 'Asia-Pacific'],
  ['FXI', 'iShares China Large-Cap', 'China', 'Asia-Pacific'], ['EWH', 'iShares MSCI Hong Kong', 'Hong Kong', 'Asia-Pacific'], ['EWT', 'iShares MSCI Taiwan', 'Taiwan', 'Asia-Pacific'],
  ['EWA', 'iShares MSCI Australia', 'Australia', 'Asia-Pacific'], ['EWS', 'iShares MSCI Singapore', 'Singapore', 'Asia-Pacific'], ['INDA', 'iShares MSCI India', 'India', 'Asia-Pacific']]
  .map(([s, n, c, r]) => [s, n, c, r, 'USD', 'etf']);

// Bond ETFs used by the planner's global part (not listed on the World tab).
const BETFS = [['BND', 'Vanguard Total Bond Market', 'United States', 'Bonds'], ['BIL', 'SPDR Bloomberg 1-3 Month T-Bill', 'United States', 'Bonds'],
  ['TLT', 'iShares 20+ Year Treasury Bond', 'United States', 'Bonds'], ['LQD', 'iShares iBoxx $ Investment Grade Corporate Bond', 'United States', 'Bonds'],
  ['BNDX', 'Vanguard Total International Bond (USD hedged)', 'World', 'Bonds'], ['EMB', 'iShares J.P. Morgan USD Emerging Markets Bond', 'Emerging markets', 'Bonds']]
  .map(([s, n, c, r]) => [s, n, c, r, 'USD', 'betf']);

const ALL = [...IDX, ...STOCKS, ...COMMODITIES, ...CETFS, ...ETFS, ...BETFS];
const CURRENCIES = [...new Set(ALL.map(r => r[4]))].filter(c => c !== 'INR' && c !== 'USD');

async function main() {
  console.log('Fetching exchange rates…');
  const fxSyms = ['INR=X', ...CURRENCIES.map(c => `${c}=X`)];
  const fxh = await history(fxSyms);
  const usdinr = fxh.get('INR=X'); if (!usdinr) throw new Error('No USD/INR rate');
  const fx = { USD: usdinr }; // INR per 1 unit of currency
  for (const c of CURRENCIES) { const p = fxh.get(`${c}=X`); if (p) fx[c] = p.map(([d, v]) => { const u = at(usdinr, d); return u ? [d, u[1] / v] : null; }).filter(Boolean); }

  console.log(`Fetching ${ALL.length} instruments…`);
  const hist = await history(ALL.map(r => r[0]));
  // Yahoo sometimes has no history for a continuous futures symbol (cocoa, for one). Use the nearest active contract month instead.
  const MONTHS = { 'CC=F': ['CC', 'NYB', { H: 3, K: 5, N: 7, U: 9, Z: 12 }], 'KC=F': ['KC', 'NYB', { H: 3, K: 5, N: 7, U: 9, Z: 12 }], 'SB=F': ['SB', 'NYB', { H: 3, K: 5, N: 7, V: 10 }], 'CT=F': ['CT', 'NYB', { H: 3, K: 5, N: 7, V: 10, Z: 12 }] };
  for (const [sym, [root, ex, mon]] of Object.entries(MONTHS)) {
    if (hist.get(sym)) continue;
    const now = new Date(Date.now() + 25 * 864e5), y = now.getUTCFullYear(), m = now.getUTCMonth() + 1;
    const [c, yy] = [...Object.entries(mon).map(([k, v]) => [k, v, y]), ...Object.entries(mon).map(([k, v]) => [k, v, y + 1])].filter(([, v, yr]) => yr > y || v >= m).map(([k, , yr]) => [k, yr])[0];
    const code = `${root}${c}${String(yy).slice(2)}.${ex}`, pts = (await history([code])).get(code);
    if (pts) { hist.set(sym, pts); console.log(`  ${sym}: using ${code}`); }
  }
  const dir = new URL('./data/s/', import.meta.url); await ensureDir(dir);
  const markets = [];
  for (const [sym, name, country, region, cur, kind, unit] of ALL) {
    const pts = hist.get(sym); if (!pts) { console.warn('  skip', sym); continue; }
    const f = cur === 'INR' ? null : fx[cur];
    const inr = cur === 'INR' ? pts : f ? pts.map(([d, v]) => { const r = at(f, d); return r ? [d, v * r[1]] : null; }).filter(Boolean) : null;
    const key = 'G_' + keyOf(sym);
    await writeSeries(dir, key, pts);
    markets.push({ sym, name, country, region, cur, kind, unit: unit || undefined, last: sig(pts[pts.length - 1][1]),
      date: new Date(pts[pts.length - 1][0] * 864e5).toISOString().slice(0, 10), ret: returns(pts), retInr: inr && inr.length > 20 ? returns(inr) : null, series: key });
  }
  // Total return (price plus dividends / interest) for the ETFs the planner uses, in dollars and in rupees:
  // 1, 3, 5 and 10 years, a year. Close prices alone leave out the income, which is most of a bond fund's return.
  const TR = ['VT', 'VOO', 'QQQ', 'VTI', 'VXUS', 'VWO', 'BND', 'BIL', 'TLT', 'LQD', 'BNDX', 'EMB', 'EWG', 'EWQ', 'FXI', 'VGK', 'EWU', 'EWJ', 'EWH', 'MCHI', 'EWT', 'EWY', 'EWA', 'EWS', 'EWC', 'EWZ'];
  for (const sym of TR) {
    const m = markets.find(x => x.sym === sym); if (!m) continue;
    try {
      const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=max&interval=1mo&events=div`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30000) });
      if (!r.ok) throw new Error(r.status);
      const q = (await r.json()).chart?.result?.[0], adj = q?.indicators?.adjclose?.[0]?.adjclose || [];
      const pts = (q?.timestamp || []).map((t, i) => [Math.floor(t / 86400), adj[i]]).filter(p => p[1] > 0);
      if (pts.length < 13) continue;
      const cagr = (series, y) => { const [d, v] = series[series.length - 1], o = at(series, d - Math.round(y * 365.25)) || series[0]; return o && o[0] <= d - (y * 365.25 - 75) ? +((Math.pow(v / o[1], 1 / y) - 1) * 100).toFixed(2) : null; };
      const inr = pts.map(([d, v]) => { const u = at(usdinr, d); return u ? [d, v * u[1]] : null; }).filter(Boolean);
      m.tr = { per: ['1Y', '3Y', '5Y', '10Y'], usd: [1, 3, 5, 10].map(y => cagr(pts, y)), inr: [1, 3, 5, 10].map(y => cagr(inr, y)) };
      await sleep(400);
    } catch (e) { console.warn('  total return skipped for', sym, e.message); }
  }
  if (markets.length < ALL.length / 2) throw new Error(`Only ${markets.length} of ${ALL.length} loaded; not publishing.`);
  await writeFile(new URL('./data/global.json', import.meta.url), JSON.stringify({
    source: 'Yahoo Finance (exchange closing prices, futures settlement prices and exchange rates)',
    generatedAt: new Date().toISOString(), periods: ['1D', '1W', '1M', '3M', '6M', '1Y', '3Y', '5Y', '10Y'], markets,
    fx: Object.fromEntries(Object.entries(fx).map(([c, pts]) => [c, pts.filter((p, i) => i % 1 === 0).map(([d, v]) => [d, sig(v)])])),
  }));
  console.log(`Wrote data/global.json — ${markets.length} of ${ALL.length} instruments`);
}
main().catch(e => { console.error(e); process.exit(1); });

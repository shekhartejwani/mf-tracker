// IPOs around the world -> data/ipo-global.json
// Official exchange sources only:
//   Japan      JPX new listings page: upcoming and recent IPOs with price range and offering price
//   Hong Kong  HKEX New Listing Report (yearly spreadsheet): listing date, IPO price, funds raised; plus upcoming list
//   Australia  ASX upcoming floats and listings: listing date, issue price, amount raised, business
// Prices since listing: Yahoo Finance (same feed as the World tab). Return is measured against the IPO price.
//   USA        SEC EDGAR filings: final prospectus (424B4) for the IPO price, S-1/F-1 amendments for upcoming price ranges.
//              EDGAR's fair-access rules ask for a declared User-Agent with a contact email (SEC_CONTACT secret).
import { writeFile } from 'node:fs/promises';
import { inflateRawSync, gunzipSync } from 'node:zlib';
import { history, at } from './yahoo.mjs';

const UA = 'Mozilla/5.0 (compatible; FundVaani/1.0; +https://fundvaani.in/)';
const SITE = (process.env.SITE_URL || '').replace(/\/?$/, '/');
const get = async (url, type = 'text') => { const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(60000) }); if (!r.ok) throw new Error(r.status + ' ' + url); return type === 'buf' ? Buffer.from(await r.arrayBuffer()) : type === 'json' ? r.json() : r.text(); };
const ent = s => s.replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n));
const clean = s => ent(String(s).replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const cells = row => [...row.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map(m => clean(m[1]));
const num = s => { const v = parseFloat(String(s ?? '').replace(/[^0-9.\-]/g, '')); return Number.isFinite(v) ? v : null; };
const iso = d => d.toISOString().slice(0, 10);
const today = iso(new Date());
const MON = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };
const r1 = v => v == null || !Number.isFinite(v) ? null : Math.round(v * 10) / 10;
const median = a => { a = a.filter(Number.isFinite).sort((x, y) => x - y); if (!a.length) return null; const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };

// ---------- Japan ----------
async function japan() {
  // The main page holds this calendar year only, so last year's page is added (it matters most in the first months of a year).
  const PAGE = 'https://www.jpx.co.jp/english/listing/stocks/new/';
  const html = await get(PAGE + 'index.html') + await get(PAGE + '00-archives-01.html').catch(e => (console.warn('  JPX last year: ' + e.message), ''));
  const raw = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map(m => m[1]), rows = raw.map(cells);
  const abs = h => h ? new URL(h.replace(/&amp;/g, '&'), 'https://www.jpx.co.jp/').href : null;
  const out = [];
  for (let i = 0; i < rows.length - 1; i++) {
    const a = rows[i], b = rows[i + 1], m = String(a[0] || '').match(/^([A-Z][a-z]{2})\.? (\d{1,2}), (\d{4})/);
    if (!m || a.length < 6 || !/^[0-9A-Z]{4}$/.test(a[2]) || out.some(x => x.code === a[2])) continue;
    const date = iso(new Date(Date.UTC(+m[3], MON[m[1]], +m[2])));
    const links = [...raw[i].matchAll(/href="([^"]+)"/g)].map(m => m[1]);
    out.push({ date, name: a[1], code: a[2], sym: a[2] + '.T', seg: b[0] || '', range: a[5] || '', price: num(b[3]),
      web: links.find(h => /^https?:/.test(h) && !/jpx\.co\.jp/.test(h)) || null, doc: abs(links.find(h => /Outline/i.test(h)) || links.find(h => /\.pdf$/i.test(h))) });
    i++;
  }
  return { k: 'jp', name: 'Japan', exch: 'Tokyo Stock Exchange (JPX)', cur: '¥', src: 'https://www.jpx.co.jp/english/listing/stocks/new/index.html', list: out };
}

// ---------- Hong Kong ----------
function unzip(buf) {
  const files = {}; let e = buf.length - 22;
  while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  let p = buf.readUInt32LE(e + 16); const n = buf.readUInt16LE(e + 10);
  for (let i = 0; i < n; i++) {
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nl).toString();
    const ln = buf.readUInt16LE(off + 26), lx = buf.readUInt16LE(off + 28), data = buf.slice(off + 30 + ln + lx, off + 30 + ln + lx + size);
    files[name] = (method === 8 ? inflateRawSync(data) : data).toString('utf8');
    p += 46 + nl + xl + cl;
  }
  return files;
}
function xlsxRows(buf) { // first worksheet as arrays of cell values (shared strings resolved)
  const f = unzip(buf);
  const ss = [...(f['xl/sharedStrings.xml'] || '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => ent([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(t => t[1]).join('')));
  const sheet = f['xl/worksheets/sheet1.xml'] || '';
  const col = ref => { let c = 0; for (const ch of ref.replace(/\d+/g, '')) c = c * 26 + ch.charCodeAt(0) - 64; return c - 1; };
  return [...sheet.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)].map(r => {
    const row = [];
    for (const c of r[1].matchAll(/<c r="([A-Z]+\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const v = (c[3] || '').match(/<v>([\s\S]*?)<\/v>/)?.[1], t = c[2].match(/t="(\w+)"/)?.[1];
      row[col(c[1])] = t === 's' ? ss[+v] : t === 'inlineStr' ? ent((c[3].match(/<t[^>]*>([\s\S]*?)<\/t>/) || [])[1] || '') : v;
    }
    return row;
  });
}
const excelDate = v => { const n = +v; return Number.isFinite(n) && n > 30000 ? iso(new Date(Date.UTC(1899, 11, 30) + n * 864e5)) : null; };
async function hongKong() {
  const y = new Date().getUTCFullYear(), list = [];
  for (const yr of [y, y - 1]) {
    try {
      const rows = xlsxRows(await get(`https://www2.hkexnews.hk/-/media/HKEXnews/Homepage/New-Listings/New-Listing-Information/New-Listing-Report/Main/NLR${yr}_Eng.xlsx`, 'buf'));
      for (const r of rows) {
        const code = String(r[1] || '').trim(), date = excelDate(r[4]);
        if (!/^\d{4,5}$/.test(code) || !date) continue;
        if (list.some(x => x.code === code)) continue;
        const name = String(r[2] || '').replace(/\s+/g, ' ').replace(/\s*-\s*H shares\s*$/i, '').trim();
        list.push({ date, name, code, sym: String(+code).padStart(4, '0') + '.HK', price: num(r[9]), raised: num(r[8]), sponsor: String(r[5] || '').replace(/\s+/g, ' ').trim().slice(0, 160) || null, pros: excelDate(r[3]) });
      }
    } catch (e) { console.warn(`  HKEX ${yr}: ${e.message}`); }
  }
  // Upcoming: on HKEX's new listing page but not yet in the report.
  try {
    const html = await get('https://www2.hkexnews.hk/New-Listings/New-Listing-Information/Main-Board?sc_lang=en');
    for (const m of html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
      const c = cells(m[1]); if (!/^\d{1,5}$/.test(c[0] || '')) continue;
      const code = c[0].padStart(5, '0');
      if (!list.some(x => x.code === code)) list.push({ date: null, name: c[1], code, sym: String(+code).padStart(4, '0') + '.HK', price: null, upcoming: true });
    }
  } catch {}
  return { k: 'hk', name: 'Hong Kong', exch: 'Hong Kong Exchanges (HKEX), Main Board', cur: 'HK$', src: 'https://www2.hkexnews.hk/New-Listings/New-Listing-Information/Main-Board?sc_lang=en', list };
}

// ---------- Australia ----------
async function australia() {
  const html = await get('https://www.asx.com.au/listings/upcoming-floats-and-listings');
  const text = html.replace(/<(script|style)[\s\S]*?<\/\1>/g, '');
  const list = [];
  // Each float: a heading "Company Name - Friday 22 January 2027 ..." followed by a details table.
  const re = /([^<>]{3,120}?)\s+-\s+(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*day\s+(\d{1,2})\s+([A-Z][a-z]+)\s+(\d{4})[\s\S]*?<table[\s\S]*?<\/table>/g;
  for (const m of text.matchAll(re)) {
    const name = clean(m[1]).split(/dc:title"?:"/).pop().replace(/^[^A-Za-z0-9]+/, ''); const mon = MON[m[3].slice(0, 3)]; if (mon == null) continue;
    const date = iso(new Date(Date.UTC(+m[4], mon, +m[2])));
    const kv = {}; for (const r of m[0].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) { const c = cells(r[1]); if (c.length >= 2) kv[c[0].toLowerCase()] = c[1]; }
    const code = (kv['security code'] || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{3,6}$/.test(code) || list.some(x => x.code === code)) continue;
    const what = (kv['principal activities'] || '').trim();
    list.push({ date, name, code, sym: code + '.AX', price: num(kv['issue price']), raised: num(kv['capital to be raised']), what: what.length > 140 ? what.slice(0, 137) + '…' : what, about: what.length > 140 ? what.slice(0, 600) : null, under: (kv['underwriter'] || '').slice(0, 120) || null, closes: kv['expected offer close date'] || null });
  }
  return { k: 'au', name: 'Australia', exch: 'Australian Securities Exchange (ASX)', cur: 'A$', src: 'https://www.asx.com.au/listings/upcoming-floats-and-listings', list };
}

// ---------- United States (SEC EDGAR) ----------
// EDGAR asks automated tools to declare who they are, with a contact email, and to stay under 10 requests a second.
const SEC_CONTACT = process.env.SEC_CONTACT || '';
const SEC_UA = `India MF Tracker ${SEC_CONTACT}`;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let secLast = 0;
async function sec(url, type = 'text') {
  const wait = secLast + 150 - Date.now(); if (wait > 0) await sleep(wait); secLast = Date.now();
  for (let t = 0; ; t++) {
    const r = await fetch(url, { headers: { 'User-Agent': SEC_UA, 'Accept-Encoding': 'gzip, deflate' }, signal: AbortSignal.timeout(60000) });
    if (r.ok) return type === 'buf' ? Buffer.from(await r.arrayBuffer()) : type === 'json' ? r.json() : r.text();
    if (t < 2 && (r.status === 429 || r.status >= 500)) { await sleep(2000 * (t + 1)); continue; }
    throw new Error(r.status + ' ' + url);
  }
}
const quarter = d => `${d.getUTCFullYear()}/QTR${Math.floor(d.getUTCMonth() / 3) + 1}`;
// Pull the dollar figures out of a prospectus: the final IPO price (424B4) or the expected price range (S-1/F-1 amendments).
function prospectus(html) {
  const t = clean(html.slice(0, 600000).replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/&#x([0-9a-f]+);/gi, (m, h) => String.fromCharCode(parseInt(h, 16))));
  const D = '(?:US)?\\$\\s?(\\d[\\d,]*(?:\\.\\d+)?)', n = v => v ? +v.replace(/,/g, '') : null;
  const range = t.match(new RegExp(`between ${D} and ${D} per (?:share|ADS|American Depositary Share|unit)`, 'i'));
  const price = t.match(new RegExp(`initial public offering price[^$.]{0,90}?${D}`, 'i'))
    || t.match(new RegExp(`public offering price[^$.]{0,40}?${D} per (?:share|ADS|American Depositary Share|unit)`, 'i'))
    || t.match(new RegExp(`offering price (?:of|is) ${D} per (?:share|ADS|American Depositary Share)`, 'i'));
  const sym = t.match(/under the (?:ticker )?symbol [“"']([A-Z]{1,5})[”"']/);
  const ps = t.search(/PROSPECTUS SUMMARY|Prospectus Summary/), sub = t.slice(ps > 0 ? ps : 0, (ps > 0 ? ps : 0) + 60000);
  const ab = sub.match(/(?:Overview|Our Company|Our Business|Company Overview)\s+((?:We are|We're|[A-Z][\w&,.\- ]{1,60} is|We have|We design|We develop|We operate|We provide|We were)[\s\S]{80,600}?\.)\s/);
  const shares = t.match(/([\d,]{5,}) (?:shares of (?:our )?(?:Class A )?common stock|ordinary shares|American Depositary Shares|ADSs)/i);
  return { lo: range ? n(range[1]) : null, hi: range ? n(range[2]) : null, price: price ? n(price[1]) : null, sym: sym ? sym[1] : null, about: ab ? ab[1].replace(/(\w)\s+-(?=\w)/g, '$1-') : null, shares: shares ? +shares[1].replace(/,/g, '') : null };
}
// Broad sector from the SEC industry code (SIC), matched to the S&P 500 sector fund that tracks it.
const US_SECTORS = { Technology: 'XLK', Healthcare: 'XLV', Financials: 'XLF', 'Real estate': 'XLRE', Energy: 'XLE', Utilities: 'XLU', Communication: 'XLC', Materials: 'XLB', 'Consumer staples': 'XLP', 'Consumer discretionary': 'XLY', Industrials: 'XLI' };
function usSector(c) {
  const r = (a, b) => c >= a && c <= b;
  if (r(2830, 2836) || r(3841, 3851) || r(8000, 8099) || c === 5047 || c === 5122 || r(8731, 8731)) return 'Healthcare';
  if (r(6500, 6553) || c === 6798) return 'Real estate';
  if (r(6000, 6799)) return 'Financials';
  if (r(1300, 1389) || r(2900, 2999) || r(4610, 4619) || c === 4922 || c === 4923) return 'Energy';
  if (r(4900, 4991)) return 'Utilities';
  if (r(4800, 4899) || r(7810, 7841) || r(2711, 2741)) return 'Communication';
  if (r(3570, 3579) || r(3600, 3699) || r(7370, 7379) || r(3820, 3829)) return 'Technology';
  if (r(1000, 1499) || r(2600, 2699) || r(2800, 2829) || r(2850, 2899) || r(3200, 3399)) return 'Materials';
  if (r(2000, 2199) || r(5400, 5499) || r(2840, 2844) || r(5140, 5159)) return 'Consumer staples';
  if (r(2200, 2399) || r(2500, 2599) || r(3710, 3716) || r(3940, 3949) || r(5000, 5999) || r(7000, 7099) || r(7900, 7999) || r(8200, 8299) || r(7200, 7299)) return 'Consumer discretionary';
  if (r(1500, 1799) || r(3400, 3569) || r(3580, 3599) || r(3700, 3799) || r(3800, 3819) || r(4000, 4799) || r(7300, 7369) || r(7380, 7389) || r(8700, 8799)) return 'Industrials';
  return null;
}
async function usa() {
  if (!SEC_CONTACT) throw new Error('SEC_CONTACT not set');
  const now = new Date(), prevQ = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 3, 15));
  const since = iso(new Date(Date.now() - 183 * 864e5)), since2 = iso(new Date(Date.now() - 120 * 864e5));
  const rows = [];
  for (const q of [quarter(prevQ), quarter(now)]) {
    let gz;
    try { gz = await sec(`https://www.sec.gov/Archives/edgar/full-index/${q}/form.gz`, 'buf'); }
    catch (e) { if (q === quarter(now)) { console.log(`  USA: no ${q} index yet`); continue; } throw e; } // it appears a few days into a new quarter
    for (const line of gunzipSync(gz).toString('latin1').split('\n')) {
      const m = line.match(/^(424B4|424B1|S-1|S-1\/A|F-1|F-1\/A|S-11|S-11\/A)\s+(.+?)\s+(\d+)\s+(\d{4}-\d\d-\d\d)\s+(\S+)\s*$/);
      if (m) rows.push({ form: m[1], name: m[2], cik: +m[3], date: m[4] });
    }
  }
  const priced = new Set(rows.filter(r => /^424B[14]$/.test(r.form) && r.date >= since).map(r => r.cik));
  const filed = new Set(rows.filter(r => !/^424B/.test(r.form) && r.date >= since2).map(r => r.cik));
  const ciks = [...new Set([...priced, ...filed])];
  console.log(`  USA: checking ${ciks.length} companies on EDGAR`);
  const list = [], drop = { exch: 0, price: [] };
  for (const cik of ciks) {
    let s; try { s = await sec(`https://data.sec.gov/submissions/CIK${String(cik).padStart(10, '0')}.json`, 'json'); } catch { continue; }
    if (s.sic === '6770' || /blank check/i.test(s.sicDescription || '')) continue; // SPACs are shells, not operating companies
    const f = s.filings?.recent; if (!f?.form) continue;
    const F = f.form.map((form, i) => ({ form, date: f.filingDate[i], acc: f.accessionNumber[i], doc: f.primaryDocument[i] })).sort((a, b) => a.date.localeCompare(b.date));
    const reg = F.find(x => /^(S-1|F-1|S-11)$/.test(x.form)); if (!reg) continue;
    // A first-time listing: no annual report before its registration statement (otherwise it is a follow-on sale).
    if (F.some(x => /^(10-K|20-F|40-F)$/.test(x.form) && x.date < reg.date)) continue;
    if (F.some(x => x.form === 'RW' && x.date > reg.date)) continue; // withdrawn
    const url = x => `https://www.sec.gov/Archives/edgar/data/${cik}/${x.acc.replace(/-/g, '')}/${x.doc}`;
    const b4 = F.find(x => /^424B[14]$/.test(x.form) && x.date >= reg.date);
    const name = s.name.replace(/\s+/g, ' ').trim(), sector = s.sicDescription || '';
    if (b4) {
      if (b4.date < since) continue;
      const exch = (s.exchanges || [])[0] || '', tick = (s.tickers || [])[0];
      if (!tick || !/nasdaq|nyse|cboe/i.test(exch)) { drop.exch++; continue; } // only companies trading on a US exchange
      let p = {}; try { p = prospectus(await sec(url(b4))); } catch {}
      if (!p.price) { drop.price.push(name); continue; }
      list.push({ date: b4.date, name, code: tick, sym: tick.replace(/\./g, '-'), seg: sector, sec: usSector(+s.sic), exch, price: p.price, about: p.about, doc: url(b4) });
    } else if (filed.has(cik)) {
      const last = [...F].reverse().find(x => /^(S-1|F-1|S-11)(\/A)?$/.test(x.form));
      if (!last || last.date < since2) continue;
      let p = {}; try { p = prospectus(await sec(url(last))); } catch {}
      if (!p.lo) continue; // no price range yet: still early, not on the calendar
      list.push({ date: null, name, code: p.sym || '', sym: p.sym || '', seg: sector, sec: usSector(+s.sic), range: `${p.lo}–${p.hi}`, lo: p.lo, hi: p.hi, filed: last.date, about: p.about, doc: url(last) });
    }
  }
  console.log(`  USA: left out ${drop.exch} not on a US exchange; no IPO price found for ${drop.price.length}: ${drop.price.slice(0, 15).join('; ')}`);
  return { k: 'us', name: 'USA', exch: 'Nasdaq and NYSE, from SEC filings (EDGAR)', cur: '$', src: 'https://www.sec.gov/edgar/search/', list };
}

// ---------- prices and summary ----------
let prevCopy; const lastGood = async () => prevCopy ??= await get(SITE + 'data/ipo-global.json?t=' + Date.now(), 'json').catch(() => null);
const markets = [];
for (const [fn, label] of [[usa, 'USA'], [japan, 'Japan'], [hongKong, 'Hong Kong'], [australia, 'Australia']]) {
  try { markets.push(await fn()); } catch (e) {
    console.warn(`  ${label} skipped: ${e.message}`);
    // Keep that country's last published list instead of dropping the country from the site.
    const old = (await lastGood())?.markets?.find(m => m.name === label); if (old) { markets.push(old); console.log(`  ${label}: kept the previous copy`); }
  }
}
const listed = markets.flatMap(m => m.list.filter(x => x.date && x.date <= today));
const INDEX = { us: ['^GSPC', 'S&P 500'], jp: ['^N225', 'Nikkei 225'], hk: ['^HSI', 'Hang Seng Index'], au: ['^AXJO', 'S&P/ASX 200'] };
const ctxSyms = [...Object.values(INDEX).map(v => v[0]), ...Object.values(US_SECTORS)];
const hist = await history([...listed.map(x => x.sym), ...ctxSyms]).catch(() => new Map());
const perf = sym => { const p = hist.get(sym); if (!p?.length) return null; const [d, v] = p[p.length - 1], ch = back => { const q = at(p, d - back); return q ? r1((v / q[1] - 1) * 100) : null; }; return { m3: ch(91), y1: ch(365) }; };
for (const m of markets) {
  const ix = INDEX[m.k]; m.ctx = { index: ix ? { name: ix[1], ...perf(ix[0]) } : null };
  if (m.k === 'us') m.ctx.sectors = Object.fromEntries(Object.entries(US_SECTORS).map(([k, etf]) => [k, { etf, ...perf(etf) }]));
}
for (const m of markets) {
  for (const x of m.list) {
    const pts = hist.get(x.sym);
    if (!x.date || x.date > today) { x.upcoming = true; continue; }
    // Only prices from the listing date on. Codes get reused (Hong Kong especially), so a first price far from the
    // IPO price means the feed is showing another company: leave that one without a return.
    const from = Date.parse(x.date) / 864e5 - 3, own = (pts || []).filter(p => p[0] >= from);
    if (own.length) {
      const first = own[0][1], ok = !x.price || (first > x.price * 0.4 && first < x.price * 3);
      if (ok) {
        x.now = own[own.length - 1][1]; x.first = first; if (x.price) x.ret = r1((x.now / x.price - 1) * 100);
        const step = Math.max(1, Math.ceil(own.length / 30)); x.s = own.filter((p, i) => i % step === 0 || i === own.length - 1).map(p => [p[0], +(+p[1]).toPrecision(5)]);
      }
    }
  }
  const done = m.list.filter(x => x.ret != null);
  m.stats = { n: done.length, up: done.filter(x => x.ret > 0).length, med: r1(median(done.map(x => x.ret))) };
  m.list.sort((a, b) => (b.date || '9999' + (b.filed || '')).localeCompare(a.date || '9999' + (a.filed || '')));
  console.log(`  ${m.name}: ${m.list.filter(x => x.upcoming).length} upcoming, ${done.length} listed with prices (median ${m.stats.med}%)`);
}
if (!markets.length) {
  try { const prev = await get(SITE + 'data/ipo-global.json?t=' + Date.now(), 'json'); await writeFile(new URL('./data/ipo-global.json', import.meta.url), JSON.stringify(prev)); console.log('  kept previous copy'); } catch {}
  throw new Error('no global IPO data');
}
await writeFile(new URL('./data/ipo-global.json', import.meta.url), JSON.stringify({ generatedAt: new Date().toISOString(), markets }));
console.log('Wrote data/ipo-global.json');

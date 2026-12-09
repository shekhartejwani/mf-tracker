// IPOs around the world -> data/ipo-global.json
// Official exchange sources only:
//   Japan      JPX new listings page: upcoming and recent IPOs with price range and offering price
//   Hong Kong  HKEX New Listing Report (yearly spreadsheet): listing date, IPO price, funds raised; plus upcoming list
//   Australia  ASX upcoming floats and listings: listing date, issue price, amount raised, business
// Prices since listing: Yahoo Finance (same feed as the World tab). Return is measured against the IPO price.
// United States: SEC EDGAR requires a contact email on every automated request, so it is not included yet.
import { writeFile } from 'node:fs/promises';
import { inflateRawSync } from 'node:zlib';
import { history } from './yahoo.mjs';

const UA = 'Mozilla/5.0 (compatible; IndiaMFTracker/1.0; +https://shekhartejwani.github.io/mf-tracker/)';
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
  const html = await get('https://www.jpx.co.jp/english/listing/stocks/new/index.html');
  const rows = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map(m => cells(m[1]));
  const out = [];
  for (let i = 0; i < rows.length - 1; i++) {
    const a = rows[i], b = rows[i + 1], m = String(a[0] || '').match(/^([A-Z][a-z]{2})\.? (\d{1,2}), (\d{4})/);
    if (!m || a.length < 6 || !/^[0-9A-Z]{4}$/.test(a[2])) continue;
    const date = iso(new Date(Date.UTC(+m[3], MON[m[1]], +m[2])));
    out.push({ date, name: a[1], code: a[2], sym: a[2] + '.T', seg: b[0] || '', range: a[5] || '', price: num(b[3]) });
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
        list.push({ date, name, code, sym: String(+code).padStart(4, '0') + '.HK', price: num(r[9]), raised: num(r[8]) });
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
    list.push({ date, name, code, sym: code + '.AX', price: num(kv['issue price']), raised: num(kv['capital to be raised']), what: (kv['principal activities'] || '').slice(0, 140) });
  }
  return { k: 'au', name: 'Australia', exch: 'Australian Securities Exchange (ASX)', cur: 'A$', src: 'https://www.asx.com.au/listings/upcoming-floats-and-listings', list };
}

// ---------- prices and summary ----------
const markets = [];
for (const [fn, label] of [[japan, 'Japan'], [hongKong, 'Hong Kong'], [australia, 'Australia']]) {
  try { markets.push(await fn()); } catch (e) { console.warn(`  ${label} skipped: ${e.message}`); }
}
const listed = markets.flatMap(m => m.list.filter(x => x.date && x.date <= today));
const hist = listed.length ? await history(listed.map(x => x.sym)) : new Map();
for (const m of markets) {
  for (const x of m.list) {
    const pts = hist.get(x.sym);
    if (!x.date || x.date > today) { x.upcoming = true; continue; }
    // Only prices from the listing date on. Codes get reused (Hong Kong especially), so a first price far from the
    // IPO price means the feed is showing another company: leave that one without a return.
    const from = Date.parse(x.date) / 864e5 - 3, own = (pts || []).filter(p => p[0] >= from);
    if (own.length) {
      const first = own[0][1], ok = !x.price || (first > x.price * 0.4 && first < x.price * 3);
      if (ok) { x.now = own[own.length - 1][1]; x.first = first; if (x.price) x.ret = r1((x.now / x.price - 1) * 100); }
    }
  }
  const done = m.list.filter(x => x.ret != null);
  m.stats = { n: done.length, up: done.filter(x => x.ret > 0).length, med: r1(median(done.map(x => x.ret))) };
  m.list.sort((a, b) => (b.date || '9999').localeCompare(a.date || '9999'));
  console.log(`  ${m.name}: ${m.list.filter(x => x.upcoming).length} upcoming, ${done.length} listed with prices (median ${m.stats.med}%)`);
}
if (!markets.length) {
  try { const prev = await get(SITE + 'data/ipo-global.json?t=' + Date.now(), 'json'); await writeFile(new URL('./data/ipo-global.json', import.meta.url), JSON.stringify(prev)); console.log('  kept previous copy'); } catch {}
  throw new Error('no global IPO data');
}
await writeFile(new URL('./data/ipo-global.json', import.meta.url), JSON.stringify({ generatedAt: new Date().toISOString(), markets }));
console.log('Wrote data/ipo-global.json');

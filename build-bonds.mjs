// Bonds and fixed income -> data/bonds.json (+ data/bonds-history.json)
// Sources (all official, free, no login):
//   BSE debt bhavcopy (daily): corporate bonds with yields (ICDM), retail-traded bonds and NCDs (F group),
//                               government bonds traded on BSE (WDM; yields worked out here from price and coupon)
//   RBI press releases (RSS):   T-bill and state-government bond auction results, auction announcements
//   SEBI filings:               NCD / bond public issue prospectuses (debt offer documents)
//   AMFI:                       mutual fund New Fund Offers (NFOs) open now
// FBIL and CCIL rates are deliberately not used: their terms do not allow republishing.
import { readFile, writeFile } from 'node:fs/promises';
import { inflateRawSync } from 'node:zlib';

const SITE = (process.env.SITE_URL || '').replace(/\/?$/, '/');
const UA = 'mf-tracker/1.0 (+https://github.com/shekhartejwani/mf-tracker)'; // the same identity the other build scripts use; BSE refuses the older one
const OUT = new URL('./data/bonds.json', import.meta.url), HIST = new URL('./data/bonds-history.json', import.meta.url);
const get = async (url, type = 'text', ms = 60000) => {
  const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: '*/*' }, signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error(r.status + ' ' + url);
  return type === 'buf' ? Buffer.from(await r.arrayBuffer()) : type === 'json' ? r.json() : r.text();
};
const prevJson = async f => { try { return await get(SITE + 'data/' + f + '?t=' + Date.now(), 'json'); } catch { return null; } };
const ist = (d = new Date()) => new Date(d.getTime() + 5.5 * 3600e3);
const iso = d => d.toISOString().slice(0, 10);
const median = a => { a = a.filter(Number.isFinite).sort((x, y) => x - y); if (!a.length) return null; const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
const r2 = v => v == null || !Number.isFinite(v) ? null : Math.round(v * 100) / 100;
const dmyToIso = s => { const m = String(s || '').trim().match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null; };
const yearsTo = (isoDate, from) => isoDate ? (Date.parse(isoDate) - Date.parse(from)) / (365.25 * 864e5) : null;

// ---- tiny ZIP reader (stored or deflated entries) ----
function unzip(buf) {
  const files = {}; let e = buf.length - 22;
  while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error('not a zip');
  let p = buf.readUInt32LE(e + 16); const n = buf.readUInt16LE(e + 10);
  for (let i = 0; i < n; i++) {
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nl).toString();
    const ln = buf.readUInt16LE(off + 26), lx = buf.readUInt16LE(off + 28), data = buf.slice(off + 30 + ln + lx, off + 30 + ln + lx + size);
    files[name] = (method === 8 ? inflateRawSync(data) : data).toString('latin1');
    p += 46 + nl + xl + cl;
  }
  return files;
}
function csv(text) {
  const lines = text.replace(/\r/g, '').split('\n').filter(l => l.trim());
  const split = l => { const out = []; let cur = '', q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === ',' && !q) { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out.map(s => s.trim()); };
  const head = split(lines[0]).map(h => h.toLowerCase().replace(/\s+/g, ' ').trim());
  return lines.slice(1).map(l => { const v = split(l), o = {}; head.forEach((h, i) => o[h] = v[i] ?? ''); return o; });
}
const num = s => { const v = parseFloat(String(s ?? '').replace(/,/g, '')); return Number.isFinite(v) ? v : null; };

// Yield to maturity (% a year) from a clean price per 100, coupon % a year (paid half-yearly) and years left.
function ytm(price, coupon, years) {
  if (!(price > 0) || coupon == null || !(years > 0.05)) return null;
  const n = Math.ceil(years * 2), f = years * 2 - (n - 1);
  const dirty = price + (coupon / 2) * (1 - f); // exchange prices are clean: add interest accrued since the last coupon
  const pv = y => { let s = 0; const r = 1 + y / 200; for (let k = 0; k < n; k++) s += (coupon / 2) / r ** (f + k); return s + 100 / r ** (f + n - 1); };
  let lo = -5, hi = 60;
  for (let i = 0; i < 80; i++) { const mid = (lo + hi) / 2; pv(mid) > dirty ? lo = mid : hi = mid; }
  const y = (lo + hi) / 2; return y > -2 && y < 50 ? y : null;
}

// ---- sector of a bond issuer, from its name ----
const SECTORS = [
  ['govt', 'Government & PSU', /\b(GOI|GOVERNMENT|NABARD|NATIONAL BANK FOR AGRICULTURE|REC LIMITED|RURAL ELECTRIFICATION|POWER FINANCE|INDIAN RAILWAY|IRFC|NATIONAL HIGHWAYS|NHAI|NATIONAL HOUSING BANK|SMALL INDUSTRIES|SIDBI|EXPORT[- ]IMPORT|EXIM|NTPC|POWER GRID|NHPC|NLC INDIA|NEYVELI|ONGC|OIL AND NATURAL|INDIAN OIL|BHARAT PETROLEUM|HINDUSTAN PETROLEUM|GAIL|HOUSING AND URBAN|HUDCO|INDIA INFRASTRUCTURE FINANCE|IIFCL|NUCLEAR POWER|AIRPORTS AUTHORITY|FOOD CORPORATION|RAIL VIKAS|IRCON|STEEL AUTHORITY|SAIL|NATIONAL THERMAL|SJVN|DAMODAR|KONKAN|NABFID|NATIONAL BANK FOR FINANCING|MAHANAGAR TELEPHONE|BSNL|BHARAT SANCHAR|INDIAN RENEWABLE ENERGY|IREDA)\b|STATE .*(CORPORATION|DEVELOPMENT|FINANCE)|GOVERNMENT OF/],
  ['bank', 'Banks', /\bBANK\b/],
  ['housing', 'Housing finance', /HOUSING|HOME FINANCE|HOME LOANS/],
  ['infra', 'Infrastructure & power', /INFRA|POWER|ENERGY|ROAD|TOLL|HIGHWAY|EXPRESSWAY|RENEWABLE|SOLAR|WIND|TRANSMISSION|PORT|INVIT|TRUST|TELECOM|AIRPORT/],
  ['realty', 'Real estate', /REALTY|ESTATE|DEVELOPERS|PROPERT|BUILDCON|HOMES\b/],
  ['nbfc', 'NBFC & finance companies', /FINANCE|FINCORP|FINSERV|CAPITAL|FINANCIAL|CREDIT|LEASING|INVESTMENT|MICROFIN|\bFIN\b|LENDING|GOLD LOAN|MUTHOOT|MANAPPURAM|PRIME|SECURITIES|FINTECH|LOANS?\b|MONEY|SALARY|PAISALO|PROGFIN|KRAZYBEE/],
];
const sectorOf = name => { const u = String(name || '').toUpperCase(); for (const [k, , re] of SECTORS) if (re.test(u)) return k; return 'corp'; };
const SECTOR_NAMES = Object.fromEntries([...SECTORS.map(([k, n]) => [k, n]), ['corp', 'Other companies']]);
const tidy = s => String(s || '').replace(/\s+/g, ' ').trim().replace(/\bLIMITED\b/gi, 'Ltd').replace(/\bLTD\.?$/i, 'Ltd').toLowerCase().replace(/(^|[\s(&/-])([a-z])/g, (m, a, b) => a + b.toUpperCase()).replace(/\b(Of|And|For|The)\b/g, w => w.toLowerCase()).replace(/\b(Nabard|Rec|Ntpc|Irfc|Nhai|Sidbi|Hudco|Iifcl|Ongc|Gail|Lic|Hdfc|Icici|Idfc|Sbi|Iifl|Jm|L&t|Pfc|Nhpc|Sjvn|Ireda|Bsnl|Nabfid|Ltd)\b/g, w => w === 'Ltd' ? w : w.toUpperCase());

// ---------- 1. BSE debt bhavcopy ----------
async function bse() {
  for (let back = 0; back < 10; back++) {
    const d = ist(new Date(Date.now() - back * 864e5)), dd = String(d.getUTCDate()).padStart(2, '0'), mm = String(d.getUTCMonth() + 1).padStart(2, '0'), yy = d.getUTCFullYear();
    try {
      const buf = await get(`https://www.bseindia.com/download/BhavCopy/Debt/DEBTBHAVCOPY${dd}${mm}${yy}.zip`, 'buf');
      return { date: `${yy}-${mm}-${dd}`, files: unzip(buf) };
    } catch {}
  }
  throw new Error('no BSE debt bhavcopy in the last 10 days');
}

// ---------- 2. RBI press releases ----------
async function rbi(prev) {
  const xml = await get('https://www.rbi.org.in/pressreleases_rss.xml');
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(m => {
    const g = re => (m[1].match(re) || [])[1] || '';
    const desc = g(/<description><!\[CDATA\[([\s\S]*?)\]\]>/).replace(/<[^>]+>/g, ' | ').replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/(\s*\|\s*)+/g, ' | ');
    return { title: g(/<title><!\[CDATA\[([\s\S]*?)\]\]>/).trim(), link: g(/<link>([\s\S]*?)<\/link>/).trim(), date: iso(new Date(g(/<pubDate>([\s\S]*?)<\/pubDate>/))), desc };
  });
  const out = { tbill: prev?.tbill || null, sdl: prev?.sdl || null, gsec: prev?.gsec || null, auctions: prev?.auctions || [] };
  for (const it of items) {
    if (/T-Bill Auction Result: Cut-off/i.test(it.title)) {
      const y = [...it.desc.matchAll(/YTM:\s*([\d.]+)%/g)].map(m => +m[1]);
      if (y.length >= 3 && (!out.tbill || it.date >= out.tbill.date)) out.tbill = { date: it.date, d91: y[0], d182: y[1], d364: y[2], link: it.link };
    } else if (/Result of Yield\/Price Based Auction of State Government Securities/i.test(it.title)) {
      const y = [...it.desc.matchAll(/\d{2,3}\.\d{2}\s*\/\s*(\d{1,2}\.\d{2,4})/g)].map(m => +m[1]).filter(v => v > 3 && v < 15);
      if (y.length && (!out.sdl || it.date >= out.sdl.date)) out.sdl = { date: it.date, avg: r2(y.reduce((a, b) => a + b, 0) / y.length), min: r2(Math.min(...y)), max: r2(Math.max(...y)), n: y.length, link: it.link };
    } else if (/Government of India.*(Cut-?off|Result)|Dated Securities.*(Cut-?off|Result)/i.test(it.title)) {
      const y = [...it.desc.matchAll(/(?:Yield|YTM)[^0-9]{0,40}(\d{1,2}\.\d{2,4})\s*%/gi)].map(m => +m[1]).filter(v => v > 3 && v < 15);
      if (!out.gsec || it.date >= out.gsec.date) out.gsec = { date: it.date, title: it.title, yields: y.slice(0, 6), link: it.link };
    } else if (/^Auction of|Auction for Sale|Treasury Bills.*Auction|Auction.*Treasury Bills/i.test(it.title) && !/Result/i.test(it.title)) {
      if (!out.auctions.some(a => a.link === it.link)) out.auctions.push({ date: it.date, title: it.title, link: it.link });
    }
  }
  const cutoff = iso(new Date(Date.now() - 21 * 864e5));
  out.auctions = out.auctions.filter(a => a.date >= cutoff).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 12);
  return out;
}

// ---------- 3. SEBI: bond / NCD public issue prospectuses ----------
async function sebi() {
  const html = await get('https://www.sebi.gov.in/sebiweb/home/HomeAction.do?doListing=yes&sid=3&ssid=17&smid=0');
  const rows = [...html.matchAll(/<td>([A-Z][a-z]{2} \d{2}, \d{4})<\/td>\s*<td><a href="([^"]+)"[^>]*title="([^"]+)"/g)];
  const cutoff = iso(new Date(Date.now() - 120 * 864e5));
  return rows.map(([, d, link, title]) => {
    title = title.replace(/[\u200b\u00a0]/g, ' ').replace(/\s+/g, ' ').trim();
    const [co, kind = ''] = title.split(/\s+[–-]\s+/);
    return { date: iso(new Date(d + ' UTC')), company: co.trim(), doc: kind.trim(), sector: sectorOf(co), link };
  }).filter(x => x.date >= cutoff && /^https:\/\/www\.sebi\.gov\.in\//.test(x.link));
}

// ---------- 4. AMFI: New Fund Offers ----------
async function nfo() {
  const base = 'https://www.amfiindia.com/api/new-fund-offer';
  const list = (await get(base, 'json')).NewFundOffer || [];
  const ids = list.flatMap(g => g.items || []).map(x => x.Scheme_Id).slice(0, 80);
  const today = iso(ist());
  const out = [];
  for (const id of ids) {
    try {
      const d = (await get(`${base}?Scheme_Id=${id}`, 'json')).NewFundOffer?.[0]?.items?.[0];
      if (!d) continue;
      const open = d.NewFundLaunchDate?.slice(0, 10), close = d.NewFundOfferClosureDate?.slice(0, 10) || d.NewFundEarliestClosureDate?.slice(0, 10);
      if (close && close < today) continue;
      out.push({ amc: d.MutualFund, name: d.SchemeName, type: d.SchemeType, cat: String(d.SchemeCategory || '').replace(/\s+/g, ' ').trim(), open, close });
    } catch {}
  }
  return out.sort((a, b) => (a.close || '9').localeCompare(b.close || '9'));
}

// ---------- main ----------
const prev = await prevJson('bonds.json');
const out = { generatedAt: new Date().toISOString(), sources: {} };
const warn = (k, e) => { console.warn(`  ${k} skipped: ${e.message}`); out[k] = prev?.[k] ?? null; };

// names of listed companies by ISIN issuer prefix (first 7 characters), from the stocks file if present
const issuerName = new Map();
try {
  const S = JSON.parse(await readFile(new URL('./data/stocks.json', import.meta.url), 'utf8'));
  const fi = k => S.fields.indexOf(k);
  for (const r of S.rows) { const i = r[fi('isin')]; if (/^INE/.test(i)) issuerName.set(i.slice(0, 7), r[fi('name')]); }
} catch {}

try {
  const { date, files } = await bse();
  const pick = re => Object.entries(files).find(([n]) => re.test(n))?.[1] || '';
  // Corporate bonds (ICDM): one row per bond traded, with BSE's weighted average yield.
  const corp = csv(pick(/^icdm/i)).map(r => {
    const name = r['issuer name'], mat = dmyToIso(r['maturity date']);
    const isin = r['isin no.'];
    if (isin && name) issuerName.set(isin.slice(0, 7), issuerName.get(isin.slice(0, 7)) || name);
    return { isin, name: tidy(name), sec: sectorOf(name), cpn: num(r['coupon (%)']), mat, yrs: r2(yearsTo(mat, date)), px: num(r['weighted average price']) ?? num(r.ltp), y: num(r['weighted average yield']), tv: num(r['turnover (rs. lakh)']) };
  }).filter(b => b.y != null && b.y > 0 && b.y < 30 && b.yrs != null && b.yrs > 0);
  // Government bonds (WDM): yield worked out from price, coupon and maturity.
  const gsec = csv(pick(/^wdm/i)).map(r => {
    const mat = dmyToIso(r.maturitydate), cpn = num(r['coupon rate (%)']), px = num(r['close price']), yrs = yearsTo(mat, date);
    return { name: String(r['security description']).replace(/\s+/g, ' ').trim(), cpn, mat, yrs: r2(yrs), px, y: r2(ytm(px, cpn, yrs)), tv: num(r['total trade turnover (rs. lakh)']) };
  }).filter(b => b.y != null && b.tv > 0);
  // Retail bonds and NCDs (F group): the ones individuals can buy on BSE like shares.
  const retail = csv(pick(/^fgroup/i)).map(r => {
    const isin = r['isin no.'], fv = num(r['face value']), close = num(r['close price']);
    const name = issuerName.get(String(isin).slice(0, 7));
    // BSE short names usually read coupon + issuer + year, e.g. 885VFL29A = 8.85%, VFL, 2029.
    const m = String(r.sc_name).trim().match(/^(\d{2,4})([A-Z&]+?)(\d{2})[A-Z]?$/);
    const dg = m?.[1], cpnSym = !dg ? null : +(dg.length === 2 ? dg : dg.length === 3 ? (dg[0] === '1' ? dg.slice(0, 2) + '.' + dg[2] : dg[0] + '.' + dg.slice(1)) : dg.slice(0, 2) + '.' + dg.slice(2));
    return { code: r.security_cd, sym: String(r.sc_name).trim(), yr: m ? 2000 + +m[3] : null, cpnSym: cpnSym > 0 && cpnSym < 25 ? cpnSym : null, isin, name: name ? tidy(name) : null, sec: sectorOf(name || ''), fv, close, pct: fv && close ? r2(close / fv * 100) : null, cpn: num(r['coup0n (%)']), trades: num(r['number of trades']), tv: num(r['total turnover']) };
  }).filter(b => b.close > 0).sort((a, b) => (b.tv || 0) - (a.tv || 0)).slice(0, 150);

  const gNear = (lo, hi) => { const g = gsec.filter(b => b.yrs >= lo && b.yrs <= hi).sort((a, b) => b.tv - a.tv)[0]; return g ? { y: g.y, name: g.name, yrs: g.yrs } : null; };
  const bySec = {};
  for (const b of corp) (bySec[b.sec] ||= []).push(b);
  const sectors = Object.entries(bySec).map(([k, a]) => ({ k, name: SECTOR_NAMES[k], n: a.length, med: r2(median(a.map(b => b.y))), lo: r2(Math.min(...a.map(b => b.y))), hi: r2(Math.max(...a.map(b => b.y))), tv: r2(a.reduce((s, b) => s + (b.tv || 0), 0)) }))
    .sort((a, b) => a.med - b.med);
  Object.assign(out, { date, corp: corp.sort((a, b) => (b.tv || 0) - (a.tv || 0)), gsec: gsec.sort((a, b) => a.yrs - b.yrs), retail, sectors, sectorNames: SECTOR_NAMES,
    bench: { g5: gNear(4, 6), g10: gNear(8.5, 11.5), g30: gNear(25, 40), corpMed: r2(median(corp.map(b => b.y))) } });
  out.sources.bse = `BSE debt bhavcopy, ${date}`;
  console.log(`  BSE ${date}: ${corp.length} corporate bonds, ${gsec.length} govt bonds, ${retail.length} retail bonds/NCDs`);
} catch (e) { for (const k of ['date', 'corp', 'gsec', 'retail', 'sectors', 'sectorNames', 'bench']) out[k] = prev?.[k] ?? null; console.warn('  BSE skipped: ' + e.message); }

try { out.rbi = await rbi(prev?.rbi); out.sources.rbi = 'RBI press releases'; console.log(`  RBI: T-bills ${out.rbi.tbill?.date || '–'}, SDL ${out.rbi.sdl?.date || '–'}, ${out.rbi.auctions.length} announcements`); } catch (e) { warn('rbi', e); }
try { out.ncd = await sebi(); out.sources.sebi = 'SEBI debt offer documents'; console.log(`  SEBI: ${out.ncd.length} NCD/bond issue documents`); } catch (e) { warn('ncd', e); }
try { out.nfo = await nfo(); out.sources.amfi = 'AMFI New Fund Offers'; console.log(`  AMFI: ${out.nfo.length} NFOs open`); } catch (e) { warn('nfo', e); }

if (!out.corp?.length && !out.rbi) throw new Error('no bond data at all, keeping the previous copy');
await writeFile(OUT, JSON.stringify(out));

// History: one point per BSE trading day (yields over time), kept for 3 years.
const hist = (await prevJson('bonds-history.json')) || { points: [] };
if (out.date && !hist.points.some(p => p.d === out.date)) {
  hist.points.push({ d: out.date, g10: out.bench?.g10?.y ?? null, g5: out.bench?.g5?.y ?? null, t91: out.rbi?.tbill?.d91 ?? null, t364: out.rbi?.tbill?.d364 ?? null, sdl: out.rbi?.sdl?.avg ?? null, corp: out.bench?.corpMed ?? null,
    s: Object.fromEntries((out.sectors || []).map(s => [s.k, s.med])) });
  hist.points = hist.points.sort((a, b) => a.d.localeCompare(b.d)).slice(-800);
}
await writeFile(HIST, JSON.stringify(hist));
console.log(`Wrote data/bonds.json and bonds-history.json (${hist.points.length} days of history)`);

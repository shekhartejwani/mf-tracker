// IPOs -> data/ipo.json
//   Upcoming: offer documents filed with SEBI (draft DRHP, red herring prospectus RHP, final prospectus), kept for 4 months.
//   Recently listed: companies that started trading on BSE in the last 12 months, with their price from the first
//                    week of trading to today (from the site's own price history, data/s/), and their sector.
//   Sectors: how each sector's listed stocks have done (median return) and its best performers.
// Run after build-stocks.mjs (needs data/stocks.json and data/s/). No grey market premium: it is unofficial.
import { readFile, writeFile, readdir } from 'node:fs/promises';

const SITE = (process.env.SITE_URL || '').replace(/\/?$/, '/');
const UA = 'Mozilla/5.0 (compatible; IndiaMFTracker/1.0; +https://shekhartejwani.github.io/mf-tracker/)';
const OUT = new URL('./data/ipo.json', import.meta.url);
const get = async (url, json) => { const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(60000) }); if (!r.ok) throw new Error(r.status + ' ' + url); return json ? r.json() : r.text(); };
const iso = d => d.toISOString().slice(0, 10);
const r1 = v => v == null || !Number.isFinite(v) ? null : Math.round(v * 10) / 10;
const median = a => { a = a.filter(Number.isFinite).sort((x, y) => x - y); if (!a.length) return null; const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };

// Sector from a company name, for companies the stock list has as "Other".
const NAME_SECTORS = [
  ['Banking', /\bbank\b/i],
  ['Pharma & Healthcare', /pharma|ethical|remed|life ?science|health|hospital|medi|\bbio|diagnost|kidney|clinic|drug|laborator|surgical|specialit/i],
  ['Power', /power|energy|solar|renewable|electric(ity)? ?(distribution|transmission)/i],
  ['Chemicals', /chemic|petrochem|polymer|plastic|paint|fertili|pesticide|crop|agro ?chem/i],
  ['Automobile', /\bauto|motors?\b|vehicles?|tyres?|\bev\b/i],
  ['Realty', /realty|estates?\b|developers?|buildcon|properties|housing/i],
  ['Cement & Construction', /construct|infra|cement|projects?\b|builders?/i],
  ['Logistics', /logistic|shipping|transport|cargo|courier|freight|shadowfax|express\b/i],
  ['Media', /media|films?\b|entertain|broadcast|studios?/i],
  ['Metals & Mining', /steel|metal|alloy|mining|ispat|minerals?|coal/i],
  ['Textiles', /textile|fabric|yarn|spinning|garment|apparel/i],
  ['FMCG', /foods?\b|f&b|agri|beverage|dairy|refoil|\boils?\b|spices|\btea\b|walls\b|snacks|nutrition|bakery|edible|vineyard|wines?|rubber/i],
  ['Consumer', /consumer|retail|fashion|jewel|baby|stays|hotel|hospitality|travel|footwear|furniture|home ?decor|lifestyle|appliance|education|packaging/i],
  ['Capital Goods', /engineer|forg(e|ing)|gears?\b|machin|equipment|mechatron|electricals?|transformer|cables?|pumps?|valves?|tools?\b|precision|components?|defen[cs]e|aerospace|industries\b/i],
  ['IT', /technolog|software|\btech\b|digital|infotech|systems\b|networks?\b|\bdata\b|analytics|cyber|cloud|\bai\b|solutions\b|internet/i],
  ['Financial Services', /financ|fincorp|finserv|capital|credit|asset manag|\bamc\b|securities|broking|wealth|insurance|holdings?\b|investments?\b|lending|loans?\b|money|nivesh/i],
];
const nameSector = n => (NAME_SECTORS.find(([, re]) => re.test(n)) || [null])[0];

// ---------- 1. SEBI: equity offer documents ----------
async function sebiIssues(prev) {
  const html = await get('https://www.sebi.gov.in/sebiweb/home/HomeAction.do?doListing=yes&sid=3&ssid=15&smid=0');
  const rows = [...html.matchAll(/<td>([A-Z][a-z]{2} \d{2}, \d{4})<\/td>\s*<td><a href="([^"]+)"[^>]*title="([^"<]+)/g)].map(([, d, link, title]) => {
    title = title.replace(/[\u200b\u00a0]/g, ' ').replace(/\s+/g, ' ').trim();
    const m = title.match(/^(.*?)\s*[–-]\s*(.*)$/) || [null, title, ''];
    return { date: iso(new Date(d + ' UTC')), company: m[1].trim(), doc: m[2].trim(), link };
  }).filter(x => /^https:\/\/www\.sebi\.gov\.in\//.test(x.link));
  const all = [...rows, ...(prev || []).flatMap(c => c.docs.map(d => ({ ...d, company: c.company })))];
  const seen = new Set(), cutoff = iso(new Date(Date.now() - 120 * 864e5)), by = new Map();
  for (const d of all.sort((a, b) => b.date.localeCompare(a.date))) {
    if (seen.has(d.link) || d.date < cutoff) continue; seen.add(d.link);
    const k = d.company.toUpperCase().replace(/\s+(LIMITED|LTD\.?)$/, '');
    if (!by.has(k)) by.set(k, { company: d.company, docs: [] });
    by.get(k).docs.push({ date: d.date, doc: d.doc, link: d.link });
  }
  return [...by.values()].map(c => {
    const docs = c.docs.slice(0, 6), kinds = docs.map(d => d.doc).join(' | ');
    const stage = /(^|\|)\s*Prospectus\b/i.test(kinds) && !/Draft|Red Herring|RHP/i.test(docs[0].doc) ? 'prospectus' : /\bRHP\b|Red Herring/i.test(kinds) && !/^Draft|DRHP/i.test(docs[0].doc) ? 'rhp' : /DRHP|Draft/i.test(kinds) ? 'drhp' : 'other';
    return { company: c.company, stage, sector: nameSector(c.company), docs, latest: docs[0].date };
  }).sort((a, b) => b.latest.localeCompare(a.latest));
}

// ---------- 2. Recently listed (from the site's own stock data) ----------
async function recentListings() {
  const S = JSON.parse(await readFile(new URL('./data/stocks.json', import.meta.url), 'utf8'));
  const fi = k => S.fields.indexOf(k), P = S.periods;
  const stocks = S.rows.map(r => ({ code: r[fi('code')], tk: r[fi('ticker')], name: r[fi('name')], grp: r[fi('group')], sec: r[fi('sector')], close: r[fi('close')], ret: r[fi('ret')], key: r[fi('series')], turn: r[fi('turnover')] }));
  for (const s of stocks) if (!s.sec || s.sec === 'Other') s.sec = nameSector(s.name) || 'Other';
  const dir = new URL('./data/s/', import.meta.url);
  const have = new Set(await readdir(dir).catch(() => []));
  const today = Math.floor(Date.now() / 864e5), listed = [];
  // BSE gives new listings the next scrip codes in sequence, so new companies have the highest codes. Old companies
  // that only look new (a gap in price history) have low codes and are left out.
  const isEq = c => c >= 500000 && c < 560000; // ordinary shares; partly-paid and other instruments use other ranges
  const codes = stocks.map(s => s.code).filter(isEq).sort((a, b) => b - a), minCode = (codes[Math.min(10, codes.length - 1)] || 0) - 700;
  for (const s of stocks) {
    const y1 = s.ret[P.indexOf('1Y')];
    if (y1 != null || !s.key || !have.has(s.key + '.json') || !isEq(s.code) || s.code < minCode || s.sec === 'ETF' || /\b(ETF|BEES)\b|Mutual Fund/i.test(s.name + ' ' + s.tk)) continue;
    let pts; try { pts = JSON.parse(await readFile(new URL(s.key + '.json', dir), 'utf8')); } catch { continue; }
    if (!pts.length || today - pts[0][0] > 380 || today - pts[0][0] < 2) continue;
    const first = pts[0][1];
    listed.push({ code: s.code, tk: s.tk, name: s.name, grp: s.grp, sme: /^M/.test(s.grp), sec: s.sec, listed: iso(new Date(pts[0][0] * 864e5)), first, close: s.close,
      since: r1((s.close / first - 1) * 100), m1: s.ret[P.indexOf('1M')], hi: r1(Math.max(...pts.map(p => p[1]))), turn: s.turn });
  }
  // Sector performance: all main-board stocks (BSE groups A and B) with a sector.
  const bySec = new Map();
  for (const s of stocks) { if (!['A', 'B'].includes(s.grp) || !s.sec || s.sec === 'Other' || s.sec === 'ETF') continue; if (!bySec.has(s.sec)) bySec.set(s.sec, []); bySec.get(s.sec).push(s); }
  const i1 = P.indexOf('1Y'), i3m = P.indexOf('3M'), i1m = P.indexOf('1M');
  const sectors = {};
  for (const [k, a] of bySec) {
    if (a.length < 5) continue;
    sectors[k] = { n: a.length, m1y: r1(median(a.map(s => s.ret[i1]))), m3m: r1(median(a.map(s => s.ret[i3m]))), m1m: r1(median(a.map(s => s.ret[i1m]))),
      top: a.filter(s => s.ret[i1] != null && s.grp === 'A').sort((x, y) => y.ret[i1] - x.ret[i1]).slice(0, 5).map(s => ({ code: s.code, tk: s.tk, name: s.name, y1: s.ret[i1] })) };
    if (sectors[k].top.length < 3) sectors[k].top = a.filter(s => s.ret[i1] != null).sort((x, y) => y.ret[i1] - x.ret[i1]).slice(0, 5).map(s => ({ code: s.code, tk: s.tk, name: s.name, y1: s.ret[i1] }));
  }
  return { listed: listed.sort((a, b) => b.listed.localeCompare(a.listed)), sectors, asOf: S.asOf };
}

let prev = null;
if (SITE !== '/') { try { prev = await get(SITE + 'data/ipo.json?t=' + Date.now(), true); } catch {} }
const out = { generatedAt: new Date().toISOString() };
try { out.upcoming = await sebiIssues(prev?.upcoming); console.log(`  SEBI: ${out.upcoming.length} companies with equity offer documents`); }
catch (e) { console.warn('  SEBI skipped: ' + e.message); out.upcoming = prev?.upcoming || []; }
try { Object.assign(out, await recentListings()); console.log(`  ${out.listed.length} stocks listed in the last 12 months; ${Object.keys(out.sectors).length} sectors`); }
catch (e) { console.warn('  listings skipped: ' + e.message); Object.assign(out, { listed: prev?.listed || [], sectors: prev?.sectors || {}, asOf: prev?.asOf }); }
// Mark offer documents of companies that have since listed.
const norm = n => String(n).toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(/\b(LIMITED|LTD|THE|INDIA|PRIVATE|PVT)\b/g, ' ').replace(/\s+/g, ' ').trim();
for (const u of out.upcoming || []) {
  const k = norm(u.company), hit = (out.listed || []).find(l => { const n = norm(l.name); return n && (n === k || (n.length >= 8 && k.startsWith(n)) || (k.length >= 8 && n.startsWith(k))); });
  if (hit) u.listedAs = { code: hit.code, tk: hit.tk, listed: hit.listed, since: hit.since };
}
if (!out.upcoming.length && !out.listed.length) throw new Error('no IPO data, keeping the previous copy');
await writeFile(OUT, JSON.stringify(out));
console.log('Wrote data/ipo.json');

// Fund managers of each scheme -> data/managers.json
// Source: Kuvera's public fund data (the fund_manager field), matched to AMFI schemes by ISIN, so a name is only
// attached to a fund when the ISINs agree. Managers change rarely, so this refreshes once a week; in between the
// last published copy is reused. Run after build-data.mjs (needs data/funds.json and data/isin.json).
import { readFile, writeFile } from 'node:fs/promises';

const SITE = (process.env.SITE_URL || '').replace(/\/?$/, '/');
const KV = 'https://api.kuvera.in/mf/api/';
const OUT = new URL('./data/managers.json', import.meta.url);
const WEEK = 6.5 * 864e5;
const UA = { 'User-Agent': 'IndiaMFTracker/1.0 (weekly fund-manager refresh; https://shekhartejwani.github.io/mf-tracker/)' };

async function getJson(url, tries = 3) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(20000) });
      if (!r.ok) throw new Error(r.status + ' ' + url);
      return await r.json();
    } catch (e) { if (i >= tries) throw e; await new Promise(r => setTimeout(r, 1500 * i)); }
  }
}

// Reuse last week's copy unless it is a week old (or FORCE=1).
if (SITE !== '/' && !process.env.FORCE) {
  try {
    const prev = await getJson(SITE + 'data/managers.json', 1);
    if (prev?.asOf && Date.now() - Date.parse(prev.asOf) < WEEK) {
      await writeFile(OUT, JSON.stringify(prev));
      console.log(`Fund managers: reused copy from ${prev.asOf} (${Object.keys(prev.s).length} schemes)`);
      process.exit(0);
    }
  } catch {}
}

const D = JSON.parse(await readFile(new URL('./data/funds.json', import.meta.url), 'utf8'));
const isin = JSON.parse(await readFile(new URL('./data/isin.json', import.meta.url), 'utf8'));
const F = D.fields, ix = k => F.indexOf(k);
const rows = D.rows.map(r => ({ code: r[ix('code')], name: r[ix('name')], amc: r[ix('amc')], plan: r[ix('plan')], opt: r[ix('opt')] }));
const byCode = new Map(rows.map(f => [f.code, f]));
const key = f => f.amc + '|' + f.name;
// One representative code per scheme: Direct Growth if there is one.
const rep = new Map();
for (const f of rows) {
  const k = key(f), cur = rep.get(k);
  const score = x => (x.plan === 'Direct' ? 2 : 0) + (x.opt === 'Growth' ? 1 : 0);
  if (!cur || score(f) > score(cur)) rep.set(k, f);
}

// All growth-option funds Kuvera lists (one per scheme and plan).
const list = await getJson(KV + 'v4/fund_schemes/list.json');
const codes = [];
(function walk(o) {
  if (Array.isArray(o)) { for (const x of o) if (x && x.c) { if (/-GR$/.test(x.c)) codes.push(x.c); } else walk(x); }
  else if (o && typeof o === 'object') for (const v of Object.values(o)) walk(v);
})(list);
console.log(`Kuvera lists ${codes.length} growth funds`);

const clean = s => s.replace(/\b(Mr|Ms|Mrs|Dr)\.?\s+/g, '').replace(/\s+/g, ' ').trim();
const split = s => [...new Set(String(s || '').split(/;|,|\s&\s|\band\b/i).map(clean).filter(n => n.length > 2 && /[a-z]/i.test(n)))];

const found = new Map(); // scheme key -> [names]
let done = 0, failed = 0, i = 0;
async function worker() {
  while (i < codes.length) {
    const c = codes[i++];
    try {
      const j = await getJson(KV + `v5/fund_schemes/${encodeURIComponent(c)}.json`);
      const d = Array.isArray(j) ? j[0] : j;
      const names = split(d?.fund_manager);
      const code = isin[d?.ISIN];
      const f = code != null && byCode.get(+code);
      if (f && names.length && !found.has(key(f))) found.set(key(f), names);
    } catch { failed++; }
    if (++done % 250 === 0) console.log(`  ${done}/${codes.length}`);
    await new Promise(r => setTimeout(r, 120)); // be gentle
  }
}
await Promise.all(Array.from({ length: 4 }, worker));
console.log(`Fund managers: ${found.size} schemes matched by ISIN (${failed} requests failed)`);
if (found.size < 300) throw new Error('too few matches, keeping the previous copy');

const names = [...new Set([...found.values()].flat())].sort((a, b) => a.localeCompare(b));
const at = new Map(names.map((n, k) => [n, k]));
const s = {};
for (const [k, ns] of found) { const f = rep.get(k); if (f) s[f.code] = ns.map(n => at.get(n)); }
await writeFile(OUT, JSON.stringify({
  asOf: new Date().toISOString(),
  source: 'Fund manager names from Kuvera (api.kuvera.in), matched to AMFI schemes by ISIN; refreshed weekly',
  names, s,
}));
console.log(`Wrote data/managers.json — ${Object.keys(s).length} schemes, ${names.length} managers`);

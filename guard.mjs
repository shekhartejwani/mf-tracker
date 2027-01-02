// Guard: runs after the data builds and before publishing. Needs no person and no AI.
// It compares each new data file with the copy that is live now. If a source had a bad day (a section is missing,
// or has lost a large part of its entries), the last good copy of that section is kept, so the site never shows a gap.
// What was kept, and since when, goes to data/guard.json. The watchdog (health.mjs) reads it and alerts the owner if it lasts.
// Run: SITE_URL=https://fundvaani.in node guard.mjs
import { readFile, writeFile, mkdir, access } from 'node:fs/promises';

const SITE = (process.env.SITE_URL || 'https://fundvaani.in').replace(/\/?$/, '/');
const DIR = process.env.DATA_DIR ? new URL(`file://${process.env.DATA_DIR.replace(/\/?$/, '/')}`) : new URL('./data/', import.meta.url);
const today = new Date().toISOString().slice(0, 10);
const old = async f => { for (let k = 0; k < 3; k++) { try { const r = await fetch(`${SITE}data/${f}.json?t=${Date.now()}`, { signal: AbortSignal.timeout(60000) }); if (r.ok) return await r.json(); if (r.status === 404) return null; } catch {} await new Promise(z => setTimeout(z, 3000)); } return null; };
const now = async f => { try { return JSON.parse(await readFile(new URL(f + '.json', DIR), 'utf8')); } catch { return null; } };
const save = (f, d) => writeFile(new URL(f + '.json', DIR), JSON.stringify(d));
const kept = [], keep = (id, name, why) => { kept.push({ id, name, why }); console.log(`KEPT ${name}: ${why}`); };
const n = a => Array.isArray(a) ? a.length : 0;
const age = d => d ? (Date.now() - Date.parse(d)) / 864e5 : 999;
// Chart files that belong to an entry brought back from the live site.
async function series(key) { if (!key) return; const u = new URL(`s/${key}.json`, DIR); try { await access(u); } catch { try { const r = await fetch(`${SITE}data/s/${key}.json`); if (r.ok) { await mkdir(new URL('s/', DIR), { recursive: true }); await writeFile(u, await r.text()); } } catch {} } }

const RULES = {
  async funds(a, b) {
    if (n(a?.rows) < n(b.rows) * 0.9) { keep('funds', 'Mutual funds', `only ${n(a?.rows)} of ${n(b.rows)} funds arrived`); return b; }
    const names = { aumCr: 'Fund size', ter: 'Expense ratio', risk: 'Risk numbers' }, src = { aumCr: 'aum', ter: 'ter', risk: 'risk' };
    for (const c of Object.keys(names)) {
      const i = a.fields.indexOf(c), j = b.fields.indexOf(c); if (i < 0 || j < 0) continue;
      const na = a.rows.filter(r => r[i] != null).length, nb = b.rows.filter(r => r[j] != null).length;
      if (na >= nb * 0.8) continue;
      const m = new Map(b.rows.map(r => [r[0], r[j]])); for (const r of a.rows) r[i] = m.get(r[0]) ?? r[i];
      a.extras = { ...a.extras, [src[c]]: b.extras?.[src[c]] ?? a.extras?.[src[c]] };
      keep('funds.' + c, names[c], `only ${na} of ${nb} funds had it`);
    }
    return a;
  },
  async stocks(a, b) { if (n(a?.rows) >= n(b.rows) * 0.85) return a; keep('stocks', 'Indian stocks', `only ${n(a?.rows)} of ${n(b.rows)} stocks arrived`); return b; },
  async global(a, b) {
    if (!n(a?.markets)) { keep('global', 'World markets', 'nothing arrived'); for (const m of b.markets) await series(m.series); return b; }
    const have = new Set(a.markets.map(m => m.sym)), miss = b.markets.filter(m => !have.has(m.sym) && age(m.date) < 30); // after 30 days without a price, let it go
    for (const m of miss) { a.markets.push(m); await series(m.series); }
    if (miss.length) keep(miss.length > 3 ? 'global' : 'minor.global', 'World markets', `no new price for ${miss.slice(0, 5).map(m => m.name).join(', ')}${miss.length > 5 ? ' and ' + (miss.length - 5) + ' more' : ''}`);
    return a;
  },
  async bonds(a, b) {
    if (!a) { keep('bonds', 'Bonds', 'nothing arrived'); return b; }
    for (const [k, name] of [['corp', 'Company bonds'], ['gsec', 'Government bonds'], ['retail', 'Retail bonds']]) if (!n(a[k]) && n(b[k])) { a[k] = b[k]; keep('bonds.' + k, name, 'nothing arrived'); }
    if (!a.rbi && b.rbi) { a.rbi = b.rbi; keep('bonds.rbi', 'RBI auctions', 'nothing arrived'); }
    return a;
  },
  async ipo(a, b) {
    if (!a) { keep('ipo', 'Indian IPOs', 'nothing arrived'); return b; }
    if (n(a.upcoming) < n(b.upcoming) * 0.3) { a.upcoming = b.upcoming; keep('ipo.upcoming', 'Upcoming Indian IPOs', 'most of the list was missing'); }
    if (n(a.listed) < n(b.listed) * 0.7) { a.listed = b.listed; a.sectors = b.sectors; keep('ipo.listed', 'Recent Indian IPOs', 'most of the list was missing'); }
    return a;
  },
  async 'ipo-global'(a, b) {
    if (!a) { keep('ipo-global', 'World IPOs', 'nothing arrived'); return b; }
    for (const m of b.markets || []) {
      const i = a.markets.findIndex(x => x.k === m.k), x = a.markets[i];
      if (!x) { a.markets.push(m); keep('ipo-global.' + m.k, `${m.name} IPOs`, 'the country was missing'); }
      else if (n(m.list) >= 10 && n(x.list) < n(m.list) * 0.4) { a.markets[i] = m; keep('ipo-global.' + m.k, `${m.name} IPOs`, `only ${n(x.list)} of ${n(m.list)} arrived`); }
    }
    const order = ['us', 'jp', 'hk', 'au']; a.markets.sort((p, q) => order.indexOf(p.k) - order.indexOf(q.k));
    return a;
  },
  async news(a, b) { if (n(a?.items) >= 20 || n(a?.items) >= n(b.items) * 0.2) return a; keep('news', 'News', `only ${n(a?.items)} headlines arrived`); return b; },
  async managers(a, b) { if (n(a?.names) >= n(b.names) * 0.7) return a; keep('managers', 'Fund managers', 'most of the list was missing'); return b; },
};
for (const [f, rule] of Object.entries(RULES)) {
  try {
    const b = await old(f); if (!b) { console.log(`     ${f}: no live copy to compare with`); continue; }
    const a = await now(f), before = kept.length, out = await rule(a, b);
    if (kept.length > before) await save(f, out); else console.log(`OK   ${f}`);
  } catch (e) { console.warn(`     ${f}: ${e.message}`); }
}
const prev = await old('guard'), since = Object.fromEntries((prev?.kept || []).map(k => [k.id, k.since]));
await save('guard', { generatedAt: new Date().toISOString(), kept: kept.map(k => ({ ...k, since: since[k.id] || today })) });
console.log(kept.length ? `Guard: kept ${kept.length} section(s) from the live site` : 'Guard: everything arrived');

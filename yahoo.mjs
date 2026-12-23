// Shared helpers for the build scripts: Yahoo Finance batch prices, return maths, compact series files.
import { writeFile, mkdir } from 'node:fs/promises';

export const UA = 'mf-tracker/1.0 (+https://github.com/shekhartejwani/mf-tracker)';
export const PERIODS = [['1D', null], ['1W', { days: 7 }], ['1M', { months: 1 }], ['3M', { months: 3 }], ['6M', { months: 6 }],
  ['1Y', { months: 12 }], ['3Y', { months: 36 }], ['5Y', { months: 60 }], ['10Y', { months: 120 }]];
export const YEARS = { '3Y': 3, '5Y': 5, '10Y': 10 };
export const sleep = ms => new Promise(r => setTimeout(r, ms));
const dayOf = sec => Math.floor(sec / 86400);

// Yahoo's batch endpoint: up to 20 symbols per call. Closes are split-adjusted.
// Returns Map<symbol, [[utcDay, close], ...]>.
export async function spark(symbols, range, interval) {
  const out = new Map();
  for (let i = 0; i < symbols.length; i += 20) await sparkBatch(symbols.slice(i, i + 20), range, interval, out);
  return out;
}
// Yahoo answers "404 not found" for a whole batch if any one symbol in it is unknown,
// so a 404 batch is split in halves until the unknown symbol is isolated and dropped.
async function sparkBatch(batch, range, interval, out) {
  const q = new URLSearchParams({ symbols: batch.join(','), range, interval });
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      const res = await fetch(`https://query${attempt % 2 + 1}.finance.yahoo.com/v7/finance/spark?${q}`,
        { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(60000) });
      if (res.status === 404) {
        await sleep(400);
        if (batch.length > 1) { const h = Math.ceil(batch.length / 2); await sparkBatch(batch.slice(0, h), range, interval, out); await sparkBatch(batch.slice(h), range, interval, out); }
        return;
      }
      if (res.status === 429) throw Object.assign(new Error('rate limited'), { wait: Math.min(60000, 5000 * 2 ** attempt) });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const j = await res.json();
      for (const r of j.spark?.result || []) {
        const resp = r.response?.[0]; const ts = resp?.timestamp, cl = resp?.indicators?.quote?.[0]?.close;
        if (!ts || !cl) continue;
        const off = resp.meta?.gmtoffset || 0, m = new Map();
        ts.forEach((t, k) => { if (cl[k] > 0) m.set(dayOf(t + off), cl[k]); });
        // Yahoo's daily history sometimes leaves the latest session empty; its quote still has the price.
        const rp = resp.meta?.regularMarketPrice, rt = resp.meta?.regularMarketTime;
        if (rp > 0 && rt && !m.has(dayOf(rt + off)) && dayOf(rt + off) >= Math.max(0, ...m.keys())) m.set(dayOf(rt + off), rp);
        out.set(r.symbol, [...m].sort((a, b) => a[0] - b[0]));
      }
      await sleep(400); // be polite: about 2 requests a second
      return;
    } catch (e) {
      if (attempt === 5) { console.warn(`  spark batch failed (${batch[0]}…): ${e.message}`); return; }
      await sleep(e.wait || 2000 * (attempt + 1)); // back off harder when Yahoo says "too many requests"
    }
  }
}

// Daily points for the last year + weekly before that, merged into one series.
export async function history(symbols) {
  const daily = await spark(symbols, '1y', '1d');
  const weekly = await spark(symbols, '10y', '1wk');
  // Second pass for anything a failed batch missed.
  const missD = symbols.filter(s => !daily.has(s)), missW = symbols.filter(s => !weekly.has(s));
  if (missD.length || missW.length) {
    await sleep(30000);
    for (const [k, v] of await spark(missD, '1y', '1d')) daily.set(k, v);
    for (const [k, v] of await spark(missW, '10y', '1wk')) weekly.set(k, v);
  }
  // Yahoo's daily history occasionally skips a whole recent session; fill those days from hourly data.
  const recent = await spark(symbols, '5d', '60m');
  const out = new Map();
  for (const s of symbols) {
    let d = daily.get(s) || [], w = weekly.get(s) || [];
    const have = new Set(d.map(p => p[0])), add = (recent.get(s) || []).filter(p => !have.has(p[0]) && d.length && p[0] > d[0][0]);
    if (add.length) d = [...d, ...add].sort((a, b) => a[0] - b[0]);
    const first = d.length ? d[0][0] : Infinity;
    const pts = [...w.filter(p => p[0] < first), ...d];
    if (pts.length >= 2) out.set(s, pts);
  }
  return out;
}

export function at(pts, d) { // last point on or before day d
  let lo = 0, hi = pts.length - 1, ans = null;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (pts[m][0] <= d) { ans = pts[m]; lo = m + 1; } else hi = m - 1; }
  return ans;
}
export function anchorDay(lastDay, back) {
  if (back.days) return lastDay - back.days;
  const d = new Date(lastDay * 864e5), r = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - back.months, 1));
  const last = new Date(Date.UTC(r.getUTCFullYear(), r.getUTCMonth() + 1, 0)).getUTCDate();
  r.setUTCDate(Math.min(d.getUTCDate(), last)); return Math.floor(r.getTime() / 864e5);
}
// Returns per period in %, 2dp; ≤1Y absolute, longer annualised. A point must exist within 10 days of the anchor
// (or 8 days for weekly data) or the period shows as null.
export function returns(pts) {
  const last = pts[pts.length - 1];
  return PERIODS.map(([k, back]) => {
    const p = back ? at(pts, anchorDay(last[0], back)) : pts[pts.length - 2];
    if (!p || (back && anchorDay(last[0], back) - p[0] > 10)) return null;
    const abs = last[1] / p[1] - 1;
    const v = YEARS[k] ? Math.pow(1 + abs, 1 / YEARS[k]) - 1 : abs;
    return Number.isFinite(v) ? Math.round(v * 1e4) / 100 : null;
  });
}
export const sig = v => +(+v).toPrecision(6);
export const keyOf = s => s.replace(/[^A-Za-z0-9]/g, '_');

// One small file per instrument for charts: data/s/<key>.json = [[utcDay, close], ...]
export async function writeSeries(dir, key, pts) {
  await writeFile(new URL(`${key}.json`, dir), JSON.stringify(pts.map(([d, v]) => [d, sig(v)])));
}
export async function ensureDir(u) { await mkdir(u, { recursive: true }); }

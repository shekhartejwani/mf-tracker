// Builds plain HTML pages that search engines can read and that show a proper preview when shared:
//   f/<fund>-<code>.html   one page per open-ended Growth fund (Direct and Regular)
//   c/<category>.html      one page per category, funds ranked by past returns
//   c/index.html           list of categories
//   about.html             how the numbers are calculated
//   sitemap.xml, robots.txt
// Usage: node build-pages.mjs <dir with funds.json> <site output dir>
// The interactive site stays in index.html; every page links into it.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const [dataDir = 'data', outDir = '_site'] = process.argv.slice(2);
const SITE = (process.env.SITE_URL || 'https://shekhartejwani.github.io/mf-tracker/').replace(/\/?$/, '/');
const D = JSON.parse(await readFile(join(dataDir, 'funds.json'), 'utf8'));
const P = D.periods;
// Fund managers (optional): data/managers.json from build-managers.mjs, keyed by one code per scheme.
const MGR = new Map();
try {
  const m = JSON.parse(await readFile(join(dataDir, 'managers.json'), 'utf8'));
  const nameOf = new Map(D.rows.map(r => [String(r[0]), r[2] + '|' + r[1]]));
  for (const [c, ix] of Object.entries(m.s)) if (nameOf.has(c)) MGR.set(nameOf.get(c), ix.map(i => m.names[i]));
} catch {}
const LABEL = { '1D': '1 day', '1W': '1 week', '1M': '1 month', '3M': '3 months', '6M': '6 months', '1Y': '1 year', '3Y': '3 years', '5Y': '5 years', '10Y': '10 years' };
const CAGR = new Set(['3Y', '5Y', '10Y']);
const iy = P.indexOf('1Y'), i3 = P.indexOf('3Y'), i5 = P.indexOf('5Y');

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const slug = s => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 90);
const pct = v => v == null ? '–' : (v > 0 ? '+' : '') + v.toFixed(2) + '%';
const cls = v => v == null ? '' : v > 0 ? 'up' : v < 0 ? 'dn' : '';
const inr = v => v.toLocaleString('en-IN', { maximumFractionDigits: 4 });
const cr = v => v == null ? '–' : '₹' + Math.round(v).toLocaleString('en-IN') + ' Cr';
const dmy = s => { const [y, m, d] = s.split('-'); return `${+d} ${'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')[m - 1]} ${y}`; };
const median = a => { const v = a.filter(x => x != null).sort((x, y) => x - y); if (!v.length) return null; const m = v.length >> 1; return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2; };
const cat = s => s.replace(/\s+Fund$/i, '');
const short = n => n.replace(/\s*[-–]\s*(direct|regular)\b.*$/i, '').replace(/\b(direct|regular)\s+plan\b.*$/i, '').replace(/\s+/g, ' ').trim();

const funds = D.rows.map(r => ({ code: r[0], name: r[1], amc: r[2], type: r[3], group: r[4], sub: r[5], plan: r[6], opt: r[7], nav: r[8], date: r[9], ret: r[10], aum: r[12] ?? null, ter: r[13] ?? null, risk: r[14] || null }));
const pageFunds = funds.filter(f => f.type === 'Open Ended' && f.opt === 'Growth');
const fUrl = f => `f/${slug(f.name)}-${f.plan.toLowerCase()}-${f.code}.html`;
const cUrl = sub => `c/${slug(sub)}.html`;
const bySub = new Map();
for (const f of pageFunds) { if (!bySub.has(f.sub)) bySub.set(f.sub, []); bySub.get(f.sub).push(f); }
// Direct <-> Regular twin of the same scheme, matched on AMC + name without the plan words.
const twinKey = f => f.amc + '|' + short(f.name).toLowerCase().replace(/\b(fund|plan|growth|option)\b/g, '').replace(/[^a-z0-9]/g, '');
const twins = new Map(); for (const f of pageFunds) { const k = twinKey(f); if (!twins.has(k)) twins.set(k, []); twins.get(k).push(f); }
const twinOf = f => (twins.get(twinKey(f)) || []).find(x => x.plan !== f.plan && x.sub === f.sub);

const CSS = `:root{--bg:#fff;--soft:#f3f6fb;--ink:#0b1f44;--mute:#5b6b86;--line:#e3e9f2;--accent:#0f9488;--up:#0a7f4f;--dn:#c0392b;color-scheme:light dark}
@media (prefers-color-scheme:dark){:root{--bg:#0d1526;--soft:#0a1120;--ink:#e6edf7;--mute:#9aabc4;--line:#1f2b42;--accent:#2dd4bf;--up:#34d399;--dn:#f87171}}
*{box-sizing:border-box}body{margin:0;font:16px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;background:var(--soft);color:var(--ink)}
a{color:var(--accent)}header{background:#0b1f44;color:#fff}header .in{max-width:1000px;margin:auto;padding:12px 16px;display:flex;align-items:center;gap:12px;flex-wrap:wrap}
header a.logo{color:#fff;text-decoration:none;display:flex;align-items:center;gap:8px;font-weight:800}header nav{margin-left:auto;display:flex;gap:14px;flex-wrap:wrap}header nav a{color:#cfe0ff;text-decoration:none;font-size:14px}
main{max-width:1000px;margin:auto;padding:16px}.crumb{font-size:13px;color:var(--mute)}.crumb a{color:var(--mute)}
h1{font-size:clamp(22px,4vw,30px);line-height:1.2;margin:6px 0}h2{font-size:19px;margin:26px 0 8px}.meta{color:var(--mute);font-size:14px}
.card{background:var(--bg);border:1px solid var(--line);border-radius:14px;padding:16px;margin:14px 0}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}.kpis div{background:var(--soft);border-radius:10px;padding:10px 12px}.kpis span{display:block;font-size:12px;color:var(--mute)}.kpis b{font-size:18px;display:block}.kpis small{display:block;font-size:12px;color:var(--mute);margin-top:3px;line-height:1.35}
table{width:100%;border-collapse:collapse;font-size:14.5px}th,td{padding:8px 6px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}th{font-size:12px;text-transform:uppercase;letter-spacing:.03em;color:var(--mute)}
td.n,th.n{text-align:right;white-space:nowrap}.up{color:var(--up)}.dn{color:var(--dn)}.tw{overflow-x:auto}
.btns{display:flex;gap:10px;flex-wrap:wrap;margin:14px 0}.btn{display:inline-block;padding:10px 16px;border-radius:10px;background:var(--accent);color:#fff;text-decoration:none;font-weight:700}.btn.alt{background:transparent;color:var(--accent);border:1px solid var(--accent)}.btn.wa{background:#25d366;color:#06301a}
.note{font-size:13px;color:var(--mute)}.hl{background:light-dark(#e8f7f5,#0f2421);border-radius:10px;padding:10px 12px}footer{max-width:1000px;margin:auto;padding:8px 16px 40px;font-size:13px;color:var(--mute)}
ul.cats{columns:2 260px;padding-left:18px}ul.cats li{margin:4px 0}`;

function page({ path, title, desc, body, crumbs = [], type = 'website' }) {
  const depth = path.split('/').length - 1, up = '../'.repeat(depth), url = SITE + path;
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'none'; style-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'self'; form-action 'none'">
<meta name="referrer" content="strict-origin-when-cross-origin">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}"><link rel="canonical" href="${url}">
<meta property="og:type" content="${type}"><meta property="og:site_name" content="India MF Tracker"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${url}">
<meta property="og:image" content="${SITE}og.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="${up}icon.svg" type="image/svg+xml"><meta name="theme-color" content="#0b1f44"><link rel="stylesheet" href="${up}pages.css"></head>
<body><header><div class="in"><a class="logo" href="${up}"><svg width="28" height="28" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="8" fill="#13305f"/><path d="M7 21l6-6 4 4 8-9" fill="none" stroke="#2dd4bf" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>India MF Tracker</a>
<nav><a href="${up}#performance">All funds</a><a href="${up}c/">Categories</a><a href="${up}#plan">Plan</a><a href="${up}#calc">Calculators</a><a href="${up}about.html">How we calculate</a></nav></div></header>
<main>${crumbs.length ? `<p class="crumb"><a href="${up}">Home</a> › ${crumbs.map(([t, h]) => h ? `<a href="${up}${h}">${esc(t)}</a>` : esc(t)).join(' › ')}</p>` : ''}${body}</main>
<footer><p>NAVs from <a href="https://www.amfiindia.com/net-asset-value" rel="noopener">AMFI</a>, as of ${dmy(D.asOf)}; refreshed every day. Returns up to 1 year are absolute; 3, 5 and 10 year returns are annualised (CAGR). Mutual fund investments are subject to market risks; read all scheme-related documents carefully. Past performance does not guarantee future returns. This site is for education and is not investment advice. <a href="${up}about.html">How we calculate</a>.</p></footer>
</body></html>`;
}
const wa = (text, url) => `https://wa.me/?text=${encodeURIComponent(text + '\n' + url)}`;

// ---------- fund pages ----------
const rankIn = (f, k) => { const peers = (bySub.get(f.sub) || []).filter(x => x.plan === f.plan && x.ret[k] != null).sort((a, b) => b.ret[k] - a.ret[k]); const i = peers.indexOf(f); return i < 0 ? null : [i + 1, peers.length]; };
function fundPage(f) {
  const path = fUrl(f), nm = short(f.name), peers = bySub.get(f.sub).filter(x => x.plan === f.plan);
  const med = P.map((_, k) => median(peers.map(x => x.ret[k])));
  const best = [i5, i3, iy].find(k => f.ret[k] != null);
  const head = best != null ? `${P[best]} ${pct(f.ret[best])}${CAGR.has(P[best]) ? ' a year' : ''}` : `NAV ₹${inr(f.nav)}`;
  const title = `${nm} (${f.plan} Growth): NAV, returns, expense ratio`;
  const desc = `${f.name} (${f.plan} Growth): NAV ₹${inr(f.nav)} on ${dmy(f.date)}. ${[iy, i3, i5].filter(k => f.ret[k] != null).map(k => `${LABEL[P[k]]} ${pct(f.ret[k])}${CAGR.has(P[k]) ? ' a year' : ''}`).join(', ')}. ${f.sub}, ${f.amc}.`;
  const rk = best != null ? rankIn(f, best) : null, tw = twinOf(f);
  const top = peers.filter(x => x.ret[i3] != null).sort((a, b) => b.ret[i3] - a.ret[i3]).slice(0, 8);
  let twinTxt = '';
  if (tw && f.ter != null && tw.ter != null) {
    const [d, r] = f.plan === 'Direct' ? [f, tw] : [tw, f];
    if (r.ter > d.ter) {
      const grow = c => 1e5 * Math.pow(1 + 0.12 - c / 100, 15), lose = Math.round((grow(d.ter) - grow(r.ter)) / 100) * 100;
      twinTxt = f.plan === 'Regular'
        ? `<p class="hl">The <a href="../${fUrl(tw)}">Direct plan</a> of this same fund costs ${d.ter.toFixed(2)}% a year against ${r.ter.toFixed(2)}% here. On ₹1 lakh left for 15 years (at 12% a year before costs), that gap would leave about <b>₹${lose.toLocaleString('en-IN')} less</b> in this Regular plan. <a href="../#calc?dvr">Direct vs Regular calculator</a></p>`
        : `<p class="hl">The <a href="../${fUrl(tw)}">Regular plan</a> of this same fund costs ${r.ter.toFixed(2)}% a year, ${(r.ter - d.ter).toFixed(2)}% more than this Direct plan; on ₹1 lakh over 15 years that is about ₹${lose.toLocaleString('en-IN')}. <a href="../#calc?dvr">Direct vs Regular calculator</a></p>`;
    }
  }
  const rk3 = f.risk ? `<div><span>Ups and downs (volatility)</span><b>${f.risk[0] != null ? f.risk[0].toFixed(1) + '%' : '–'}</b><small>How bumpy the ride was. Lower is calmer.</small></div><div><span>Return for the risk (Sharpe)</span><b>${f.risk[1] != null ? f.risk[1].toFixed(2) : '–'}</b><small>Higher is better. Above 1 is good.</small></div>` : '';
  // Plain-language summary: what ₹1 lakh became, compared with similar funds.
  const yrs = best != null ? { '1Y': 1, '3Y': 3, '5Y': 5 }[P[best]] : null;
  const lakh = r => Math.round(1e5 * (yrs > 1 ? Math.pow(1 + r / 100, yrs) : 1 + r / 100) / 100) * 100;
  const simple = yrs ? `<p class="hl"><b>In simple words:</b> ₹1 lakh put in this fund ${yrs} year${yrs > 1 ? 's' : ''} ago would be worth about <b>₹${lakh(f.ret[best]).toLocaleString('en-IN')}</b> today${med[best] != null ? `, against about ₹${lakh(med[best]).toLocaleString('en-IN')} in a typical ${esc(cat(f.sub).toLowerCase())} fund` : ''}.${rk ? ` That puts it ${rk[0] <= Math.ceil(rk[1] / 4) ? 'in the top quarter' : rk[0] > rk[1] - Math.floor(rk[1] / 4) ? 'in the bottom quarter' : 'in the middle'} of ${rk[1]} similar funds.` : ''} Past returns do not promise future returns.</p>` : '';
  const body = `<h1>${esc(f.name)}</h1>
<p class="meta">${esc(f.amc)} · ${esc(f.group)} › <a href="../${cUrl(f.sub)}">${esc(f.sub)}</a> · ${f.plan} · Growth · AMFI code ${f.code}</p>
${simple}<div class="card kpis"><div><span>Price of one unit (NAV), ${dmy(f.date)}</span><b>₹${inr(f.nav)}</b><small>A high or low NAV does not make a fund costly or cheap.</small></div><div><span>Return</span><b class="${cls(f.ret[best])}">${esc(head)}</b><small>${CAGR.has(P[best]) ? 'Average growth per year.' : 'Total growth over the period.'}</small></div>
<div><span>Yearly fee (expense ratio)</span><b>${f.ter != null ? f.ter.toFixed(2) + '%' : '–'}</b><small>Taken from your money every year; returns shown are after it. Lower is better.</small></div><div><span>Money the fund manages</span><b>${cr(f.aum)}</b><small>Size of the fund across all investors.</small></div>${rk3}</div>
${twinTxt}
${MGR.has(f.amc + '|' + f.name) ? `<p><b>Fund manager${MGR.get(f.amc + '|' + f.name).length > 1 ? 's' : ''}:</b> ${esc(MGR.get(f.amc + '|' + f.name).join(', '))}. <span class="note">Most funds have more than one manager, and managers change. <a href="../#fund=${f.code}">See how their other funds did</a>.</span></p>` : ''}
<div class="btns"><a class="btn" href="../#fund=${f.code}">Open interactive chart</a><a class="btn alt" href="../${cUrl(f.sub)}">All ${esc(cat(f.sub))} funds</a><a class="btn wa" href="${wa(`${nm}: ${head}`, SITE + path)}" rel="noopener">Share on WhatsApp</a></div>
<h2>Returns</h2><div class="card tw"><table><thead><tr><th>Period</th><th class="n">This fund</th><th class="n">Typical similar fund</th></tr></thead><tbody>
${P.map((p, k) => `<tr><td>${LABEL[p]}${CAGR.has(p) ? ' <span class="meta">(per year)</span>' : ''}</td><td class="n ${cls(f.ret[k])}"><b>${pct(f.ret[k])}</b></td><td class="n">${pct(med[k])}</td></tr>`).join('')}
</tbody></table><p class="note">“Typical similar fund” is the middle value (median) of all ${f.plan} Growth plans of ${esc(cat(f.sub))} funds. Up to 1 year: total return. 3 years and more: average return per year.</p></div>
${top.length > 1 ? `<h2>Top ${esc(cat(f.sub))} funds by 3-year return</h2><div class="card tw"><table><thead><tr><th>Fund</th><th class="n">3Y a year</th><th class="n">Expense</th></tr></thead><tbody>
${top.map(x => `<tr><td>${x === f ? `<b>${esc(short(x.name))}</b>` : `<a href="../${fUrl(x)}">${esc(short(x.name))}</a>`}</td><td class="n ${cls(x.ret[i3])}">${pct(x.ret[i3])}</td><td class="n">${x.ter != null ? x.ter.toFixed(2) + '%' : '–'}</td></tr>`).join('')}
</tbody></table></div>` : ''}`;
  return [path, page({ path, title, desc, body, type: 'article', crumbs: [['Categories', 'c/'], [f.sub, cUrl(f.sub)], [nm]] })];
}

// ---------- category pages ----------
function catPage(sub, list) {
  const path = cUrl(sub), group = list[0].group;
  const dir = list.filter(f => f.plan === 'Direct'), reg = list.filter(f => f.plan === 'Regular');
  const k = dir.filter(f => f.ret[i3] != null).length >= 3 ? i3 : iy;
  const rows = arr => arr.slice().sort((a, b) => (b.ret[k] ?? -1e9) - (a.ret[k] ?? -1e9));
  const md = median(dir.map(f => f.ret[k]));
  const title = `${cat(sub)} mutual funds: all ${dir.length} ranked by ${LABEL[P[k]]} return`;
  const desc = `Every ${cat(sub).toLowerCase()} mutual fund in India ranked by return over 1, 3 and 5 years, with expense ratio and fund size. Median ${LABEL[P[k]]} return: ${pct(md)}${CAGR.has(P[k]) ? ' a year' : ''}. Updated daily from AMFI.`;
  const tbl = arr => `<div class="card tw"><table><thead><tr><th>#</th><th>Fund</th><th class="n">1Y</th><th class="n">3Y</th><th class="n">5Y</th><th class="n">Expense</th><th class="n">Size</th></tr></thead><tbody>
${rows(arr).map((f, i) => `<tr><td>${i + 1}</td><td><a href="../${fUrl(f)}">${esc(short(f.name))}</a></td>${[iy, i3, i5].map(j => `<td class="n ${cls(f.ret[j])}">${pct(f.ret[j])}</td>`).join('')}<td class="n">${f.ter != null ? f.ter.toFixed(2) + '%' : '–'}</td><td class="n">${cr(f.aum)}</td></tr>`).join('')}
</tbody></table></div>`;
  const body = `<h1>${esc(cat(sub))} funds</h1><p class="meta">${esc(group)} · ${dir.length} Direct and ${reg.length} Regular Growth plans · NAVs as of ${dmy(D.asOf)}</p>
<p class="hl"><b>How to read this:</b> each row is one fund. 1Y is the return over the last year; 3Y and 5Y are average returns per year. “Expense” is the yearly fee (lower is better). “Size” is the money the fund manages. Tap a fund for details in simple words.</p>
<p>Ranked by ${LABEL[P[k]]} return${CAGR.has(P[k]) ? ' (average per year)' : ''}. The median Direct plan returned <b>${pct(md)}</b>${CAGR.has(P[k]) ? ' a year' : ''}. Past returns are not a promise; look at cost, size and consistency too. <a href="../about.html">How we calculate</a>.</p>
<div class="btns"><a class="btn" href="../#performance">Filter and sort all funds</a><a class="btn wa" href="${wa(`${cat(sub)} funds ranked by return`, SITE + path)}" rel="noopener">Share on WhatsApp</a></div>
${dir.length ? `<h2>Direct plans</h2>${tbl(dir)}` : ''}${reg.length ? `<h2>Regular plans</h2><p class="meta">Regular plans pay a commission to the distributor, so they cost more and return less than the Direct plan of the same fund.</p>${tbl(reg)}` : ''}`;
  return [path, page({ path, title, desc, body, crumbs: [['Categories', 'c/'], [sub]] })];
}
function catIndex() {
  const groups = new Map(); for (const [sub, l] of bySub) { const g = l[0].group; if (!groups.has(g)) groups.set(g, []); groups.get(g).push([sub, l]); }
  const body = `<h1>Mutual fund categories</h1><p class="meta">${pageFunds.length.toLocaleString('en-IN')} open-ended Growth plans in ${bySub.size} categories · NAVs as of ${dmy(D.asOf)}</p>
${[...groups].sort((a, b) => a[0].localeCompare(b[0])).map(([g, subs]) => `<h2>${esc(g)}</h2><ul class="cats">${subs.sort((a, b) => a[0].localeCompare(b[0])).map(([s, l]) => `<li><a href="../${cUrl(s)}">${esc(s)}</a> <span class="meta">(${l.length})</span></li>`).join('')}</ul>`).join('')}`;
  return ['c/index.html', page({ path: 'c/index.html', title: 'Indian mutual fund categories: every fund ranked by return', desc: 'Browse every category of Indian mutual funds, from large cap to liquid funds, with funds ranked by 1, 3 and 5 year returns, expense ratio and size. Updated daily from AMFI.', body, crumbs: [['Categories']] })];
}

// ---------- how we calculate ----------
function about() {
  const r = D.extras?.risk;
  const body = `<h1>How we calculate</h1>
<p>India MF Tracker is a free, independent site. It is not run by a fund house, distributor or adviser, earns no commission and shows no adverts. Everything is calculated automatically from public data, every day.</p>
<h2>Where the data comes from</h2><div class="card"><ul>
<li><b>Fund NAVs:</b> the official daily NAV file and NAV history published by <a href="https://www.amfiindia.com/net-asset-value" rel="noopener">AMFI</a> (Association of Mutual Funds in India). Updated twice a day, at about 12:20 AM and 7:50 AM IST.</li>
<li><b>Fund size (AUM):</b> AMFI's average assets under management, quarterly, total of all plans of a scheme.</li>
<li><b>Expense ratio:</b> AMFI's total expense ratio (TER) data for each plan.</li>
<li><b>Fund managers:</b> names from Kuvera's public fund data, matched to each AMFI scheme by ISIN and refreshed weekly. Not available for most ETFs. A fund's past return is usually the work of several people.</li>
<li><b>Full price charts:</b> loaded live from <a href="https://www.mfapi.in" rel="noopener">mfapi.in</a>, which republishes AMFI data.</li>
<li><b>Stocks:</b> BSE official end-of-day prices. <b>Indices, world markets, commodities, currencies:</b> Yahoo Finance (unofficial, may be delayed). <b>Live rupee rates:</b> Coinbase's public rates.</li>
<li><b>News:</b> headlines and links from established publishers and regulators only; the summaries quote what those reports say.</li></ul></div>
<h2>Returns</h2><div class="card"><p>Return = today's NAV ÷ NAV on the start date − 1. If there was no NAV on the start date (a holiday), the last NAV before it is used.</p>
<p>Periods up to 1 year show the <b>absolute</b> return. 3, 5 and 10 years show the <b>annualised</b> return (CAGR), the yearly rate that would give the same result: (1 + total return)<sup>1/years</sup> − 1. A fund younger than a period shows “–”.</p>
<p>Growth plans are used for rankings because IDCW (dividend) plans pay money out, which makes their NAV returns look lower than what investors actually earned.</p></div>
<h2>Risk</h2><div class="card"><p>Calculated from 36 month-end NAVs${r ? ` (${dmy(r.from)} to ${dmy(r.to)})` : ''}:</p><ul>
<li><b>Volatility:</b> standard deviation of monthly returns, annualised. Higher means a bumpier ride.</li>
<li><b>Sharpe ratio:</b> return above a risk-free rate, per unit of volatility. The risk-free rate is the median 3-year return of overnight funds${r?.riskFree != null ? ` (${(+r.riskFree).toFixed(2)}% a year)` : ''}. Higher is better.</li>
<li><b>Sortino ratio:</b> like Sharpe, but only counts falls as risk.</li>
<li><b>Beta:</b> how much the fund moved with the Nifty 50 (using an index fund as the benchmark). 1 means in line; below 1 means it moved less.</li></ul></div>
<h2>“Top scored” funds in the planner</h2><div class="card"><p>In each category, funds with at least ₹100 crore under management (where known) and enough history are ranked three ways: past return (5 years, or 3 if too few funds have 5), Sharpe ratio and expense ratio. Each rank is turned into a score from 0 to 1, then combined: <b>50% return, 30% Sharpe ratio, 20% low cost</b>. The planner also shows the highest-return, best risk-adjusted, lowest-cost (among funds at or above the category's median return) and largest fund.</p>
<p>This is a mechanical ranking of past numbers, not a recommendation. It says nothing about the fund manager, the portfolio, future returns or whether a fund suits you.</p></div>
<h2>Planner and calculators</h2><div class="card"><p>The suggested mix follows common asset-allocation rules: more shares for longer periods and higher risk, mostly debt for short periods. Expected returns are the median past annual return of Direct Growth funds in each category. Calculators use the return you enter. All of these are illustrations; real returns will differ.</p>
<p>The tax estimate uses the rules as published by the Income Tax Department and may not reflect every case (surcharge, cess, set-off of losses, grandfathering). Check with a tax professional before acting on it.</p></div>
<h2>Your data</h2><div class="card"><p>The site has no accounts. Your watchlist, portfolio, baskets and plans are saved only in your own browser. Account statements you import are read in your browser and never uploaded.</p></div>
<p class="note">Mutual fund investments are subject to market risks; read all scheme-related documents carefully. This site is not registered with SEBI as an investment adviser or research analyst and does not give investment advice.</p>`;
  return ['about.html', page({ path: 'about.html', title: 'How we calculate | India MF Tracker', desc: 'Where India MF Tracker gets its data (AMFI, BSE) and exactly how returns, risk, rankings and the planner are calculated.', body })];
}

const pages = [about(), catIndex(), ...[...bySub].map(([s, l]) => catPage(s, l)), ...pageFunds.map(fundPage)];
await mkdir(join(outDir, 'f'), { recursive: true }); await mkdir(join(outDir, 'c'), { recursive: true });
let bytes = 0;
await writeFile(join(outDir, 'pages.css'), CSS);
for (const [p, html] of pages) { await writeFile(join(outDir, p), html); bytes += html.length; }
const lastmod = D.asOf;
const urls = ['', 'about.html', ...pages.slice(1).map(([p]) => p.replace(/index\.html$/, ''))];
await writeFile(join(outDir, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(u => `<url><loc>${SITE}${u}</loc><lastmod>${lastmod}</lastmod></url>`).join('\n')}\n</urlset>\n`);
await writeFile(join(outDir, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${SITE}sitemap.xml\n`);
console.log(`Wrote ${pages.length} pages (${(bytes / 1e6).toFixed(1)} MB), sitemap.xml and robots.txt`);

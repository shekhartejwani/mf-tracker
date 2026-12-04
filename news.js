// Market news + live ticker. Headlines come from a fixed list of established publishers and official regulators
// (see build-news.mjs). On the live site they refresh every ~15 minutes from the repository's live-data branch.
{
const $ = id => document.getElementById(id);
let M = null, N = null, loading = null, shown = 40, lastLoad = 0;
const st = { topic: '', sec: '', src: '', q: '' };
const TOPICS = ['Markets', 'Policy & Govt', 'Economy', 'Global', 'Commodities'];

function liveUrl() {
  if (window.MF_LIVE_NEWS_URL) return window.MF_LIVE_NEWS_URL;
  const h = location.hostname;
  if (h.endsWith('.github.io')) { const owner = h.split('.')[0], repo = location.pathname.split('/')[1]; if (repo) return `https://raw.githubusercontent.com/${owner}/${repo}/live-data/news.json`; }
  return null;
}
async function load(force) {
  if (loading && !force) return loading;
  loading = (async () => {
    const urls = [liveUrl(), (M.BASE || '') + 'data/news.json'].filter(Boolean);
    let got = null;
    for (const u of urls) {
      try { const r = await fetch(u + (u.includes('raw.githubusercontent') ? '?t=' + Math.floor(Date.now() / 60000) : ''), { cache: 'no-cache' }); if (r.ok) { const j = await r.json(); if (!got || j.generatedAt > got.generatedAt) got = j; } } catch {}
    }
    if (window.MF_NEWS_EMBEDDED && (!got || window.MF_NEWS_EMBEDDED.generatedAt > got.generatedAt)) got = window.MF_NEWS_EMBEDDED;
    if (got) { N = got; lastLoad = Date.now(); }
    ticker(); if (!$('vNews').hidden) render();
    return N;
  })();
  return loading;
}

const ago = ts => { const m = Math.round((Date.now() - ts) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeUrl = u => /^https?:\/\//i.test(u) ? u : '#';

// ---- ticker strip ----
function ticker() {
  if (window.MFL) { window.MFL.quotes(N); return; }
  const el = $('ticker'); if (!N?.quotes?.length) { el.hidden = true; return; }
  el.hidden = false;
  const t = Math.max(...N.quotes.map(q => q.t || 0)) * 1000;
  el.innerHTML = N.quotes.map(q => `<span class="tq"><b>${esc(q.name)}</b> ${q.price.toLocaleString('en-IN', { maximumFractionDigits: q.price < 100 ? 2 : 0 })} <span class="${q.chg > 0 ? 'up' : q.chg < 0 ? 'dn' : ''}">${q.chg == null ? '' : (q.chg > 0 ? '▲' : q.chg < 0 ? '▼' : '') + Math.abs(q.chg).toFixed(2) + '%'}</span></span>`).join('')
    + `<span class="tq meta">as of ${new Date(t || Date.parse(N.generatedAt)).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })} · delayed</span>`;
}

// ---- stock mentions (uses the curated company names from stocks.json) ----
let matchers = null;
function buildMatchers() {
  const S = window.MFS && window.MFS.rows ? window.MFS.rows() : [];
  const names = window.__stockNames; if (!names || !S.length) return null;
  const byTk = new Map(S.map(r => [r.tk, r]));
  return Object.entries(names).map(([tk, ws]) => { const r = byTk.get(tk); if (!r) return null;
    const parts = ws.map(w => w.length <= 4 && w === w.toUpperCase() ? `\\b${w.replace(/[.*+?^${}()|[\]\\&]/g, '\\$&')}\\b` : `\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);
    return { r, rxCase: new RegExp(parts.filter((p, i) => ws[i].length <= 4 && ws[i] === ws[i].toUpperCase()).join('|') || '(?!)'), rx: new RegExp(parts.filter((p, i) => !(ws[i].length <= 4 && ws[i] === ws[i].toUpperCase())).join('|') || '(?!)', 'i') };
  }).filter(Boolean);
}
const mentions = t => (matchers || []).filter(m => m.rxCase.test(t) || m.rx.test(t)).slice(0, 3).map(m => m.r);

function item(x, compact) {
  const st2 = mentions(x.t);
  return `<li class="ni"><div class="nm"><span class="src ${x.o ? 'off' : ''}">${esc(x.s)}${x.o ? ' · official' : ''}</span><time datetime="${new Date(x.ts).toISOString()}" title="${new Date(x.ts).toLocaleString('en-IN')}">${ago(x.ts)}</time></div>
    <a class="nt" href="${esc(safeUrl(x.u))}" target="_blank" rel="noopener noreferrer">${esc(x.t)}</a>
    ${compact ? '' : `<div class="ntags">${[...(x.tags || []), ...(x.sec || [])].map(t => `<span>${esc(t)}</span>`).join('')}${st2.map(r => `<button class="chip-s" data-code="${r.code}">${esc(r.tk)}</button>`).join('')}</div>`}</li>`;
}

function render() {
  if (!N) { $('nMeta').textContent = 'Headlines are not available right now.'; return; }
  const secs = [...new Set(N.items.flatMap(x => x.sec || []))].sort(), srcs = [...new Set(N.items.map(x => x.s))].sort();
  $('nTopic').innerHTML = ['', ...TOPICS, 'Official'].map(t => `<button data-t="${esc(t)}" class="${t === st.topic ? 'on' : ''}">${t || 'All'}</button>`).join('');
  $('nSec').innerHTML = '<option value="">All sectors</option>' + secs.map(s => `<option ${s === st.sec ? 'selected' : ''}>${esc(s)}</option>`).join('');
  $('nSrc').innerHTML = '<option value="">All sources</option>' + srcs.map(s => `<option ${s === st.src ? 'selected' : ''}>${esc(s)}</option>`).join('');
  const q = st.q.toLowerCase().split(/\s+/).filter(Boolean);
  const list = N.items.filter(x => (!st.topic || (st.topic === 'Official' ? x.o : (x.tags || []).includes(st.topic))) && (!st.sec || (x.sec || []).includes(st.sec)) && (!st.src || x.s === st.src) && q.every(w => x.t.toLowerCase().includes(w)));
  $('nList').innerHTML = list.slice(0, shown).map(x => item(x)).join('') || '<li class="empty">No headlines match.</li>';
  $('nMore').hidden = shown >= list.length;
  $('nMeta').textContent = `${N.items.length} headlines from the last 4 days · refreshed ${ago(Date.parse(N.generatedAt))} · checks for new headlines every 5 minutes`;
  $('nSrcNote').textContent = `Sources: ${N.sources.join(', ')}. Only established publishers and official regulators are included (no aggregators or social media). Headlines link to the original article; tags and company links are added automatically from the headline text and can occasionally be off.`;
}

// Related headlines for a pop-up: any headline mentioning one of the given words.
async function fill(el, words, headEl) {
  el.innerHTML = '<li class="meta">Loading headlines…</li>';
  await load();
  const ws = (words || []).filter(w => w && w.length >= 2);
  const rx = ws.length ? new RegExp(ws.map(w => (w.length <= 4 && w === w.toUpperCase() ? '\\b' : '\\b') + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b').join('|'), ws.some(w => w.length > 4 || w !== w.toUpperCase()) ? 'i' : '') : null;
  const hits = rx && N ? N.items.filter(x => rx.test(x.t)).slice(0, 6) : [];
  el.innerHTML = hits.length ? hits.map(x => item(x, true)).join('') : `<li class="meta">No headlines in the last 4 days mention ${esc(ws[0] || 'this')}.</li>`;
  if (headEl) headEl.hidden = false;
}

function init() {
  M = window.MF;
  load();
  setInterval(() => { if (document.visibilityState === 'visible' && Date.now() - lastLoad > 2 * 60000) load(true); }, 60000);
  $('nTopic').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { st.topic = b.dataset.t; shown = 40; render(); } });
  $('nSec').addEventListener('change', e => { st.sec = e.target.value; shown = 40; render(); });
  $('nSrc').addEventListener('change', e => { st.src = e.target.value; shown = 40; render(); });
  let qt; $('nQ').addEventListener('input', e => { clearTimeout(qt); qt = setTimeout(() => { st.q = e.target.value; shown = 40; render(); }, 150); });
  $('nMore').addEventListener('click', () => { shown += 40; render(); });
  $('nList').addEventListener('click', e => { const b = e.target.closest('[data-code]'); if (b) window.MFS.open(b.dataset.code); });
}
window.addEventListener('mf:ready', init);
window.addEventListener('mf:view', e => {
  if (e.detail !== 'news') return;
  load().then(render);
  // Load the stock list in the background so headlines can link to companies.
  window.MFS?.load().then(S => { if (S?.names) { window.__stockNames = S.names; matchers = buildMatchers(); render(); } });
});
window.MFN = { load, fill };
}

// "Why markets moved": a plain-language summary per region and per Indian sector, built from today's prices
// (ticker + BSE data) and the themes found in today's headlines from the whitelisted sources.
// It reports what moved and what the news is talking about; it does not invent causes.
{
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pct = v => v == null ? '–' : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(2) + '%';
const cls = v => v == null ? '' : v > 0 ? 'up' : v < 0 ? 'dn' : '';
const word = v => v == null ? 'mixed' : v >= 1.5 ? 'sharply higher' : v > 0.2 ? 'higher' : v > -0.2 ? 'roughly flat' : v > -1.5 ? 'lower' : 'sharply lower';

// Market-moving themes: what to look for in a headline, and why it usually matters (general explainer).
const THEMES = [
  ['Foreign investor flows', /\b(fii|fpi|foreign (portfolio )?investors?|foreign funds?|outflows?|inflows?)\b/i, 'Foreign investors own a large share of big Indian companies, so their buying or selling moves the Sensex and Nifty.'],
  ['RBI and interest rates', /\b(rbi|repo rate|rate cut|rate hike|monetary policy|mpc|interest rates?|liquidity)\b/i, 'Lower rates cut borrowing costs and help banks, property and car makers; higher rates do the opposite.'],
  ['US Federal Reserve', /\b(fed|federal reserve|powell|fomc)\b/i, 'US rate moves shift global money flows: higher US rates pull money out of markets like India.'],
  ['Crude oil prices', /\b(crude|brent|oil prices?|opec)\b/i, 'India imports most of its oil, so costlier crude raises costs, inflation and pressure on the rupee.'],
  ['Rupee and dollar', /\b(rupee|dollar|forex|currency)\b/i, 'A weaker rupee helps exporters like IT and pharma but makes imports and foreign debt costlier.'],
  ['Company results', /\b(q[1-4]|quarter(ly)? results?|earnings|profit|revenue|guidance|results)\b/i, 'Results that beat or miss expectations move individual stocks and, for big companies, the whole index.'],
  ['Inflation and growth data', /\b(inflation|cpi|wpi|gdp|iip|pmi|growth)\b/i, 'Inflation and growth numbers shape expectations for interest rates and company earnings.'],
  ['Trade and tariffs', /\b(tariffs?|trade (deal|war|talks)|exports?|imports?|duty|duties)\b/i, 'Tariffs and trade deals change what exporters can earn and what imports cost.'],
  ['Government and regulation', /\b(government|govt|budget|gst|tax|sebi|ministry|minister|policy|regulat\w*|cabinet|pli)\b/i, 'Policy and rule changes alter costs, demand or competition for the sectors they touch.'],
  ['Geopolitics', /\b(war|conflict|sanctions?|missile|attack|tensions?|ceasefire|geopolitic\w*)\b/i, 'Conflicts and sanctions raise uncertainty and often push oil and gold up and shares down.'],
  ['AI and technology spending', /\b(ai|artificial intelligence|chips?|semiconductors?|nvidia|cloud|data cent(er|re)s?)\b/i, 'Spending on AI and chips drives technology shares worldwide and affects IT services demand.'],
];
// Sector-specific drivers to look for in that sector's headlines.
const SECTOR_NOTES = {
  Banking: 'Banks move with interest rates, loan growth, deposit costs and bad-loan levels.',
  IT: 'IT services earn mostly in dollars from US and European clients, so they follow overseas tech spending and the rupee.',
  Realty: 'Property developers track home-loan rates, housing demand and approvals.',
  Automobile: 'Car and bike makers follow monthly sales, fuel and metal costs, and loan rates.',
  'Pharma & Healthcare': 'Drug makers depend on US approvals and pricing, plus exports and the rupee.',
  'Metals & Mining': 'Metal companies follow global prices, China’s demand, and import duties.',
  'Oil & Gas': 'Oil companies follow crude prices and government fuel-pricing decisions.',
  FMCG: 'Consumer goods makers follow rural demand, raw-material costs and inflation.',
  Power: 'Power companies follow electricity demand, coal supply and renewable-energy policy.',
  'Financial Services': 'Lenders, insurers and brokers follow rates, credit growth and market activity.',
  'Capital Goods': 'Engineering firms follow government and private investment spending.',
  'Cement & Construction': 'Cement and builders follow infrastructure spending, housing and fuel costs.',
  Telecom: 'Telecom firms follow tariff changes, subscriber growth and spectrum costs.',
};
const SECTORS = ['Banking', 'IT', 'Realty', 'Automobile', 'Pharma & Healthcare', 'Metals & Mining', 'Oil & Gas', 'FMCG', 'Power', 'Financial Services', 'Capital Goods', 'Telecom'];

// rx: headlines about that market itself (used for the headline list); scope: wider news used to find themes.
const REGIONS = [
  { name: 'India', quotes: ['^BSESN', '^NSEI', '^NSEBANK'], rx: /\b(sensex|nifty|dalal street|d-street|indian (shares|stocks|markets|equities)|stock market|share market|market (today|outlook|wrap|close)|stock markets?)\b/i,
    scope: x => x.r === 'India' && (x.tags || []).some(t => t === 'Markets' || t === 'Economy' || t === 'Policy & Govt') },
  { name: 'United States', quotes: ['^GSPC', '^IXIC'], rx: /\b(wall street|s&p( 500)?|nasdaq|dow|u\.?s\.? (stocks|shares|markets))\b/i, scope: x => /\b(wall street|s&p|nasdaq|dow|u\.?s\.?|fed|treasur(y|ies)|american|trump)\b/i.test(x.t) },
  { name: 'Europe', quotes: ['^FTSE', '^GDAXI'], rx: /\b(ftse|dax|cac|stoxx|european (shares|stocks|markets))\b/i, scope: x => /\b(europe\w*|ftse|dax|cac|stoxx|ecb|uk|britain|british|germany|german|france|french)\b/i.test(x.t) },
  { name: 'Asia', quotes: ['^N225', '^HSI'], rx: /\b(nikkei|hang seng|kospi|asian (shares|stocks|markets)|shanghai composite)\b/i, scope: x => /\b(asia\w*|japan\w*|nikkei|china|chinese|hang seng|hong kong|korea\w*|kospi|taiwan)\b/i.test(x.t) },
  { name: 'Commodities', quotes: ['GC=F', 'SI=F', 'BZ=F'], rx: /\b(gold|silver|crude|brent|oil prices?|copper)\b/i, scope: x => (x.tags || []).includes('Commodities') },
];
const MOVE = /\b(fall|falls|fell|drop|drops|dropped|slump|slip|slips|slide|sink|tumble|plunge|crash|decline|lower|losses?|rise|rises|rose|gain|gains|jump|jumps|surge|rally|rallies|climb|higher|record|rebound|recover|extend|snap|drag|weigh|lift|boost)\w*\b/i;

function themesOf(items) {
  // Broad themes (policy, results) match many headlines, so they count for less when ranking.
  const weight = { 'Government and regulation': 0.4, 'Company results': 0.6 };
  const counts = THEMES.map(([name, rx, why]) => ({ name, why, n: items.filter(x => rx.test(x.t)).length })).filter(t => t.n > 0);
  return counts.sort((a, b) => b.n * (weight[b.name] || 1) - a.n * (weight[a.name] || 1)).slice(0, 3);
}
function topHeadlines(items, n) {
  // Prefer headlines that describe a move ("falls", "rallies"…), newest first.
  return items.slice().sort((a, b) => (MOVE.test(b.t) - MOVE.test(a.t)) || b.ts - a.ts).slice(0, n);
}
const link = x => `<li><a href="${esc(/^https?:\/\//.test(x.u) ? x.u : '#')}" target="_blank" rel="noopener noreferrer">${esc(x.t)}</a> <span class="na">${esc(x.s)}</span></li>`;
const themeList = ts => ts.length ? `<ul class="themes">${ts.map(t => `<li><b>${esc(t.name)}</b> <span class="na">(${t.n} headline${t.n > 1 ? 's' : ''})</span> — ${esc(t.why)}</li>`).join('')}</ul>` : '';

function regionCard(r, N, recent, india) {
  const q = r.quotes.map(s => N.quotes.find(x => x.sym === s)).filter(Boolean);
  if (!q.length) return '';
  const avg = q.reduce((a, x) => a + (x.chg || 0), 0) / q.length;
  const scope = recent.filter(r.scope), items = recent.filter(x => r.rx.test(x.t));
  const head = r.name === 'Commodities'
    ? `Commodities: ${q.map(x => `${esc(x.name)} <b class="${cls(x.chg)}">${pct(x.chg)}</b>`).join(', ')}.`
    : `${esc(r.name)} markets are <b class="${cls(avg)}">${word(avg)}</b>: ${q.map(x => `${esc(x.name)} <b class="${cls(x.chg)}">${pct(x.chg)}</b>`).join(', ')}.`;
  const extra = r.name === 'India' && india ? `<p>${india}</p>` : '';
  const ts = themesOf(scope), hl = topHeadlines(items.length ? items : scope.filter(x => MOVE.test(x.t)), 3);
  return `<article class="sumcard"><h3>${esc(r.name)}</h3><p>${head}</p>${extra}
    ${ts.length ? `<p class="sub">What today's news is about:</p>${themeList(ts)}` : '<p class="na">No specific market headlines for this region in the last day.</p>'}
    ${hl.length ? `<p class="sub">Headlines:</p><ul class="hl">${hl.map(link).join('')}</ul>` : ''}</article>`;
}

function sectorBlock(S, recent) {
  if (!S) return '';
  const i1 = S.periods.indexOf('1D'), i5 = S.periods.indexOf('1W');
  const big = S.rows.filter(r => r[3] === 'A' || r[3] === 'B');
  const med = a => { a = a.filter(v => v != null).sort((x, y) => x - y); return a.length ? (a.length % 2 ? a[(a.length - 1) / 2] : (a[a.length / 2 - 1] + a[a.length / 2]) / 2) : null; };
  const rows = SECTORS.map(sec => {
    const rs = big.filter(r => r[4] === sec); if (rs.length < 3) return null;
    const d = med(rs.map(r => r[8][i1])), w = med(rs.map(r => r[8][i5]));
    const items = recent.filter(x => (x.sec || []).includes(sec));
    return { sec, n: rs.length, d, w, items, ts: themesOf(items).slice(0, 2), hl: topHeadlines(items, 2) };
  }).filter(Boolean).sort((a, b) => (b.d ?? -99) - (a.d ?? -99));
  return `<div class="secsum"><h3>Indian sectors: how they moved and why</h3>
    <p class="na">Median move of BSE group A and B companies in each sector (end of day, ${esc(S.asOf)}), with what the sector's headlines are about.</p>
    ${rows.map(s => `<details class="secrow" ${Math.abs(s.d ?? 0) >= 1 ? 'open' : ''}><summary><span class="lab"><b>${esc(s.sec)}</b> is ${word(s.d)} today <span class="na">(${s.n} companies)</span></span>
      <span class="v"><b class="${cls(s.d)}">${pct(s.d)}</b> <span class="na">1W</span> <span class="${cls(s.w)}">${pct(s.w)}</span></span></summary>
      <p>${esc(SECTOR_NOTES[s.sec] || '')}</p>
      ${s.ts.length ? `<p class="sub">In the news:</p>${themeList(s.ts)}` : '<p class="na">No sector-specific headlines in the last day.</p>'}
      ${s.hl.length ? `<ul class="hl">${s.hl.map(link).join('')}</ul>` : ''}</details>`).join('')}</div>`;
}

async function render(target, scope) {
  const el = $(target); if (!el) return;
  const N = await window.MFN?.load(); if (!N) { el.innerHTML = ''; return; }
  const S = await window.MFS?.load().catch(() => null);
  const recent = N.items.filter(x => Date.now() - x.ts < 30 * 3600e3); // roughly the last trading day
  let india = '';
  if (S) {
    const i1 = S.periods.indexOf('1D'), a = S.rows.filter(r => r[3] === 'A' && r[8][i1] != null), up = a.filter(r => r[8][i1] > 0).length;
    if (a.length) india = `Breadth: <b>${Math.round(up / a.length * 100)}%</b> of the ${a.length} large, most-traded (group A) stocks rose at the last close.`;
  }
  const regions = scope === 'india' ? REGIONS.slice(0, 1) : REGIONS;
  el.innerHTML = `<div class="sumhead"><h2>Why markets moved</h2><p class="meta">Prices update every 15 minutes (delayed); themes and headlines come from the last day's news from the sources listed on the News tab. This summary shows what moved and what the news says; it is not advice.</p></div>
    <div class="sumgrid">${regions.map(r => regionCard(r, N, recent, india)).join('')}</div>
    ${sectorBlock(S, recent)}`;
}

window.addEventListener('mf:view', e => {
  if (e.detail === 'news') render('sumNews', 'all');
  if (e.detail === 'stocks') render('sumStk', 'india');
  if (e.detail === 'home') render('sumHome', 'all');
});
}

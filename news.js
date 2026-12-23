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
  // Own domain (fundvaani.in): same live feed, refreshed about every 5 minutes.
  if (h && !/^(localhost|127\.|\[::1\])/.test(h)) return 'https://raw.githubusercontent.com/shekhartejwani/mf-tracker/live-data/news.json';
  return null;
}
async function load(force) {
  if (loading && !force) return loading;
  loading = (async () => {
    const urls = [liveUrl(), (window.MF_BASE || '') + 'data/news.json'].filter(Boolean);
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
// If none name it, show the latest headlines on its sector (or the wider market) that may explain the move.
async function fill(el, words, headEl, more = {}) {
  el.innerHTML = '<li class="meta">Loading headlines…</li>';
  await load();
  const ws = (words || []).filter(w => w && w.length >= 2);
  const rx = ws.length ? new RegExp(ws.map(w => (w.length <= 4 && w === w.toUpperCase() ? '\\b' : '\\b') + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b').join('|'), ws.some(w => w.length > 4 || w !== w.toUpperCase()) ? 'i' : '') : null;
  const hits = rx && N ? N.items.filter(x => rx.test(x.t)).slice(0, 6) : [];
  if (hits.length || !N) { el.innerHTML = hits.length ? hits.map(x => item(x, true)).join('') : '<li class="meta">Headlines are not available right now.</li>'; if (headEl) headEl.hidden = false; return; }
  const bySec = more.sec ? N.items.filter(x => (x.sec || []).includes(more.sec)).slice(0, 5) : [];
  const tag = more.tag || 'Markets', wide = N.items.filter(x => (x.tags || []).includes(tag)).slice(0, 5);
  const alt = bySec.length ? bySec : wide;
  const what = bySec.length ? `the ${esc(more.sec)} sector` : tag === 'Global' ? 'world markets' : 'the market';
  el.innerHTML = `<li class="meta">No headlines in the last 4 days name ${esc(ws[0] || 'this')}. Latest on ${what}, which may explain the move:</li>` + alt.map(x => item(x, true)).join('');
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
// Start fetching prices and headlines as soon as all scripts are in (so the ticker code is ready), alongside the fund data.
document.addEventListener('DOMContentLoaded', () => load());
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

// ---- Pulling the actual reasons out of today's headlines ----
// Market-wrap headlines usually say what happened and why ("Sensex falls 852 pts as IT stocks drag", "Banks lift markets after
// RBI's surprise rate hike"). We split them into clauses, keep the clauses that state a cause, merge near-duplicates across
// publishers, and rank them by how many reports carry them. Nothing is invented: every line links to its source headline.
const BOILER = /^(sensex today|stock market (live|highlights|outlook|today)[^,]*|(stock market )?live( updates?)?|markets? wrap|global market today|stock market highlights|details|explained|key things to know|what to expect|mapping the market|market today|top gainers and losers)$/i;
const CONNECTORS = ['after', 'as', 'amid', 'due to', 'despite', 'ahead of', 'following', 'led by', 'dragged by', 'weighed down by', 'weighed by', 'lifted by', 'boosted by',
  'on the back of', 'in the wake of', 'driven by', 'fuelled by', 'fueled by', 'thanks to', 'tracking', 'on'];
const DROP_CONNECT = /^(after|as|amid|on|due to|following|on the back of|in the wake of|driven by|fuelled by|fueled by|thanks to)$/i;
const DRIVER = /\b(rbi|repo|rate (cut|hike)s?|policy|mpc|fed|fomc|ecb|boj|fii|fpi|dii|foreign (fund|investor)s?|outflows?|inflows?|crude|oil|brent|rupee|dollar|yields?|bonds?|inflation|cpi|gdp|pmi|jobs|payrolls|tariffs?|trade (deal|war|talks)|results?|earnings|profit|guidance|ai\b|chips?|nvidia|bitcoin|crypto|war|ceasefire|sanctions?|tensions?|budget|gst|tax|sebi|ipo|selling|buying|profit[- ]booking|short covering|rally|sell-?off|lead (gains|losses)|top (gainers|losers)|drag|lift|weigh|slump|surge|jump|plunge|production|supply|demand|stimulus|election|polls?)\b/i;
// A reason must say that something happened, not just name a topic ("Crude oil price today" is not a reason).
const ACTION = /\b(hikes?|hiked|cuts?|lifts?|raised?|raises|rises?|rose|falls?|fell|drops?|dropped|slumps?|surges?|jumps?|rall(y|ies|ied)|sinks?|sank|slides?|spooks?|weighs?|drags?|leads?|lead (gains|losses)|boosts?|hits?|fears?|worr(y|ies)|concerns?|selling|buying|outflows?|inflows?|strengthens?|weakens?|eases?|easing|climbs?|tumbles?|plunges?|soars?|beats?|miss(es)?|surprise|rout|crash(es)?|increases?|decreases?|declines?|gains|losses|record|tops|top gainers|top losers|bans?|imposes?|slaps?|announces?|approves?|scraps?|delays?|warns?|smuggled|probe|default|downgrades?|upgrades?|stronger|weaker|higher|lower)\b/i;
const INDEX_WORD = /\b(sensex|nifty|bank nifty|markets?|indices|wall street|s&p( 500)?|nasdaq|dow|ftse|dax|cac|stoxx|nikkei|hang seng|kospi|shares|stocks|equities|d-street|dalal street)\b/i;
const STOP = new Set('the a an of to in on as at by for and or with from its their is are was were be has have this that over after amid ahead into up down pts points per cent percent'.split(' '));
const words = t => t.toLowerCase().replace(/[^a-z0-9%. ]+/g, ' ').split(/\s+/).filter(w => w.length > 1 && !STOP.has(w));
const cap = t => t.charAt(0).toUpperCase() + t.slice(1);
function splitTitle(title) {
  const parts = title.split(/\s*(?:[;|]|:\s|\s[–—-]\s|,\s(?=[A-Z0-9]))\s*/);
  // "Banks, IT, FMCG lead gains" was split into list pieces: glue short pieces back onto the next one.
  const out = []; let carry = '';
  for (const p of parts) { if (p.split(/\s+/).length <= 2 && !ACTION.test(p)) { carry += (carry ? ', ' : '') + p; continue; } out.push(carry ? carry + ', ' + p : p); carry = ''; }
  if (carry) out.push(carry);
  return out;
}
function causeIn(seg) {
  for (const c of CONNECTORS) {
    const m = new RegExp('\\b' + c + '\\s+(.{8,})$', 'i').exec(seg);
    if (m && DRIVER.test(m[1]) && ACTION.test(m[1]) && !/^(its|their|his|her|it|this|that|these|those)\b/i.test(m[1])) return DROP_CONNECT.test(c) ? m[1] : c + ' ' + m[1];
  }
  return null;
}
function clausesOf(title) {
  const out = [];
  for (let seg of splitTitle(title)) {
    seg = seg.replace(/[.!]+$/, '').trim();
    if (seg.length < 8 || /\?$/.test(seg) || BOILER.test(seg) || /\blive\b|price today|press conference|^(here'?s|what'?s|how|why|check|watch|read|explained)\b/i.test(seg)) continue;
    const c = causeIn(seg);
    if (c) { out.push(c); continue; }
    const isWrap = INDEX_WORD.test(seg) && /\b(rises?|falls?|gains?|slips?|ends?|closes?|opens?|trades?|jumps?|surges?|drops?|declines?|rebounds?|extends?|snaps?|erases?)\b/i.test(seg);
    if (!isWrap && DRIVER.test(seg) && ACTION.test(seg)) out.push(seg);
  }
  return out.map(c => c.replace(/\s+/g, ' ').trim()).filter(c => c.length >= 8 && c.length <= 140);
}
function reasonsOf(items, n = 4) {
  const groups = [];
  for (const x of items.slice().sort((a, b) => b.ts - a.ts)) {
    for (const c of clausesOf(x.t)) {
      const w = new Set(words(c)); if (w.size < 2) continue;
      const g = groups.find(g => { let k = 0; for (const v of w) if (g.w.has(v)) k++; return k / Math.min(w.size, g.w.size) >= 0.6; });
      if (g) { if (!g.src.includes(x.s)) g.src.push(x.s); g.n++; }
      else groups.push({ text: c, w, n: 1, src: [x.s], u: x.u, ts: x.ts });
    }
  }
  return groups.sort((a, b) => b.n - a.n || b.ts - a.ts).slice(0, n);
}
const safe = u => /^https?:\/\//.test(u) ? u : '#';
const reasonList = rs => `<ul class="why">${rs.map(r => `<li><a href="${esc(safe(r.u))}" target="_blank" rel="noopener noreferrer">${esc(cap(r.text))}</a>
  <span class="na">${r.src.length > 1 ? `${r.src.length} sources: ${esc(r.src.slice(0, 3).join(', '))}` : esc(r.src[0])}</span></li>`).join('')}</ul>`;
const q2 = (N, syms) => syms.map(s => N.quotes.find(x => x.sym === s)).filter(Boolean);
const moveTxt = q => `${esc(q.name)} <b class="${cls(q.chg)}">${pct(q.chg)}</b>`;

// Big, well-known companies (curated names list in stocks.json) that moved most at the last close.
function namedMovers(S, filter, k = 3) {
  if (!S || !window.MFS) return null;
  const big = new Set(Object.keys(S.names || {}));
  const rows = window.MFS.rows().filter(r => r.ret[0] != null && (big.has(r.tk) || r.grp === 'A') && (!filter || filter(r)));
  const pool = rows.filter(r => big.has(r.tk)).length >= 8 ? rows.filter(r => big.has(r.tk)) : rows;
  const up = pool.filter(r => r.ret[0] > 0).sort((a, b) => b.ret[0] - a.ret[0]).slice(0, k);
  const dn = pool.filter(r => r.ret[0] < 0).sort((a, b) => a.ret[0] - b.ret[0]).slice(0, k);
  const nm = r => { const n = S.names?.[r.tk]?.[0]; return n && n.length > 4 ? n : r.name.replace(/ (Limited|Ltd)\.?$/i, '').replace(/ Corporatio?n? ?L?$/i, ' Corp'); };
  const f = r => `<button class="link" data-stock="${r.code}">${esc(nm(r))}</button> <b class="${cls(r.ret[0])}">${pct(r.ret[0])}</b>`;
  return { up: up.map(f).join(', '), dn: dn.map(f).join(', '), any: up.length + dn.length };
}

function regionCard(r, N, recent, ctx) {
  const q = q2(N, r.quotes);
  if (!q.length) return '';
  const avg = q.reduce((a, x) => a + (x.chg || 0), 0) / q.length;
  const local = r.name === 'India' || r.name === 'Commodities' ? () => true : x => x.r !== 'India' && !/\b(rupee|sensex|nifty|india|indian|mcx|rbi)\b/i.test(x.t);
  const scope = recent.filter(r.scope).filter(local), market = recent.filter(x => r.rx.test(x.t)).filter(local);
  const head = r.name === 'Commodities' ? `Commodities: ${q.map(moveTxt).join(', ')}.` : `${esc(r.name)} markets are <b class="${cls(avg)}">${word(avg)}</b>: ${q.map(moveTxt).join(', ')}.`;
  let extra = '';
  if (r.name === 'India') {
    if (ctx.breadth) extra += `<p>${ctx.breadth}</p>`;
    const secs = N.quotes.filter(x => x.group === 'Sector' && x.chg != null).sort((a, b) => b.chg - a.chg);
    if (secs.length >= 4) extra += `<p><span class="sub2">Sectors:</span> leading ${secs.slice(0, 2).map(x => moveTxt({ ...x, name: x.name.replace('Nifty ', '') })).join(', ')}; lagging ${secs.slice(-2).reverse().map(x => moveTxt({ ...x, name: x.name.replace('Nifty ', '') })).join(', ')}.</p>`;
    const mv = ctx.movers;
    if (mv?.any) extra += `<p><span class="sub2">Big names at the last close:</span> ${mv.up ? `up ${mv.up}` : ''}${mv.up && mv.dn ? '; ' : ''}${mv.dn ? `down ${mv.dn}` : ''}.</p>`;
  }
  const rs = reasonsOf(market.length >= 2 ? market.concat(scope.filter(x => !market.includes(x))) : scope);
  const why = rs.length ? `<p class="sub">Why, according to today's reports:</p>${reasonList(rs)}`
    : (() => { const ts = themesOf(scope); return ts.length ? `<p class="sub">No clear cause in today's headlines yet. Topics in the news:</p>${themeList(ts)}` : '<p class="na">No market headlines for this region in the last day.</p>'; })();
  return `<article class="sumcard"><h3>${esc(r.name)}</h3><p>${head}</p>${extra}${why}</article>`;
}

const SEC_INDEX = { Banking: '^NSEBANK', IT: '^CNXIT', Automobile: '^CNXAUTO', 'Pharma & Healthcare': '^CNXPHARMA', FMCG: '^CNXFMCG', 'Metals & Mining': '^CNXMETAL',
  Realty: '^CNXREALTY', 'Oil & Gas': '^CNXENERGY', 'Financial Services': 'NIFTY_FIN_SERVICE.NS', 'Capital Goods': '^CNXINFRA' };
function sectorBlock(S, N, recent) {
  if (!S) return '';
  const i1 = S.periods.indexOf('1D'), i5 = S.periods.indexOf('1W');
  const big = S.rows.filter(r => r[3] === 'A' || r[3] === 'B');
  const med = a => { a = a.filter(v => v != null).sort((x, y) => x - y); return a.length ? (a.length % 2 ? a[(a.length - 1) / 2] : (a[a.length / 2 - 1] + a[a.length / 2]) / 2) : null; };
  const rows = SECTORS.map(sec => {
    const rs = big.filter(r => r[4] === sec); if (rs.length < 3) return null;
    const iq = N.quotes.find(x => x.sym === SEC_INDEX[sec] && x.chg != null);
    const d = iq ? iq.chg : med(rs.map(r => r[8][i1])), w = med(rs.map(r => r[8][i5]));
    const items = recent.filter(x => (x.sec || []).includes(sec));
    return { sec, n: rs.length, d, w, idx: iq?.name, items, rs: reasonsOf(items, 3), mv: namedMovers(S, r => r.sec === sec, 2) };
  }).filter(Boolean).sort((a, b) => Math.abs(b.d ?? 0) - Math.abs(a.d ?? 0));
  return `<div class="secsum"><h3>Indian sectors: how they moved and why</h3>
    <p class="na">Today's move uses the Nifty sector index where there is one (otherwise the median of BSE group A and B companies at the last close). Reasons come from that sector's headlines today.</p>
    ${rows.map(s => `<details class="secrow" ${Math.abs(s.d ?? 0) >= 1 || s.rs.length ? 'open' : ''}><summary><span class="lab"><b>${esc(s.sec)}</b> is ${word(s.d)} today <span class="na">(${s.idx ? esc(s.idx) : s.n + ' companies'})</span></span>
      <span class="v"><b class="${cls(s.d)}">${pct(s.d)}</b> <span class="na">1W</span> <span class="${cls(s.w)}">${pct(s.w)}</span></span></summary>
      ${s.mv?.any ? `<p>${s.mv.up ? `Up: ${s.mv.up}` : ''}${s.mv.up && s.mv.dn ? ' · ' : ''}${s.mv.dn ? `Down: ${s.mv.dn}` : ''} <span class="na">(last close)</span></p>` : ''}
      ${s.rs.length ? `<p class="sub">Why, according to today's reports:</p>${reasonList(s.rs)}` : `<p class="na">No sector-specific reason in today's headlines. ${esc(SECTOR_NOTES[s.sec] || '')}</p>`}</details>`).join('')}</div>`;
}

async function render(target, scope) {
  const el = $(target); if (!el) return;
  const N = await window.MFN?.load(); if (!N) { el.innerHTML = ''; return; }
  const S = await window.MFS?.load().catch(() => null);
  const recent = N.items.filter(x => Date.now() - x.ts < 30 * 3600e3); // roughly the last trading day
  const ctx = {};
  if (S) {
    const i1 = S.periods.indexOf('1D'), a = S.rows.filter(r => r[3] === 'A' && r[8][i1] != null), up = a.filter(r => r[8][i1] > 0).length;
    if (a.length) ctx.breadth = `<span class="sub2">Breadth:</span> <b>${Math.round(up / a.length * 100)}%</b> of the ${a.length} large, most-traded (group A) stocks rose at the last close (${esc(window.MF.dmy(S.asOf))}).`;
    ctx.movers = namedMovers(S);
  }
  const regions = scope === 'india' ? REGIONS.slice(0, 1) : REGIONS;
  el.innerHTML = `<div class="sumhead"><h2>Why markets moved</h2><p class="meta">Index moves refresh every few minutes (exchange data may be delayed). The reasons are taken from today's headlines by the sources listed on the News tab, grouped where several outlets report the same thing; click any reason to read the story. This summary reports what moved and what the news says; it is not advice.</p></div>
    <div class="sumgrid">${regions.map(r => regionCard(r, N, recent, ctx)).join('')}</div>
    ${sectorBlock(S, N, recent)}`;
}
$('sumNews') && document.addEventListener('click', e => { const b = e.target.closest('.sumwrap [data-stock]'); if (b) window.MFS?.open(b.dataset.stock); });

window.addEventListener('mf:view', e => {
  if (e.detail === 'news') render('sumNews', 'all');
  if (e.detail === 'stocks') render('sumStk', 'india');
  if (e.detail === 'home') render('sumHome', 'all');
});
// The home screen can open before the fund and stock data arrive: fill in the details then.
window.addEventListener('mf:ready', () => { if (!$('vHome').hidden) render('sumHome', 'all'); });
}

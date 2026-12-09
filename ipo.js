// IPOs tab: what is in the pipeline (offer documents filed with SEBI), how recent IPOs have actually done since they
// listed, how each sector is performing with its best stocks, and IPO news. Data: data/ipo.json, data/news.json.
// Grey market premium (GMP) is deliberately not shown: it comes from unofficial, unregulated trading.
{
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const BASE = () => window.MF_BASE || window.MF?.BASE || '';
const pct = v => v == null ? '–' : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1) + '%';
const cls = v => v == null ? '' : v > 0 ? 'up' : v < 0 ? 'dn' : '';
const dmy = s => s ? new Date(s + 'T00:00:00Z').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '–';
const inr = v => v == null ? '–' : '₹' + (v >= 1000 ? Math.round(v).toLocaleString('en-IN') : v.toFixed(2));
const median = a => { a = a.filter(Number.isFinite).sort((x, y) => x - y); if (!a.length) return null; const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
let D = null, N = null, G = null, loading = null;
const gst = { k: 'us', sort: 'new', more: false };
const st = { board: 'main', sec: '', sort: 'new', more: false };
const STAGE = {
  rhp: ['Price band set: open now or opening soon', 'The company has filed its red herring prospectus (RHP). It has the price band and bidding dates; bidding usually runs 3 working days.'],
  prospectus: ['Bidding closed: listing soon', 'The final prospectus is filed after bidding ends. Shares usually list within a few days.'],
  drhp: ['Draft filed with SEBI: not open yet', 'A draft prospectus (DRHP) is the first step. SEBI reviews it; the IPO, if it happens, is usually months away.'],
  other: ['Offer document filed', ''],
};

function load() {
  return loading ||= Promise.all([
    fetch(BASE() + 'data/ipo.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).catch(() => null),
    fetch(BASE() + 'data/news.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).catch(() => null),
    fetch(BASE() + 'data/ipo-global.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).catch(() => null),
  ]).then(([d, n, g]) => { D = d; N = n; G = g; return D; });
}

const stockLink = (code, label) => `<button type="button" class="link" data-stock="${code}">${esc(label)}</button>`;
function sectorLine(sec) {
  const s = D.sectors?.[sec]; if (!s) return '';
  return `<div class="isec"><b>${esc(sec)} sector</b>: typical listed stock ${pct(s.m1y)} in a year, ${pct(s.m3m)} in 3 months.${s.top?.length ? ` Best in the last year: ${s.top.slice(0, 3).map(t => stockLink(t.code, t.tk) + ` <span class="${cls(t.y1)}">${pct(t.y1)}</span>`).join(', ')}.` : ''}</div>`;
}

function render() {
  syncMarkets();
  if (!D) return;
  renderPipe(); renderListed(); renderSectors(); renderNews();
}

function renderPipe() {
  const up = D.upcoming || [];
  const groups = ['rhp', 'prospectus', 'drhp', 'other'].map(k => [k, up.filter(u => u.stage === k)]).filter(([, a]) => a.length);
  $('ipPipe').innerHTML = groups.length ? groups.map(([k, a]) => `<div class="ipg"><h3>${STAGE[k][0]} <span class="meta">(${a.length})</span></h3>${STAGE[k][1] ? `<p class="meta">${STAGE[k][1]}</p>` : ''}
    <div class="ipcards">${a.map(u => `<div class="card ipc"><div class="iph"><b>${esc(u.company)}</b>${u.sector ? `<span class="tag">${esc(u.sector)}</span>` : ''}</div>
      ${u.listedAs ? `<p class="iplisted">Listed on BSE ${esc(dmy(u.listedAs.listed))} as ${stockLink(u.listedAs.code, u.listedAs.tk)}: <b class="${cls(u.listedAs.since)}">${pct(u.listedAs.since)}</b> since its first week.</p>` : ''}
      <small>${u.docs.slice(0, 3).map(d => `<a href="${esc(d.link)}" rel="noopener" target="_blank">${esc(d.doc || 'Offer document')}</a> (${esc(dmy(d.date))})`).join(' · ')}</small>
      ${u.sector ? sectorLine(u.sector) : ''}</div>`).join('')}</div></div>`).join('')
    : '<p class="meta">No offer documents filed in the last 4 months.</p>';
}

function rows() {
  let a = (D.listed || []).filter(l => (st.board === 'all' || (st.board === 'sme') === !!l.sme) && (!st.sec || l.sec === st.sec));
  const by = { new: (x, y) => y.listed.localeCompare(x.listed), best: (x, y) => (y.since ?? -1e9) - (x.since ?? -1e9), worst: (x, y) => (x.since ?? 1e9) - (y.since ?? 1e9) }[st.sort];
  return a.sort(by);
}
function renderListed() {
  const all = (D.listed || []).filter(l => st.board === 'all' || (st.board === 'sme') === !!l.sme);
  const secs = [...new Set(all.map(l => l.sec))].sort();
  $('ipSec').innerHTML = `<option value="">All sectors</option>` + secs.map(s => `<option${s === st.sec ? ' selected' : ''}>${esc(s)}</option>`).join('');
  const a = rows(), show = st.more ? a : a.slice(0, 30);
  const up = a.filter(l => l.since > 0).length, med = median(a.map(l => l.since));
  $('ipSum').innerHTML = a.length ? `<b>${up} of ${a.length}</b> ${st.board === 'sme' ? 'SME' : st.board === 'main' ? 'main-board' : ''} companies listed in the last 12 months${st.sec ? ` in ${esc(st.sec)}` : ''} trade above their first-week price. The typical one is <b class="${cls(med)}">${pct(med)}</b>.` : '';
  $('ipList').innerHTML = a.length ? `<table class="rtab btab"><thead><tr><th>Company</th><th class="n">Listed</th><th class="n">First week</th><th class="n">Now</th><th class="n">Since listing</th><th class="n">1 month</th></tr></thead><tbody>
    ${show.map(l => `<tr><td>${stockLink(l.code, l.name)}<small>${esc(l.tk)} · ${esc(l.sec)}${l.sme ? ' · SME' : ''}</small></td><td class="n">${esc(dmy(l.listed))}</td><td class="n">${inr(l.first)}</td><td class="n">${inr(l.close)}</td><td class="n ${cls(l.since)}"><b>${pct(l.since)}</b></td><td class="n ${cls(l.m1)}">${pct(l.m1)}</td></tr>`).join('')}
  </tbody></table>${a.length > show.length ? `<button type="button" class="ghost bmore" id="ipMore">Show all ${a.length}</button>` : ''}` : '<p class="meta">No listings match.</p>';
  // by sector
  const by = new Map(); for (const l of all) { if (!by.has(l.sec)) by.set(l.sec, []); by.get(l.sec).push(l.since); }
  $('ipBySec').innerHTML = [...by].filter(([, v]) => v.length >= 2).map(([k, v]) => [k, v.length, median(v), v.filter(x => x > 0).length]).sort((x, y) => y[2] - x[2])
    .map(([k, n, m, u]) => `<button type="button" class="ipchip${st.sec === k ? ' on' : ''}" data-sec="${esc(k)}"><b>${esc(k)}</b><span class="${cls(m)}">${pct(m)}</span><small>${u}/${n} up</small></button>`).join('');
}

// ---- IPOs around the world (Japan, Hong Kong, Australia) ----
function renderGlobal() {
  const ms = G?.markets || [];
  if (!ms.length) { $('ipgSum').textContent = 'World IPO data is not available yet.'; return; }
  if (!ms.some(m => m.k === gst.k)) gst.k = ms[0].k;
  const m = ms.find(x => x.k === gst.k), money = v => v == null ? '–' : m.cur + (v >= 1000 ? Math.round(v).toLocaleString('en-IN') : (+v).toLocaleString('en-IN', { maximumFractionDigits: 3 }));
  const big = v => v == null ? '' : v >= 1e9 ? m.cur + (v / 1e9).toFixed(1) + ' bn' : v >= 1e6 ? m.cur + (v / 1e6).toFixed(0) + ' mn' : money(v);
  $('ipgTabs').innerHTML = ms.map(x => `<button data-g="${x.k}" class="${x.k === gst.k ? 'on' : ''}">${esc(x.name)}</button>`).join('');
  const up = m.list.filter(x => x.upcoming), done = m.list.filter(x => !x.upcoming && x.ret != null);
  $('ipgSum').innerHTML = done.length ? `<b>${m.stats.up} of ${m.stats.n}</b> recent ${esc(m.name)} IPOs trade above their IPO price. The typical one is <b class="${cls(m.stats.med)}">${pct(m.stats.med)}</b> from its IPO price.` : `${esc(m.exch)}: upcoming listings below.`;
  $('ipgUp').innerHTML = up.length ? `<h3 class="iph3">Coming up (${up.length})</h3><div class="tw"><table class="rtab btab"><thead><tr><th>Company</th><th class="n">Listing</th><th class="n">Price</th>${m.k === 'au' ? '<th class="n">Raising</th>' : ''}</tr></thead><tbody>
    ${up.map(x => `<tr><td><b>${esc(x.name)}</b><small>${[x.code, x.seg && (m.k === 'jp' ? x.seg + ' market' : x.seg), x.what].filter(Boolean).map(esc).join(' · ')}</small></td><td class="n">${x.date ? esc(dmy(x.date)) : x.filed ? 'Soon<small>filed ' + esc(dmy(x.filed)) + '</small>' : 'Soon'}</td><td class="n">${x.price ? money(x.price) : x.range ? esc(m.cur + x.range) + '<small>range</small>' : '–'}</td>${m.k === 'au' ? `<td class="n">${big(x.raised)}</td>` : ''}</tr>`).join('')}
  </tbody></table></div>` : '';
  const by = { new: (a, b) => b.date.localeCompare(a.date), best: (a, b) => b.ret - a.ret, worst: (a, b) => a.ret - b.ret }[gst.sort];
  const rows = done.slice().sort(by), show = gst.more ? rows : rows.slice(0, 25);
  $('ipgList').innerHTML = rows.length ? `<h3 class="iph3">Listed recently</h3><table class="rtab btab"><thead><tr><th>Company</th><th class="n">Listed</th><th class="n">IPO price</th><th class="n">Now</th><th class="n">Since IPO</th></tr></thead><tbody>
    ${show.map(x => `<tr><td><b>${esc(x.name)}</b><small>${esc(x.code)}${x.seg ? ' · ' + esc(x.seg) : ''}${x.raised ? ' · raised ' + big(x.raised) : ''}</small></td><td class="n">${esc(dmy(x.date))}</td><td class="n">${money(x.price)}</td><td class="n">${money(x.now)}</td><td class="n ${cls(x.ret)}"><b>${pct(x.ret)}</b></td></tr>`).join('')}
  </tbody></table>${rows.length > show.length ? `<button type="button" class="ghost bmore" id="ipgMore">Show all ${rows.length}</button>` : ''}` : '';
  $('ipgNote').innerHTML = `Source: <a href="${esc(m.src)}" rel="noopener" target="_blank">${esc(m.exch)}</a>${m.k === 'us' ? ': IPO price from each company\'s final prospectus, price range from its latest registration filing. Blank-cheque companies (SPACs) are left out' : ', official listing data'}. Prices since listing from Yahoo Finance, in ${esc(m.cur)}. Returns compare today's price with the IPO price and leave out dividends.`;
}

function renderSectors() {
  const s = Object.entries(D.sectors || {}).sort((a, b) => (b[1].m1y ?? -1e9) - (a[1].m1y ?? -1e9));
  $('ipSectors').innerHTML = `<table class="rtab btab"><thead><tr><th>Sector</th><th class="n">1 month</th><th class="n">3 months</th><th class="n">1 year</th><th>Best in the last year</th></tr></thead><tbody>
    ${s.map(([k, v]) => `<tr><td><b>${esc(k)}</b><small>${v.n} stocks</small></td><td class="n ${cls(v.m1m)}">${pct(v.m1m)}</td><td class="n ${cls(v.m3m)}">${pct(v.m3m)}</td><td class="n ${cls(v.m1y)}"><b>${pct(v.m1y)}</b></td><td class="ipbest">${(v.top || []).slice(0, 3).map(t => stockLink(t.code, t.tk) + ` <span class="${cls(t.y1)}">${pct(t.y1)}</span>`).join('<br>')}</td></tr>`).join('')}
  </tbody></table><p class="meta">Middle (median) return of main-board stocks (BSE groups A and B) in each sector. "Best" lists the top large companies (BSE group A) by 1-year return. Sectors are worked out from company names where BSE gives none, so treat them as a guide.</p>`;
}

function renderNews() {
  const re = /\b(ipos?|initial public offering|public issue|listing gains?|listed at|lists? at|debut|price band|anchor investors?|subscribed|subscription status|sme issue|drhp|rhp)\b/i;
  const a = (N?.items || []).filter(x => re.test(x.t) && !/ESOP|ESOS|further securities/i.test(x.t)).slice(0, 12);
  $('ipNews').innerHTML = a.length ? a.map(x => `<li><a href="${esc(x.u)}" rel="noopener" target="_blank">${esc(x.t)}</a> <small>${esc(x.s)}${x.ts ? ' · ' + new Date(x.ts).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : ''}</small></li>`).join('') : '<li class="meta">No IPO headlines right now.</li>';
}

// ---- market bar: India shows the India sections; any other market shows that country's IPOs ----
const MK = { k: 'in' };
const IN_SECS = ['ipSecPipe', 'ipSecRecent', 'ipSecSect', 'ipSecNews'];
function setMarket(k, scroll) {
  const ms = G?.markets || [];
  if (k !== 'in' && !ms.some(m => m.k === k)) k = 'in';
  MK.k = k;
  const india = k === 'in';
  IN_SECS.forEach(id => { const el = $(id); if (el) el.hidden = !india; });
  $('ipSecWorld').hidden = india; $('ipIntroIn').hidden = !india; $('ipIntroW').hidden = india;
  $('ipJump').querySelectorAll('[data-m]').forEach(b => b.classList.toggle('on', b.dataset.m === k));
  if (!india) { gst.k = k; gst.more = false; const m = ms.find(x => x.k === k); $('ipgTitle').textContent = m ? `${m.name}: upcoming and recent IPOs` : 'IPOs'; renderGlobal(); }
  metaLine();
  try { localStorage.setItem('mf_ipo_mk', k); } catch {}
  if (scroll) { const top = $('vIpo').getBoundingClientRect().top + scrollY; if (scrollY > top) scrollTo({ top, behavior: 'smooth' }); }
}
function metaLine() {
  if (MK.k === 'in') { $('ipMeta').textContent = D ? `Offer documents from SEBI; prices from BSE, ${dmy(D.asOf)}. Updated every day.` : 'IPO data is not available yet. It is added by the daily update.'; return; }
  const m = (G?.markets || []).find(x => x.k === MK.k);
  $('ipMeta').textContent = m ? `${m.exch}. Updated ${dmy(G.generatedAt.slice(0, 10))}, every day.` : '';
}
function syncMarkets() { // hide a market button when that market has no data today
  const have = new Set((G?.markets || []).map(m => m.k));
  $('ipJump').querySelectorAll('[data-m]').forEach(b => { b.hidden = b.dataset.m !== 'in' && !have.has(b.dataset.m); });
  let saved = 'in'; try { saved = localStorage.getItem('mf_ipo_mk') || 'in'; } catch {}
  setMarket(MK.k !== 'in' ? MK.k : saved);
}

// ---- events ----
$('vIpo').addEventListener('click', e => {
  const s = e.target.closest('[data-stock]'); if (s) { window.MFS?.open(+s.dataset.stock); return; }
  const c = e.target.closest('.ipchip'); if (c) { st.sec = st.sec === c.dataset.sec ? '' : c.dataset.sec; st.more = false; renderListed(); return; }
  if (e.target.id === 'ipMore') { st.more = true; renderListed(); }
  const g = e.target.closest('[data-g]'); if (g) { gst.k = g.dataset.g; gst.more = false; renderGlobal(); return; }
  if (e.target.id === 'ipgMore') { gst.more = true; renderGlobal(); }
});
$('ipBoard').addEventListener('click', e => { const b = e.target.closest('[data-b]'); if (!b) return; st.board = b.dataset.b; st.sec = ''; st.more = false; $('ipBoard').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); renderListed(); });
$('ipSec').addEventListener('change', e => { st.sec = e.target.value; st.more = false; renderListed(); });
$('ipSort').addEventListener('change', e => { st.sort = e.target.value; renderListed(); });
$('ipJump').addEventListener('click', e => { const b = e.target.closest('[data-m]'); if (b) setMarket(b.dataset.m, true); });
$('ipgSort').addEventListener('change', e => { gst.sort = e.target.value; renderGlobal(); });
window.addEventListener('mf:view', e => { if (e.detail === 'ipo') load().then(render); });
(window.MF_EXTRA = window.MF_EXTRA || {}).ipo = 'vIpo';
}

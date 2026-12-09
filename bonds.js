// Bonds tab: yields on government and corporate bonds, sectors, bonds individuals can buy on BSE,
// and what is open for subscription (RBI auctions, NCD public issues, mutual fund NFOs). Data: data/bonds.json.
{
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const BASE = () => window.MF_BASE || window.MF?.BASE || '';
const pc = (v, d = 2) => v == null ? '–' : v.toFixed(d) + '%';
const dmy = s => s ? new Date(s + 'T00:00:00Z').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '–';
const yrs = v => v == null ? '–' : v < 1 ? Math.max(1, Math.round(v * 12)) + ' mo' : v.toFixed(v < 10 ? 1 : 0) + ' yr';
const cr = lakh => lakh == null ? '–' : lakh >= 100 ? '₹' + Math.round(lakh / 100).toLocaleString('en-IN') + ' Cr' : '₹' + Math.round(lakh) + ' L';
let B = null, H = null, loading = null;
const st = { sec: '', mat: '', q: '', sort: 'tv', more: false };
const MATS = [['', 'Any maturity'], ['0-1', 'Up to 1 year'], ['1-3', '1–3 years'], ['3-5', '3–5 years'], ['5-10', '5–10 years'], ['10-99', 'Over 10 years']];
const RISK = { govt: 'Lowest', bank: 'Low', housing: 'Low to medium', infra: 'Medium', nbfc: 'Medium to high', corp: 'Varies a lot', realty: 'High' };

let NEWS = null;
function load() {
  return loading ||= Promise.all([
    fetch(BASE() + 'data/bonds.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).catch(() => null),
    fetch(BASE() + 'data/bonds-history.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).catch(() => null),
    fetch(BASE() + 'data/news.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).catch(() => null),
  ]).then(([b, h, n]) => { B = b; H = h; NEWS = n; return B; });
}
function renderNews() {
  const re = /\b(bonds?|bond yields?|g-?secs?|gilts?|debentures?|ncds?|t-?bills?|treasury bills?|sdls?|state government securities|state development loans?|corporate debt|debt market|fixed deposits?|small savings|retail direct|yield curve|10-year yield)\b/i;
  const a = (NEWS?.items || []).filter(x => re.test(x.t) && !/\b(bond (with|between)|james bond|bonding)\b/i.test(x.t)).slice(0, 12);
  $('bdNews').innerHTML = a.length ? a.map(x => `<li><a href="${esc(x.u)}" rel="noopener" target="_blank">${esc(x.t)}</a> <small>${esc(x.s)}${x.ts ? ' · ' + new Date(x.ts).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : ''}</small></li>`).join('') : '<li class="meta">No bond headlines right now.</li>';
}

function render() {
  if (!B) { $('bdMeta').textContent = 'Bond data is not available yet. It is added by the daily update.'; return; }
  const g10 = B.bench?.g10, tb = B.rbi?.tbill, sdl = B.rbi?.sdl;
  $('bdMeta').innerHTML = `Bond prices and yields from BSE's daily debt report, ${esc(dmy(B.date))}. Auction results from RBI. Updated every day.`;
  const card = (label, v, small, cls = '') => `<div class="brc ${cls}"><span>${label}</span><b>${v}</b><small>${small}</small></div>`;
  $('bdRates').innerHTML = [
    tb && card('Treasury bill, 1 year', pc(tb.d364), `Government, RBI auction ${esc(dmy(tb.date))}. 3 months: ${pc(tb.d91)}`, 'safe'),
    g10 && card('Govt bond, ~10 years', pc(g10.y), `${esc(g10.name)} on BSE`, 'safe'),
    B.bench?.g30 && card('Govt bond, ~30 years', pc(B.bench.g30.y), `${esc(B.bench.g30.name)} on BSE`, 'safe'),
    sdl && card('State govt bonds', pc(sdl.avg), `Average of RBI auction ${esc(dmy(sdl.date))} (${pc(sdl.min)}–${pc(sdl.max)})`, 'safe'),
    B.bench?.corpMed != null && card('Company bonds (typical)', pc(B.bench.corpMed), `Middle yield of ${B.corp?.length || 0} company bonds traded on BSE`),
  ].filter(Boolean).join('');
  renderHist(); renderSectors(); renderCorp(); renderGsec(); renderRetail(); renderOpen(); renderNews();
}

// ---- yields over time ----
function renderHist() {
  const pts = H?.points || [];
  const svg = $('bdSvg');
  $('bdFig').classList.toggle('empty', pts.length < 2);
  if (pts.length < 2) { svg.innerHTML = ''; $('bdHistNote').textContent = 'The site started recording bond yields on ' + dmy(pts[0]?.d || B.date) + '. A chart of how yields move will appear here after a few days.'; return; }
  const ser = (k, color, dash) => ({ pts: pts.filter(p => p[k] != null).map(p => [Date.parse(p.d), p[k]]), color, width: 2, dash });
  window.MFT.lineChart(svg, $('bdTip2'), [ser('g10', '#1f5fbf'), ser('t364', '#0a8a7a', true), ser('corp', '#c2410c')].filter(s => s.pts.length),
    { fmtY: v => v.toFixed(2) + '%', title: 'Yields over time (% a year)', tipFmt: (t, near) => dmy(new Date(t).toISOString().slice(0, 10)) + ': ' + near.map(p => p[1].toFixed(2) + '%').join(' · ') });
  $('bdHistNote').innerHTML = '<i class="lg" style="background:#1f5fbf"></i>Govt bond ~10 yr &nbsp; <i class="lg" style="background:#0a8a7a"></i>1-year T-bill &nbsp; <i class="lg" style="background:#c2410c"></i>Typical company bond. When yields rise, existing bond prices fall (and the other way round).';
}

// ---- sectors ----
function renderSectors() {
  const g10 = B.bench?.g10?.y, pts = H?.points || [];
  const old = pts.length > 1 ? pts.find(p => Date.parse(p.d) >= Date.parse(B.date) - 7 * 864e5 && p.d !== B.date) || pts[0] : null;
  $('bdSect').innerHTML = `<table class="rtab btab"><thead><tr><th>Sector</th><th class="n">Bonds traded</th><th class="n">Typical yield</th><th class="n">Extra over govt</th><th class="n">Range</th><th>Risk</th></tr></thead><tbody>
    ${(B.sectors || []).map(s => { const ch = old?.s?.[s.k] != null ? s.med - old.s[s.k] : null;
      return `<tr data-sec="${s.k}" class="${st.sec === s.k ? 'on' : ''}"><td><button type="button" class="link"><b>${esc(s.name)}</b></button></td><td class="n">${s.n}</td><td class="n"><b>${pc(s.med)}</b>${ch != null && Math.abs(ch) >= 0.01 ? `<small class="${ch > 0 ? 'dn' : 'up'}">${ch > 0 ? '▲' : '▼'} ${Math.abs(ch).toFixed(2)} in a week</small>` : ''}</td><td class="n">${g10 != null ? (s.med - g10 >= 0 ? '+' : '') + (s.med - g10).toFixed(2) + '%' : '–'}</td><td class="n">${pc(s.lo)} – ${pc(s.hi)}</td><td>${RISK[s.k] || ''}</td></tr>`; }).join('')}
  </tbody></table>
  <p class="meta">"Extra over govt" is how much more a sector's bonds pay than the ~10 year government bond: the reward for taking the company's risk. A much higher yield usually means the market sees a bigger chance of the company not paying back. Tap a sector to see its bonds below.</p>`;
}

// ---- corporate bonds table ----
function corpRows() {
  const q = st.q.toLowerCase().split(/\s+/).filter(Boolean);
  const [lo, hi] = st.mat ? st.mat.split('-').map(Number) : [0, 999];
  const a = (B.corp || []).filter(b => (!st.sec || b.sec === st.sec) && b.yrs >= lo && b.yrs < hi && q.every(w => (b.name + ' ' + b.isin).toLowerCase().includes(w)));
  const by = { tv: (x, y) => (y.tv || 0) - (x.tv || 0), yhi: (x, y) => y.y - x.y, ylo: (x, y) => x.y - y.y, mat: (x, y) => x.yrs - y.yrs }[st.sort];
  return a.sort(by);
}
function renderCorp() {
  $('bdSecSel').innerHTML = `<option value="">All sectors</option>` + (B.sectors || []).map(s => `<option value="${s.k}"${st.sec === s.k ? ' selected' : ''}>${esc(s.name)}</option>`).join('');
  const rows = corpRows(), show = st.more ? rows : rows.slice(0, 40), names = B.sectorNames || {};
  $('bdCorp').innerHTML = rows.length ? `<table class="rtab btab"><thead><tr><th>Issuer</th><th class="n">Yield</th><th class="n">Coupon</th><th class="n">Matures</th><th class="n">Price</th><th class="n">Traded</th></tr></thead><tbody>
    ${show.map(b => `<tr><td><b>${esc(b.name)}</b><small>${esc(names[b.sec] || '')} · ${esc(b.isin)}</small></td><td class="n"><b>${pc(b.y)}</b></td><td class="n">${pc(b.cpn)}</td><td class="n">${yrs(b.yrs)}<small>${esc(dmy(b.mat))}</small></td><td class="n">₹${b.px?.toFixed(2) ?? '–'}<small>per ₹100</small></td><td class="n">${cr(b.tv)}</td></tr>`).join('')}
  </tbody></table>${rows.length > show.length ? `<button type="button" class="ghost bmore" id="bdMore">Show all ${rows.length}</button>` : ''}` : '<p class="meta">No bonds match these filters.</p>';
  $('bdCount').textContent = `${rows.length} bond${rows.length === 1 ? '' : 's'}`;
}

function renderGsec() {
  const a = (B.gsec || []).slice();
  $('bdGsec').innerHTML = a.length ? `<table class="rtab btab"><thead><tr><th>Security</th><th class="n">Yield</th><th class="n">Matures</th><th class="n">Price</th><th class="n">Traded</th></tr></thead><tbody>
    ${a.map(b => `<tr><td><b>${esc(b.name)}</b><small>${/SDL|SGS/i.test(b.name) ? 'State government' : /T ?BILL|DTB/i.test(b.name) ? 'Treasury bill (Govt of India)' : 'Govt of India'}</small></td><td class="n"><b>${pc(b.y)}</b></td><td class="n">${yrs(b.yrs)}</td><td class="n">₹${b.px?.toFixed(2)}</td><td class="n">${cr(b.tv)}</td></tr>`).join('')}
  </tbody></table><p class="meta">Yields worked out by this site from BSE's closing price, coupon and maturity (half-yearly interest). Treat them as approximate.</p>` : '<p class="meta">No government bonds traded on BSE that day.</p>';
}

function renderRetail() {
  const a = (B.retail || []).slice(0, 40);
  $('bdRetail').innerHTML = a.length ? `<table class="rtab btab"><thead><tr><th>Bond / NCD</th><th class="n">Price</th><th class="n">Coupon</th><th class="n">Trades</th></tr></thead><tbody>
    ${a.map(b => `<tr><td><b>${esc(b.name || b.sym)}</b><small>BSE ${esc(b.code)} · ${esc(b.sym)}${b.yr ? ' · matures ' + b.yr : ''}</small></td><td class="n">₹${Math.round(b.close).toLocaleString('en-IN')}<small>face value ₹${Math.round(b.fv || 0).toLocaleString('en-IN')}</small></td><td class="n">${b.cpn ? pc(b.cpn) : b.cpnSym ? pc(b.cpnSym) + '<small>from name</small>' : '–'}</td><td class="n">${b.trades ?? '–'}</td></tr>`).join('')}
  </tbody></table><p class="meta">These trade on BSE like shares, so you can buy them in your demat account through any broker. Search the BSE code in your broker's app. Prices are per bond. Check the credit rating and the issuer before buying.</p>` : '';
}

// ---- open for subscription ----
function renderOpen() {
  const today = new Date().toISOString().slice(0, 10);
  const nfo = (B.nfo || []).filter(n => !n.close || n.close >= today);
  const ncd = B.ncd || [], au = B.rbi?.auctions || [];
  const byCo = new Map(); for (const x of ncd) { if (!byCo.has(x.company)) byCo.set(x.company, []); byCo.get(x.company).push(x); }
  const names = B.sectorNames || {};
  $('bdOpen').innerHTML = `
  <div class="bopen">
    <div class="card"><h3>Government bonds and T-bills</h3>
      <p>Anyone can buy government bonds and treasury bills directly from RBI, with no fees, through <a href="https://rbiretaildirect.org.in/" rel="noopener" target="_blank">RBI Retail Direct</a>. You get the same yield as big investors in the auction.</p>
      <ul class="blist2"><li><b>Treasury bills</b> (3 months, 6 months, 1 year): auctioned every week, usually on Wednesday.${B.rbi?.tbill ? ` Last yields: ${pc(B.rbi.tbill.d91)}, ${pc(B.rbi.tbill.d182)}, ${pc(B.rbi.tbill.d364)} (<a href="${esc(B.rbi.tbill.link)}" rel="noopener" target="_blank">RBI, ${esc(dmy(B.rbi.tbill.date))}</a>).` : ''}</li>
      <li><b>State government bonds</b>: auctioned most Tuesdays.${B.rbi?.sdl ? ` Last average yield ${pc(B.rbi.sdl.avg)} (<a href="${esc(B.rbi.sdl.link)}" rel="noopener" target="_blank">RBI, ${esc(dmy(B.rbi.sdl.date))}</a>).` : ''}</li>
      ${au.map(a => `<li><a href="${esc(a.link)}" rel="noopener" target="_blank">${esc(a.title)}</a> <small>${esc(dmy(a.date))}</small></li>`).join('')}</ul></div>
    <div class="card"><h3>Company bonds and NCDs: public issues</h3>
      ${byCo.size ? `<ul class="blist2">${[...byCo].slice(0, 12).map(([co, docs]) => { const last = docs[0]; const open = /^(Tranche.*)?Prospectus|Tranche/i.test(last.doc) && !/Draft/i.test(last.doc);
        return `<li><b>${esc(co)}</b> <span class="tag">${esc(names[last.sector] || '')}</span>${open ? ' <span class="tag on">Final prospectus filed</span>' : /Draft/i.test(last.doc) ? ' <span class="tag">Draft only, not open yet</span>' : ''}<br><small>${docs.slice(0, 3).map(d => `<a href="${esc(d.link)}" rel="noopener" target="_blank">${esc(d.doc || 'Document')}</a> (${esc(dmy(d.date))})`).join(' · ')}</small></li>`; }).join('')}</ul>
      <p class="meta">From SEBI's list of debt offer documents (last 4 months). A final prospectus usually means the issue opens within days. The opening dates, interest rates and credit rating are in the prospectus. Company NCDs can pay more than bank FDs but are not insured, and some issuers have defaulted.</p>` : '<p class="meta">No recent public issues.</p>'}</div>
    <div class="card"><h3>New mutual fund offers (NFOs) open now</h3>
      ${nfo.length ? `<ul class="blist2">${nfo.map(n => `<li><b>${esc(n.name)}</b><br><small>${esc(n.amc)} · ${esc(n.cat.replace(/^[^-]+-\s*/, ''))} · ${esc(n.type)}<br>Open ${esc(dmy(n.open))} – <b>closes ${esc(dmy(n.close))}</b></small></li>`).join('')}</ul>
      <p class="meta">From AMFI. An NFO is a new fund with no track record yet; its ₹10 starting price does not make it cheaper than an existing fund.</p>` : '<p class="meta">No NFOs open right now.</p>'}</div>
  </div>`;
}

// ---- events ----
$('bdSect').addEventListener('click', e => { const r = e.target.closest('[data-sec]'); if (!r) return; st.sec = st.sec === r.dataset.sec ? '' : r.dataset.sec; st.more = false; renderSectors(); renderCorp(); $('bdCorpH').scrollIntoView({ behavior: 'smooth', block: 'start' }); });
$('bdSecSel').addEventListener('change', e => { st.sec = e.target.value; st.more = false; renderSectors(); renderCorp(); });
$('bdMatSel').innerHTML = MATS.map(([v, l]) => `<option value="${v}">${l}</option>`).join('');
$('bdMatSel').addEventListener('change', e => { st.mat = e.target.value; st.more = false; renderCorp(); });
$('bdSort').addEventListener('change', e => { st.sort = e.target.value; renderCorp(); });
$('bdQ').addEventListener('input', e => { st.q = e.target.value; renderCorp(); });
$('bdCorp').addEventListener('click', e => { if (e.target.id === 'bdMore') { st.more = true; renderCorp(); } });
window.addEventListener('mf:view', e => { if (e.detail === 'bonds') load().then(render); });
// Extra tabs (Bonds, and later IPOs) handle their own #hash: shown after the main router has run.
const EXTRA = window.MF_EXTRA = window.MF_EXTRA || {}; EXTRA.bonds = 'vBond';
if (!window.MF_XROUTE) {
  window.MF_XROUTE = () => {
    const v = (location.hash || '').slice(1).split('?')[0], X = window.MF_EXTRA;
    if (!X[v]) { for (const id of Object.values(X)) if ($(id)) $(id).hidden = true; return; }
    document.querySelectorAll('.view').forEach(el => { el.hidden = el.id !== X[v]; });
    if ($('periods')) $('periods').hidden = true;
    document.querySelectorAll('.tabs a, .bnav a').forEach(a => a.classList.toggle('on', a.dataset.v === v));
    window.dispatchEvent(new CustomEvent('mf:view', { detail: v }));
  };
  window.addEventListener('hashchange', window.MF_XROUTE);
  window.addEventListener('mf:ready', () => setTimeout(window.MF_XROUTE));
  document.addEventListener('DOMContentLoaded', () => setTimeout(window.MF_XROUTE, 0));
}
new ResizeObserver(() => { if (B && !$('vBond').hidden) renderHist(); }).observe($('bdFig'));
window.MFB = { load };
}

// Import holdings from a CAMS / KFintech Consolidated Account Statement (CAS) PDF into "My portfolio".
// The PDF is opened and read entirely in this browser (Mozilla pdf.js, served from this site's own vendor/ folder).
// Neither the file nor its password is sent anywhere.
{
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const inr = v => '₹' + Math.round(v).toLocaleString('en-IN');
const box = $('casBox');
let pdfjs = null, file = null, found = null;

async function lib() {
  if (!pdfjs) { pdfjs = await import('./vendor/pdf.min.mjs'); pdfjs.GlobalWorkerOptions.workerSrc = new URL('vendor/pdf.worker.min.mjs', location.href).href; }
  return pdfjs;
}

// ---- PDF -> lines of text (items on the same row joined left to right) ----
async function readLines(data, password) {
  const L = await lib();
  const task = L.getDocument({ data, password, isEvalSupported: false, disableFontFace: true, useSystemFonts: false,
    cMapUrl: new URL('vendor/cmaps/', location.href).href, cMapPacked: true, standardFontDataUrl: new URL('vendor/standard_fonts/', location.href).href });
  const doc = await task.promise;
  const lines = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const tc = await (await doc.getPage(i)).getTextContent();
    const rows = [];
    for (const it of tc.items) {
      if (!it.str || !it.str.trim()) continue;
      const y = it.transform[5], x = it.transform[4];
      let r = rows.find(r => Math.abs(r.y - y) <= 2.5);
      if (!r) rows.push(r = { y, items: [] });
      r.items.push([x, it.str.trim()]);
    }
    rows.sort((a, b) => b.y - a.y).forEach(r => lines.push(r.items.sort((a, b) => a[0] - b[0]).map(x => x[1]).join(' ').replace(/\s+/g, ' ').trim()));
  }
  await task.destroy();
  return lines;
}

// ---- lines -> schemes with transactions ----
const N = '\\(?-?[\\d,]*\\.\\d+\\)?|\\(?-?[\\d,]+\\)?';
const num = s => { const neg = /^\(.*\)$/.test(s) || s.startsWith('-'); const v = parseFloat(s.replace(/[(),\-\s]/g, '')); return neg ? -v : v; };
const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const iso = s => { const [d, m, y] = s.split('-'); return `${y}-${String(MON[m.toLowerCase()]).padStart(2, '0')}-${d.padStart(2, '0')}`; };
const TX = new RegExp(`^(\\d{2}-[A-Za-z]{3}-\\d{4})\\s+(.+?)\\s+(${N})\\s+(${N})\\s+(${N})\\s+(${N})$`);
const SUMMARY = new RegExp(`(INF[0-9A-Z]{9}).*?\\s(${N})\\s+(${N})\\s+\\d{2}-[A-Za-z]{3}-\\d{4}\\s+(${N})\\s+(${N})$`);
function parse(lines) {
  const out = []; let cur = null;
  for (const l of lines) {
    let m = /ISIN\s*:?\s*(INF[0-9A-Z]{9})/i.exec(l);
    if (m) {
      const name = l.slice(0, m.index).replace(/^[A-Z0-9]{1,10}\s*-\s*/, '').replace(/[\s\-–(]+$/, '').trim();
      cur = { isin: m[1].toUpperCase(), name, tx: [], close: null, cost: null, value: null }; out.push(cur);
      continue;
    }
    if ((m = SUMMARY.exec(l)) && !/ISIN/i.test(l)) { // summary statement row: ... ISIN ... cost units date nav value
      out.push({ isin: m[1], name: l.slice(0, l.indexOf(m[1])).replace(/^\S+\s+/, '').trim(), tx: [], cost: num(m[2]), close: num(m[3]), value: num(m[5]) });
      cur = null; continue;
    }
    if (!cur) continue;
    if ((m = /Closing Unit Balance\s*:?\s*([\d,]+\.\d+)/i.exec(l))) cur.close = num(m[1]);
    if ((m = /Cost Value\s*:?\s*(?:INR|Rs\.?|₹)?\s*([\d,]+\.\d+)/i.exec(l))) cur.cost = num(m[1]);
    if ((m = /Market Value[^:]*:\s*(?:INR|Rs\.?|₹)?\s*([\d,]+\.\d+)/i.exec(l))) cur.value = num(m[1]);
    if ((m = TX.exec(l))) {
      const [, d, desc, a, u] = m, units = num(u);
      if (units && !/stamp duty|\bSTT\b|\bTDS\b/i.test(desc)) cur.tx.push({ date: iso(d), desc, amount: Math.abs(num(a)), units });
    }
  }
  return out.filter(s => s.isin);
}

// Remaining purchases after sales (first in, first out), each as [date, cost]; falls back to one holding at total cost.
function holding(s) {
  const lots = [];
  for (const t of s.tx) {
    if (t.units > 0) { lots.push({ date: t.date, units: t.units, amount: t.amount }); continue; }
    let u = -t.units;
    while (u > 1e-6 && lots.length) { const l = lots[0]; if (l.units <= u + 1e-6) { u -= l.units; lots.shift(); } else { l.amount *= 1 - u / l.units; l.units -= u; u = 0; } }
  }
  const units = lots.reduce((a, l) => a + l.units, 0);
  const close = s.close ?? (s.tx.length ? units : null);
  if (lots.length && close != null && Math.abs(units - close) <= Math.max(0.01, close * 0.001))
    return { units: close, amount: lots.reduce((a, l) => a + l.amount, 0), date: lots[0].date, lots: lots.map(l => [l.date, Math.round(l.amount * 100) / 100]), exact: true };
  if (close > 0) return { units: close, amount: s.cost, date: s.tx.find(t => t.units > 0)?.date || null, lots: null, exact: false };
  return null;
}

// ISIN -> AMFI scheme code (built daily); if missing, match on the name.
let isinMap = null;
async function codes() {
  if (!isinMap) isinMap = await fetch('data/isin.json').then(r => r.ok ? r.json() : {}).catch(() => ({}));
  return isinMap;
}
const words = s => s.toLowerCase().replace(/\b(fund|plan|option|growth|direct|regular|scheme|the|of|and|mutual)\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
function byName(name) {
  const M = window.MF, plan = /direct/i.test(name) ? 'Direct' : 'Regular', opt = /idcw|dividend/i.test(name) ? null : 'Growth', w = words(name);
  return M.funds.find(f => f.plan === plan && (!opt || f.opt === opt) && words(f.name) === w) || null;
}

function ui(state = 'start', extra = '') {
  const howTo = `<details class="cashow"><summary>How to get your statement (free, 5 minutes)</summary><ol>
    <li>Open <a href="https://www.camsonline.com/Investors/Statements/Consolidated-Account-Statement" target="_blank" rel="noopener">CAMS</a> or <a href="https://mfs.kfintech.com/investor/General/ConsolidatedAccountStatement" target="_blank" rel="noopener">KFintech</a> (both list all your funds, across every fund house).</li>
    <li>Choose <b>CAS – CAMS + KFintech</b>, statement type <b>Detailed</b>, period <b>Specific period</b> from your first investment until today, and include zero-balance folios.</li>
    <li>Enter your PAN and email, and set a password for the PDF. It arrives by email in a few minutes.</li>
    <li>Choose the PDF below and type that password.</li></ol>
    <p class="meta">Statements from NSDL/CDSL (demat) are not supported yet.</p></details>`;
  box.innerHTML = `<div class="card casc"><div class="cash"><div><h3>Import from your account statement</h3>
    <p class="meta">Adds every fund you hold, with your actual purchase dates and amounts, from a CAMS/KFintech statement (PDF). The file is read on this device only; nothing is uploaded.</p></div></div>
    ${state === 'start' || state === 'password' ? `<div class="casrow"><label class="ghost filebtn">${file ? 'Choose another PDF' : 'Choose statement PDF'}<input type="file" id="casFile" accept="application/pdf,.pdf" hidden></label>
      ${file ? `<span class="meta">${esc(file.name)}</span>` : ''}</div>
      ${state === 'password' ? `<form class="casrow" id="casPw"><input type="password" id="casPass" placeholder="PDF password" autocomplete="off" aria-label="PDF password"><button class="cgo" type="submit">Open</button></form>` : ''}` : ''}
    ${extra}${state !== 'preview' ? howTo : ''}</div>`;
}
const msg = (t, err) => `<p class="${err ? 'warn' : 'meta'}" aria-live="polite">${t}</p>`;

async function open(password) {
  ui(password == null ? 'start' : 'password', msg('Reading the statement…'));
  let lines;
  try { lines = await readLines(new Uint8Array(await file.arrayBuffer()), password ?? undefined); }
  catch (e) {
    if (e?.name === 'PasswordException') return ui('password', msg(password == null ? 'This statement is password-protected. Type the password you set when requesting it.' : 'That password did not work. Try again.', password != null));
    console.error(e); return ui('start', msg('Could not read this PDF. Make sure it is a CAMS or KFintech consolidated account statement.', true));
  }
  const schemes = parse(lines), map = await codes(), M = window.MF;
  if (!schemes.length) return ui('start', msg('No mutual fund holdings were found in this PDF. Make sure it is a CAMS/KFintech CAS (Detailed).', true));
  found = schemes.map(s => {
    const h = holding(s); const code = map[s.isin] ?? byName(s.name)?.code ?? null; const f = code != null ? M.byCode.get(+code) : null;
    return { s, h, f };
  }).filter(x => x.h && x.h.units > 0.0005);
  preview();
}

function preview() {
  const ok = found.filter(x => x.f), miss = found.filter(x => !x.f);
  const has = (window.MFP?.get() || []).length;
  const rows = found.map(({ s, h, f }) => `<tr><td><b>${esc(f ? window.MF.shortName(f.name) : s.name)}</b><small>${f ? `${esc(f.sub)} · ${f.plan}` : 'Not matched: ' + esc(s.isin)}</small></td>
    <td class="n">${h.units.toFixed(3)}</td><td class="n">${h.amount != null ? inr(h.amount) : '–'}</td><td class="n">${f ? inr(h.units * f.nav) : '–'}</td>
    <td>${f ? (h.exact ? `${h.lots.length} purchase${h.lots.length > 1 ? 's' : ''}` : '<span class="meta">total only</span>') : '<span class="meta">skipped</span>'}</td></tr>`).join('');
  ui('preview', `<p><b>${ok.length} fund${ok.length === 1 ? '' : 's'} found</b>${miss.length ? `, ${miss.length} could not be matched to today's fund list and will be skipped` : ''}. Values use the latest NAV.</p>
    <div class="tablewrap"><table class="wtab"><thead><tr><th>Fund</th><th class="n">Units</th><th class="n">Cost</th><th class="n">Value now</th><th>Dates</th></tr></thead><tbody>${rows}</tbody></table></div>
    ${found.some(x => x.f && !x.h.exact) ? '<p class="meta">“Total only”: the statement did not list every purchase, so the whole cost is counted from the first purchase date shown (or left out of the yearly return if no date is shown). Use a Detailed statement from your first investment for exact results.</p>' : ''}
    <div class="casrow">${ok.length ? `<button class="cgo" id="casAdd">${has ? 'Replace imported funds' : 'Add to my portfolio'}</button>` : ''}<button class="ghost" id="casCancel">Cancel</button></div>
    ${has ? '<p class="meta">Funds you imported from a statement before are replaced; holdings you added by hand and shares stay.</p>' : ''}`);
}

function commit() {
  const keep = (window.MFP.get() || []).filter(p => p.src !== 'cas'), today = new Date().toISOString().slice(0, 10), stamp = Date.now().toString(36);
  const add = found.filter(x => x.f).map(({ h, f }, i) => {
    const amount = h.amount ?? h.units * f.nav;
    return { id: stamp + i, t: 'f', code: f.code, src: 'cas', date: h.date || today, ...(h.date ? {} : { nodate: true }), units: +h.units.toFixed(4), amount: Math.round(amount * 100) / 100, ...(h.lots && h.lots.length > 1 ? { lots: h.lots } : {}) };
  });
  window.MFP.set([...keep, ...add]);
  file = null; found = null;
  ui('start', msg(`Added ${add.length} fund${add.length === 1 ? '' : 's'} to your portfolio below. The statement was not saved anywhere.`));
}

box.addEventListener('change', e => { if (e.target.id === 'casFile' && e.target.files[0]) { file = e.target.files[0]; open(null); } });
box.addEventListener('submit', e => { if (e.target.id === 'casPw') { e.preventDefault(); open($('casPass').value); } });
box.addEventListener('click', e => {
  if (e.target.id === 'casAdd') commit();
  if (e.target.id === 'casCancel') { file = null; found = null; ui(); }
});
window.addEventListener('mf:view', e => { if (e.detail === 'portfolio' && !box.innerHTML) ui(); });
if (location.hash === '#portfolio' && window.MF) ui();
}

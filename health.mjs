// Watchdog for all four projects: FundVaani, Abhyas, Common Ground and Hisaab. Needs no person and no AI.
// It opens each live site, checks that the data is fresh, and writes the result to status.json and, in plain words, to alert.md.
// .github/workflows/health.yml runs it twice a day, restarts a stuck job, and opens an issue (GitHub emails the owner) when something lasts.
// Run: node health.mjs
import { readFile, writeFile } from 'node:fs/promises';
import tls from 'node:tls';

const GH = 'https://github.com/shekhartejwani/', RAW = 'https://raw.githubusercontent.com/shekhartejwani/';
const SIM = process.env.SIMULATE ? JSON.parse(process.env.SIMULATE) : {}; // for testing only: { "url part": "body or null" }
const problems = [], ok = [];
const bad = (id, project, what, todo, o = {}) => problems.push({ id, project, what, todo, ...o });
const good = s => ok.push(s);
async function get(url) {
  for (const [k, v] of Object.entries(SIM)) if (url.includes(k)) return v;
  for (let k = 0; k < 3; k++) { try { const r = await fetch(url + (url.includes('?') ? '&' : '?') + 't=' + Date.now(), { signal: AbortSignal.timeout(45000), headers: { 'Cache-Control': 'no-cache' } }); if (r.ok) return await r.text(); } catch {} await new Promise(z => setTimeout(z, 8000)); }
  return null;
}
const json = async u => { try { return JSON.parse(await get(u)); } catch { return null; } };
const hours = d => d ? (Date.now() - new Date(d).getTime()) / 36e5 : 1e6;
const days = d => hours(d) / 24;
const RERUN = (repo, file) => `Open ${GH}${repo}/actions/workflows/${file}, press "Run workflow", then the green "Run workflow" button. Wait 30 minutes.`;
const LAYOUT = 'If it is still there after 3 days, the source website has probably changed its layout, and the code needs a small change. Until then the site keeps showing the last good data. See "When the code itself needs a change" in the guide.';

// ---------- 1. Are the four sites open, with a valid padlock? ----------
const SITES = [['FundVaani', 'fundvaani.in', /FundVaani/], ['Abhyas', 'abhyas.fundvaani.in', /Abhyas/], ['Common Ground', 'commonground.fundvaani.in', /Common Ground/], ['Hisaab', 'hisaab.fundvaani.in', /Hisaab/]];
const REPO = { FundVaani: 'mf-tracker', Abhyas: 'abhyas', 'Common Ground': 'common-ground', Hisaab: 'hisaab' };
const cert = h => new Promise(r => { const s = tls.connect({ host: h, port: 443, servername: h, rejectUnauthorized: false, timeout: 20000 }, () => { const c = s.getPeerCertificate(); s.destroy(); r(c?.valid_to ? -days(c.valid_to) : null); }); s.on('error', () => r(null)); s.on('timeout', () => { s.destroy(); r(null); }); });
for (const [name, host, re] of SITES) {
  const h = await get(`https://${host}/`);
  if (!h || !re.test(h)) { bad('site.' + host, name, `${host} is not opening.`, `First open it yourself. If it opens, ignore this. If not, check https://www.githubstatus.com. If GitHub is fine, open ${GH}${REPO[name]}/settings/pages and check that "Custom domain" says ${host}. Also check that the domain fundvaani.in has not expired at Domain India.`, { now: true }); continue; }
  const d = await cert(host); if (d != null && d < 7) bad('cert.' + host, name, `The padlock (security certificate) of ${host} runs out in ${Math.max(0, Math.floor(d))} days.`, `GitHub normally renews it by itself. If not: open ${GH}${REPO[name]}/settings/pages, press Remove next to the custom domain, type ${host} again and press Save. Later tick "Enforce HTTPS".`);
  else good(`${name}: site opens`);
}

// ---------- 2. FundVaani ----------
const D = 'https://fundvaani.in/data/', R = { rerun: 'daily.yml' };
const C = await json(D + 'checks.json'), G = await json(D + 'guard.json'), S = await json(D + 'stocks.json'), B = await json(D + 'bonds.json'), F = await json(D + 'funds.json');
if (!C || hours(C.generatedAt) > 40) bad('fv.stale', 'FundVaani', `The data has not been updated ${C ? 'for ' + Math.round(hours(C.generatedAt)) + ' hours' : 'and its check file is missing'}.`, RERUN('mf-tracker', 'daily.yml'), R); else good('FundVaani: updated in the last 40 hours');
if (F) {
  if (days(F.asOf) > 6) bad('fv.nav', 'FundVaani', `Fund prices are from ${F.asOf}.`, LAYOUT, R);
  else if (Date.parse(F.asOf) > Date.now() + 864e5) bad('fv.future', 'FundVaani', `Fund prices carry a future date, ${F.asOf}.`, LAYOUT);
  else good('FundVaani: fund prices are current');
}
if (S) days(S.asOf) > 6 ? bad('fv.stocks', 'FundVaani', `Share prices are from ${S.asOf}.`, LAYOUT, R) : good('FundVaani: share prices are current');
if (B) days(B.date) > 7 ? bad('fv.bonds', 'FundVaani', `Bond prices are from ${B.date}.`, LAYOUT, R) : good('FundVaani: bond prices are current');
for (const c of C?.checks || []) if (c.status === 'fail') bad('fv.check.' + c.id, 'FundVaani', `${c.name}: ${c.checked - c.matched} of ${c.checked} values do not match ${c.source}. For example: ${c.issues[0]}`, LAYOUT, R);
for (const k of G?.kept || []) if (!k.id.startsWith('minor.') && days(k.since) > 3) // one or two missing symbols are not worth a message
  bad('fv.kept.' + k.id, 'FundVaani', `${k.name}: no proper new data since ${k.since} (${k.why}). The site is showing the last good copy.`, LAYOUT);
const N = await json(RAW + 'mf-tracker/live-data/news.json'), ist = (new Date().getUTCHours() + 5.5) % 24;
if (!N || hours(N.generatedAt) > (ist >= 9 && ist < 23 ? 5 : 11)) bad('fv.news', 'FundVaani', `News and the price ticker have not been updated ${N ? 'for ' + Math.round(hours(N.generatedAt)) + ' hours' : 'at all'}.`, RERUN('mf-tracker', 'news.yml'), { rerun: 'news.yml' }); else good('FundVaani: news and ticker are running');

// ---------- 3. Common Ground ----------
const Y = await json(RAW + 'common-ground/main/data/daily.json');
if (!Y || hours(Y.at) > 40) bad('cg.stale', 'Common Ground', `The daily news and facts have not been updated ${Y ? 'for ' + Math.round(hours(Y.at)) + ' hours' : ''}.`, RERUN('common-ground', 'daily.yml')); else good('Common Ground: updated in the last 40 hours');
if (Y) {
  if ((Y.leaders || []).length < 20 || Y.leaders.some(r => /\bQ\d{3,}/.test(r[1]))) bad('cg.leaders', 'Common Ground', 'The world leaders list is incomplete or shows codes instead of names.', LAYOUT);
  if ((Y.items || []).length < 10) bad('cg.news', 'Common Ground', `Only ${(Y.items || []).length} headlines arrived.`, LAYOUT);
}

// ---------- 4. Abhyas ----------
const A = await json(RAW + 'abhyas/main/data/rates.json');
if (!A || days(A.checked) > 6) bad('ab.rates', 'Abhyas', `Trading costs were last confirmed on ${A?.checked || 'an unknown date'}. The app still works with its last good costs.`, RERUN('abhyas', 'daily-check.yml')); else good('Abhyas: trading costs are being checked');

// ---------- 5. The domain name ----------
const X = await json('https://rdap.nixiregistry.in/rdap/domain/fundvaani.in');
const exp = (X?.events || []).find(e => /expiration/i.test(e.eventAction))?.eventDate || '2029-12-09', left = Math.floor(-days(exp));
if (left < 75) bad('domain', 'All four sites', `The domain fundvaani.in expires on ${new Date(exp).toISOString().slice(0, 10)}, in ${left} days. If it is not renewed, all four sites stop opening and someone else can buy the name.`, 'Sign in at https://domainindia.com/client/login, open fundvaani.in and press Renew. Choose several years if you can.', { now: true }); else good(`Domain fundvaani.in is paid until ${new Date(exp).toISOString().slice(0, 10)}`);

// ---------- result ----------
// Most faults mend themselves on the next run, so the owner hears about one only when two checks in a row (about 12 hours) see it.
const was = SIM.__prev ?? await json(RAW + 'mf-tracker/status/status.json'), seen = Object.fromEntries((was?.problems || []).map(p => [p.id, p]));
for (const p of problems) { p.since = seen[p.id]?.since || new Date().toISOString(); p.alert = !!p.now || !!seen[p.id]; }
const tell = problems.filter(p => p.alert), rerun = [...new Set(problems.map(p => p.rerun).filter(Boolean))];
await writeFile('status.json', JSON.stringify({ generatedAt: new Date().toISOString(), ok, problems }, null, 1));
await writeFile('rerun.txt', rerun.join('\n'));
await writeFile('alert.md', !tell.length ? '' : `Hello @shekhartejwani, the automatic check found ${tell.length === 1 ? 'something' : tell.length + ' things'} that did not mend by ${tell.length === 1 ? 'itself' : 'themselves'}.\n\n` +
  tell.map((p, i) => `### ${i + 1}. ${p.project}: ${p.what}\n\n**What to do:** ${p.todo}\n\n_First seen ${p.since.slice(0, 10)}._`).join('\n\n') +
  `\n\n---\nStill fine: ${ok.join('; ') || 'nothing else could be checked'}.\n\nThis message closes by itself when everything is fine again. The full guide, in plain words: ${GH}mf-tracker/blob/main/KEEP-IT-RUNNING.md\n\n<!-- ids: ${tell.map(p => p.id).sort().join(' ')} -->\n`);
console.log(ok.map(s => 'OK    ' + s).join('\n')); for (const p of problems) console.log(`${p.alert ? 'ALERT' : 'WAIT '} ${p.project}: ${p.what}`);

// Builds one self-contained HTML file that opens by double-click in Chrome or Edge (no server needed).
// It carries a snapshot of the data inside it. If SITE_URL is set (your hosted site's address),
// the file also pulls the newest data from that site whenever it is opened online.
//
// Usage: node build-standalone.mjs [dataDir] [outFile]
//   SITE_URL=https://you.github.io/mf-tracker/ node build-standalone.mjs

import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const root = new URL('./', import.meta.url);
const dataDir = process.argv[2] || new URL('data/', root).pathname;
const out = process.argv[3] || new URL('mf-tracker-offline.html', root).pathname;
const site = (process.env.SITE_URL || '').replace(/\/?$/, '/');
// Live news lives on the repository's live-data branch (refreshed every ~15 minutes).
const repo = process.env.GITHUB_REPOSITORY || '';
const liveNews = repo ? `https://raw.githubusercontent.com/${repo}/live-data/news.json` : '';

const read = f => readFile(new URL(f, root), 'utf8');
const safe = s => s.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
const json = async f => existsSync(`${dataDir}/${f}`) ? safe(await readFile(`${dataDir}/${f}`, 'utf8')) : 'null';

let html = await read('index.html');
const svgIcon = await read('icon.svg');
const css = await read('style.css');
html = html.replace('<link rel="stylesheet" href="style.css">', () => `<style>\n${css}\n</style>`);
for (const f of ['extra.css', 'theme.css', 'bonds.css']) {
  const c = await read(f);
  html = html.replace(`<link rel="stylesheet" href="${f}">`, () => `<style>\n${c}\n</style>`);
}
// An offline copy is not installable: drop the app manifest; inline the small icon.
// Its scripts are inline, so the site's content-security rule (which allows only script files) is removed here.
html = html.replace(/<!-- Security:[^>]*-->\n?/, '').replace(/<meta http-equiv="Content-Security-Policy"[^>]*>\n?/, '').replace(/<link rel="manifest"[^>]*>\n?/, '').replace(/<link rel="apple-touch-icon"[^>]*>\n?/, '')
  .replace('href="icon.svg"', () => 'href="data:image/svg+xml,' + encodeURIComponent(svgIcon) + '"')
  // Statement import needs the PDF reader that only the hosted site has; site pages link to the hosted site.
  .replace('<script src="cas.js"></script>\n', '').replace('<script src="count.js"></script>\n', '')
  .replace('<a href="c/">', () => `<a href="${site}c/">`).replace('<a href="about.html">', () => `<a href="${site}about.html">`);
const boot = `<script>
window.MF_EMBEDDED = ${await json('funds.json')};
window.MF_GLOBAL_EMBEDDED = ${await json('global.json')};
window.MF_STOCKS_EMBEDDED = ${await json('stocks.json')};
window.MF_NEWS_EMBEDDED = ${await json('news.json')};
${site !== '/' ? `window.MF_BASE = ${JSON.stringify(site)};
window.MF_LIVE_NEWS_URL = ${JSON.stringify(liveNews)};` : ''}
</script>`;
for (const f of ['app.js', 'tools.js', 'global.js', 'stocks.js', 'news.js', 'bonds.js', 'ipo.js', 'home.js', 'calc.js', 'guide.js', 'voice.js']) {
  const code = safe(await read(f));
  html = html.replace(`<script src="${f}"></script>`, () => (f === 'app.js' ? boot + '\n' : '') + `<script>\n${code}\n</script>`); // function form: no $-pattern surprises
}
await writeFile(out, html);
console.log(`Wrote ${out} (${(html.length / 1e6).toFixed(1)} MB)${site !== '/' ? ' — refreshes from ' + site : ''}`);

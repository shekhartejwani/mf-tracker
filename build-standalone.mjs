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

const read = f => readFile(new URL(f, root), 'utf8');
const safe = s => s.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
const json = async f => existsSync(`${dataDir}/${f}`) ? safe(await readFile(`${dataDir}/${f}`, 'utf8')) : 'null';

let html = await read('index.html');
const css = await read('style.css');
html = html.replace('<link rel="stylesheet" href="style.css">', () => `<style>\n${css}\n</style>`);
const boot = `<script>
window.MF_EMBEDDED = ${await json('funds.json')};
window.MF_GLOBAL_EMBEDDED = ${await json('global.json')};
${site !== '/' ? `window.MF_REMOTE_DATA_URL = ${JSON.stringify(site + 'data/funds.json')};
window.MF_REMOTE_GLOBAL_URL = ${JSON.stringify(site + 'data/global.json')};` : ''}
</script>`;
for (const f of ['app.js', 'tools.js', 'global.js']) {
  const code = safe(await read(f));
  html = html.replace(`<script src="${f}"></script>`, () => (f === 'app.js' ? boot + '\n' : '') + `<script>\n${code}\n</script>`); // function form: no $-pattern surprises
}
await writeFile(out, html);
console.log(`Wrote ${out} (${(html.length / 1e6).toFixed(1)} MB)${site !== '/' ? ' — refreshes from ' + site : ''}`);

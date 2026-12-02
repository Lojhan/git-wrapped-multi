import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const file = name => new URL(`../${name}`, import.meta.url);
const { outputFiles: [bundle] } = await build({
  entryPoints: [fileURLToPath(file('src/main.js'))], bundle: true, format: 'iife',
  target: 'es2022', loader: { '.css': 'text' }, minify: true, legalComments: 'none', write: false,
});
const href = 'javascript:' + encodeURIComponent(`void ${bundle.text.trim()}`);
const template = await readFile(file('scripts/installer.html'), 'utf8');
const paper = await readFile(file('src/paper.css'), 'utf8');
for (const marker of ['BOOKMARKLET_HERE', 'PAPER_STYLES_HERE']) {
  if (template.split(marker).length !== 2) throw Error(`Expected one ${marker} in the installer template.`);
}
const html = template.replace('PAPER_STYLES_HERE', () => paper).replace('BOOKMARKLET_HERE', () => href);
const published = { 'docs/index.html': html, 'bookmarklet.txt': href + '\n' };
if (process.argv.includes('--check')) {
  for (const [name, content] of Object.entries(published)) {
    if (await readFile(file(name), 'utf8') !== content) throw Error(`Stale ${name}; run npm run build.`);
  }
  console.log('Published artifacts match source.');
} else {
  await mkdir(file('docs/'), { recursive: true });
  await Promise.all(Object.entries({ ...published, 'install.html': html }).map(([name, content]) => writeFile(file(name), content)));
  console.log(`Built Pages, offline installer and bookmarklet (${href.length.toLocaleString()}-character bookmark).`);
}

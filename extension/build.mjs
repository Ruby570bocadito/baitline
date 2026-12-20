// Builds the extension into extension/dist: the four scripts (page bridge, content script, popup, background worker)
// bundled with the shared signal library and the census list of tracked lures, plus the popup's two typefaces copied
// from node_modules with their licences. Load the extension/ folder unpacked, or run pack.mjs for the store zip.
import { build } from 'esbuild';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const dist = join(here, 'dist');
mkdirSync(join(dist, 'fonts'), { recursive: true });

const latest = JSON.parse(readFileSync(join(root, 'data', 'public', 'latest.json'), 'utf8'));
writeFileSync(join(dist, 'lures.json'), JSON.stringify(latest.liveLureIds));

for (const name of ['bridge', 'content', 'popup', 'background']) {
  await build({
    entryPoints: [join(here, 'src', `${name}.ts`)],
    bundle: true,
    format: 'iife',
    target: 'chrome111',
    outfile: join(dist, `${name}.js`),
    legalComments: 'none',
    logLevel: 'warning',
  });
}

const FONTS = [
  ['@fontsource-variable/archivo/files/archivo-latin-wght-normal.woff2', 'archivo.woff2'],
  ['@fontsource-variable/archivo/LICENSE', 'LICENSE-archivo.txt'],
  ['@fontsource/space-mono/files/space-mono-latin-400-normal.woff2', 'space-mono.woff2'],
  ['@fontsource/space-mono/LICENSE', 'LICENSE-space-mono.txt'],
];
for (const [from, to] of FONTS) copyFileSync(join(root, 'node_modules', from), join(dist, 'fonts', to));

const { version } = JSON.parse(readFileSync(join(here, 'manifest.json'), 'utf8'));
console.log(`built Baitline ${version} with ${latest.liveLureIds.length} tracked lures (census ${latest.generatedAt})`);

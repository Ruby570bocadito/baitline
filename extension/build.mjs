// Builds the extension into extension/dist: the four scripts (page bridge, content script, popup, background worker)
// bundled with the shared signal library and the census list of live lures, plus the popup's two typefaces copied from
// node_modules with their licences. Load the extension/ folder unpacked, or run pack.mjs for the store zip.
//
// The census list is bundled as hashes, never as video ids: dist/census.json is { generatedAt, hashes }, made by
// censusFrom() (src/census.ts) from data/public/latest.json, whether that file publishes liveLureHashes or the older
// liveLureIds. It also carries the hash of TEST_VIDEO_ID, a made-up id the offline fixture uses for its census video.
import { build } from 'esbuild';
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { censusFrom, TEST_VIDEO_ID } from './src/census.ts';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const dist = join(here, 'dist');
mkdirSync(join(dist, 'fonts'), { recursive: true });

const latest = JSON.parse(readFileSync(join(root, 'data', 'public', 'latest.json'), 'utf8'));
const census = await censusFrom(latest, [TEST_VIDEO_ID]);
writeFileSync(join(dist, 'census.json'), JSON.stringify(census));
rmSync(join(dist, 'lures.json'), { force: true }); // the plain-id list of 0.2.0 builds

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
// Baitline's own licence (MIT) travels with the code in the store zip.
copyFileSync(join(root, 'LICENSE'), join(dist, 'LICENSE.txt'));

const { version } = JSON.parse(readFileSync(join(here, 'manifest.json'), 'utf8'));
const form = ['liveLureHashes', 'liveLureIds'].filter((k) => Array.isArray(latest[k])).join(' + ');
console.log(
  `built Baitline ${version}: census list of ${census.hashes.length - 1} live lures (from ${form}, census ${census.generatedAt || 'undated'}) + 1 test id`,
);

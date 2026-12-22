// Builds the extension into extension/dist: the four scripts (page bridge, content script, popup, background worker)
// bundled with the shared signal library and the census list of live lures, plus the popup's two typefaces copied from
// node_modules with their licences. Load the extension/ folder unpacked, or run pack.mjs for the store zip.
//
// The census list is bundled as hashes, never as video ids: dist/census.json is { generatedAt, downloadsGeneratedAt,
// hashes }, made by censusFrom() (src/census.ts) from data/public/latest.json (the free cheats) and, once that family has
// run, latest-downloads.json (the other fake downloads): the live lures of both, whether a file publishes liveLureHashes
// or the older liveLureIds. It also carries the hashes of a few made-up ids that the offline fixtures use: TEST_VIDEO_ID,
// their census video, and TEST_TAG_IDS, the videos their lists must tag.
//
// The words: the scripts bundle both languages (src/i18n.ts), English from _locales/en/messages.json and Spanish from
// i18n/es.json, without the notes for translators. A file Chrome would refuse (a placeholder used but not defined, a bad
// name: src/messages.ts) stops the build, so a broken translation never ships.
import { build } from 'esbuild';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { censusFrom, TEST_TAG_IDS, TEST_VIDEO_ID } from './src/census.ts';
import { fileProblems } from './src/messages.ts';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const dist = join(here, 'dist');
mkdirSync(join(dist, 'fonts'), { recursive: true });

const published = (file) => {
  const path = join(root, 'data', 'public', file);
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null;
};
const latest = published('latest.json');
const downloads = published('latest-downloads.json');
const TEST_IDS = [TEST_VIDEO_ID, ...TEST_TAG_IDS];
const census = await censusFrom(latest, TEST_IDS, downloads);
writeFileSync(join(dist, 'census.json'), JSON.stringify(census));
rmSync(join(dist, 'lures.json'), { force: true }); // the plain-id list of 0.2.0 builds

/** The two messages files as the scripts bundle them: checked by Chrome's rules, without descriptions and examples. */
const messages = {
  name: 'baitline-messages',
  setup(b) {
    b.onLoad({ filter: /[\\/](?:_locales[\\/]en[\\/]messages|i18n[\\/]es)\.json$/ }, ({ path }) => {
      const file = JSON.parse(readFileSync(path, 'utf8'));
      const problems = fileProblems(file);
      if (problems.length > 0) throw new Error(`${path}: Chrome would refuse these messages: ${problems.join('; ')}`);
      const slim = Object.fromEntries(
        Object.entries(file).map(([key, m]) => [
          key,
          m.placeholders ? { message: m.message, placeholders: Object.fromEntries(Object.entries(m.placeholders).map(([p, v]) => [p, { content: v.content }])) } : { message: m.message },
        ]),
      );
      return { contents: JSON.stringify(slim), loader: 'json' };
    });
  },
};

for (const name of ['bridge', 'content', 'popup', 'background']) {
  await build({
    entryPoints: [join(here, 'src', `${name}.ts`)],
    bundle: true,
    format: 'iife',
    target: 'chrome111',
    outfile: join(dist, `${name}.js`),
    legalComments: 'none',
    logLevel: 'warning',
    plugins: [messages],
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
const listed = (file) => {
  const form = ['liveLureHashes', 'liveLureIds'].filter((k) => Array.isArray(file[k]));
  return `${form.reduce((a, k) => a + file[k].length, 0)} (${form.join(' + ')})`;
};
console.log(
  `built Baitline ${version}: census list of ${census.hashes.length - TEST_IDS.length} live lures` +
    ` (free cheats ${listed(latest)}, census ${census.generatedAt || 'undated'}; other fake downloads ${downloads ? `${listed(downloads)}, census ${census.downloadsGeneratedAt || 'undated'}` : 'not run yet'})` +
    ` + ${TEST_IDS.length} made-up test ids`,
);

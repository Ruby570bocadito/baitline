// Builds the extension and writes the Chrome Web Store package: extension/dist-zip/baitline-extension-<version>.zip.
// Only what Chrome loads goes in (manifest, the English locale, icons, styles, popup page and the built scripts and
// fonts; the Spanish words are inside the scripts), and it first checks that everything the manifest names exists, that
// English is the only locale (so Chrome never picks a language by the browser's), and that the extension asks for
// nothing but its content scripts on www.youtube.com (Chrome asks to allow them on install: "Read and change your data
// on www.youtube.com") and "storage", for the language chosen in the popup (no install warning).
//   node extension/pack.mjs
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { zip } from './zip.mjs';

const here = dirname(fileURLToPath(import.meta.url));
await import('./build.mjs');

const manifest = JSON.parse(readFileSync(join(here, 'manifest.json'), 'utf8'));
const problems = [];

// 1. Every file the manifest names is there.
const named = [
  ...Object.values(manifest.icons ?? {}),
  ...Object.values(manifest.action?.default_icon ?? {}),
  manifest.action?.default_popup,
  manifest.background?.service_worker,
  ...(manifest.content_scripts ?? []).flatMap((c) => [...(c.js ?? []), ...(c.css ?? [])]),
].filter(Boolean);
for (const f of named) if (!existsSync(join(here, f))) problems.push(`manifest names ${f}, which does not exist`);

// 2. Every __MSG_name__ exists in the default locale, the only one, and the description fits the store limit.
const messages = JSON.parse(readFileSync(join(here, '_locales', manifest.default_locale, 'messages.json'), 'utf8'));
for (const [, key] of JSON.stringify(manifest).matchAll(/__MSG_(\w+)__/g)) {
  if (!messages[key]) problems.push(`manifest uses __MSG_${key}__, missing from _locales/${manifest.default_locale}`);
}
const locales = readdirSync(join(here, '_locales'));
if (manifest.default_locale !== 'en' || locales.join() !== 'en') {
  problems.push(`_locales has ${locales.join(', ')}: only English, or Chrome shows the browser's language instead of the one chosen in the popup`);
}
if ((messages.extDescription?.message ?? '').length > 132) problems.push('_locales/en: extDescription is over 132 characters');

// 3. The privacy promise: nothing but the content scripts on www.youtube.com, and "storage" for the language; no host
//    permissions, no remote pages talking to it.
if (JSON.stringify(manifest.permissions) !== '["storage"]') {
  problems.push(`manifest permissions are ${JSON.stringify(manifest.permissions)}; Baitline asks only for "storage" (the language chosen in the popup)`);
}
for (const key of ['optional_permissions', 'host_permissions', 'optional_host_permissions', 'externally_connectable', 'content_security_policy']) {
  if (manifest[key] !== undefined) problems.push(`manifest has "${key}"; Baitline asks for nothing but running on www.youtube.com`);
}

if (problems.length) {
  console.error(problems.map((p) => `  ✗ ${p}`).join('\n'));
  process.exit(1);
}

// What goes in the zip.
function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}
const rel = (p) => relative(here, p).split(sep).join('/');
const files = [
  'manifest.json',
  'content.css',
  'popup.html',
  'popup.css',
  ...walk(join(here, '_locales')).map(rel).filter((f) => f.endsWith('/messages.json')),
  ...walk(join(here, 'icons')).map(rel).filter((f) => f.endsWith('.png')),
  // census.json is already bundled into content.js and popup.js
  ...walk(join(here, 'dist')).map(rel).filter((f) => !['dist/census.json', 'dist/lures.json'].includes(f) && !f.endsWith('.map')),
].sort();

const out = join(here, 'dist-zip', `baitline-extension-${manifest.version}.zip`);
mkdirSync(dirname(out), { recursive: true });
const bytes = zip(files.map((name) => ({ name, data: readFileSync(join(here, name)) })));
writeFileSync(out, bytes);
console.log(files.map((f) => `  ${f}`).join('\n'));
console.log(`wrote ${rel(out)}: ${files.length} files, ${(bytes.length / 1024).toFixed(1)} KB`);

// Draws the image shown when the site is shared (web/public/og.png, 1200x630) with headless Chrome, from the site's own
// font and one of its photographs. It carries no number, so it never goes stale.
//   node dev/og-image.mjs            (set CHROME if Chrome is not in the usual place)
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = join(ROOT, 'web', 'public', 'og.png');
const font = pathToFileURL(join(ROOT, 'node_modules', '@fontsource-variable', 'archivo', 'files', 'archivo-latin-wght-normal.woff2')).href;
const photo = pathToFileURL(join(ROOT, 'web', 'public', 'img', '4-hooked-fishing-bait-lures-viz-jig-1600.jpg')).href;
const CHROME =
  process.env.CHROME ??
  ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((p) => existsSync(p));
if (!CHROME) throw new Error('Chrome not found: set CHROME to its path');

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face { font-family: Archivo; src: url("${font}") format("woff2"); font-weight: 100 900; }
* { margin: 0; box-sizing: border-box; }
body { width: 1200px; height: 630px; display: grid; grid-template-columns: 640px 560px; background: #0b0b0b; color: #f4f4f2; font-family: Archivo, sans-serif; }
.left { padding: 56px 58px 54px; display: flex; flex-direction: column; justify-content: space-between; }
.mark { font-weight: 800; font-size: 34px; letter-spacing: -0.01em; }
.mark span { color: #ff5a1f; }
h1 { font-weight: 800; font-size: 92px; line-height: 0.92; letter-spacing: -0.035em; text-transform: uppercase; }
p { font-size: 24px; line-height: 1.3; color: #c9c9c4; max-width: 30ch; }
.right { background: url("${photo}") 100% 50% / cover no-repeat; }
</style></head><body>
<div class="left"><div class="mark">Bait<span>line</span></div><h1>See the bait before you bite</h1><p>A public census of YouTube free-cheat lures, and a warning before the click.</p></div>
<div class="right"></div>
</body></html>`;

const dir = mkdtempSync(join(tmpdir(), 'baitline-og-'));
try {
  const page = join(dir, 'og.html');
  writeFileSync(page, html);
  execFileSync(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1', '--window-size=1200,630', '--allow-file-access-from-files', `--user-data-dir=${join(dir, 'profile')}`, '--virtual-time-budget=3000', `--screenshot=${OUT}`, pathToFileURL(page).href], { stdio: 'ignore' });
  console.log(`wrote ${OUT}`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}

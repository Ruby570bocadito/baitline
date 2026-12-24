// Writes the site's bitmap pictures into web/public, with headless Chrome and the repository's own preview server
// (dev/serve.mjs):
//   og.png                 1200 × 630, shown when the site is shared, from web/og/og.html. The drawing is flat, so it is
//                          stored with one palette of 256 colours (a third of the size, no difference to the eye).
//   favicon.ico            16 and 32 pixels, and apple-touch-icon.png, 180: copies of favicon.svg (web/og/icons.html) for
//                          the browsers and home screens that do not take an SVG. They ask for these names by themselves.
//   app/icon-*.png         the same hook for a phone's home screen (web/og/app-icons.html): the manifest of /app names them.
//   node web/og/make.mjs [share] [icons] [app]      which to write, all of them by default (set CHROME if Chrome is not in
//                                                   the usual place)
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cut, decode, indexed } from './png.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const PUBLIC = join(ROOT, 'web', 'public');
const [W, H] = [1200, 630];
const CHROME =
  process.env.CHROME ??
  ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((p) => existsSync(p));
if (!CHROME) throw new Error('Chrome not found: set CHROME to its path');

/** An .ico file that holds PNGs. */
function ico(images) {
  const head = Buffer.alloc(6 + 16 * images.length);
  head.writeUInt16LE(1, 2); head.writeUInt16LE(images.length, 4);
  let at = head.length;
  images.forEach(({ size, png }, i) => {
    const e = 6 + i * 16;
    head.set([size, size, 0, 0, 1, 0, 32, 0], e); head.writeUInt32LE(png.length, e + 8); head.writeUInt32LE(at, e + 12);
    at += png.length;
  });
  return Buffer.concat([head, ...images.map((i) => i.png)]);
}

const server = spawn(process.execPath, [join(ROOT, 'dev', 'serve.mjs'), '0'], { stdio: ['ignore', 'pipe', 'inherit'] });
const dir = mkdtempSync(join(tmpdir(), 'baitline-og-'));
try {
  const port = await new Promise((ok, fail) => {
    let said = '';
    server.stdout.on('data', (d) => { said += d; const m = /http:\/\/127\.0\.0\.1:(\d+)/.exec(said); if (m) ok(m[1]); });
    server.on('exit', () => fail(new Error('dev/serve.mjs did not start')));
  });
  const shoot = (page, w, h) => {
    const shot = join(dir, 'shot.png');
    execFileSync(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1', '--default-background-color=00000000', `--window-size=${w},${h}`, `--user-data-dir=${join(dir, 'profile')}`, '--virtual-time-budget=4000', `--screenshot=${shot}`, `http://127.0.0.1:${port}/web/og/${page}`], { stdio: 'ignore' });
    return decode(readFileSync(shot));
  };
  const save = (name, bytes) => {
    writeFileSync(join(PUBLIC, name), bytes);
    console.log(`wrote web/public/${name}: ${(bytes.length / 1024).toFixed(1)} KB`);
  };
  const wanted = process.argv.slice(2);
  const make = (name) => !wanted.length || wanted.includes(name);
  if (make('share')) {
    const share = shoot('og.html', W, H);
    if (share.w !== W || share.h !== H) throw new Error(`Chrome drew ${share.w} × ${share.h}, not ${W} × ${H}`);
    save('og.png', indexed(share));
  }
  if (make('icons')) {
    const icons = shoot('icons.html', 600, 300);
    save('apple-touch-icon.png', cut(icons, 0, 0, 180));
    save('favicon.ico', ico([{ size: 32, png: cut(icons, 200, 0, 32) }, { size: 16, png: cut(icons, 240, 0, 16) }]));
  }
  if (make('app')) {
    mkdirSync(join(PUBLIC, 'app'), { recursive: true });
    const icons = shoot('app-icons.html', 1040, 1240);
    for (const [name, x, y, size] of [['icon-512', 0, 0, 512], ['icon-mask-512', 528, 0, 512], ['icon-mono-512', 0, 528, 512], ['icon-192', 528, 528, 192]]) save(`app/${name}.png`, cut(icons, x, y, size));
  }
} finally {
  server.kill();
  rmSync(dir, { recursive: true, force: true });
}

// Writes the site's bitmap pictures into web/public, with headless Chrome and the repository's own preview server
// (dev/serve.mjs):
//   og.png                 1200 × 630, shown when the site is shared, from web/og/og.html. The drawing is flat, so it is
//                          stored with one palette of 256 colours (a third of the size, no difference to the eye).
//   favicon.ico            16 and 32 pixels, and apple-touch-icon.png, 180: copies of favicon.svg (web/og/icons.html) for
//                          the browsers and home screens that do not take an SVG. They ask for these names by themselves.
//   node web/og/make.mjs            (set CHROME if Chrome is not in the usual place)
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync, inflateSync } from 'node:zlib';
import gifenc from 'gifenc';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const PUBLIC = join(ROOT, 'web', 'public');
const [W, H] = [1200, 630];
const CHROME =
  process.env.CHROME ??
  ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((p) => existsSync(p));
if (!CHROME) throw new Error('Chrome not found: set CHROME to its path');

/** The pixels of a PNG as Chrome writes it: 8 bits, colour type 2 or 6, no interlace. */
function decode(png) {
  let at = 8, w = 0, h = 0, channels = 0;
  const data = [];
  while (at < png.length) {
    const size = png.readUInt32BE(at), type = png.toString('ascii', at + 4, at + 8), body = png.subarray(at + 8, at + 8 + size);
    if (type === 'IHDR') { w = body.readUInt32BE(0); h = body.readUInt32BE(4); channels = { 2: 3, 6: 4 }[body[9]]; }
    if (type === 'IDAT') data.push(body);
    at += size + 12;
  }
  const raw = inflateSync(Buffer.concat(data)), row = w * channels, out = new Uint8Array(w * h * 4);
  let prev = new Uint8Array(row);
  for (let y = 0; y < h; y++) {
    const filter = raw[y * (row + 1)], line = Uint8Array.from(raw.subarray(y * (row + 1) + 1, (y + 1) * (row + 1)));
    for (let i = 0; i < row; i++) {
      const a = i >= channels ? line[i - channels] : 0, b = prev[i], c = i >= channels ? prev[i - channels] : 0;
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      line[i] += [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][filter];
    }
    for (let x = 0; x < w; x++) for (let k = 0; k < 4; k++) out[(y * w + x) * 4 + k] = k < channels ? line[x * channels + k] : 255;
    prev = line;
  }
  return { w, h, rgba: out };
}

/** A PNG file: its colour type, its rows of bytes and, for type 3, its palette. */
function encode(w, h, type, bytes, perPixel, palette) {
  const rows = Buffer.alloc((w * perPixel + 1) * h);
  for (let y = 0; y < h; y++) rows.set(bytes.subarray(y * w * perPixel, (y + 1) * w * perPixel), y * (w * perPixel + 1) + 1);
  const chunk = (name, body) => {
    const head = Buffer.from(name, 'ascii'), out = Buffer.alloc(body.length + 12);
    out.writeUInt32BE(body.length, 0); head.copy(out, 4); body.copy(out, 8); out.writeUInt32BE(crc32(Buffer.concat([head, body])), body.length + 8);
    return out;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr.set([8, type, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', ihdr), ...(palette ? [chunk('PLTE', Buffer.from(palette.flat()))] : []), chunk('IDAT', deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
/** One byte per pixel and one palette. */
function indexed({ w, h, rgba }) {
  const palette = gifenc.quantize(rgba, 256, { format: 'rgb565' });
  return encode(w, h, 3, gifenc.applyPalette(rgba, palette, 'rgb565'), 1, palette);
}
/** A square cut out of a picture, as a PNG with its transparency. */
function cut({ w, rgba }, x, y, size) {
  const out = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) out.set(rgba.subarray(((y + j) * w + x) * 4, ((y + j) * w + x + size) * 4), j * size * 4);
  return encode(size, size, 6, out, 4);
}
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
  const share = shoot('og.html', W, H);
  if (share.w !== W || share.h !== H) throw new Error(`Chrome drew ${share.w} × ${share.h}, not ${W} × ${H}`);
  save('og.png', indexed(share));
  const icons = shoot('icons.html', 600, 300);
  save('apple-touch-icon.png', cut(icons, 0, 0, 180));
  save('favicon.ico', ico([{ size: 32, png: cut(icons, 200, 0, 32) }, { size: 16, png: cut(icons, 240, 0, 16) }]));
} finally {
  server.kill();
  rmSync(dir, { recursive: true, force: true });
}

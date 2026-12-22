// Draws the pictures of the README (also used on Devpost and in the video):
//   docs/img/demo.gif       the clip at the top: the warning appears, the student clicks the download link, Baitline
//                           stops it, "Take me back";
//   docs/img/template.png   the template finding (dev/template-svg.mjs: every number read from data/public/claims.json
//                           with its scope) for places that take no SVG, such as Devpost's gallery; the README shows
//                           docs/img/template.svg, which dev/readme-census.mjs rewrites after every census.
//
// The clip is the real extension on the offline test page, never on YouTube. As in dev/e2e-extension.mjs, Chrome loads
// extension/ unpacked through the DevTools protocol and every request of the page is answered from this repository:
// https://www.youtube.com/watch is dev/watch.html, a page that only imitates YouTube, whose links are made up and never
// followed; any other request is blocked. The script hides the test page's own controls and adds a label on every
// frame ("Test page that imitates YouTube · links are fake"), a caption per step and a drawn pointer (screenshots carry
// no cursor). It takes one screenshot per step and stitches them into a GIF with gifenc: one palette for the whole clip,
// and in every frame after the first the unchanged pixels are left transparent, which keeps the file small.
//   npm run build:extension && node dev/readme-gif.mjs
//   node dev/readme-gif.mjs --only=gif            or --only=template
//   node dev/readme-gif.mjs --frames=<folder>     also keep every frame of the clip as a PNG, to look at them
// Set CHROME if Chrome is not in the usual place.
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { inflateSync } from 'node:zlib';
import gifenc from 'gifenc';
import { templateSvg } from './template-svg.mjs';

const { GIFEncoder, quantize, applyPalette } = gifenc;
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const EXT = join(ROOT, 'extension');
const IMG = join(ROOT, 'docs', 'img');
const OUT = join(IMG, 'demo.gif');
const args = process.argv.slice(2);
const FRAMES = args.find((a) => a.startsWith('--frames='))?.slice(9);
const ONLY = args.find((a) => a.startsWith('--only='))?.slice(7);
const WIDTH = 800;
const HEIGHT = 792;
const CHROME =
  process.env.CHROME ??
  [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ].find((p) => existsSync(p));

if (ONLY !== 'template' && !existsSync(join(EXT, 'dist', 'content.js'))) {
  console.error('Build the extension first: npm run build:extension');
  process.exit(1);
}
if (!CHROME) {
  console.error('Chrome not found; set CHROME to its path.');
  process.exit(1);
}
const VERSION = JSON.parse(readFileSync(join(EXT, 'manifest.json'), 'utf8')).version;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2' };

// --- a minimal DevTools protocol client over --remote-debugging-pipe (as in dev/e2e-extension.mjs) -----------------
function launch() {
  const profile = mkdtempSync(join(tmpdir(), 'baitline-gif-profile-'));
  const proc = spawn(
    CHROME,
    [
      '--headless=new',
      '--remote-debugging-pipe',
      '--enable-unsafe-extension-debugging',
      `--user-data-dir=${profile}`,
      '--lang=en',
      '--accept-lang=en',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-networking',
      '--disable-component-update',
      '--disable-sync',
      '--hide-scrollbars',
      `--window-size=${WIDTH},${HEIGHT}`,
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] },
  );
  let id = 0;
  let buffer = '';
  const pending = new Map();
  const listeners = new Set();
  proc.stdio[4].on('data', (chunk) => {
    buffer += chunk.toString('utf8');
    for (let end = buffer.indexOf('\0'); end >= 0; end = buffer.indexOf('\0')) {
      const msg = JSON.parse(buffer.slice(0, end));
      buffer = buffer.slice(end + 1);
      if (msg.id && pending.has(msg.id)) {
        const { resolve, reject, method } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) reject(new Error(`${method}: ${msg.error.message}`));
        else resolve(msg.result);
      } else if (msg.method) for (const fn of listeners) fn(msg);
    }
  });
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const n = ++id;
      pending.set(n, { resolve, reject, method });
      proc.stdio[3].write(JSON.stringify({ id: n, method, params, ...(sessionId ? { sessionId } : {}) }) + '\0');
    });
  const close = async () => {
    await Promise.race([send('Browser.close').catch(() => {}), sleep(2000)]);
    proc.kill();
    await sleep(300);
    try {
      rmSync(profile, { recursive: true, force: true });
    } catch {
      /* Chrome may still hold a file for a moment */
    }
  };
  return { send, on: (fn) => listeners.add(fn), close };
}

async function attach(cdp, targetId) {
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const s = (method, params) => cdp.send(method, params, sessionId);
  const evaluate = async (expression) => {
    const r = await s('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(`evaluate failed: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
    return r.result.value;
  };
  return { sessionId, s, evaluate };
}

async function waitFor(page, expression, what, timeout = 8000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await page.evaluate(expression).catch(() => false)) return;
    await sleep(100);
  }
  throw new Error(`timed out waiting for ${what}`);
}

// Answers the page's requests from the repository; blocks everything else (the same rule as dev/e2e-extension.mjs).
async function serve(page, { requestId, request }) {
  const url = new URL(request.url);
  if (url.origin !== 'https://www.youtube.com') return page.s('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }).catch(() => {});
  let file = null;
  if (url.pathname === '/watch') file = join(ROOT, 'dev', 'watch.html');
  else if (url.pathname === '/favicon.ico') file = join(EXT, 'icons', 'icon32.png');
  else if (/^\/(extension|dev)\//.test(url.pathname)) {
    const p = normalize(join(ROOT, decodeURIComponent(url.pathname)));
    if (p.startsWith(join(ROOT, 'extension') + sep) || p.startsWith(join(ROOT, 'dev') + sep)) file = p;
  }
  if (!file || !existsSync(file)) return page.s('Fetch.fulfillRequest', { requestId, responseCode: 404, body: '' }).catch(() => {});
  const headers = [{ name: 'content-type', value: TYPES[extname(file)] ?? 'application/octet-stream' }];
  await page.s('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: headers, body: readFileSync(file).toString('base64') }).catch(() => {});
}

// --- what the script adds on top of the test page: label, caption, pointer -----------------------------------------
const STAGE = `(() => {
  const css = document.createElement('style');
  css.textContent = \`
    .fx-bar, .fx-side { display: none !important; }
    .fx-layout { padding-top: 0 !important; }
    body { padding-bottom: ${HEIGHT}px; }
    #gif-label, #gif-caption, #gif-pointer, #gif-ring { position: fixed; z-index: 2147483647; pointer-events: none; }
    @font-face { font-family: 'Google Sans Flex'; src: url('/extension/fonts/google-sans-flex.woff2') format('woff2'); font-weight: 400 800; }
    #gif-label { top: 0; left: 0; right: 0; height: 32px; display: flex; align-items: center; justify-content: space-between;
      padding: 0 16px; background: #06141B; color: #B4CBD2; font: 560 14px/1 'Google Sans Flex', Arial, sans-serif; }
    #gif-label span { color: #F2F6F7; font-weight: 760; }
    #gif-caption { left: 0; right: 0; bottom: 0; min-height: 48px; display: flex; align-items: center; gap: 12px; padding: 0 16px;
      background: #06141B; color: #F2F6F7; font: 640 17.5px/1.3 'Google Sans Flex', Arial, sans-serif; letter-spacing: -0.005em; }
    #gif-caption b { flex: none; display: grid; place-items: center; width: 28px; height: 28px; border-radius: 50%; background: #1B5A6B; color: #F2F6F7;
      font: 760 15px/1 'Google Sans Flex', Arial, sans-serif; }
    #gif-pointer { width: 22px; height: 30px; left: 0; top: 0; }
    #gif-ring { width: 36px; height: 36px; margin: -18px 0 0 -18px; border: 3px solid #1B5A6B; border-radius: 50%; display: none; }
  \`;
  document.head.append(css);
  const label = document.createElement('div');
  label.id = 'gif-label';
  label.innerHTML = '<div><span>Test page</span> that imitates YouTube · links are fake</div><div>Baitline ${VERSION} · the real extension</div>';
  const caption = document.createElement('div');
  caption.id = 'gif-caption';
  caption.innerHTML = '<b></b><div></div>';
  const ring = document.createElement('div');
  ring.id = 'gif-ring';
  const pointer = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  pointer.id = 'gif-pointer';
  pointer.setAttribute('viewBox', '0 0 22 30');
  pointer.innerHTML = '<path d="M2 2 L2 24 L8 18.5 L12 27.5 L16 25.8 L12.2 17 L20 17 Z" fill="#fff" stroke="#0b0b0b" stroke-width="1.6" stroke-linejoin="round"/>';
  document.body.append(label, caption, ring, pointer);
  window.__gif = {
    caption(n, text) { caption.querySelector('b').textContent = n; caption.querySelector('div').textContent = text; },
    pointer(x, y) { pointer.style.transform = 'translate(' + (x - 2) + 'px,' + (y - 2) + 'px)'; },
    ring(x, y) { ring.style.display = x == null ? 'none' : 'block'; if (x != null) { ring.style.left = x + 'px'; ring.style.top = y + 'px'; } },
  };
})()`;

/** Where a click lands: by default 40 px into the element's first line box (as dev/e2e-extension.mjs clicks), or at a
 *  share of its width, so that the drawn pointer does not hide a button's words. */
const pointOf = (selector, across) => `(() => {
  const r = document.querySelector(${JSON.stringify(selector)}).getClientRects()[0];
  const x = ${across ?? 'null'} === null ? r.left + Math.min(r.width / 2, 40) : r.left + r.width * ${across ?? 0};
  return { x: Math.round(x), y: Math.round(r.top + r.height / 2) };
})()`;

async function main() {
  const frames = [];
  const cdp = launch();
  try {
    await cdp.send('Extensions.loadUnpacked', { path: EXT });
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const page = await attach(cdp, targetId);
    cdp.on((m) => {
      if (m.sessionId === page.sessionId && m.method === 'Fetch.requestPaused') serve(page, m.params);
    });
    await page.s('Page.enable');
    await page.s('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
    await page.s('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false });
    await page.s('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });

    // player=off: the test page gives no player data, so the extension reads the title and description from the page
    // after 3 seconds. That leaves time for a picture of the video before the warning appears.
    await page.s('Page.navigate', { url: 'https://www.youtube.com/watch?v=fixture-lure&player=off' });
    await waitFor(page, `!!document.querySelector('#snippet a[href*="mediafire"]') && !!document.querySelector('ytd-watch-flexy[video-id="fixture-lure"]')`, 'the test video');
    await page.evaluate(STAGE);
    const ui = (js) => page.evaluate(`window.__gif.${js}`);
    // The view never moves: the title near the top, the description and the choice above the caption. Focus changes
    // could scroll the page, so the view is put back before every picture.
    const settle = () => page.evaluate(`window.scrollTo(0, Math.max(0, document.querySelector('#title').getBoundingClientRect().top + scrollY - 44))`);
    const capture = async (delay) => {
      await settle();
      await sleep(120);
      const { data } = await page.s('Page.captureScreenshot', { format: 'png' });
      frames.push({ png: Buffer.from(data, 'base64'), delay });
    };
    const clickAt = async ({ x, y }) => {
      await page.s('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      await page.s('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
      await page.s('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
    };
    const opened = () => page.evaluate(`[...document.querySelectorAll('#fx-log li')].some((li) => li.textContent.includes('link opened'))`);
    const step = async (n, text, x, y) => {
      await ui(`caption(${JSON.stringify(n)}, ${JSON.stringify(text)})`);
      await ui(`pointer(${x}, ${y})`);
    };
    // A student reads the page for a moment, so the comments (which the test page loads late) are there too.
    await waitFor(page, `document.querySelectorAll('ytd-comment-thread-renderer:not([hidden])').length > 0`, 'the comments');
    await settle();
    await sleep(200);
    const rest = { x: 706, y: 250 }; // blank space right of the warning's first paragraph: the pointer hides nothing

    // 1. The video, before Baitline has read it.
    if (await page.evaluate(`!!document.getElementById('baitline-banner')`)) throw new Error('the warning came before the first picture');
    await step('1', 'A “free cheat” video: a download link, a ZIP password, “undetected”', rest.x, rest.y);
    await capture(1100);

    // 2. The warning, with the video's own lines and why each gives it away.
    await waitFor(page, `document.querySelectorAll('#baitline-banner .baitline-quote').length === 3`, 'the warning with its quotes', 9000);
    await step('2', 'Baitline warns before the click, quoting the lines that give the lure away', rest.x, rest.y);
    await capture(2100);

    // 3. The student goes for the download link anyway.
    await settle();
    const link = await page.evaluate(pointOf('#snippet a[href*="mediafire"]'));
    for (const t of [0.4, 0.8]) {
      await step('3', 'The student clicks the download link anyway…', Math.round(rest.x + (link.x - rest.x) * t), Math.round(rest.y + (link.y - rest.y) * t));
      await capture(120);
    }
    await step('3', 'The student clicks the download link anyway…', link.x, link.y);
    await ui(`ring(${link.x}, ${link.y})`);
    await capture(220);
    await clickAt(link);

    // 4. The click is held: where the link really goes, a big "Take me back", a small "Open anyway".
    await waitFor(page, `!!document.querySelector('.baitline-choice .baitline-choice-back')`, 'the choice by the link');
    if (await opened()) throw new Error('the link went through instead of being held');
    await ui(`ring()`);
    await settle();
    const box = await page.evaluate(`(() => { const r = document.querySelector('.baitline-choice').getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; })()`);
    const captionTop = await page.evaluate(`document.getElementById('gif-caption').getBoundingClientRect().top`);
    if (box.bottom > captionTop - 4) throw new Error(`the choice (bottom ${box.bottom}) would hide under the caption (${captionTop}): make HEIGHT larger`);
    await step('4', 'Baitline stopped this link: nothing opens until they choose', link.x, link.y);
    await capture(2300);

    // 5. "Take me back" only closes the choice; the link never opened.
    const back = await page.evaluate(pointOf('.baitline-choice-back', 0.9));
    await step('5', '“Take me back”', Math.round((link.x + back.x) / 2), Math.round((link.y + back.y) / 2));
    await capture(120);
    await ui(`pointer(${back.x}, ${back.y})`);
    await ui(`ring(${back.x}, ${back.y})`);
    await capture(260);
    await clickAt(back);
    await waitFor(page, `!document.querySelector('.baitline-choice')`, 'the choice to close');
    if (await opened()) throw new Error('the link opened');
    await ui(`ring()`);
    await step('5', 'Back on the video. The link never opened.', back.x + 70, back.y - 8);
    await capture(1500);
  } finally {
    await cdp.close();
  }
  return frames;
}

// --- PNG in, GIF out ------------------------------------------------------------------------------------------------
/** Decodes Chrome's screenshots: 8-bit RGB or RGBA, not interlaced. Returns { width, height, rgba }. */
function decodePng(buf) {
  let width = 0;
  let height = 0;
  let channels = 0;
  const idat = [];
  for (let pos = 8; pos < buf.length; ) {
    const length = buf.readUInt32BE(pos);
    const type = buf.toString('latin1', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + length);
    if (type === 'IHDR') {
      [width, height] = [data.readUInt32BE(0), data.readUInt32BE(4)];
      const [depth, colour, , , interlace] = data.subarray(8);
      if (depth !== 8 || interlace !== 0 || (colour !== 2 && colour !== 6)) throw new Error(`unexpected PNG (depth ${depth}, colour ${colour}, interlace ${interlace})`);
      channels = colour === 6 ? 4 : 3;
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    pos += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const rgba = new Uint8Array(width * height * 4);
  let prev = new Uint8Array(stride);
  let line = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? line[x - channels] : 0;
      const b = prev[x];
      const c = x >= channels ? prev[x - channels] : 0;
      let v = src[x];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      line[x] = v & 255;
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      rgba[o] = line[x * channels];
      rgba[o + 1] = line[x * channels + 1];
      rgba[o + 2] = line[x * channels + 2];
      rgba[o + 3] = 255;
    }
    [prev, line] = [line, prev];
  }
  return { width, height, rgba };
}

function encodeGif(frames) {
  const images = frames.map((f) => decodePng(f.png));
  const { width, height } = images[0];
  // One palette for the whole clip (255 colours), plus one entry that stands for "unchanged since the last frame".
  const all = new Uint8Array(images.length * width * height * 4);
  images.forEach((img, i) => all.set(img.rgba, i * width * height * 4));
  const palette = quantize(all, 255);
  const clear = palette.length;
  const withClear = [...palette, [255, 0, 255]];
  const gif = GIFEncoder();
  let last = null;
  images.forEach((img, i) => {
    const index = applyPalette(img.rgba, palette);
    if (last) {
      const shown = index.slice();
      for (let p = 0; p < index.length; p++) if (index[p] === last[p]) index[p] = clear;
      gif.writeFrame(index, width, height, { delay: frames[i].delay, transparent: true, transparentIndex: clear, dispose: 1 });
      last = shown;
    } else {
      gif.writeFrame(index, width, height, { palette: withClear, delay: frames[i].delay, repeat: 0 });
      last = index;
    }
  });
  gif.finish();
  return { bytes: gif.bytes(), width, height };
}

/** docs/img/template.png: the SVG with the site's fonts (Archivo, Space Mono), rendered by headless Chrome. */
function renderPng(svg, out, width, height) {
  const files = join(ROOT, 'node_modules');
  const font = (p) => pathToFileURL(join(files, p)).href;
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face { font-family: Archivo; src: url("${font('@fontsource-variable/archivo/files/archivo-latin-wdth-normal.woff2')}") format("woff2"); font-weight: 100 900; font-stretch: 62% 125%; }
@font-face { font-family: 'Space Mono'; src: url("${font('@fontsource/space-mono/files/space-mono-latin-400-normal.woff2')}") format("woff2"); font-weight: 400; }
@font-face { font-family: 'Space Mono'; src: url("${font('@fontsource/space-mono/files/space-mono-latin-700-normal.woff2')}") format("woff2"); font-weight: 700; }
html, body { margin: 0; background: #0b0b0b; } svg { display: block; }
</style></head><body>${svg}</body></html>`;
  const dir = mkdtempSync(join(tmpdir(), 'baitline-img-'));
  try {
    const page = join(dir, 'page.html');
    writeFileSync(page, html);
    execFileSync(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1', `--window-size=${width},${height}`, '--allow-file-access-from-files', `--user-data-dir=${join(dir, 'profile')}`, '--virtual-time-budget=3000', `--screenshot=${out}`, pathToFileURL(page).href], { stdio: 'ignore' });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

mkdirSync(IMG, { recursive: true });
if (ONLY !== 'template') {
  const frames = await main();
  if (FRAMES) {
    mkdirSync(FRAMES, { recursive: true });
    frames.forEach((f, i) => writeFileSync(join(FRAMES, `frame-${String(i + 1).padStart(2, '0')}.png`), f.png));
  }
  const { bytes, width, height } = encodeGif(frames);
  writeFileSync(OUT, bytes);
  const seconds = frames.reduce((s, f) => s + f.delay, 0) / 1000;
  console.log(`wrote ${OUT}: ${width}x${height}, ${frames.length} frames, ${seconds.toFixed(1)} s, ${(bytes.length / 1024).toFixed(0)} KB`);
}
if (ONLY !== 'gif') {
  // template.svg itself is written by dev/readme-census.mjs (after every census, with the fonts inside); this draws the
  // same picture as a PNG for places that take no SVG, such as Devpost's gallery.
  const svg = templateSvg(JSON.parse(readFileSync(join(ROOT, 'data', 'public', 'claims.json'), 'utf8')));
  renderPng(svg, join(IMG, 'template.png'), 1200, 800);
  console.log(`wrote ${join(IMG, 'template.png')} (1200x800)`);
}

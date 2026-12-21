// Draws the pictures of the README (also used on Devpost and in the video):
//   docs/img/demo.gif       the clip at the top: the warning appears, the student clicks the download link, Baitline
//                           stops it, "Take me back";
//   docs/img/template.svg   the template finding, every number read from data/public/claims.json with its scope, and
//   docs/img/template.png   the same picture with the site's fonts, for places that take no SVG (Devpost's gallery).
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

const { GIFEncoder, quantize, applyPalette } = gifenc;
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const EXT = join(ROOT, 'extension');
const IMG = join(ROOT, 'docs', 'img');
const OUT = join(IMG, 'demo.gif');
const args = process.argv.slice(2);
const FRAMES = args.find((a) => a.startsWith('--frames='))?.slice(9);
const ONLY = args.find((a) => a.startsWith('--only='))?.slice(7);
const WIDTH = 800;
const HEIGHT = 740;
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
    #gif-label { top: 0; left: 0; right: 0; height: 30px; display: flex; align-items: center; justify-content: space-between;
      padding: 0 14px; background: #0b0b0b; color: #f4f4f2; border-bottom: 2px solid #ff5a1f;
      font: 700 12px/1 Consolas, "Courier New", monospace; letter-spacing: 0.06em; text-transform: uppercase; }
    #gif-label span { color: #ff5a1f; }
    #gif-caption { left: 0; right: 0; bottom: 0; min-height: 46px; display: flex; align-items: center; gap: 12px; padding: 0 16px;
      background: #0b0b0b; color: #f4f4f2; border-top: 1px solid #2a2a2a; font: 600 16px/1.3 Arial, sans-serif; }
    #gif-caption b { flex: none; display: grid; place-items: center; width: 26px; height: 26px; background: #ff5a1f; color: #0b0b0b;
      font: 800 14px/1 Arial, sans-serif; }
    #gif-pointer { width: 22px; height: 30px; left: 0; top: 0; }
    #gif-ring { width: 34px; height: 34px; margin: -17px 0 0 -17px; border: 3px solid #ff5a1f; border-radius: 50%; display: none; }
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

// --- the template finding ---------------------------------------------------------------------------------------------
const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** Splits text into lines of at most `max` characters (the scope line is monospace, so characters measure width). */
function wrap(text, max) {
  const lines = [''];
  for (const word of text.split(' ')) {
    const last = lines[lines.length - 1];
    if (last && last.length + 1 + word.length > max) lines.push(word);
    else lines[lines.length - 1] = last ? `${last} ${word}` : word;
  }
  return lines;
}

/** docs/img/template.svg: 6 channels → 1 description template → its share of all the views on lures, with its scope. */
function templateSvg(claims) {
  const c = claims.census;
  const t = c.mostViewedTemplateShareOfViews;
  const share = (t.value * 100).toFixed(1);
  const when = new Date(c.date);
  const day = when.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const time = when.toISOString().slice(11, 16);
  const n = (v) => v.toLocaleString('en-US');
  const DISPLAY = `Archivo, 'Archivo Variable', Arial, Helvetica, sans-serif`;
  const MONO = `'Space Mono', Consolas, 'Courier New', monospace`;
  const W = 1200;
  const H = 800;

  // Left: one avatar per channel, faceless (channels are never named), fanning into the template card.
  const cardX = 330;
  const cardY = 262;
  const cardW = 330;
  const cardH = 236;
  const mid = cardY + cardH / 2;
  const step = Math.min(52, 290 / Math.max(1, t.channels - 1));
  const ys = Array.from({ length: t.channels }, (_, i) => mid + (i - (t.channels - 1) / 2) * step);
  const ax = 108;
  const fans = ys.map((y) => `<path d="M${ax + 20} ${y} C ${ax + 120} ${y}, ${cardX - 110} ${mid}, ${cardX - 6} ${mid}" fill="none" stroke="#ff5a1f" stroke-width="2" opacity="0.75"/>`).join('');
  const avatars = ys
    .map((y) => `<g><circle cx="${ax}" cy="${y}" r="20" fill="#1a1a1a" stroke="#c6c4bf" stroke-width="1.5"/><circle cx="${ax}" cy="${y - 5}" r="6.5" fill="#6b6a66"/><path d="M${ax - 11} ${y + 13} a11 9 0 0 1 22 0 z" fill="#6b6a66"/></g>`)
    .join('');

  // Middle: a description drawn as bars of text; only the orange parts change from one copy to the next.
  const bar = (x, y, w) => `<rect x="${x}" y="${y - 9}" width="${w}" height="10" rx="2" fill="#4a4946"/>`;
  const slot = (x, y, label) => `<text x="${x}" y="${y}" font-family="${MONO}" font-size="15" font-weight="700" fill="#ff5a1f">${esc(label)}</text>`;
  const L = cardX + 24;
  const rows = [
    [bar(L, 300, 74), bar(L + 84, 300, 50), bar(L + 144, 300, 96)],
    [bar(L, 334, 92), slot(L + 102, 335, '[link]')],
    [bar(L, 368, 86), slot(L + 96, 369, '[password]')],
    [bar(L, 402, 58), bar(L + 68, 402, 40), slot(L + 118, 403, '[number]'), bar(L + 208, 402, 42)],
    [bar(L, 436, 104), bar(L + 114, 436, 70), bar(L + 194, 436, 58)],
    [bar(L, 470, 48), bar(L + 58, 470, 120)],
  ]
    .flat()
    .join('');

  // Right: the share, as a number and as a bar of all the views on lures.
  const bx = 742;
  const bw = W - 64 - bx;
  const scope = wrap(
    `Census of ${day}, ${time} UTC: ${n(c.videosSeen.value)} videos from ${c.searches} YouTube searches for free cheats, published in the ${c.windowDays} days before; ${n(c.lures.value)} flagged as lures by Baitline (signal set ${c.signalSet}). A lure pushes a free cheat download with warning signs; it is not confirmed malware. ${share} % is the share of the views (views, not people) on those ${n(c.lures.value)} lures held by the most-viewed description template shared by 2 or more channels. A template is the same description once links, numbers and passwords are removed (MinHash of 5-word shingles, similarity of 0.5 or more).${t.topTwoChannels ? ` Two of its ${t.channels} channels hold ${Math.round(t.topTwoChannels.share * 100)} % of its views.` : ''} Channels are never named. Source: data/public/claims.json, census.mostViewedTemplateShareOfViews.`,
    124,
  );
  const scopeY = H - 26 - (scope.length - 1) * 20;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="title desc">
<title id="title">${t.channels} channels, 1 description template, ${share} % of all the views on lures</title>
<desc id="desc">${esc(scope.join(' '))}</desc>
<rect width="${W}" height="${H}" fill="#0b0b0b"/>
<text x="64" y="80" font-family="${MONO}" font-size="16" font-weight="700" letter-spacing="2" fill="#ff5a1f">WHAT THE CENSUS FOUND · ${esc(day.toUpperCase())}</text>
<text x="64" y="136" font-family="${DISPLAY}" font-size="42" font-weight="800" letter-spacing="-1" fill="#f4f4f2" style="font-stretch:112%">One copied description holds ${t.value >= 0.5 ? 'most' : 'a large share'} of the views</text>
${fans}
${avatars}
<rect x="${cardX}" y="${cardY}" width="${cardW}" height="${cardH}" rx="10" fill="#1a1a1a" stroke="#ff5a1f" stroke-width="2"/>
${rows}
<path d="M${cardX + cardW + 18} ${mid} H ${bx - 26}" stroke="#ff5a1f" stroke-width="3"/>
<path d="M${bx - 30} ${mid - 9} L ${bx - 16} ${mid} L ${bx - 30} ${mid + 9} Z" fill="#ff5a1f"/>
<text x="${bx - 6}" y="${mid + 12}" font-family="${DISPLAY}" font-size="128" font-weight="800" letter-spacing="-4" fill="#ff5a1f" style="font-stretch:112%">${share}<tspan font-size="64" dx="8">%</tspan></text>
<rect x="${bx}" y="${mid + 40}" width="${bw}" height="18" fill="#2a2a2a"/>
<rect x="${bx}" y="${mid + 40}" width="${(bw * t.value).toFixed(1)}" height="18" fill="#ff5a1f"/>
<text x="${bx}" y="${mid + 82}" font-family="${MONO}" font-size="14" fill="#c6c4bf">the whole bar: all the views on lures</text>
<g font-family="${DISPLAY}" font-weight="800" font-size="30" fill="#f4f4f2">
<text x="64" y="572">${t.channels} channels</text>
<text x="${cardX}" y="572">1 description template</text>
<text x="${bx}" y="572">of all the views on lures</text>
</g>
<g font-family="${MONO}" font-size="15" fill="#c6c4bf">
<text x="64" y="602">never named</text>
<text x="${cardX}" y="602">${t.videos} videos; only links, numbers</text>
<text x="${cardX}" y="622">and passwords change</text>
<text x="${bx}" y="602">${n(c.viewsOnLures.value)} views on ${n(c.lures.value)} lures</text>
<text x="${bx}" y="622">(views, not people)</text>
</g>
<path d="M64 ${scopeY - 30} H ${W - 64}" stroke="#2a2a2a"/>
<g font-family="${MONO}" font-size="14" fill="#a8a6a1">
${scope.map((line, i) => `<text x="64" y="${scopeY + i * 20}">${esc(line)}</text>`).join('\n')}
</g>
</svg>
`;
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
  const svg = templateSvg(JSON.parse(readFileSync(join(ROOT, 'data', 'public', 'claims.json'), 'utf8')));
  writeFileSync(join(IMG, 'template.svg'), svg);
  renderPng(svg, join(IMG, 'template.png'), 1200, 800);
  console.log(`wrote ${join(IMG, 'template.svg')} and template.png (1200x800)`);
}

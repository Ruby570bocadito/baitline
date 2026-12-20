// The Chrome Web Store pictures, made from the offline fixture so they can be made again whenever the extension's look
// or texts change: per language, three 1280×800 screenshots (the warning, a held link, the popup) and a 440×280 promo
// tile, written to extension/store/images/. Chrome loads the built extension and every request is answered here, as in
// dev/e2e-extension.mjs: https://www.youtube.com/watch is dev/watch.html, the extension and the fonts come from this
// repository, the pictures being composed come from memory, and anything else is blocked. No network, no real video.
//   npm run build:extension && node dev/store-shots.mjs        English and Spanish
//   node dev/store-shots.mjs --lang=es --headed                 one language, visible window
// The page under the extension is the fixture's stand-in for YouTube: made-up video, channel and links.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const EXT = join(ROOT, 'extension');
const OUT = join(EXT, 'store', 'images');
const args = process.argv.slice(2);
const LANGS = args.find((a) => a.startsWith('--lang='))?.slice(7).split(',') ?? ['en', 'es'];
const HEADED = args.includes('--headed');
const CHROME =
  process.env.CHROME ??
  [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ].find((p) => existsSync(p));
if (!existsSync(join(EXT, 'dist', 'content.js'))) {
  console.error('Build the extension first: npm run build:extension');
  process.exit(1);
}
if (!CHROME) {
  console.error('Chrome not found; set CHROME to its path.');
  process.exit(1);
}
mkdirSync(OUT, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };

/** The window the page is shown in, inside a screenshot: the page pictures are taken at exactly this size. */
const WIN = { width: 760, height: 704, bar: 40 };
const PAGE = { width: WIN.width, height: WIN.height - WIN.bar };

const COPY = {
  en: {
    eyebrow: 'Baitline for Chrome',
    foot: 'Free and open source · English and Spanish',
    shots: [
      { file: '1-warning', title: 'See the bait before you bite.', lead: 'On a video that pushes a free cheat download, Baitline quotes the lines that give it away, right above the description.' },
      { file: '2-held-link', title: 'The download link waits for your choice.', lead: 'Clicks that leave YouTube from the description or the pinned comment are held, even with the warning folded. You can go back, or open it anyway.' },
      { file: '3-popup', title: 'Checked on your device. Nothing sent.', lead: 'It only runs on youtube.com (Chrome asks you to allow that when you install it) and sends nothing anywhere. It never calls a video safe.' },
    ],
    tile: { tag: 'See the bait before you bite', sub: 'Free-cheat lures on YouTube' },
    address: 'youtube.com/watch?v=…',
  },
  es: {
    eyebrow: 'Baitline para Chrome',
    foot: 'Gratis y de código abierto · Inglés y español',
    shots: [
      { file: '1-warning', title: 'Mira el cebo antes de picar.', lead: 'En un vídeo que ofrece descargar un cheat gratis, Baitline cita las frases que lo delatan, justo encima de la descripción.' },
      { file: '2-held-link', title: 'El enlace de descarga espera a que decidas.', lead: 'Los clics que salen de YouTube desde la descripción o el comentario fijado se frenan, aunque ocultes el aviso. Puedes volver o abrirlo de todos modos.' },
      { file: '3-popup', title: 'En tu dispositivo. Sin enviar nada.', lead: 'Solo funciona en youtube.com (Chrome te pide permiso para eso al instalarla) y no envía nada a ningún sitio. Nunca dice que un vídeo sea seguro.' },
    ],
    tile: { tag: 'Mira el cebo antes de picar', sub: 'Cebos de cheats gratis en YouTube' },
    address: 'youtube.com/watch?v=…',
  },
};

/** The fixture's YouTube texts in Spanish, as YouTube shows them to a Spanish browser. The video's own title stays. */
const PAGE_ES = [
  ['#channel-name', 'Canal de cheats'],
  ['.channel span', '12,4 K suscriptores'],
  ['#top-row .pill:not(.soft)', 'Suscribirme'],
  ['#top-row .pill.soft', '👍 1,2 K'],
  ['#info', '20.154 visualizaciones  hace 2 semanas'],
  ['#expand', '...más'],
  ['#collapse', 'Mostrar menos'],
];

/** Only for the pictures: no fixture controls, one column, a quieter player and no comments. */
const PAGE_CSS = `
  .fx-bar, .fx-side, ytd-comments { display: none !important; }
  .fx-layout { grid-template-columns: minmax(0, 1fr) !important; max-width: none !important; padding: 16px 24px 24px !important; }
  #movie_player { height: 150px !important; font-size: 0 !important; background: radial-gradient(120% 140% at 30% 20%, #2b2b2b, #050505) !important; }
  #movie_player::after { content: ''; border-left: 26px solid rgb(255 255 255 / 0.9); border-top: 15px solid transparent; border-bottom: 15px solid transparent; margin-left: 8px; }
`;

// --- the Baitline hook as a field of characters (the site's textmode signature) ----------------------------------------
const RAMP = ' .·:-=+*#%';
function hookPoints() {
  const pts = [[40, 17], [40, 41]];
  const [p0, p1, p2, p3] = [[40, 41], [40, 53], [22, 53], [22, 41]];
  for (let i = 1; i <= 40; i++) {
    const t = i / 40;
    const u = 1 - t;
    pts.push([u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0], u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]]);
  }
  pts.push([22, 35], [29, 41]);
  return pts;
}
function segment(px, py, [ax, ay], [bx, by]) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}
/** cols × rows characters drawing the hook (favicon units 10..58 × 2..56), densest on the stroke. */
function asciiHook(cols, rows) {
  const pts = hookPoints();
  const lines = [];
  for (let r = 0; r < rows; r++) {
    let line = '';
    for (let c = 0; c < cols; c++) {
      const x = 10 + ((c + 0.5) / cols) * 48;
      const y = 2 + ((r + 0.5) / rows) * 54;
      let d = Math.abs(Math.hypot(x - 40, y - 12) - 5);
      for (let i = 1; i < pts.length; i++) d = Math.min(d, segment(x, y, pts[i - 1], pts[i]));
      const v = Math.max(0, Math.min(1, 1 - (d - 1.8) / 4.5));
      line += RAMP[Math.min(RAMP.length - 1, Math.round(v * v * (RAMP.length - 1)))];
    }
    lines.push(line.replace(/\s+$/, ''));
  }
  return lines.join('\n');
}

const HOOK_SVG = `<svg viewBox="3.5 -1.5 60 60" aria-hidden="true"><circle cx="40" cy="12" r="5" fill="none" stroke="currentColor" stroke-width="6"/><path d="M40 17v24c0 12-18 12-18 0v-6l7 6" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const FONTS = `
  @font-face { font-family: 'Archivo'; src: url(/fonts/archivo.woff2) format('woff2'); font-weight: 100 900; font-stretch: 62% 125%; }
  @font-face { font-family: 'Space Mono'; src: url(/fonts/space-mono-400.woff2) format('woff2'); font-weight: 400; }
  @font-face { font-family: 'Space Mono'; src: url(/fonts/space-mono-700.woff2) format('woff2'); font-weight: 700; }
  html, body { margin: 0; background: #0F0F0F; color: #F4F4F2; font-family: 'Archivo', system-ui, sans-serif; -webkit-font-smoothing: antialiased; }
`;

function screenshotHtml(lang, shot, { popup }) {
  const t = COPY[lang];
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><style>${FONTS}
  body { width: 1280px; height: 800px; overflow: hidden; }
  .stage { position: relative; width: 1280px; height: 800px; overflow: hidden; }
  .field { position: absolute; left: 30px; bottom: -34px; margin: 0; font: 400 11px/12px 'Space Mono', monospace; color: #2C2A28; white-space: pre; letter-spacing: 1px; }
  .copy { position: absolute; left: 64px; top: 76px; width: 352px; }
  .eyebrow { display: flex; align-items: center; gap: 12px; font: 700 13px/1 'Space Mono', monospace; letter-spacing: 0.12em; text-transform: uppercase; color: #FF5A1F; }
  .mark { display: grid; place-items: center; width: 30px; height: 30px; border-radius: 8px; background: #FF5A1F; color: #0F0F0F; }
  .mark svg { width: 20px; height: 20px; display: block; }
  h1 { margin: 30px 0 0; font-weight: 800; font-stretch: 110%; font-size: 46px; line-height: 1.04; letter-spacing: -0.03em; text-wrap: balance; }
  .lead { margin: 24px 0 0; font-size: 18px; line-height: 1.55; color: #C6C4BF; text-wrap: pretty; }
  .foot { margin: 28px 0 0; font: 400 12px/1.5 'Space Mono', monospace; letter-spacing: 0.02em; color: #8E8C88; }
  .window { position: absolute; left: 472px; top: 48px; width: ${WIN.width}px; height: ${WIN.height}px; border-radius: 14px; overflow: hidden; background: #FFFFFF; box-shadow: 0 0 0 1px #2E2E2E, 0 30px 80px rgb(0 0 0 / 0.6); }
  .bar { height: ${WIN.bar}px; display: flex; align-items: center; gap: 12px; padding: 0 14px; background: #202124; }
  .dots { display: flex; gap: 7px; }
  .dots i { width: 11px; height: 11px; border-radius: 50%; background: #4A4C50; }
  .address { flex: 1; height: 26px; border-radius: 13px; background: #35363A; color: #BDC1C6; font: 13px/26px system-ui, 'Segoe UI', sans-serif; padding: 0 14px; }
  .action { position: relative; width: 26px; height: 26px; display: grid; place-items: center; border-radius: 50%; ${popup ? 'background: #3C3D41;' : ''} }
  .action img { width: 18px; height: 18px; display: block; }
  .badge { position: absolute; right: -3px; bottom: -2px; min-width: 14px; height: 13px; padding: 0 3px; border-radius: 3px; background: #FF5A1F; color: #0F0F0F; font: 700 10px/13px system-ui, sans-serif; text-align: center; }
  .page { display: block; width: ${PAGE.width}px; height: ${PAGE.height}px; }
  .shade { position: absolute; left: 0; right: 0; top: ${WIN.bar}px; bottom: 0; background: rgb(0 0 0 / 0.18); }
  .popup { position: absolute; right: 10px; top: ${WIN.bar + 4}px; width: 340px; border-radius: 8px; overflow: hidden; box-shadow: 0 10px 34px rgb(0 0 0 / 0.55), 0 0 0 1px rgb(255 255 255 / 0.08); }
  .popup img { display: block; width: 340px; }
  </style></head><body><div class="stage">
  <pre class="field" aria-hidden="true">${esc(asciiHook(34, 23))}</pre>
  <div class="copy">
    <div class="eyebrow"><span class="mark">${HOOK_SVG}</span>${esc(t.eyebrow)}</div>
    <h1 style="font-size: ${shot.title.length > 36 ? 42 : 46}px">${esc(shot.title)}</h1>
    <p class="lead">${esc(shot.lead)}</p>
    <p class="foot">${esc(t.foot)}</p>
  </div>
  <div class="window">
    <div class="bar"><span class="dots"><i></i><i></i><i></i></span><span class="address">${esc(t.address)}</span><span class="action"><img src="/icons/icon32.png" alt=""><span class="badge">!</span></span></div>
    <img class="page" src="/shot/${shot.file}.png" alt="">
    ${popup ? `<div class="shade"></div><div class="popup"><img src="/shot/popup.png" alt=""></div>` : ''}
  </div>
</div></body></html>`;
}

function tileHtml(lang) {
  const t = COPY[lang].tile;
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><style>${FONTS}
  body { width: 440px; height: 280px; overflow: hidden; }
  .tile { position: relative; width: 440px; height: 280px; overflow: hidden; background: #0F0F0F; }
  .field { position: absolute; right: 6px; top: 4px; margin: 0; font: 400 10px/10px 'Space Mono', monospace; color: #4A2B1B; white-space: pre; }
  .mark { position: absolute; left: 32px; top: 36px; display: grid; place-items: center; width: 56px; height: 56px; border-radius: 14px; background: #FF5A1F; color: #0F0F0F; }
  .mark svg { width: 36px; height: 36px; display: block; }
  .name { position: absolute; left: 30px; top: 118px; font-weight: 800; font-stretch: 125%; font-size: 50px; line-height: 1; letter-spacing: -0.035em; text-transform: uppercase; }
  .tag { position: absolute; left: 32px; top: 182px; font-size: 19px; line-height: 1.25; font-weight: 600; color: #F4F4F2; }
  .sub { position: absolute; left: 32px; bottom: 30px; font: 400 11px/1 'Space Mono', monospace; letter-spacing: 0.1em; text-transform: uppercase; color: #FF5A1F; }
  </style></head><body><div class="tile">
  <pre class="field" aria-hidden="true">${esc(asciiHook(28, 27))}</pre>
  <span class="mark">${HOOK_SVG}</span>
  <div class="name">Baitline</div>
  <div class="tag">${esc(t.tag)}</div>
  <div class="sub">${esc(t.sub)}</div>
</div></body></html>`;
}

// --- Chrome over the DevTools protocol, as in dev/e2e-extension.mjs ------------------------------------------------------
async function launch(lang) {
  const profile = mkdtempSync(join(tmpdir(), 'baitline-store-shots-'));
  const proc = spawn(
    CHROME,
    [
      ...(HEADED ? [] : ['--headless=new']),
      '--remote-debugging-pipe',
      '--enable-unsafe-extension-debugging',
      `--user-data-dir=${profile}`,
      `--lang=${lang}`,
      `--accept-lang=${lang}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-networking',
      '--disable-component-update',
      '--disable-sync',
      '--hide-scrollbars',
      '--window-size=1280,900',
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

async function click(page, selector) {
  const at = await page.evaluate(`(() => {
    const e = document.querySelector(${JSON.stringify(selector)});
    e.scrollIntoView({ block: 'center' });
    const r = e.getClientRects()[0];
    return { x: r.left + Math.min(r.width / 2, 40), y: r.top + r.height / 2 };
  })()`);
  await page.s('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y });
  await page.s('Input.dispatchMouseEvent', { type: 'mousePressed', x: at.x, y: at.y, button: 'left', buttons: 1, clickCount: 1 });
  await page.s('Input.dispatchMouseEvent', { type: 'mouseReleased', x: at.x, y: at.y, button: 'left', buttons: 0, clickCount: 1 });
  await page.s('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5 }); // no hover left on the picture
  await sleep(300);
}

/** A picture of the page, PAGE.width × PAGE.height, from `top` (page coordinates). */
async function capturePage(page, top) {
  const { data } = await page.s('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: Math.max(0, Math.round(top)), width: PAGE.width, height: PAGE.height, scale: 1 }, captureBeyondViewport: true });
  return Buffer.from(data, 'base64');
}

const pageTop = (page, expr) => page.evaluate(`(() => { const r = ${expr}.getBoundingClientRect(); return r.top + window.scrollY; })()`);

/** Every request of the tab: the fixture and the extension as youtube.com, the pictures being composed, nothing else. */
function server(page, memory) {
  return async ({ requestId, request }) => {
    const url = new URL(request.url);
    let body = null;
    let type = 'application/octet-stream';
    if (url.origin === 'https://www.youtube.com') {
      let file = null;
      if (url.pathname === '/watch') file = join(ROOT, 'dev', 'watch.html');
      else if (url.pathname === '/favicon.ico') file = join(EXT, 'icons', 'icon32.png');
      else if (/^\/(extension|dev)\//.test(url.pathname)) {
        const p = normalize(join(ROOT, decodeURIComponent(url.pathname)));
        if (p.startsWith(join(ROOT, 'extension') + sep) || p.startsWith(join(ROOT, 'dev') + sep)) file = p;
      }
      if (file && existsSync(file)) [body, type] = [readFileSync(file), TYPES[extname(file)] ?? type];
    } else if (url.origin === 'https://shots.baitline.invalid') {
      const files = {
        '/fonts/archivo.woff2': join(ROOT, 'node_modules', '@fontsource-variable', 'archivo', 'files', 'archivo-latin-standard-normal.woff2'),
        '/fonts/space-mono-400.woff2': join(ROOT, 'node_modules', '@fontsource', 'space-mono', 'files', 'space-mono-latin-400-normal.woff2'),
        '/fonts/space-mono-700.woff2': join(ROOT, 'node_modules', '@fontsource', 'space-mono', 'files', 'space-mono-latin-700-normal.woff2'),
        '/icons/icon32.png': join(EXT, 'icons', 'icon32.png'),
      };
      if (memory.has(url.pathname)) [body, type] = memory.get(url.pathname);
      else if (files[url.pathname] && existsSync(files[url.pathname])) [body, type] = [readFileSync(files[url.pathname]), TYPES[extname(url.pathname)]];
    } else {
      return page.s('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }).catch(() => {});
    }
    if (!body) return page.s('Fetch.fulfillRequest', { requestId, responseCode: 404, body: '' }).catch(() => {});
    await page.s('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: [{ name: 'content-type', value: type }], body: Buffer.from(body).toString('base64') }).catch(() => {});
  };
}

async function compose(page, memory, path, html, width, height, out) {
  memory.set(path, [Buffer.from(html, 'utf8'), 'text/html; charset=utf-8']);
  await page.s('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await page.s('Page.navigate', { url: `https://shots.baitline.invalid${path}` });
  await waitFor(page, `document.readyState === 'complete' && [...document.images].every((i) => i.complete && i.naturalWidth > 0)`, `the picture ${path}`);
  await page.evaluate(`document.fonts.ready.then(() => [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family))`);
  await sleep(150);
  const { data } = await page.s('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width, height, scale: 1 } });
  writeFileSync(join(OUT, out), Buffer.from(data, 'base64'));
  console.log(`  ${join('extension', 'store', 'images', out)}`);
}

async function run(lang) {
  const cdp = await launch(lang);
  const memory = new Map();
  try {
    const { id } = await cdp.send('Extensions.loadUnpacked', { path: EXT });
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const page = await attach(cdp, targetId);
    const serve = server(page, memory);
    cdp.on((m) => {
      if (m.sessionId === page.sessionId && m.method === 'Fetch.requestPaused') serve(m.params);
    });
    await page.s('Page.enable');
    await page.s('Runtime.enable');
    await page.s('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
    await page.s('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await page.s('Emulation.setDeviceMetricsOverride', { width: PAGE.width, height: 1000, deviceScaleFactor: 1, mobile: false });
    console.log(`\n${lang}:`);

    // The lure, light theme, as the pictures show it.
    await page.s('Page.navigate', { url: 'https://www.youtube.com/watch?v=fixture-lure&theme=light' });
    await waitFor(page, `document.querySelectorAll('#baitline-banner .baitline-quote').length === 3`, 'the warning');
    await page.evaluate(`(() => {
      const style = document.createElement('style');
      style.textContent = ${JSON.stringify(PAGE_CSS)};
      document.head.append(style);
      ${lang === 'es' ? `for (const [sel, text] of ${JSON.stringify(PAGE_ES)}) { const e = document.querySelector(sel); if (e) e.textContent = text; }` : ''}
    })()`);
    await sleep(400);

    // 1. The warning, from the top of the player.
    memory.set('/shot/1-warning.png', [await capturePage(page, (await pageTop(page, `document.querySelector('#movie_player')`)) - 16), 'image/png']);

    // 2. Folded ("I understand, hide this (links stay held)"), and a click on the download link held anyway.
    await click(page, '#baitline-banner .baitline-button');
    await click(page, '#snippet a[href*="mediafire"]');
    await waitFor(page, `!!document.querySelector('.baitline-choice')`, 'the choice by the held link');
    memory.set('/shot/2-held-link.png', [await capturePage(page, (await pageTop(page, `document.querySelector('#movie_player')`)) - 16), 'image/png']);
    await page.s('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await page.s('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await click(page, '#baitline-banner .baitline-button'); // "Show the warning"
    await waitFor(page, `!document.getElementById('baitline-banner').classList.contains('baitline-collapsed')`, 'the warning unfolded');

    // 3. The popup over the page with the warning.
    memory.set('/shot/3-popup.png', [await capturePage(page, (await pageTop(page, `document.querySelector('#movie_player')`)) - 16), 'image/png']);
    const worker = (await cdp.send('Target.getTargets')).targetInfos.find((t) => t.type === 'service_worker' && t.url.startsWith(`chrome-extension://${id}/`));
    const sw = await attach(cdp, worker.targetId);
    const tabId = await sw.evaluate(`(async () => { for (const t of await chrome.tabs.query({})) { try { if (await chrome.tabs.sendMessage(t.id, { type: 'baitline:get-state' })) return t.id; } catch {} } return null; })()`);
    const target = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const pop = await attach(cdp, target.targetId);
    await pop.s('Page.enable');
    await pop.s('Emulation.setDeviceMetricsOverride', { width: 340, height: 600, deviceScaleFactor: 1, mobile: false });
    await pop.s('Page.addScriptToEvaluateOnNewDocument', { source: `chrome.tabs.query = async () => [{ id: ${tabId} }];` });
    await pop.s('Page.navigate', { url: `chrome-extension://${id}/popup.html` });
    await waitFor(pop, `!!document.querySelector('.state-title') && !document.querySelector('.tone-idle')`, 'the popup');
    const height = await pop.evaluate(`document.fonts.ready.then(() => Math.min(600, Math.ceil(document.body.getBoundingClientRect().height)))`);
    const { data } = await pop.s('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: 340, height, scale: 1 } });
    memory.set('/shot/popup.png', [Buffer.from(data, 'base64'), 'image/png']);
    await cdp.send('Target.closeTarget', { targetId: target.targetId }).catch(() => {});

    // The pictures for the store.
    const shots = COPY[lang].shots;
    for (const [i, shot] of shots.entries()) {
      await compose(page, memory, `/${lang}-${shot.file}.html`, screenshotHtml(lang, shot, { popup: i === 2 }), 1280, 800, `${lang}-${shot.file}.png`);
    }
    await compose(page, memory, `/${lang}-tile.html`, tileHtml(lang), 440, 280, `${lang}-promo-440x280.png`);
  } finally {
    await cdp.close();
  }
}

for (const lang of LANGS) await run(lang);
console.log(`\nstore pictures in ${OUT}`);

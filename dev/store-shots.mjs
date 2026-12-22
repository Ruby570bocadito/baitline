// The Chrome Web Store pictures, made from the offline fixture so they can be made again whenever the extension's look
// or texts change: per language, three 1280×800 screenshots (the warning, a held link, the popup) and a 440×280 promo
// tile, written to extension/store/images/. Chrome loads the built extension and every request is answered here, as in
// dev/e2e-extension.mjs: https://www.youtube.com/watch is dev/watch.html, the extension and its font come from this
// repository, the pictures being composed come from memory, and anything else is blocked. No network, no real video.
//   npm run build:extension && node dev/store-shots.mjs        English and Spanish
//   node dev/store-shots.mjs --lang=es --headed                 one language, visible window
// The language is chosen in the extension's popup, as a person does; the browser stays in English in both runs.
// The page under the extension is the fixture's stand-in for YouTube: a made-up video, channel and links. Around it, the
// sea of the website ("Abismo"), drawn with the extension's own fish and anglerfish: the small fish lights the page.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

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

/** The window the page is shown in, inside a screenshot, and how much bigger than life everything in it is. */
const WIN = { left: 456, top: 44, width: 784, height: 712, bar: 44 };
const ZOOM = 1.1;
const PAGE = { width: Math.round(WIN.width / ZOOM), height: Math.round((WIN.height - WIN.bar) / ZOOM) };
const SCALE = WIN.width / PAGE.width;

const COPY = {
  en: {
    foot: 'Free and open source. In English and Spanish.',
    shots: [
      { file: '1-warning', theme: 'light', mood: 'alarmed', size: 58, title: 'See the bait before you bite.', lead: 'On a video that pushes a fake download, Baitline quotes the lines that give it away, right above the description.' },
      { file: '2-held-link', theme: 'dark', mood: 'happy', size: 50, title: 'The download link waits for your choice.', lead: 'Clicks that leave YouTube from the description or the pinned comment are held, even with the warning folded. You can go back, or open it anyway.' },
      { file: '3-popup', theme: 'light', mood: 'curious', size: 50, title: 'Checked on your device. Nothing sent.', lead: 'It only runs on youtube.com (Chrome asks you to allow that when you install it) and sends nothing anywhere. It never calls a video safe.' },
    ],
    tile: { bait: 'Free download', tag: 'See the bait before you bite.' },
    address: 'youtube.com/watch?v=…',
  },
  es: {
    foot: 'Gratis y de código abierto. En inglés y español.',
    shots: [
      { file: '1-warning', theme: 'light', mood: 'alarmed', size: 58, title: 'Mira el cebo antes de picar.', lead: 'En un vídeo que ofrece una descarga falsa, Baitline cita las frases que la delatan, justo encima de la descripción.' },
      { file: '2-held-link', theme: 'dark', mood: 'happy', size: 46, title: 'El enlace de descarga espera a que decidas.', lead: 'Los clics que salen de YouTube desde la descripción o el comentario fijado se frenan, aunque ocultes el aviso. Puedes volver o abrirlo de todos modos.' },
      { file: '3-popup', theme: 'light', mood: 'curious', size: 42, title: 'En tu dispositivo. Sin enviar nada.', lead: 'Solo funciona en youtube.com (Chrome te pide permiso para eso al instalarla) y no envía nada a ningún sitio. Nunca dice que un vídeo sea seguro.' },
    ],
    tile: { bait: 'Descarga gratis', tag: 'Mira el cebo antes de picar.' },
    address: 'youtube.com/watch?v=…',
  },
};

/** The made-up video's page for the pictures: what YouTube writes around it, in each language. The lure's own words stay. */
const PAGE_TEXTS = {
  en: [['#title h1', 'FREE Fortnite aimbot 2026 (undetected)'], ['#channel-name', 'Example channel']],
  es: [
    ['#title h1', 'FREE Fortnite aimbot 2026 (undetected)'], ['#channel-name', 'Canal de ejemplo'], ['.channel span', '12,4 K suscriptores'],
    ['#top-row .pill:not(.soft)', 'Suscribirme'], ['#info', '20.154 visualizaciones  hace 2 semanas'], ['#expand', '...más'], ['#collapse', 'Mostrar menos'],
  ],
};
/** Its player: a made-up picture and the controls, drawn here. In a low strip only the bottom of the player shows. */
const THUMBNAIL = `<svg class="picture" viewBox="0 0 640 240" preserveAspectRatio="xMidYMid slice" width="100%" height="100%"><rect width="640" height="240" fill="#16384A"/><path d="M0 176C120 146 240 170 360 152S580 156 640 138V240H0Z" fill="#0E2733"/><path d="M92 240c0-58 26-86 64-86s64 28 64 86Z" fill="#57A9B8"/><circle cx="156" cy="104" r="42" fill="#8FD0DA"/><g fill="none" stroke="#FFCF3F" stroke-width="12" stroke-linecap="round"><circle cx="300" cy="104" r="58"/><path d="M300 26v44M300 138v44M222 104h44M334 104h44"/></g><g transform="rotate(-4 500 116)"><rect x="410" y="66" width="188" height="72" rx="16" fill="#FFCF3F"/><path d="M438 122V84h26M438 104h22M480 122V84h12a10 10 0 0 1 0 22h-12M492 106l12 16M546 84h-22v38h22M524 103h18M582 84h-22v38h22M560 103h18" fill="none" stroke="#06141B" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/></g></svg>
<div class="controls"><i></i><svg viewBox="0 0 24 24" width="22" height="22"><path d="M7 4.500v15l12-7.500Z" fill="#FFFFFF"/></svg><svg viewBox="0 0 24 24" width="22" height="22"><path d="M4 9.500v5h3.500l4.500 4v-13l-4.500 4Z" fill="#FFFFFF"/><path d="M15 9q2 3 0 6M17.500 6.500q4 5.500 0 11" fill="none" stroke="#FFFFFF" stroke-width="1.800" stroke-linecap="round"/></svg><span>0:12 / 4:02</span></div>`;

/** Only for the pictures: no fixture controls, one column, no comments, a channel with a face. */
const PAGE_CSS = `
  .fx-bar, .fx-side, ytd-comments { display: none !important; }
  .fx-layout { grid-template-columns: minmax(0, 1fr) !important; max-width: none !important; padding: 16px 22px 24px !important; }
  #movie_player { overflow: hidden; background: #16384A !important; }
  #movie_player .picture { display: block; }
  #movie_player { position: relative; }
  #movie_player.low .picture { display: none; }
  .controls { position: absolute; left: 0; right: 0; bottom: 0; display: flex; align-items: center; gap: 12px; height: 42px; padding: 0 14px; color: #FFFFFF; font: 500 13px/1 Roboto, Arial, sans-serif; }
  .controls::before, .controls i { content: ''; position: absolute; left: 12px; right: 12px; bottom: 42px; height: 3px; border-radius: 2px; background: rgb(255 255 255 / 0.28); }
  .controls i { right: auto; width: 34px; background: #FF0033; }
  .avatar { background: radial-gradient(circle at 50% 38%, #8FD0DA 0 8px, transparent 8.5px), radial-gradient(circle at 50% 104%, #8FD0DA 0 16px, transparent 16.5px), #1B5A6B !important; }
  .pill.soft { display: none; }
`;

// --- the pictures ------------------------------------------------------------------------------------------------------
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** The extension's own drawings, for the pages being composed: window.Art. */
async function artScript() {
  const contents = `export { EYE, HEAD, JAW } from './extension/src/angler.ts'; export { FISH_BOX, fishParts, LAMP_AT } from './extension/src/fish.ts'; export { hookIcon } from './extension/src/mark.ts'; export { beam, pieces } from './extension/src/scene.ts';`;
  const { outputFiles } = await build({ stdin: { contents, resolveDir: ROOT, loader: 'ts' }, bundle: true, format: 'iife', globalName: 'Art', target: 'chrome111', write: false, logLevel: 'warning' });
  return outputFiles[0].text;
}

/** The colours of the sea, as on the website, and the paints of the anglerfish at each level of light. */
const LOOK = `
  @font-face { font-family: 'Google Sans Flex'; src: url(/fonts/google-sans-flex.woff2) format('woff2'); font-weight: 400 800; }
  :root { --ground: #06141B; --ink: #F2F6F7; --muted: #B4CBD2; --lamp: #FFCF3F; --trap: #FF7A6B; }
  html, body { margin: 0; background: var(--ground); color: var(--ink); font-family: 'Google Sans Flex', system-ui, sans-serif; -webkit-font-smoothing: antialiased; }
  .sea { position: absolute; inset: 0; width: 100%; height: 100%; }
  .dark { --k2: #091E28; --k3: #0A212C; --k4: #0C2531; --k5: #0E2935; --rim: #4B4620; --mouth: #06151C; --tongue: #0A1D27; --tongue-s: #091A23; --white: #12323F; --shade: #0E2A36; --black: #06141B; }
  .half { --k2: #14404D; --k3: #1A4F5E; --k4: #256473; --k5: #33788A; --rim: #256473; --mouth: #0A1C25; --tongue: #5C3A40; --tongue-s: #4A2E35; --white: #6FA7B3; --shade: #4C8493; --black: #071821; }
  .lit { --k2: #1F6374; --k3: #2F8294; --k4: #57A9B8; --k5: #8FD0DA; --rim: #57A9B8; --mouth: #3B141C; --tongue: #FF7A6B; --tongue-s: #D9564D; --white: #F2F6F7; --shade: #B5D3DA; --black: #06141B; }
  .k2 { fill: var(--k2) } .k3 { fill: var(--k3) } .k4 { fill: var(--k4) } .k5 { fill: var(--k5) } .rim { fill: var(--rim) } .mouth { fill: var(--mouth) } .tongue { fill: var(--tongue) } .tongue-s { fill: var(--tongue-s) }
  .tooth, .white { fill: var(--white) } .tooth-s { fill: var(--shade) } .black { fill: var(--black) }
  .brand { position: absolute; display: flex; align-items: center; font-weight: 800; letter-spacing: -0.035em; }
  .baitline-lamp { fill: var(--lamp); }
`;

/** Runs in the page: the sea in three levels of light, the fish that carries the light, and what else is there. */
const SEA = `(({ width, height, light, fish, floor, angler }) => {
  const NS = 'http://www.w3.org/2000/svg';
  const make = (tag, attributes = {}, ...children) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attributes)) e.setAttribute(k, v); e.append(...children); return e; };
  const { fishParts, LAMP_AT, beam, pieces, HEAD, JAW, EYE } = Art;
  const turn = (fish.turn * Math.PI) / 180, pivot = { x: 118, y: 100 };
  const [dx, dy] = [LAMP_AT.x - pivot.x, LAMP_AT.y - pivot.y];
  const lamp = { x: fish.x + fish.scale * (pivot.x + dx * Math.cos(turn) - dy * Math.sin(turn)), y: fish.y + fish.scale * (pivot.y + dx * Math.sin(turn) + dy * Math.cos(turn)) };
  let seed = 7;
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const specks = Array.from({ length: Math.round((width * height) / 14000) }, () => [next() * width, next() * height, 1 + next() * 1.8]);
  const level = (water, speck, ground) => [
    make('rect', { width, height, fill: water }),
    make('g', { fill: speck }, ...specks.map(([cx, cy, r]) => make('circle', { cx: cx.toFixed(1), cy: cy.toFixed(1), r: r.toFixed(1) }))),
    ...(angler ? [make('path', { d: angler.rod, fill: 'none', stroke: ground[1], 'stroke-width': angler.line, 'stroke-linecap': 'round' }), make('g', { transform: angler.at }, ...pieces(HEAD), ...pieces(JAW), ...pieces(EYE))] : []),
    make('path', { d: floor, fill: ground[0] }),
  ];
  const svg = document.querySelector('.sea');
  svg.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
  svg.append(
    make('clipPath', { id: 'edge' }, make('path', { d: beam({ ...light, r: light.r * 1.12 }, lamp) })),
    make('clipPath', { id: 'middle' }, make('path', { d: beam(light, lamp) })),
    make('g', { class: 'dark' }, ...level('#06141B', '#0F2A35', ['#0A2A35', '#17323D'])),
    make('g', { class: 'half', 'clip-path': 'url(#edge)' }, ...level('#0E3340', '#2A5E6C', ['#123D4B', '#2C6373'])),
    make('g', { class: 'lit', 'clip-path': 'url(#middle)' }, ...level('#17505F', '#5FA6B4', ['#1B5A6B', '#57A9B8'])),
    make('g', { transform: 'translate(' + fish.x + ' ' + fish.y + ') scale(' + fish.scale + ') rotate(' + fish.turn + ' ' + pivot.x + ' ' + pivot.y + ')' }, fishParts(fish.mood)),
  );
  for (const slot of document.querySelectorAll('.hook')) slot.append(Art.hookIcon());
})`;

function screenshotHtml(lang, shot, { popup }) {
  const t = COPY[lang];
  const scene = { width: 1280, height: 800, light: { x: 868, y: 392, r: 452 }, fish: { x: 74, y: 150, scale: 0.92, turn: 5, mood: shot.mood }, floor: 'M0 742C150 704 330 762 520 732S900 690 1090 724S1240 742 1280 730V800H0Z' };
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><style>${LOOK}
  body { position: relative; width: 1280px; height: 800px; overflow: hidden; }
  .brand { left: 48px; top: 44px; gap: 8px; font-size: 32px; line-height: 40px; }
  .brand svg { display: block; width: 42px; height: 42px; }
  .copy { position: absolute; left: 52px; bottom: 50px; width: 366px; }
  h1 { margin: 0; font-weight: 780; font-size: ${shot.size}px; line-height: 0.98; letter-spacing: -0.032em; text-wrap: balance; }
  .lead { margin: 20px 0 0; font-size: 17.5px; line-height: 1.5; font-weight: 430; color: #D3E1E5; text-wrap: pretty; }
  .foot { margin: 18px 0 0; font-size: 14px; line-height: 1.4; font-weight: 560; color: var(--muted); }
  .window { position: absolute; left: ${WIN.left}px; top: ${WIN.top}px; width: ${WIN.width}px; height: ${WIN.height}px; border-radius: 20px; overflow: hidden; background: ${shot.theme === 'dark' ? '#0F0F0F' : '#FFFFFF'}; }
  .bar { height: ${WIN.bar}px; display: flex; align-items: center; gap: 13px; padding: 0 14px 0 18px; background: #0E2733; }
  .dots { display: flex; gap: 8px; } .dots i { width: 11px; height: 11px; border-radius: 50%; background: #2F5262; }
  .address { flex: 1; height: 28px; border-radius: 14px; background: #06141B; color: #BDD2D8; font: 14px/28px system-ui, 'Segoe UI', sans-serif; padding: 0 15px; }
  .action { position: relative; width: 32px; height: 32px; display: grid; place-items: center; border-radius: 50%; ${popup ? 'background: #1B4152;' : ''} }
  .action img { width: 20px; height: 20px; display: block; }
  .badge { position: absolute; right: -2px; bottom: 0; min-width: 14px; height: 14px; padding: 0 4px; border-radius: 4px; background: var(--trap); color: var(--ground); font: 700 11px/14px system-ui, sans-serif; text-align: center; }
  .page { display: block; width: ${WIN.width}px; height: ${WIN.height - WIN.bar}px; }
  .shade { position: absolute; left: 0; right: 0; top: ${WIN.bar}px; bottom: 0; background: rgb(6 20 27 / 0.42); }
  .popup { position: absolute; right: 14px; top: ${WIN.bar + 6}px; border-radius: 14px; overflow: hidden; }
  .popup img { display: block; }
  </style></head><body><svg class="sea" aria-hidden="true"></svg>
  <div class="brand"><span class="hook"></span>Baitline</div>
  <div class="copy"><h1>${esc(shot.title)}</h1><p class="lead">${esc(shot.lead)}</p><p class="foot">${esc(t.foot)}</p></div>
  <div class="window">
    <div class="bar"><span class="dots"><i></i><i></i><i></i></span><span class="address">${esc(t.address)}</span><span class="action"><img src="/icons/icon48.png" alt=""><span class="badge">!</span></span></div>
    <img class="page" src="/shot/${shot.file}.png" alt="">
    ${popup ? '<div class="shade"></div><div class="popup"><img src="/shot/popup.png" alt=""></div>' : ''}
  </div>
<script src="/art.js"></script><script>${SEA}(${JSON.stringify(scene)});</script></body></html>`;
}

function tileHtml(lang) {
  const t = COPY[lang].tile;
  const bait = { x: 236, y: 74 };
  const scene = {
    width: 440, height: 280, light: { x: 330, y: 122, r: 98 }, fish: { x: 22, y: 34, scale: 0.46, turn: 6, mood: 'alarmed' }, floor: 'M0 258C70 238 140 264 220 252S370 236 440 254V280H0Z',
    angler: { at: 'translate(196 14) scale(1.32)', rod: `M322 62C306 -22 262 -14 ${bait.x} ${bait.y - 21}`, line: 4.5 },
  };
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><style>${LOOK}
  body { position: relative; width: 440px; height: 280px; overflow: hidden; }
  .bait { position: absolute; left: ${bait.x}px; top: ${bait.y}px; transform: translate(-50%, -50%) rotate(-3deg); display: flex; align-items: center; height: 34px; padding: 0 15px; border-radius: 17px; background: var(--lamp); color: var(--ground); font-size: 16px; font-weight: 720; letter-spacing: -0.015em; white-space: nowrap; }
  .bait::before { content: ''; position: absolute; left: 50%; top: -9px; width: 7px; height: 7px; margin-left: -6.5px; border: 3px solid var(--lamp); border-radius: 50%; }
  .brand { left: 20px; bottom: 53px; gap: 3px; font-size: 45px; line-height: 48px; }
  .brand svg { display: block; width: 52px; height: 52px; margin-left: -9px; }
  .tag { position: absolute; left: 23px; bottom: 24px; font-size: 18.5px; line-height: 24px; font-weight: 620; letter-spacing: -0.01em; }
  </style></head><body><svg class="sea" aria-hidden="true"></svg>
  <div class="bait">${esc(t.bait)}</div>
  <div class="brand"><span class="hook"></span>Baitline</div><div class="tag">${esc(t.tag)}</div>
<script src="/art.js"></script><script>${SEA}(${JSON.stringify(scene)});</script></body></html>`;
}

// --- Chrome over the DevTools protocol, as in dev/e2e-extension.mjs ------------------------------------------------------
async function launch() {
  const profile = mkdtempSync(join(tmpdir(), 'baitline-store-shots-'));
  const proc = spawn(
    CHROME,
    [
      ...(HEADED ? [] : ['--headless=new']),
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
      '--force-color-profile=srgb',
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

/** A picture of the page as the window shows it, from the top of the player, at the window's own resolution. */
async function capturePage(page) {
  await sleep(200);
  const top = await page.evaluate(`document.querySelector('#movie_player').getBoundingClientRect().top + window.scrollY - 16`);
  const { data } = await page.s('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: Math.max(0, Math.round(top)), width: PAGE.width, height: PAGE.height, scale: 1 }, captureBeyondViewport: true });
  return [Buffer.from(data, 'base64'), 'image/png'];
}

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
      const files = { '/fonts/google-sans-flex.woff2': join(EXT, 'fonts', 'google-sans-flex.woff2'), '/icons/icon48.png': join(EXT, 'icons', 'icon48.png') };
      if (memory.has(url.pathname)) [body, type] = memory.get(url.pathname);
      else if (files[url.pathname]) [body, type] = [readFileSync(files[url.pathname]), TYPES[extname(url.pathname)]];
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
  await waitFor(page, `document.readyState === 'complete' && [...document.images].every((i) => i.complete && i.naturalWidth > 0) && !!document.querySelector('.sea g')`, `the picture ${path}`);
  const loaded = await page.evaluate(`document.fonts.ready.then(() => [...document.fonts].some((f) => f.status === 'loaded'))`);
  if (!loaded) throw new Error(`${path}: the font did not load`);
  await sleep(150);
  const { data } = await page.s('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width, height, scale: 1 } });
  writeFileSync(join(OUT, out), Buffer.from(data, 'base64'));
  console.log(`  ${join('extension', 'store', 'images', out)}`);
}

/** The extension's popup in a page of its own, pointed at the tab `tabId` (or at none). */
async function openPopup(cdp, id, tabId) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const pop = await attach(cdp, targetId);
  await pop.s('Page.enable');
  await pop.s('Emulation.setDeviceMetricsOverride', { width: 340, height: 600, deviceScaleFactor: SCALE, mobile: false });
  await pop.s('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await pop.s('Page.addScriptToEvaluateOnNewDocument', { source: `chrome.tabs.query = async () => ${tabId ? `[{ id: ${tabId} }]` : '[]'};` });
  await pop.s('Page.navigate', { url: `chrome-extension://${id}/popup.html` });
  await waitFor(pop, `!!document.querySelector('.state-title')${tabId ? ` && !document.querySelector('.tone-idle')` : ''}`, 'the popup');
  return { ...pop, close: () => cdp.send('Target.closeTarget', { targetId }).catch(() => {}) };
}

async function run(lang) {
  const cdp = await launch();
  const memory = new Map([['/art.js', [Buffer.from(await artScript(), 'utf8'), 'text/javascript; charset=utf-8']]]);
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
    console.log(`\n${lang}:`);

    // The language, chosen in the popup before any page opens (English is what everyone starts with).
    if (lang !== 'en') {
      const pop = await openPopup(cdp, id, null);
      await click(pop, `.lang button[data-lang="${lang}"]`);
      await waitFor(pop, `document.documentElement.lang === ${JSON.stringify(lang)} && chrome.storage.local.get('lang').then((s) => s.lang === ${JSON.stringify(lang)})`, `the popup in ${lang}`);
      await pop.close();
    }

    /** The lure's page as the pictures show it, on YouTube's light or dark theme. A `low` player is only its bottom. */
    const lure = async (theme, low) => {
      await page.s('Emulation.setDeviceMetricsOverride', { width: PAGE.width, height: 1000, deviceScaleFactor: SCALE, mobile: false });
      await page.s('Page.navigate', { url: `https://www.youtube.com/watch?v=fixture-lure&theme=${theme}` });
      await waitFor(page, `document.querySelectorAll('#baitline-banner .baitline-quote').length === 3 && document.getElementById('baitline-banner').lang === ${JSON.stringify(lang)}`, `the warning in ${lang}`);
      await page.evaluate(`(() => {
        const style = document.createElement('style');
        style.textContent = ${JSON.stringify(PAGE_CSS)};
        document.head.append(style);
        for (const [sel, text] of ${JSON.stringify(PAGE_TEXTS[lang])}) { const e = document.querySelector(sel); if (e) e.textContent = text; }
        document.querySelector('#movie_player').innerHTML = ${JSON.stringify(THUMBNAIL)};
        document.querySelector('#movie_player').classList.toggle('low', ${low});
      })()`);
      await sleep(400);
    };
    /** Gives the player the height that leaves the bottom of `selector` just above the bottom of the window. */
    const fit = (selector, gap) =>
      page.evaluate(`(() => {
        const player = document.querySelector('#movie_player');
        const [top, bottom] = [player.getBoundingClientRect().top - 16, document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect().bottom];
        player.style.setProperty('height', Math.max(52, Math.round(player.offsetHeight + ${PAGE.height - gap} - (bottom - top))) + 'px', 'important');
      })()`);
    const [warning, held, popup] = COPY[lang].shots;

    // 1. The warning.
    await lure(warning.theme, true);
    await fit('#baitline-banner', 10);
    memory.set(`/shot/${warning.file}.png`, await capturePage(page));

    // 2. Folded ("I understand, hide this (links stay held)"), and a click on the download link held anyway.
    await lure(held.theme, false);
    await click(page, '#baitline-banner .baitline-button');
    await click(page, '#snippet a[href*="mediafire"]');
    await waitFor(page, `!!document.querySelector('.baitline-choice')`, 'the choice by the held link');
    await fit('.baitline-choice', 18);
    memory.set(`/shot/${held.file}.png`, await capturePage(page));

    // 3. The popup over the page with the warning.
    await lure(popup.theme, true);
    await fit('#baitline-banner', 10);
    memory.set(`/shot/${popup.file}.png`, await capturePage(page));
    const worker = (await cdp.send('Target.getTargets')).targetInfos.find((t) => t.type === 'service_worker' && t.url.startsWith(`chrome-extension://${id}/`));
    const sw = await attach(cdp, worker.targetId);
    const tabId = await sw.evaluate(`(async () => { for (const t of await chrome.tabs.query({})) { try { if (await chrome.tabs.sendMessage(t.id, { type: 'baitline:get-state' })) return t.id; } catch {} } return null; })()`);
    const pop = await openPopup(cdp, id, tabId);
    const height = await pop.evaluate(`document.fonts.ready.then(() => Math.min(600, Math.ceil(document.body.getBoundingClientRect().height)))`);
    const { data } = await pop.s('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: 340, height, scale: 1 } });
    memory.set('/shot/popup.png', [Buffer.from(data, 'base64'), 'image/png']);
    await pop.close();

    // The pictures for the store.
    for (const shot of COPY[lang].shots) {
      await compose(page, memory, `/${lang}-${shot.file}.html`, screenshotHtml(lang, shot, { popup: shot === popup }), 1280, 800, `${lang}-${shot.file}.png`);
    }
    await compose(page, memory, `/${lang}-tile.html`, tileHtml(lang), 440, 280, `${lang}-promo-440x280.png`);
  } finally {
    await cdp.close();
  }
}

for (const lang of LANGS) await run(lang);
console.log(`\nstore pictures in ${OUT}`);

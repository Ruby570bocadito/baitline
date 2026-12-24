// /app, Baitline on a phone: written into web/dist by web/pages.mjs, beside /demo and /week. It can be put on the phone like
// any app; on Android it then sits in the Share menu, so checking a video takes two taps from YouTube itself.
//
//   /app              the page (web/src/app/page.js), with the picture of web/src/app/scene.js
//   /app.webmanifest  what the phone needs to install it: name, icons, pictures and `share_target`, the Share menu; and
//                     /app.es.webmanifest, the same in Spanish
//   /app-sw.js        its service worker (web/src/app/worker.js): what is shared never reaches the server, and the page opens
//                     without a connection
//   /app/*.png        icons and pictures, drawn beforehand by web/og/make.mjs and dev/app-shots.mjs into web/public/app
//
// Static files that keep the site's CSP: scripts and styles from the site only, nothing inline, no data: address. The frame
// and the look are web/src/shell and the home page's own drawings (web/src/abismo/art).
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ANGLER, ANGLER_BOX } from './src/abismo/art/angler.js';
import { FLOOR, SNOW } from './src/abismo/art/water.js';
import { T } from './src/abismo/copy.js';
import { repoFacts } from './src/abismo/facts.mjs';
import { beam } from './src/abismo/lib/light.js';
import { MANIFEST } from './src/app/address.js';
import { QR } from './src/app/qr.js';
import { ADDRESS, APP } from './src/app/text.js';
import { TRYIT } from './src/content.js';
import { LANGS, art, both, esc, fish, footer, head, header, squeeze, writeShell } from './src/shell/shell.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const common = { bundle: true, format: 'iife', target: ['es2020'], legalComments: 'none', logLevel: 'warning', minify: true };

// --- the manifest ----------------------------------------------------------------------------------------------------

/** The pictures the phone shows before it installs Baitline (dev/app-shots.mjs), one set per language, and their size. */
export const SHOTS = ['shot-lure', 'shot-start', 'shot-asks'];
export const shotFile = (name, lang) => (lang === 'en' ? name : `${name}-${lang}`);
export const SHOT_SIZE = [780, 1560];

/** One per language, both the same app (its `id`): the page points the phone at the one in its own language. */
export const manifest = (lang = 'en') => {
  const icon = (name, size, purpose) => ({ src: `/app/${name}.png`, sizes: `${size}x${size}`, type: 'image/png', purpose });
  return {
    id: '/app',
    name: 'Baitline',
    short_name: 'Baitline',
    description: APP.description[lang],
    lang,
    dir: 'ltr',
    start_url: '/app',
    scope: '/',
    display: 'standalone',
    background_color: '#06141B',
    theme_color: '#06141B',
    categories: ['education', 'security', 'utilities'],
    icons: [icon('icon-192', 192, 'any'), icon('icon-512', 512, 'any'), icon('icon-mask-512', 512, 'maskable'), icon('icon-mono-512', 512, 'monochrome')],
    screenshots: SHOTS.map((name, i) => ({ src: `/app/${shotFile(name, lang)}.png`, sizes: SHOT_SIZE.join('x'), type: 'image/png', form_factor: 'narrow', label: APP.shots[i][lang] })),
    shortcuts: [
      { name: APP.shortcuts.asks[lang], url: '/app#asks', icons: [icon('icon-192', 192, 'any')] },
      { name: APP.shortcuts.file[lang], url: '/check', icons: [icon('icon-192', 192, 'any')] },
    ],
    // GET, so there is no form for the server to receive: the worker takes the address apart before anything is asked for.
    share_target: { action: '/app', method: 'GET', enctype: 'application/x-www-form-urlencoded', params: { title: 'title', text: 'text', url: 'url' } },
    // Sharing again uses the window that is already open.
    launch_handler: { client_mode: ['navigate-existing', 'auto'] },
  };
};

// --- the page --------------------------------------------------------------------------------------------------------

/** What page.js needs from the home page and the extension, and nothing else of them: the verdicts and the reasons. */
export function appWords() {
  const K = T.check;
  const verdict = Object.fromEntries(['lure', 'one', 'clean', 'oneText', 'command', 'commandText', 'commandEnd', 'known', 'knownText', 'knownEnd'].map((k) => [k, K[k]]));
  return { verdict, reasons: repoFacts().reasons };
}
const wordsModule = () => ({
  name: 'baitline-app-words',
  setup(b) {
    b.onResolve({ filter: /^virtual:app-words$/ }, () => ({ path: 'app-words', namespace: 'app-words' }));
    b.onLoad({ filter: /.*/, namespace: 'app-words' }, () => ({ contents: JSON.stringify(appWords()), loader: 'json' }));
  },
});

/** One light level of the scene: the water, the sea floor, the rod and whoever holds it. */
const layer = (tone) => `<div class="layer ${tone}">
          <svg class="snow" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice" focusable="false">${SNOW}</svg>
          ${art([0, 0, 1600, 320], FLOOR, { tone, cls: 'floor' }).replace('viewBox', 'preserveAspectRatio="xMidYMax slice" viewBox')}
          <svg class="rod" focusable="false">${tone === 'dark' ? '<circle class="glow g2" r="1"/><circle class="glow g1" r="1"/>' : ''}<path class="rod-line"/></svg>
          <div class="monster">${art(ANGLER_BOX, ANGLER, { tone, cls: 'angler' })}</div>
        </div>`;

/** What the card is about: a video, a message or something the student saw (page.js marks which on its parent). */
const KIND = '<svg class="kind" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path class="k-video" d="M7 4.6v14.8c0 1 1.1 1.6 1.9 1.1l11.4-7.4c.8-.5.8-1.7 0-2.2L8.900 3.500C8.100 3 7 3.600 7 4.600Z"/><path class="k-words" d="M6 3.500h12a4 4 0 0 1 4 4v6a4 4 0 0 1-4 4h-6.500L6.700 21.300c-.8.6-1.7.1-1.7-.8v-3A4 4 0 0 1 2 13.500v-6a4 4 0 0 1 4-4Z"/><path class="k-seen" fill-rule="evenodd" d="M12 4.8c5 0 8.700 3.500 10.300 6.500.2.4.2.9 0 1.300-1.600 3-5.300 6.500-10.300 6.500S3.300 15.600 1.700 12.600c-.2-.4-.2-.9 0-1.300C3.300 8.300 7 4.800 12 4.800Zm0 3.400a3.800 3.800 0 1 0 0 7.600 3.800 3.800 0 0 0 0-7.600Z"/></svg>';
const firstLine = Object.fromEntries(LANGS.map((l) => [l, APP.bait[l].split('\n')[0]]));

const scene = () => `<div class="scene" id="scene" data-say="idle" aria-hidden="true">
        ${['dark', 'half', 'lit'].map(layer).join('\n        ')}
        <svg class="edge" viewBox="0 0 1600 100" preserveAspectRatio="none" focusable="false"><path d="M0 34C170 4 380 0 600 30C860 66 1060 84 1290 56C1430 39 1530 42 1600 52V101H0Z"/></svg>
        <div class="catch"><svg class="ring" viewBox="0 0 24 24" focusable="false"><circle cx="12" cy="12" r="8"/></svg><div class="catch-face"><p class="catch-from" data-kind="video">${KIND}<span id="catch-from">${both(APP.madeUp)}</span></p><p class="catch-says" id="catch-says">${both(firstLine)}</p></div></div>
        <div class="mate">${fish('curious', { every: true })}</div>
      </div>`;

/** The Share menu of a phone, with Baitline in the light of the small fish. Drawn for 720 by 640. */
function shareMenu() {
  const M = APP.menu;
  const at = { x: 362, y: 446 }, r = 104, lamp = { x: 596, y: 542 };
  const words = (v, x, y, cls) => LANGS.map((l) => `<text data-l="${l}" lang="${l}" class="${cls}" x="${x}" y="${y}">${esc(v[l])}</text>`).join('');
  const app = (i, x, d) => `<g transform="translate(${x} 432)"><circle class="m-app" r="50"/><path class="m-line" d="${d}"/></g>${words(M.apps[i], x, 520, 'm-name')}`;
  return `<svg class="menu-pic" viewBox="0 0 720 640" role="img" aria-labelledby="menu-alt-en menu-alt-es" focusable="false">
          ${LANGS.map((l) => `<title id="menu-alt-${l}" data-l="${l}" lang="${l}">${esc(M.alt[l])}</title>`).join('')}
          <defs><clipPath id="m-in"><rect x="58" y="22" width="532" height="566" rx="56"/></clipPath></defs>
          <rect class="m-phone" x="36" width="576" height="610" rx="78"/>
          <g clip-path="url(#m-in)">
            <path class="m-under" d="M58 22H590V588H58Z"/><path class="m-video" d="M58 22H590V196H58Z"/>
            <path class="m-play" d="M304 71v80c0 6 7 10 12 7l63-40c5-3 5-10 0-14l-63-40c-5-3-12 1-12 7Z"/>${words(firstLine, 92, 246, 'm-title')}
            <path class="m-sheet" d="M58 324a34 34 0 0 1 34-34H556a34 34 0 0 1 34 34V588H58Z"/>${words(M.share, 92, 350, 'm-share')}
            <path class="m-half" d="${beam(at, r * 1.16, lamp)}"/><path class="m-lit" d="${beam(at, r)}"/>
            ${app(0, 122, 'M-22 -12a10 10 0 0 1 10 -10H12a10 10 0 0 1 10 10V4a10 10 0 0 1 -10 10H-4L-16 24V14a10 10 0 0 1 -6 -9Z')}
            ${app(1, 242, 'M-14 -8V-14a7 7 0 0 1 7 -7H14a7 7 0 0 1 7 7V8a7 7 0 0 1 -7 7H9M-21 -1a7 7 0 0 1 7 -7H2a7 7 0 0 1 7 7V15a7 7 0 0 1 -7 7H-14a7 7 0 0 1 -7 -7Z')}
            <g transform="translate(362 432)"><circle class="m-ours" r="56"/><g transform="translate(-36 -38) scale(2.35)"><path class="m-hook" d="M20 13v7.5c0 8.6-12 8.6-12 0v-3l4.6 4"/><circle class="m-eye" cx="20" cy="8" r="4.4"/></g></g>
            <text class="m-name m-us" x="362" y="524">Baitline</text>
            ${app(2, 494, 'M-20 -14H20a5 5 0 0 1 5 5V13a5 5 0 0 1 -5 5H-20a5 5 0 0 1 -5 -5V-9a5 5 0 0 1 5 -5ZM-22 -10L0 6L22 -10')}
          </g>
          <g class="m-mate" transform="translate(716 496) scale(-0.62 0.62)">${fish('happy').replace(/<svg[^>]*>|<\/svg>/g, '')}</g>
        </svg>`;
}

/** A headline of two lines, in both languages. */
const lines = (h) => LANGS.map((l) => `<span data-l="${l}" lang="${l}">${h[l].map(esc).join(' <br>')}</span>`).join('');
const mark = (id, words, cls = 'link') => `<button type="button" class="${cls}" id="${id}">${both(words)}</button>`;

function page({ shell }) {
  const { link: L } = TRYIT;
  const D = APP;
  return `<!doctype html>
<!-- Written by web/app-page.mjs. The answers are drawn by /app/page.js (web/src/app/page.js); what is shared with this page
     is read in this browser, and only the id of a video or a post is ever sent. -->
<html lang="en" data-title-en="${esc(D.docTitle.en)}" data-title-es="${esc(D.docTitle.es)}">
${head({
  path: '/app', title: D.docTitle, description: D.description, shell, css: ['/app/app.css'], script: '/app/lang.js',
  more: ['<link rel="apple-touch-icon" href="/apple-touch-icon.png">', '<meta name="apple-mobile-web-app-title" content="Baitline">'],
})}
<body>
  ${header({ here: '/app' })}
  <main id="main" tabindex="-1">
    <section class="cast" aria-labelledby="app-h">
      ${scene()}
      <div class="say">
        <div class="start" id="start">
          <h1 id="app-h" tabindex="-1"><span class="not-iphone">${lines(D.h)}</span><span class="iphone">${lines(D.hIphone)}</span></h1>
          <p class="how not-iphone">${both(D.how)}</p>
          <p class="how iphone">${both(D.howIphone)}</p>
          <div class="get">
            <button type="button" class="btn" id="put" aria-expanded="false" aria-controls="put-how">${both(D.put.button)}</button>
            <div id="put-how"><p class="not-iphone">${both(D.put.menu)}</p><p class="iphone">${both(D.put.iphone)}</p></div>
            <p class="put-done" role="status">${both(D.put.done)}</p>
          </div>
          <div class="scan">
            <svg viewBox="-3 -3 ${QR.size + 6} ${QR.size + 6}" role="img" aria-labelledby="qr-en qr-es" focusable="false">${LANGS.map((l) => `<title id="qr-${l}" data-l="${l}" lang="${l}">${esc(D.scanAlt[l])}</title>`).join('')}<path class="qr-paper" d="M-3 -3H${QR.size + 3}V${QR.size + 3}H-3Z"/><path class="qr-ink" d="${QR.path}"/></svg>
            <p><b>${both(D.scan)}</b><span>${ADDRESS.replace('/', '<wbr>/')}</span></p>
          </div>
          <form id="box" novalidate>
            <label for="field"><span class="not-iphone">${both(D.field)}</span><span class="iphone">${both(D.fieldIphone)}</span></label>
            <div class="box">
              <input id="field" type="text" inputmode="url" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="go" maxlength="10000" placeholder="${esc(L.placeholder)}" aria-describedby="by-hand">
              <button type="submit" class="btn small-btn" id="go">${both(D.paste)}</button>
            </div>
            <p class="by-hand" id="by-hand" role="status" hidden>${both(D.byHand)}</p>
          </form>
          <p class="ways">${mark('example', D.example)}${mark('no-link', D.noLink)}</p>
          <details class="sent">
            <summary>${both(L.sent)}</summary>
            <p>${both(L.note)} ${LANGS.map((l) => `<a data-l="${l}" lang="${l}" href="/privacy.html#${l}-app">${esc(D.privacy[l])}</a>`).join('')}</p>
          </details>
          <noscript><p class="how">${both(D.noscript)}</p></noscript>
        </div>
        <div class="answer" id="answer" tabindex="-1"></div>
        <p class="visually-hidden" id="status" role="status"></p>
      </div>
    </section>
    <section class="wrap menu-part" aria-labelledby="menu-h">
      <div class="menu-say"><h2 id="menu-h">${both(D.menu.h)}</h2><p class="lead">${both(D.menu.p)}</p></div>
      ${shareMenu()}
    </section>
  </main>
  ${footer({ here: '/app' })}
  <script src="/app/page.js"></script>
</body>
</html>
`;
}

/** The page must keep the site's CSP: scripts from /app/ only, nothing inline, no data: address. Throws if not. */
export function assertCspSafe(html) {
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (m[2].trim()) throw new Error('/app: an inline script');
    if (!/\bsrc="\/app\/[\w-]+\.js"/.test(m[1])) throw new Error(`/app: a script from elsewhere: ${m[1]}`);
  }
  if (/<style\b|\sstyle\s*=/i.test(html)) throw new Error('/app: an inline style');
  if (/\son[a-z]+\s*=/i.test(html)) throw new Error('/app: an inline event handler');
  if (/data:/i.test(html.replace(/data-[\w-]+=/g, ''))) throw new Error('/app: a data: address');
}

/** Writes /app, its manifest and its worker into the built site (web/dist). Its pictures come from web/public. */
export async function buildApp(out, shell = writeShell(out)) {
  const dir = join(out, 'app');
  const src = join(HERE, 'src', 'app');
  mkdirSync(dir, { recursive: true });
  await build({ ...common, entryPoints: [join(src, 'head.js')], outfile: join(dir, 'lang.js') });
  await build({ ...common, entryPoints: [join(src, 'page.js')], plugins: [wordsModule()], outfile: join(dir, 'page.js') });
  const css = squeeze(readFileSync(join(src, 'app.css'), 'utf8'));
  if (/url\(|@import/.test(css)) throw new Error('/app: its stylesheet loads nothing; the fonts belong to the shell');
  writeFileSync(join(dir, 'app.css'), css);
  const html = page({ shell });
  assertCspSafe(html);
  writeFileSync(join(dir, 'index.html'), html);
  for (const l of LANGS) writeFileSync(join(out, MANIFEST[l]), `${JSON.stringify(manifest(l), null, 2)}\n`);

  // The worker keeps exactly these, and its name for the copy changes when any of them does.
  const files = { '/app': 'app/index.html', '/app/app.css': 'app/app.css', '/app/lang.js': 'app/lang.js', '/app/page.js': 'app/page.js' };
  for (const address of [shell.css, shell.fonts.text, shell.fonts.display]) files[address] = address.slice(1);
  const print = createHash('sha256');
  for (const file of Object.values(files)) print.update(readFileSync(join(out, file)));
  const define = { __FILES__: JSON.stringify(Object.keys(files)), __VERSION__: JSON.stringify(print.digest('hex').slice(0, 12)) };
  await build({ ...common, entryPoints: [join(src, 'worker.js')], define, outfile: join(out, 'app-sw.js') });
  return dir;
}

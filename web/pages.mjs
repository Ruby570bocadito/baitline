// The two pages beside the site, written into web/dist by web/vite.site.config.mjs once the site is built:
//
//   /demo  A test page that imitates a YouTube video and runs the extension's real scripts on it: extension/src/content.ts
//          and extension/src/bridge.ts, bundled unchanged with esbuild for a normal web page. The content script gets a
//          stand-in for the one chrome.* call it makes on a page (web/src/demo/chrome.js, injected as its `chrome`) and
//          the census list as the extension's build makes it, here with only the made-up test id (extension/dist is not
//          needed, so a fresh clone builds the site). The made-up videos are web/src/demo/videos.js.
//   /week  The lure of the week as an A4 sheet in English and Spanish, written from data.json with the same words as the
//          card on the site (web/src/week/card.js), and with the creature of its kind (web/src/abismo/art).
//
// Both are static files that keep the site's CSP: scripts from the site only, styles in files, no data: URLs. Every
// address is absolute (/demo/…), so /demo and /demo/ load the same page (see the rewrites in vercel.json). The frame
// around them (header, footer, fonts, colours, fish) is web/src/shell.
import { build } from 'esbuild';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHEST, CHEST_BOX } from './src/abismo/art/chest.js';
import { JELLY, JELLY_BOX } from './src/abismo/art/jelly.js';
import { nest } from './src/abismo/art/util.js';
import { beam } from './src/abismo/lib/light.js';
import { C, DEMO, WEEK } from './src/content.js';
import { VIDEOS, plain } from './src/demo/videos.js';
import { LANGS, art, both, esc, fish, footer, head, header, hook, langSwitch, pick, squeeze, writeShell } from './src/shell/shell.mjs';
import { lureCard } from './src/week/card.js';
import { scoreVideo } from '../src/signals.ts';
import { censusKey, TEST_VIDEO_ID } from '../extension/src/census.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
/** A page's own stylesheet, without its comments. It loads nothing: the fonts belong to the shell. */
function ownCss(path) {
  const css = squeeze(readFileSync(path, 'utf8'));
  if (/url\(|@import/.test(css)) throw new Error(`${path} loads something`);
  return css;
}

const common = { bundle: true, format: 'iife', target: ['es2020'], legalComments: 'none', logLevel: 'warning' };

// --- /demo -----------------------------------------------------------------------------------------------------------

/** The census list the content script imports from ../dist/census.json: the made-up test id only, as every build of
 *  the extension carries it. None of the videos of the test page is on it. */
const censusList = (hashes) => ({
  name: 'baitline-census-list',
  setup(b) {
    b.onResolve({ filter: /(^|[\\/])dist[\\/]census\.json$/ }, () => ({ path: 'census.json', namespace: 'census-list' }));
    b.onLoad({ filter: /.*/, namespace: 'census-list' }, () => ({ contents: JSON.stringify({ generatedAt: '', hashes }), loader: 'json' }));
  },
});

/** Each made-up video must get the verdict its kind promises, or the page would show something else than it says. */
function checkVideos() {
  const WANT = { lure: 'lure', one: 'suspicious', fair: 'clean' };
  for (const v of VIDEOS) {
    for (const lang of LANGS) {
      const got = scoreVideo(v[lang].title, plain(v[lang].description)).verdict;
      if (got !== WANT[v.kind]) {
        throw new Error(`/demo: the made-up video ${v.id} (${lang}) should score "${WANT[v.kind]}" and scores "${got}"; change its words in web/src/demo/videos.js`);
      }
    }
  }
}

function demoPage({ shell, credit }) {
  const photo = '/img/bluefox-vibrotail-jig-fishing-lure-29-gr';
  const steps = DEMO.steps.map((s) => `<li><span>${both(s)}<span class="step-state visually-hidden">, ${both(DEMO.done)}</span></span></li>`).join('\n              ');
  const videos = VIDEOS.map(
    (v) => `<button type="button" data-video="${v.id}" aria-pressed="false"><b>${both(DEMO.videos[v.kind].name)}</b><span>${both(DEMO.videos[v.kind].hint)}</span></button>`,
  ).join('\n              ');
  return `<!doctype html>
<!-- Written by web/pages.mjs. The page that imitates YouTube is drawn by /demo/page.js (web/src/demo/demo.js); the
     Baitline warning, the note and the choice by a held link are drawn by the extension's own content script. -->
<html lang="en" dark data-title-en="${esc(DEMO.docTitle.en)}" data-title-es="${esc(DEMO.docTitle.es)}">
${head({ path: '/demo', title: DEMO.docTitle, description: DEMO.description, shell, css: ['/demo/demo.css', '/demo/content.css'], script: '/demo/lang.js' })}
<body>
  ${header()}
  <main id="main" tabindex="-1">
    <div class="wrap">
      <section class="intro">
        <div class="intro-say">
          <h1 id="demo-h">${both(DEMO.h1)}</h1>
          <p class="fake shout">${both(DEMO.h1Fake)}</p>
        </div>
        <div class="intro-side">
          <p class="lead">${both(DEMO.lead)}</p>
          <p class="phone">${both(DEMO.phone)}</p>
          <noscript><p class="phone">${both(DEMO.noscript)}</p></noscript>
        </div>
      </section>
      <div class="demo-grid">
        <section class="stage" aria-labelledby="stage-label">
          <div class="mate bob" id="mate" aria-hidden="true">${fish('alarmed', { every: true })}</div>
          <p class="stage-bar" id="stage-label">${both(DEMO.stage)}</p>
          <div class="stage-body">
            <ytd-app>
              <ytd-watch-flexy video-id="">
                <div id="columns"><div id="primary"><div id="primary-inner">
                  <div id="player"><div id="movie_player">
                    <img src="${photo}-1024.jpg" srcset="${photo}-640.jpg 640w, ${photo}-1024.jpg 1024w, ${photo}-1600.jpg 1600w, ${photo}.jpg 1920w" sizes="(max-width: 1100px) calc(100vw - 56px), 60vw" alt="" width="1920" height="767" fetchpriority="high">
                    <span class="yt-play" aria-hidden="true"></span>
                    <span class="yt-progress" aria-hidden="true"></span>
                  </div></div>
                  <div id="below">
                    <ytd-watch-metadata data-ui>
                      <div id="above-the-fold">
                        <div id="title"><h2 id="yt-title"></h2></div>
                        <div id="top-row">
                          <span class="yt-avatar" aria-hidden="true"></span>
                          <div class="yt-channel"><b id="yt-channel"></b> <span id="yt-subscribers"></span></div>
                          <span class="yt-pill" id="subscribe" aria-hidden="true"></span>
                          <span class="yt-pill soft" aria-hidden="true"><span id="yt-likes"></span></span>
                        </div>
                        <div id="bottom-row">
                          <div id="description">
                            <div id="description-inner">
                              <div id="info"></div>
                              <ytd-text-inline-expander id="description-inline-expander">
                                <div id="expanded" hidden><yt-attributed-string><span id="expanded-text"></span></yt-attributed-string><button class="more" type="button" id="collapse" aria-expanded="true"></button></div>
                                <div id="snippet"><yt-attributed-string id="snippet-text"></yt-attributed-string><button class="more" type="button" id="expand" aria-expanded="false"></button></div>
                              </ytd-text-inline-expander>
                            </div>
                          </div>
                        </div>
                      </div>
                    </ytd-watch-metadata>
                    <ytd-comments id="comments" data-ui>
                      <h3 id="comments-header"></h3>
                      <ytd-item-section-renderer id="sections"><div id="contents"></div></ytd-item-section-renderer>
                    </ytd-comments>
                  </div>
                </div></div></div>
              </ytd-watch-flexy>
            </ytd-app>
          </div>
        </section>
        <aside class="panel">
          <section>
            <h2>${both(DEMO.stepsTitle)}</h2>
            <ol class="steps" id="steps">
              ${steps}
            </ol>
          </section>
          <section>
            <h2 id="videos-h">${both(DEMO.videosTitle)}</h2>
            <div class="videos" id="videos" role="group" aria-labelledby="videos-h">
              ${videos}
            </div>
          </section>
          <section>
            <h2>${both(DEMO.realTitle)}</h2>
            <p class="real">${both(DEMO.real)}</p>
            <p class="panel-links"><a class="btn" href="/#extension">${both(DEMO.install)}</a><a class="link" href="/">${both(DEMO.back)}</a></p>
          </section>
        </aside>
      </div>
      <p class="credit small">${both(DEMO.photo)}: <a href="${esc(credit.page)}" target="_blank" rel="noreferrer">${esc(credit.credit)}</a></p>
    </div>
  </main>
  ${footer({ here: '/demo' })}
  <p id="announce" class="visually-hidden" role="status" aria-live="polite"></p>
  <div class="toast" id="toast" hidden><p id="toast-text" aria-hidden="true"></p><button type="button" id="toast-close">×</button></div>
  <script src="/demo/page.js"></script>
  <script src="/demo/content.js"></script>
  <script src="/demo/bridge.js"></script>
</body>
</html>
`;
}

async function buildDemo(out, shell) {
  checkVideos();
  const dir = join(out, 'demo');
  mkdirSync(dir, { recursive: true });
  const hashes = [await censusKey(TEST_VIDEO_ID)];
  const extension = (name) =>
    `/* The Baitline extension's ${name === 'content' ? 'content script' : 'page bridge'} (extension/src/${name}.ts), bundled unchanged for the test page at /demo by web/pages.mjs${name === 'content' ? ', with a stand-in for chrome.i18n and chrome.storage (web/src/demo/chrome.js)' : ''}. */`;
  await build({ ...common, entryPoints: [join(HERE, 'src', 'page-head.js')], minify: true, outfile: join(dir, 'lang.js') });
  await build({ ...common, entryPoints: [join(HERE, 'src', 'demo', 'demo.js')], minify: true, outfile: join(dir, 'page.js') });
  await build({
    ...common,
    entryPoints: [join(ROOT, 'extension', 'src', 'content.ts')],
    inject: [join(HERE, 'src', 'demo', 'chrome.js')],
    plugins: [censusList(hashes)],
    banner: { js: extension('content') },
    outfile: join(dir, 'content.js'),
  });
  await build({ ...common, entryPoints: [join(ROOT, 'extension', 'src', 'bridge.ts')], banner: { js: extension('bridge') }, outfile: join(dir, 'bridge.js') });
  copyFileSync(join(ROOT, 'extension', 'content.css'), join(dir, 'content.css'));
  writeFileSync(join(dir, 'demo.css'), ownCss(join(HERE, 'src', 'demo', 'demo.css')));
  const credits = read(join(HERE, 'public', 'img', 'credits.json'));
  const credit = (credits.assets ?? credits).find((c) => /bluefox-vibrotail/.test(c.file ?? ''));
  if (!credit) throw new Error('/demo: the credit of the player photo is missing from web/public/img/credits.json');
  writeFileSync(join(dir, 'index.html'), demoPage({ shell, credit }));
}

// --- /week -----------------------------------------------------------------------------------------------------------

// The creature of each kind of lure, as on the home page: a loot chest with teeth for free cheats, and the jellyfish
// that wants your name and password for free Robux, V-Bucks or skins.
const CREATURES = {
  chest: {
    box: CHEST_BOX, svg: nest(CHEST, ['c-lid', 'c-tongue', 'c-lock']),
    alt: { en: 'A treasure chest with teeth, a long tongue and a padlock', es: 'Un cofre del tesoro con dientes, una lengua larga y un candado' },
  },
  jelly: {
    box: JELLY_BOX, svg: nest(JELLY, ['j-bell', 'j-arms', 'j-arms-b']),
    alt: { en: 'A jellyfish full of coins; its arms hold a user name, a password and a QR code', es: 'Una medusa llena de monedas; sus brazos sujetan un usuario, una contraseña y un código QR' },
  },
};
const creatureOf = (promise) => (/generator|skins|nitro/i.test(promise ?? '') ? 'jelly' : 'chest');

function sheet(lang, data, example) {
  const card = lureCard(lang, data.week, example);
  const dates = new Intl.DateTimeFormat(lang === 'es' ? 'es-ES' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const week = data.week?.weekFrom && data.week?.weekTo ? WEEK.week[lang](dates.formatRange(new Date(data.week.weekFrom), new Date(data.week.weekTo))) : '';
  const census = data.census?.generatedAt ? WEEK.census[lang](dates.format(new Date(data.census.generatedAt))) : '';
  // The labels of the signs have typewriter quotes in English; on paper they are the printer's, as the Spanish ones are.
  const quotes = (text) => (lang === 'en' ? text.replace(/"([^"]*)"/g, '“$1”') : text);
  const list = (items, tag = 'ul') => `<${tag}>${items.map((i) => `<li>${esc(quotes(i))}</li>`).join('')}</${tag}>`;
  // "Infostealer: a program that…": the word in bold, so it can be found from the back of the room.
  const words = (items) => `<ul>${items.map((i) => `<li>${esc(i).replace(/^([^:]{2,40}:)/, '<b>$1</b>')}</li>`).join('')}</ul>`;
  const help = esc(WEEK.helpLink);
  const tutor = esc(pick(WEEK.tutor, lang)).replace(help, `<a href="/#help">${help}</a>`);
  const creature = CREATURES[creatureOf(card.example ? null : data.week?.promise)];
  return `<article class="sheet on-light" data-l="${lang}" lang="${lang}" aria-labelledby="sheet-${lang}">
      <div class="sheet-top">
        <h1 id="sheet-${lang}">${esc(card.heading)}</h1>
        <p class="sheet-week">${esc(week)}</p>
        <p class="sheet-label">${esc(card.labels.title)}</p>
        <p class="sheet-title"><mark>${esc(card.title.replace(/ ·/g, '\u00a0·'))}</mark></p>
        <p class="sheet-note">${esc(card.note ?? pick(WEEK.example, lang))}</p>
        <p class="sheet-brand">${hook()}Baitline</p>
        ${art(creature.box, creature.svg, { tone: 'on-bright', cls: 'creature', label: pick(creature.alt, lang) })}
      </div>
      <dl class="sheet-list">
        <div class="promised"><dt>${esc(card.labels.promised)}</dt><dd>${esc(card.promised)}</dd></div>
        <div class="hooks"><dt>${esc(card.labels.hook)}</dt><dd>${card.hookLead ? `${esc(card.hookLead)}${list(card.signs)}` : esc(quotes(card.hookText))}</dd></div>
        <div class="say"><dt>${esc(card.labels.say)}</dt><dd>${esc(card.say)}</dd></div>
        <div class="ask"><dt>${esc(card.labels.questions)}</dt><dd>${list(card.questions, 'ol')}</dd></div>
        <div class="words"><dt>${esc(card.labels.glossary)}</dt><dd>${words(card.glossary)}</dd></div>
      </dl>
      <aside class="tutor" aria-labelledby="tutor-${lang}"><h2 id="tutor-${lang}">${esc(pick(WEEK.tutorTitle, lang))}</h2><p>${tutor}</p></aside>
      <div class="sheet-foot"><p>${esc(pick(WEEK.notAntivirus, lang))}</p><p>${esc(census)}</p><p>${esc(pick(WEEK.share, lang))}</p></div>
    </article>`;
}

/** The torch behind the sheet: its light is wider than the paper, so it shows all round it. Drawn for 1440 pixels. */
const LIGHT = { box: [0, 0, 1440, 1088], lamp: { x: 104, y: 62 }, at: { x: 742, y: 622 } };
const torch = () => `<svg class="beam" viewBox="${LIGHT.box.join(' ')}" preserveAspectRatio="xMinYMin slice" aria-hidden="true" focusable="false"><path class="half" d="${beam(LIGHT.at, 690, LIGHT.lamp)}"/><path class="lit" d="${beam(LIGHT.at, 628)}"/></svg>`;

function weekPage({ shell, data, example }) {
  // Without JavaScript the English sheet shows and prints, and the language and the print button stay hidden.
  const print = `<button type="button" class="btn small-btn" data-print hidden>${both(C.schools.print)}</button>`;
  return `<!doctype html>
<!-- Written by web/pages.mjs from web/src/data/data.json (the census copied by web/sync-data.mjs): the lure-of-the-week
     card of the site (web/src/week/card.js) in English and Spanish, and its print stylesheet (one A4 page). -->
<html lang="en" data-title-en="${esc(WEEK.docTitle.en)}" data-title-es="${esc(WEEK.docTitle.es)}">
${head({ path: '/week', title: WEEK.docTitle, description: WEEK.description, shell, css: ['/week/week.css'], script: '/week/week.js' })}
<body>
  ${header({ here: '/week', langs: `<div hidden>${langSwitch()}</div>`, extra: print })}
  <main id="main" tabindex="-1">
    <div class="wrap desk">
      ${torch()}
      <div class="mate bob" aria-hidden="true">${fish('curious')}</div>
    ${LANGS.map((l) => sheet(l, data, example)).join('\n    ')}
    </div>
  </main>
  ${footer({ here: '/week' })}
</body>
</html>
`;
}

async function buildWeek(out, shell) {
  const dir = join(out, 'week');
  mkdirSync(dir, { recursive: true });
  // What the site's own card reads: written by web/sync-data.mjs, which npm run web:build runs first.
  const data = read(join(HERE, 'src', 'data', 'data.json'));
  const [example] = read(join(HERE, 'src', 'data', 'specimens.json'));
  await build({ ...common, entryPoints: [join(HERE, 'src', 'week', 'week.js')], minify: true, outfile: join(dir, 'week.js') });
  writeFileSync(join(dir, 'week.css'), ownCss(join(HERE, 'src', 'week', 'week.css')));
  writeFileSync(join(dir, 'index.html'), weekPage({ shell, data, example }));
}

/** Writes /demo and /week into the built site, and the frame they share with /check (web/src/shell). */
export async function buildPages(out) {
  const shell = writeShell(out);
  await buildDemo(out, shell);
  await buildWeek(out, shell);
}

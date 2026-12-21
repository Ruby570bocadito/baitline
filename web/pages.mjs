// The two pages beside the site, written into web/dist by web/vite.site.config.mjs once the site is built:
//
//   /demo  A test page that imitates a YouTube video and runs the extension's real scripts on it: extension/src/content.ts
//          and extension/src/bridge.ts, bundled unchanged with esbuild for a normal web page. The content script gets a
//          stand-in for the one chrome.* call it makes on a page (web/src/demo/chrome.js, injected as its `chrome`) and
//          the census list as the extension's build makes it, here with only the made-up test id (extension/dist is not
//          needed, so a fresh clone builds the site). The made-up videos are web/src/demo/videos.js.
//   /week  The lure of the week as an A4 sheet in English and Spanish, written from data.json with the same words as the
//          card on the site (web/src/week/card.js).
//
// Both are static files that keep the site's CSP: scripts from the site only, styles in files, no data: URLs. Every
// address is absolute (/demo/…), so /demo and /demo/ load the same page (see the rewrites in vercel.json).
import { build } from 'esbuild';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { C, DEMO, WEEK } from './src/content.js';
import { lureCard } from './src/week/card.js';
import { VIDEOS, plain } from './src/demo/videos.js';
import { scoreVideo } from '../src/signals.ts';
import { censusKey, TEST_VIDEO_ID } from '../extension/src/census.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const SITE = 'https://baitline.vercel.app';
const LANGS = ['en', 'es'];

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const pick = (v, lang) => (v == null ? '' : typeof v === 'string' ? v : (v[lang] ?? v.en));
/** A text in both languages; the page's stylesheet shows the one marked on <html> (page-head.js, week.js). */
const both = (v) => LANGS.map((l) => `<span data-l="${l}" lang="${l}">${esc(pick(v, l))}</span>`).join('');
const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
/** A page's stylesheet with the site's Archivo file in its @font-face (url('%ARCHIVO%')); fails if it has none. */
function withFont(css, font) {
  if (!css.includes("url('%ARCHIVO%')")) throw new Error("a page stylesheet lost its url('%ARCHIVO%')");
  return css.replaceAll("url('%ARCHIVO%')", `url('${font}')`);
}

const common = { bundle: true, format: 'iife', target: ['es2020'], legalComments: 'none', logLevel: 'warning' };

/** The head of either page: title and description in English (page-head.js and week.js swap the title), the icon, the
 *  share image, the first font and the stylesheets. */
function head({ path, title, description, font, css, script }) {
  return `<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title.en)}</title>
  <meta name="description" content="${esc(description.en)}">
  <meta name="theme-color" content="#0F0F0F">
  <meta name="referrer" content="strict-origin">
  <link rel="canonical" href="${SITE}${path}">
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <meta property="og:type" content="website">
  <meta property="og:title" content="${esc(title.en)}">
  <meta property="og:description" content="${esc(description.en)}">
  <meta property="og:url" content="${SITE}${path}">
  <meta property="og:image" content="${SITE}/og.png">
  <meta name="twitter:card" content="summary_large_image">
  <link rel="preload" href="${font}" as="font" type="font/woff2" crossorigin>
${css.map((href) => `  <link rel="stylesheet" href="${href}">`).join('\n')}
  <script src="${script}"></script>
</head>`;
}

// The group's name is the visible language's word only: the label is visually hidden, not hidden, so the other
// language's word (display: none) stays out of the name.
const langSwitch = () => `<div class="lang" role="group" aria-labelledby="lang-label">
        <span id="lang-label" class="visually-hidden">${both(C.nav.lang)}</span>
        <button type="button" data-set-lang="en" lang="en" aria-pressed="false">EN</button><button type="button" data-set-lang="es" lang="es" aria-pressed="false">ES</button>
      </div>`;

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

function demoPage({ font, credit }) {
  const photo = '/img/bluefox-vibrotail-jig-fishing-lure-29-gr';
  const steps = DEMO.steps.map((s) => `<li><span>${both(s)}<span class="step-state visually-hidden">, ${both(DEMO.done)}</span></span></li>`).join('\n              ');
  const videos = VIDEOS.map(
    (v) => `<button type="button" data-video="${v.id}" aria-pressed="false"><b>${both(DEMO.videos[v.kind].name)}</b><span>${both(DEMO.videos[v.kind].hint)}</span></button>`,
  ).join('\n              ');
  return `<!doctype html>
<!-- Written by web/pages.mjs. The page that imitates YouTube is drawn by /demo/page.js (web/src/demo/demo.js); the
     Baitline warning, the note and the choice by a held link are drawn by the extension's own content script. -->
<html lang="en" dark data-title-en="${esc(DEMO.docTitle.en)}" data-title-es="${esc(DEMO.docTitle.es)}">
${head({ path: '/demo', title: DEMO.docTitle, description: DEMO.description, font, css: ['/demo/demo.css', '/demo/content.css'], script: '/demo/lang.js' })}
<body>
  <header class="top">
    <div class="top-in">
      <a class="brand" href="/">Baitline</a>
      ${langSwitch()}
    </div>
  </header>
  <main>
    <div class="wrap">
      <section class="intro">
        <h1 id="demo-h">${both(DEMO.h1)} <span class="fake">${both(DEMO.h1Fake)}</span></h1>
        <div class="intro-side">
          <p class="lead">${both(DEMO.lead)}</p>
          <p class="phone">${both(DEMO.phone)}</p>
          <noscript><p class="phone">${both(DEMO.noscript)}</p></noscript>
        </div>
      </section>
      <div class="demo-grid">
        <section class="stage" aria-labelledby="stage-label">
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
                    <ytd-watch-metadata>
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
                    <ytd-comments id="comments">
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
            <p class="panel-links"><a href="/#extension">${both(DEMO.install)}</a><a href="/">${both(DEMO.back)}</a></p>
          </section>
        </aside>
      </div>
      <p class="credit">${both(DEMO.photo)}: <a href="${esc(credit.page)}" target="_blank" rel="noreferrer">${esc(credit.credit)}</a></p>
    </div>
  </main>
  <p id="announce" class="visually-hidden" role="status" aria-live="polite"></p>
  <div class="toast" id="toast" hidden><p id="toast-text" aria-hidden="true"></p><button type="button" id="toast-close">×</button></div>
  <script src="/demo/page.js"></script>
  <script src="/demo/content.js"></script>
  <script src="/demo/bridge.js"></script>
</body>
</html>
`;
}

async function buildDemo(out, font) {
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
  writeFileSync(join(dir, 'demo.css'), withFont(readFileSync(join(HERE, 'src', 'demo', 'demo.css'), 'utf8'), font));
  const credits = read(join(HERE, 'public', 'img', 'credits.json'));
  const credit = (credits.assets ?? credits).find((c) => /bluefox-vibrotail/.test(c.file ?? ''));
  if (!credit) throw new Error('/demo: the credit of the player photo is missing from web/public/img/credits.json');
  writeFileSync(join(dir, 'index.html'), demoPage({ font, credit }));
}

// --- /week -----------------------------------------------------------------------------------------------------------

function sheet(lang, data, example) {
  const card = lureCard(lang, data.week, example);
  const dates = new Intl.DateTimeFormat(lang === 'es' ? 'es-ES' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const week = data.week?.weekFrom && data.week?.weekTo ? WEEK.week[lang](dates.formatRange(new Date(data.week.weekFrom), new Date(data.week.weekTo))) : '';
  const census = data.census?.generatedAt ? WEEK.census[lang](dates.format(new Date(data.census.generatedAt))) : '';
  const list = (items) => `<ul>${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`;
  const help = esc(WEEK.helpLink);
  const tutor = esc(pick(WEEK.tutor, lang)).replace(help, `<a href="/#help">${help}</a>`);
  return `<article class="sheet" data-l="${lang}" lang="${lang}" aria-labelledby="sheet-${lang}">
      <div class="sheet-head"><p class="sheet-brand">Baitline</p><p>${esc(week)}</p></div>
      <h1 id="sheet-${lang}">${esc(card.heading)}</h1>
      <p class="sheet-label">${esc(card.labels.title)}</p>
      <p class="sheet-title">${esc(card.title)}</p>
      ${card.note ? `<p class="sheet-note">${esc(card.note)}</p>` : `<p class="sheet-note">${esc(pick(WEEK.example, lang))}</p>`}
      <dl class="sheet-list">
        <div><dt>${esc(card.labels.promised)}</dt><dd>${esc(card.promised)}</dd></div>
        <div><dt>${esc(card.labels.hook)}</dt><dd>${card.hookLead ? `${esc(card.hookLead)}${list(card.signs)}` : esc(card.hookText)}</dd></div>
        <div class="say"><dt>${esc(card.labels.say)}</dt><dd>${esc(card.say)}</dd></div>
        <div><dt>${esc(card.labels.questions)}</dt><dd>${list(card.questions)}</dd></div>
        <div><dt>${esc(card.labels.glossary)}</dt><dd>${list(card.glossary)}</dd></div>
      </dl>
      <aside class="tutor" aria-labelledby="tutor-${lang}"><h2 id="tutor-${lang}">${esc(pick(WEEK.tutorTitle, lang))}</h2><p>${tutor}</p></aside>
      <div class="sheet-foot"><p>${esc(pick(WEEK.notAntivirus, lang))}</p><p>${esc(census)}</p><p>${esc(pick(WEEK.share, lang))}</p></div>
    </article>`;
}

function weekPage({ font, data, example }) {
  return `<!doctype html>
<!-- Written by web/pages.mjs from web/src/data/data.json (the census copied by web/sync-data.mjs): the lure-of-the-week
     card of the site (web/src/week/card.js) in English and Spanish, and its print stylesheet (one A4 page). -->
<html lang="en" data-title-en="${esc(WEEK.docTitle.en)}" data-title-es="${esc(WEEK.docTitle.es)}">
${head({ path: '/week', title: WEEK.docTitle, description: WEEK.description, font, css: ['/week/week.css'], script: '/week/week.js' })}
<body>
  <header class="top">
    <div class="top-in">
      <a class="brand" href="/">Baitline</a>
      <div hidden>${langSwitch()}</div>
      <button type="button" class="btn" data-print hidden>${both(C.schools.print)}</button>
    </div>
  </header>
  <main>
    ${LANGS.map((l) => sheet(l, data, example)).join('\n    ')}
    <p class="after"><a href="/#help">${both(C.hero.downloaded)}</a><a href="/">${both(WEEK.back)}</a></p>
  </main>
</body>
</html>
`;
}

async function buildWeek(out, font) {
  const dir = join(out, 'week');
  mkdirSync(dir, { recursive: true });
  // What the site's own card reads: written by web/sync-data.mjs, which npm run web:build runs first.
  const data = read(join(HERE, 'src', 'data', 'data.json'));
  const [example] = read(join(HERE, 'src', 'data', 'specimens.json'));
  await build({ ...common, entryPoints: [join(HERE, 'src', 'week', 'week.js')], minify: true, outfile: join(dir, 'week.js') });
  writeFileSync(join(dir, 'week.css'), withFont(readFileSync(join(HERE, 'src', 'week', 'week.css'), 'utf8'), font));
  writeFileSync(join(dir, 'index.html'), weekPage({ font, data, example }));
}

/** Writes /demo and /week into the built site. `font` is the address of the site's Archivo file (latin). */
export async function buildPages(out, { font }) {
  await buildDemo(out, font);
  await buildWeek(out, font);
}

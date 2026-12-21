// /check, "Downloaded it already?": written into web/dist/check after the site is built (web/pages.mjs does the same
// for /demo and /week). Two parts, in English and Spanish:
//   1. Check the file: a worker reads the chosen file's bytes in the browser (web/src/check/: fingerprint, real type,
//      an archive's list, a program's build, filler, indicator words) and the page says what it is, in plain words.
//      Nothing is run, unpacked or uploaded; VirusTotal and MalwareBazaar get the fingerprint only when clicked.
//   2. Did you open it? Four questions, then the steps in order (web/src/check/steps.js), printable on one A4 page.
//
//   node web/check-page.mjs [dist folder]      (after vite build; default web/dist)
//
// Static files that keep the site's CSP: scripts and styles from the site only (/check/lang.js in <head>, page.js at
// the end of <body>, worker.js started by page.js), no inline script or style, no data: URL. Every address is absolute
// (/check/…), so /check and /check/ load the same page.
import { build } from 'esbuild';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHOICES } from './src/check/steps.js';
import { T } from './src/check/text.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const SITE = 'https://baitline.vercel.app';
const LANGS = ['en', 'es'];
const ARCHIVO = /^archivo-latin-standard-normal-[\w-]+\.woff2$/;
const MONO = /^space-mono-latin-400-normal-[\w-]+\.woff2$/;

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
/** A text in both languages; the stylesheet shows the one marked on <html> by lang.js (web/src/page-head.js). */
const both = (v) => LANGS.map((l) => `<span data-l="${l}" lang="${l}">${esc(v[l])}</span>`).join('');

/** The address of a font file of the built site, by its name pattern. */
function fontIn(out, pattern) {
  const dir = join(out, 'static');
  const name = existsSync(dir) ? readdirSync(dir).find((f) => pattern.test(f)) : undefined;
  if (!name) throw new Error(`/check: no font matching ${pattern} in ${dir}; build the site first (npm run web:build)`);
  return `/static/${name}`;
}

function head({ font }) {
  const title = T.page.docTitle;
  const description = T.page.description;
  return `<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title.en)}</title>
  <meta name="description" content="${esc(description.en)}">
  <meta name="theme-color" content="#0F0F0F">
  <meta name="referrer" content="strict-origin">
  <link rel="canonical" href="${SITE}/check">
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <meta property="og:type" content="website">
  <meta property="og:title" content="${esc(title.en)}">
  <meta property="og:description" content="${esc(description.en)}">
  <meta property="og:url" content="${SITE}/check">
  <meta property="og:image" content="${SITE}/og.png">
  <meta name="twitter:card" content="summary_large_image">
  <link rel="preload" href="${font}" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="/check/check.css">
  <script src="/check/lang.js"></script>
</head>`;
}

// The group's name is the visible language's word only (the label is visually hidden, the other word display: none).
const langSwitch = () => `<div class="lang" role="group" aria-labelledby="lang-label">
        <span id="lang-label" class="visually-hidden">${both(T.page.lang)}</span>
        <button type="button" data-set-lang="en" lang="en" aria-pressed="false">EN</button><button type="button" data-set-lang="es" lang="es" aria-pressed="false">ES</button>
      </div>`;

/** One of the four questions: a group of radio buttons, or of checkboxes for the accounts. */
function question(name) {
  const q = T.part2.q[name];
  const type = name === 'accounts' ? 'checkbox' : 'radio';
  const hint = q.hint ? `\n                <p class="hint" id="${name}-hint">${both(q.hint)}</p>` : '';
  const options = CHOICES[name].map((v) => `<label class="opt"><input type="${type}" name="${name}" value="${v}"><span>${both(q.options[v])}</span></label>`);
  return `<fieldset${q.hint ? ` aria-describedby="${name}-hint"` : ''}>
                <legend>${both(q.legend)}</legend>${hint}
                ${options.join('\n                ')}
              </fieldset>`;
}

function page({ font }) {
  const P = T.page;
  return `<!doctype html>
<!-- Written by web/check-page.mjs. Part 1 is drawn by /check/page.js (web/src/check/page.js) with the report of
     /check/worker.js (web/src/check/worker.js), which reads the chosen file in this browser and sends nothing. -->
<html lang="en" data-title-en="${esc(P.docTitle.en)}" data-title-es="${esc(P.docTitle.es)}">
${head({ font })}
<body>
  <header class="top">
    <div class="top-in">
      <a class="brand" href="/">Baitline</a>
      ${langSwitch()}
    </div>
  </header>
  <main id="main">
    <div class="wrap">
      <section class="intro" aria-labelledby="check-h">
        <h1 id="check-h">${both(P.h1)}</h1>
        <div class="intro-side">
          <p class="lead">${both(P.lead)}</p>
          <nav aria-labelledby="jump-label">
            <span id="jump-label" class="visually-hidden">${both(P.jump)}</span>
            <ul class="jump">
              <li><a href="#part1"><b aria-hidden="true">1</b>${both(P.jump1)}</a></li>
              <li><a href="#part2"><b aria-hidden="true">2</b>${both(P.jump2)}</a></li>
            </ul>
          </nav>
          <noscript><p class="message">${both(P.noscript)}</p></noscript>
        </div>
      </section>
      <section class="part" id="part1" aria-labelledby="part1-h">
        <div class="part-head">
          <span class="part-n" aria-hidden="true">1</span>
          <h2 id="part1-h"><span class="visually-hidden">1. </span>${both(T.part1.title)}</h2>
        </div>
        <div class="part-body">
          <p class="part-intro">${both(T.part1.intro)}</p>
          <div class="drop" id="drop">
            <div class="drop-row">
              <input type="file" id="file" class="visually-hidden">
              <label for="file" class="btn">${both(T.part1.choose)}</label>
              <span class="or">${both(T.part1.drop)}</span>
            </div>
            <p class="drag-now" aria-hidden="true">${both(T.part1.dropNow)}</p>
            <p class="where">${both(T.part1.where)}</p>
          </div>
          <div class="busy" id="busy" hidden>
            <div class="busy-row">
              <p class="busy-name" id="busy-name"></p>
              <span class="busy-pct" id="bar-text" aria-hidden="true"></span>
              <button type="button" class="btn-ghost" id="stop">${both(T.part1.stop)}</button>
            </div>
            <progress id="bar" max="100" value="0" aria-labelledby="bar-label"></progress>
            <span id="bar-label" class="visually-hidden">${both(T.part1.progress)}</span>
          </div>
          <p class="message" id="file-message" role="alert" hidden></p>
          <p class="visually-hidden" id="status" role="status" aria-live="polite"></p>
          <div class="result" id="result" hidden></div>
          <details class="limits">
            <summary>${both(T.part1.limitsTitle)}</summary>
            <ul>
              ${T.part1.limits.map((x) => `<li>${both(x)}</li>`).join('\n              ')}
            </ul>
          </details>
        </div>
      </section>
      <section class="part" id="part2" aria-labelledby="part2-h">
        <div class="part-head">
          <span class="part-n" aria-hidden="true">2</span>
          <h2 id="part2-h"><span class="visually-hidden">2. </span>${both(T.part2.title)}</h2>
        </div>
        <div class="part-body">
          <p class="part-intro">${both(T.part2.intro)}</p>
          <form class="quiz" id="quiz" novalidate>
            <div class="questions">
              ${['ran', 'where', 'accounts', 'when'].map(question).join('\n              ')}
            </div>
            <div class="quiz-foot">
              <button type="submit" class="btn">${both(T.part2.submit)}</button>
              <p class="quiz-error" id="quiz-error" role="alert" hidden></p>
            </div>
          </form>
          <section class="plan" id="plan" aria-labelledby="plan-h" hidden></section>
          <div id="explain" hidden></div>
        </div>
      </section>
      <p class="after"><a href="/#help">${both(P.home)}</a><a href="/">${both(P.back)}</a></p>
    </div>
  </main>
  <script src="/check/page.js"></script>
</body>
</html>
`;
}

/** The page must keep the site's CSP: no inline script, no style attribute, no event handler attribute, no data: URL,
 *  and every script and stylesheet from /check/ or the site itself. Throws if not. */
export function assertCspSafe(htmlText) {
  for (const m of htmlText.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (m[2].trim()) throw new Error('/check: an inline script');
    if (!/\bsrc="\/check\/[\w-]+\.js"/.test(m[1])) throw new Error(`/check: a script from elsewhere: ${m[1]}`);
  }
  if (/<style\b/i.test(htmlText)) throw new Error('/check: a <style> element');
  if (/\sstyle\s*=/i.test(htmlText)) throw new Error('/check: a style attribute');
  if (/\son[a-z]+\s*=/i.test(htmlText)) throw new Error('/check: an inline event handler');
  if (/data:/i.test(htmlText.replace(/data-[\w-]+=/g, ''))) throw new Error('/check: a data: URL');
}

/**
 * Writes /check into `out` (the built site, web/dist by default): index.html, check.css, lang.js, page.js, worker.js.
 * `font` and `mono` are the addresses of the site's Archivo and Space Mono files (found in out/static if not given).
 */
export async function buildCheck(out = join(HERE, 'dist'), { font, mono } = {}) {
  const fontUrl = font ?? fontIn(out, ARCHIVO);
  const monoUrl = mono ?? fontIn(out, MONO);
  const dir = join(out, 'check');
  mkdirSync(dir, { recursive: true });
  const common = { bundle: true, format: 'iife', target: ['es2020'], legalComments: 'none', logLevel: 'warning', minify: true };
  await build({ ...common, entryPoints: [join(HERE, 'src', 'page-head.js')], outfile: join(dir, 'lang.js') });
  await build({ ...common, entryPoints: [join(HERE, 'src', 'check', 'page.js')], outfile: join(dir, 'page.js') });
  await build({ ...common, entryPoints: [join(HERE, 'src', 'check', 'worker.js')], outfile: join(dir, 'worker.js') });
  const css = readFileSync(join(HERE, 'src', 'check', 'check.css'), 'utf8');
  if (!css.includes("url('%ARCHIVO%')") || !css.includes("url('%MONO%')")) throw new Error("/check: check.css lost its url('%ARCHIVO%') or url('%MONO%')");
  const explainCss = readFileSync(join(HERE, 'src', 'explain', 'explain.css'), 'utf8');
  writeFileSync(join(dir, 'check.css'), `${css.replaceAll("url('%ARCHIVO%')", `url('${fontUrl}')`).replaceAll("url('%MONO%')", `url('${monoUrl}')`)}\n${explainCss}`);
  const htmlText = page({ font: fontUrl });
  assertCspSafe(htmlText);
  writeFileSync(join(dir, 'index.html'), htmlText);
  return dir;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = resolve(process.argv[2] ?? join(HERE, 'dist'));
  const dir = await buildCheck(out);
  console.log(`/check written to ${dir}`);
}

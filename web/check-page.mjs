// /check, "Downloaded it already?": written into web/dist/check after the site is built (web/pages.mjs does the same
// for /demo and /week). Two parts, in English and Spanish:
//   1. Check the file: a worker reads the chosen file's bytes in the browser (web/src/check/: fingerprint, real type,
//      an archive's list, a program's build, filler, indicator words) and the page says what it is, in plain words.
//      Nothing is run, unpacked or uploaded; VirusTotal and MalwareBazaar get the fingerprint only when clicked.
//      The file is drawn as something found in the sea, still shut, and the torch of a small fish is the light that
//      reads it (scene.js, xray.js, art.js); the answer appears in that light.
//   2. Did you open it? Four questions, side by side on a computer and one at a time on a phone, then the steps in
//      order (web/src/check/steps.js), on a sheet that prints on one A4 page.
//
//   node web/check-page.mjs [dist folder]      (after vite build; default web/dist)
//
// Static files that keep the site's CSP: scripts and styles from the site only (/check/lang.js in <head>, page.js at
// the end of <body>, worker.js started by page.js), no inline script or style, no data: URL. Every address is absolute
// (/check/…), so /check and /check/ load the same page. The frame and the look come from web/src/shell.
import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { EXPLAIN_ON, define } from './explain-on.mjs';
import { ITEMS, OUTLINE, VESSELS, VESSEL_BOX } from './src/check/art.js';
import { CHOICES } from './src/check/steps.js';
import { T } from './src/check/text.js';
import { both, esc, fish, footer, head, header, squeeze, writeShell } from './src/shell/shell.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const tight = (svg) => svg.replace(/>\s+</g, '><').trim();

/** Every drawing of the page once, used by reference: the shut vessels take the tone of the place that uses them. */
function drawings() {
  const g = (id, svg) => `<g id="${id}">${tight(svg)}</g>`;
  return `<svg class="defs" width="0" height="0" aria-hidden="true" focusable="false"><defs>${Object.entries(VESSELS)
    .map(([name, v]) => g(`shut-${name}`, v.shut) + g(`walls-${name}`, v.xray) + g(`line-${name}`, OUTLINE[name]))
    .join('')}${g('chest-lock', VESSELS.chest.lock)}${Object.entries(ITEMS).map(([name, svg]) => g(`i-${name}`, svg)).join('')}</defs></svg>`;
}
const vessel = (cls, inner) => `<svg class="${cls}" viewBox="${VESSEL_BOX.join(' ')}" focusable="false">${inner}</svg>`;
const thing = (name, cls = '') => `<div class="thing${cls}"><div class="pic"><svg class="ico" viewBox="0 0 96 96"><use href="#i-${name}"/></svg></div></div>`;

/** The picture beside the button: a shut chest in the dark, the same at the edge of the light, and its X-ray in it. */
const pool = () => `<div class="pool" data-in="chest" aria-hidden="true">
            ${vessel('art dark', '<use class="shut" href="#shut-chest"/>')}
            <div class="layer half">${vessel('art half', '<use class="shut" href="#shut-chest"/>')}</div>
            <div class="layer lit">${vessel('xray', '<use class="walls" href="#walls-chest"/><use class="chest-lock" href="#chest-lock"/><use class="pretends"/>')}<div class="inside"><div class="things n3">${thing('document')}${thing('program', ' runs')}${thing('media')}</div></div></div>
          </div>`;

/** One of the four questions: a group of radio buttons, or of checkboxes for the accounts. */
function question(name, i) {
  const q = T.part2.q[name];
  const type = name === 'accounts' ? 'checkbox' : 'radio';
  const hint = q.hint ? `\n              <p class="hint" id="${name}-hint">${both(q.hint)}</p>` : '';
  const options = CHOICES[name].map((v) => `<label class="opt"><input type="${type}" name="${name}" value="${v}"><span>${both(q.options[v])}</span></label>`);
  return `<fieldset class="stair" data-q="${i + 1}" tabindex="-1"${q.hint ? ` aria-describedby="${name}-hint"` : ''}>
              <legend>${both(q.legend)}</legend>${hint}
              <div class="opts">
                ${options.join('\n                ')}
              </div>
            </fieldset>`;
}

const disc = (n) => `<b class="disc" aria-hidden="true">${n}</b>`;

function page({ shell }) {
  const P = T.page;
  return `<!doctype html>
<!-- Written by web/check-page.mjs. Part 1 is drawn by /check/page.js (web/src/check/page.js) with the report of
     /check/worker.js (web/src/check/worker.js), which reads the chosen file in this browser and sends nothing. -->
<html lang="en" data-title-en="${esc(P.docTitle.en)}" data-title-es="${esc(P.docTitle.es)}">
${head({ path: '/check', title: P.docTitle, description: P.description, shell, css: ['/check/check.css'], script: '/check/lang.js' })}
<body>
  ${header({ here: '/check' })}
  <main id="main" tabindex="-1">
    <section class="wrap intro" aria-labelledby="check-h">
      <h1 id="check-h">${both(P.h1)}</h1>
      <div class="intro-side">
        <p class="lead">${both(P.lead)}</p>
        <nav aria-labelledby="jump-label">
          <span id="jump-label" class="visually-hidden">${both(P.jump)}</span>
          <ul class="jump">
            <li><a href="#part1">${disc(1)}${both(P.jump1)}</a></li>
            <li><a href="#part2">${disc(2)}${both(P.jump2)}</a></li>
          </ul>
        </nav>
        <noscript><p class="message">${both(P.noscript)}</p></noscript>
      </div>
    </section>
    <section class="wrap part1" id="part1" aria-labelledby="part1-h">
      <div class="bench" id="bench" data-mode="idle">
        <div class="water" aria-hidden="true"><svg class="patch" focusable="false"><path class="half"/><path class="lit"/></svg></div>
        <div class="desk">
          <h2 id="part1-h">${disc(1)}<span class="visually-hidden">1. </span>${both(T.part1.title)}</h2>
          <p class="part-intro">${both(T.part1.intro)}</p>
          <div class="drop" id="drop">
            <div class="drop-row">
              <input type="file" id="file" class="visually-hidden">
              <label for="file" class="btn">${both(T.part1.choose)}</label>
              <span class="or">${both(T.part1.drop)}</span>
              <span class="drag-now" aria-hidden="true">${both(T.part1.dropNow)}</span>
            </div>
            <p class="where">${both(T.part1.where)}</p>
          </div>
          <div class="busy" id="busy" hidden>
            <p class="busy-name"><span id="busy-name"></span> <span class="busy-pct" id="bar-text" aria-hidden="true"></span></p>
            <progress id="bar" max="100" value="0" aria-labelledby="bar-label"></progress>
            <span id="bar-label" class="visually-hidden">${both(T.part1.progress)}</span>
            <button type="button" class="link" id="stop">${both(T.part1.stop)}</button>
          </div>
          <p class="message" id="file-message" role="alert" hidden></p>
          <p class="visually-hidden" id="status" role="status" aria-live="polite"></p>
        </div>
        <div class="deep" aria-hidden="true">
          <span class="perch"></span>
          ${pool()}
        </div>
        <div class="mate" aria-hidden="true">${fish('curious', { every: true })}</div>
        <div class="result" id="result" hidden></div>
      </div>
      <details class="limits">
        <summary>${both(T.part1.limitsTitle)}</summary>
        <ul>
          ${T.part1.limits.map((x) => `<li>${both(x)}</li>`).join('\n          ')}
        </ul>
      </details>
    </section>
    <section class="part2" id="part2" aria-labelledby="part2-h">
      <div class="wrap open-top">
        <h2 id="part2-h">${disc(2)}<span class="visually-hidden">2. </span>${both(T.part2.title)}</h2>
        <p class="part-intro">${both(EXPLAIN_ON ? T.part2.introExplain : T.part2.intro)}</p>
      </div>
      <form class="quiz" id="quiz" data-step="1" novalidate>
        <div class="track" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
        ${['ran', 'where', 'accounts', 'when'].map(question).join('\n        ')}
        <div class="quiz-foot">
          <button type="button" class="link" id="quiz-back">${both(T.part2.back)}</button>
          <button type="button" class="btn" id="quiz-next">${both(T.part2.next)}</button>
          <button type="submit" class="btn">${both(T.part2.submit)}</button>
          <p class="quiz-error" id="quiz-error" role="alert" hidden></p>
        </div>
        <div class="mate guide" aria-hidden="true">${fish('curious', { every: true })}</div>
      </form>
      <section class="plan on-light" id="plan" aria-labelledby="plan-h" hidden></section>
${EXPLAIN_ON ? '      <div class="wrap explain-wrap" id="explain" hidden></div>\n' : ''}    </section>
  </main>
  ${footer({ here: '/check', first: [['/#help', P.home]] })}
  ${drawings()}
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
 * Writes /check into `out` (the built site, web/dist by default): index.html, check.css, lang.js, page.js, worker.js,
 * and the shell's stylesheet and fonts if they are not there yet.
 */
export async function buildCheck(out = join(HERE, 'dist')) {
  const shell = writeShell(out);
  const dir = join(out, 'check');
  mkdirSync(dir, { recursive: true });
  const common = { bundle: true, format: 'iife', target: ['es2020'], legalComments: 'none', logLevel: 'warning', minify: true };
  await build({ ...common, entryPoints: [join(HERE, 'src', 'page-head.js')], outfile: join(dir, 'lang.js') });
  await build({ ...common, entryPoints: [join(HERE, 'src', 'check', 'page.js')], define, outfile: join(dir, 'page.js') });
  await build({ ...common, entryPoints: [join(HERE, 'src', 'check', 'worker.js')], outfile: join(dir, 'worker.js') });
  const css = squeeze([...(EXPLAIN_ON ? [join(HERE, 'src', 'explain', 'explain.css')] : []), join(HERE, 'src', 'check', 'check.css')].map((f) => readFileSync(f, 'utf8')).join('\n'));
  if (/url\(|@import/.test(css)) throw new Error('/check: its stylesheet loads nothing; the fonts belong to the shell');
  writeFileSync(join(dir, 'check.css'), css);
  const htmlText = page({ shell });
  assertCspSafe(htmlText);
  writeFileSync(join(dir, 'index.html'), htmlText);
  return dir;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = resolve(process.argv[2] ?? join(HERE, 'dist'));
  const dir = await buildCheck(out);
  console.log(`/check written to ${dir}`);
}

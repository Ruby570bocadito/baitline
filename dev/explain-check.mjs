// Checks the "Explain it to me" button of the home page's checker in headless Chrome, on the built site served as Vercel
// serves it (dev/explain-preview.mjs: every header of vercel.json, the CSP included) with /api/explain answered by
// api/explain.js.
//
//   node dev/explain-check.mjs [--dist <folder>] [--live] [--out <folder>] [--headed]
//
// It builds the site aside first, with the button in it whatever the switch says (dev/explain-preview.mjs buildAside:
// web/dist is not touched); --dist serves an existing build that has the button. Last, it looks at the site's own build,
// web/dist (npm run web:build), if there is one: while the switch of web/explain-on.mjs is off, neither the home page nor
// /check shows the button or names the model.
//
// For English and Spanish: the button waits, folded, under the answer to a text, with the page's words; pressing it sends
// only facts from the fixed lists (the request body is read as it leaves the browser: not a word of the text), and the
// explanation appears with the line that says an AI wrote it; choosing another age forgets it, and so does switching the
// language; a text with no signs, and an empty box, have no button. No CSP violation, no script error, no request leaves
// 127.0.0.1; on a 390px phone nothing is wider than the screen. Without --live the model is the preview's stand-in (no
// cost); with --live it is Meta's API (MODEL_API_KEY in the shell, two calls). Pictures go to --out. Exit code 1 if any
// check fails.
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FIELDS, LISTS, validateFacts } from '../api/explain.js';
import { T } from '../web/src/abismo/copy.js';
import { COPY } from '../web/src/explain/copy.js';
import { check, done, flag, launch, openTab, option, outFolder, text } from './chrome.mjs';
import { buildAside, startExplainPreview } from './explain-preview.mjs';
import { EXPLAIN_ON } from '../web/explain-on.mjs';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const LIVE = flag('live');
const OUT = outFolder('baitline-explain');
const DIST = option('dist') ? resolve(option('dist')) : buildAside();
const SITE = join(ROOT, 'web', 'dist');
if (!existsSync(join(DIST, 'index.html'))) {
  console.error(`No built site in ${DIST}`);
  process.exit(1);
}

const J = JSON.stringify;
const shots = [];
const BOX = '#check .litbox textarea', GO = '#check .explain-go', OUT_BOX = '#check .explain-out';
/** The checker, open, with the button unfolded: it starts with a made-up lure already read. */
async function start(cdp, url, lang, options) {
  const tab = await openTab(cdp, url, { out: OUT, ...options });
  await tab.go(`${url}/?lang=${lang}#check`);
  if (!(await tab.waitFor(`!!document.querySelector('#check .explain-more > summary')`, `${lang}: "${T.check.explain[lang]}", folded under the answer`))) return null;
  return tab;
}

async function run(lang, url) {
  const other = lang === 'en' ? 'es' : 'en';
  const c = COPY[lang];
  const cdp = await launch(lang);
  try {
    const tab = await start(cdp, url, lang);
    if (!tab) return;
    check((await tab.evaluate(text('#check .explain-more > summary'))) === T.check.explain[lang] && !(await tab.evaluate(`document.querySelector('#check .explain-more').open`)), `${lang}: it says "${T.check.explain[lang]}" and starts folded`);
    await tab.click('#check .explain-more > summary');
    await tab.waitFor(`document.querySelector('${GO}').getBoundingClientRect().height > 0`, `${lang}: the button, unfolded`);
    check((await tab.evaluate(text(GO))) === c.button, `${lang}: the button says "${c.button}"`);
    check((await tab.evaluate(`document.querySelectorAll('#check .explain-radio').length`)) === 3, `${lang}: three choices of who it is for`);
    check((await tab.evaluate(text('#check .explain-legend'))) === c.ageLabel, `${lang}: "${c.ageLabel}"`);
    check((await tab.evaluate(`document.querySelector('#check .explain-note')?.textContent.startsWith(${J(c.note.video)})`)) === true, `${lang}: the note says what is sent`);
    check((await tab.evaluate(`document.querySelector('#check .explain-privacy')?.getAttribute('href')`)) === `/privacy.html#${lang}-explain`, `${lang}: the note links to the privacy page`);
    check((await tab.evaluate(`document.querySelector('${OUT_BOX}').hidden`)) === true, `${lang}: no explanation before the button is pressed`);
    check(tab.log.api.explain.length === 0, `${lang}: nothing is sent before the button is pressed`);
    await tab.shot('#check .light-side', `explain-${lang}-before.png`);

    // Who it is for: "under 13" in English, "an adult" in Spanish.
    const band = lang === 'en' ? 'under13' : 'adult';
    await tab.click(`#check .explain-radio[value="${band}"]`);
    check((await tab.evaluate(`document.querySelector('#check .explain-radio[value="${band}"]').checked`)) === true, `${lang}: "${c.ages[band]}" chosen`);

    const typed = await tab.evaluate(`document.querySelector('${BOX}').value`);
    await tab.click(GO);
    if (!(await tab.waitFor(`!document.querySelector('${OUT_BOX}').hidden`, `${lang}: the explanation`, LIVE ? 20000 : 8000))) return;
    const out = await tab.evaluate(`(() => { const o = document.querySelector('${OUT_BOX}'); return { paragraphs: [...o.querySelectorAll(':scope > p:not(.explain-by)')].map((p) => p.textContent), steps: [...o.querySelectorAll('li')].map((l) => l.textContent), by: o.querySelector('.explain-by')?.textContent, focused: document.activeElement === o }; })()`);
    check(out.paragraphs.length > 0 && out.paragraphs.join(' ').length > 40, `${lang}: an explanation is shown`, out.paragraphs.join(' ').slice(0, 90));
    check(out.steps.length > 0 && out.steps.length <= 3, `${lang}: 1 to 3 steps`, String(out.steps.length));
    check(out.by === c.by, `${lang}: the line says an AI wrote it and the rules decide`);
    check(out.focused, `${lang}: the explanation takes the focus`);
    check((await tab.evaluate(text('#check .explain-status'))) === '', `${lang}: no error`);

    // What left the browser: one JSON POST of listed facts, nothing typed.
    const sent = tab.log.api.explain;
    check(sent.length === 1, `${lang}: one request to /api/explain`, String(sent.length));
    let body = null;
    try {
      body = JSON.parse(sent[0]?.body ?? '');
    } catch {
      /* checked below */
    }
    check(sent[0]?.method === 'POST' && /application\/json/.test(sent[0].headers['Content-Type'] ?? sent[0].headers['content-type'] ?? ''), `${lang}: a JSON POST`);
    check(!!body && Object.keys(body).every((k) => FIELDS.includes(k)) && validateFacts(body).ok, `${lang}: the body holds only listed facts`, sent[0]?.body);
    check(body?.lang === lang && body?.ageBand === band && body?.context === 'video', `${lang}: language, age and context are right`);
    // What is left of the body once the field names and the listed values are taken out must hold no word typed.
    const listed = new Set(Object.values(LISTS).flat());
    const residue = J(Object.values(body ?? {}), (_k, v) => (typeof v === 'string' && listed.has(v) ? '' : v));
    const leaked = typed.split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 4 && residue.toLowerCase().includes(w.toLowerCase()));
    check(typed.length > 60 && leaked.length === 0, `${lang}: no word of the text is sent`, leaked.slice(0, 3).join(', '));
    await tab.shot('#check .light-side', `explain-${lang}-after.png`);

    // Another age forgets the explanation; so does switching the language.
    await tab.click('#check .explain-radio[value="13to17"]');
    check((await tab.evaluate(`document.querySelector('${OUT_BOX}').hidden`)) === true, `${lang}: choosing another age forgets the explanation`);
    await tab.click(`.top .langs button:nth-child(${other === 'en' ? 1 : 2})`);
    await tab.waitFor(`${text(GO)} === ${J(COPY[other].button)}`, `${lang}: the button in ${other} after switching`);
    check((await tab.evaluate(text('#check .explain-legend'))) === COPY[other].ageLabel, `${lang} → ${other}: the widget follows the page's language`);

    // No sign, or no text: no button.
    await tab.type(BOX, T.check.samples[2].text[other]);
    await tab.waitFor(`!document.querySelector('#check .explain') && ${text('#check .answer h3')} === ${J(T.check.clean[other])}`, `${lang}: no button for a text with no signs`);
    await tab.type(BOX, 'FREE Nitro generator 2026, no virus. Password: 1234');
    await tab.waitFor(`!!document.querySelector('#check .explain-more')`, `${lang}: it comes back with the signs`);
    await tab.click('#check .clear');
    await tab.waitFor(`!document.querySelector('#check .explain')`, `${lang}: it goes with the text`);
    check(sent.length === 1, `${lang}: still one request in all`);
    await tab.noTrouble(lang);
    shots.push(...tab.pictures);
    await tab.close();

    // A phone: nothing wider than the screen.
    const phone = await start(cdp, url, lang, { width: 390, height: 844, mobile: true });
    if (!phone) return;
    await phone.click('#check .explain-more > summary');
    await phone.waitFor(`document.querySelector('${GO}').getBoundingClientRect().height > 0`, `${lang} phone: the button, unfolded`);
    const size = await phone.evaluate(`(() => { const w = document.documentElement.clientWidth, r = (s) => document.querySelector(s).getBoundingClientRect(); return { wide: [...document.querySelectorAll('#check .explain, #check .explain *')].filter((e) => e.getBoundingClientRect().right > w + 1).length, fold: r('#check .explain-more > summary').height, go: r('${GO}').height }; })()`);
    check(size.wide === 0, `${lang} phone: the widget fits a 390px screen`, String(size.wide));
    check(size.fold >= 44 && size.go >= 44, `${lang} phone: thumb-sized`, `${size.fold}px and ${size.go}px tall`);
    await phone.shot('#check .light-side', `explain-${lang}-phone.png`);
    await phone.noTrouble(`${lang} phone`);
    shots.push(...phone.pictures);
    await phone.close();
  } finally {
    await cdp.close();
  }
}

/** The site's own build does what the switch says, on both pages. */
async function site(lang, url) {
  const cdp = await launch(lang);
  const word = EXPLAIN_ON ? 'on' : 'off';
  try {
    const home = await openTab(cdp, url, { out: OUT });
    await home.go(`${url}/?lang=${lang}#check`);
    await home.waitFor(`document.querySelectorAll('#check .answer .signs li').length > 1`, `${lang}, the site: the checker with its made-up lure`);
    check((await home.evaluate(`!!document.querySelector('#check .explain-more')`)) === EXPLAIN_ON, `${lang}, the site: the switch is ${word}, and so is the button of the home page`);
    await home.close();
    const file = await openTab(cdp, url, { out: OUT });
    await file.go(`${url}/check?lang=${lang}`);
    const seen = await file.evaluate(`({ box: !!document.querySelector('#explain'), named: /\\bMeta\\b/.test(document.querySelector('main').textContent) })`);
    check(seen.box === EXPLAIN_ON && seen.named === EXPLAIN_ON, `${lang}, the site: ...and /check ${EXPLAIN_ON ? 'offers it too' : 'neither offers it nor names the model'}`, J(seen));
    await file.noTrouble(`${lang}, the site`);
    await file.close();
  } finally {
    await cdp.close();
  }
}

const preview = await startExplainPreview({ port: 0, live: LIVE, dist: DIST });
try {
  console.log(`site with /api/explain on ${preview.url} (${LIVE ? 'LIVE model' : 'stand-in model'}); pictures in ${OUT}`);
  for (const lang of ['en', 'es']) await run(lang, preview.url);
} finally {
  await preview.close();
}
if (existsSync(join(SITE, 'check', 'index.html'))) {
  const own = await startExplainPreview({ port: 0, dist: SITE });
  try {
    for (const lang of ['en', 'es']) await site(lang, own.url);
  } finally {
    await own.close();
  }
}
done(shots);

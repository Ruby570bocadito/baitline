// Checks the page a person labels videos on (dev/label.html, as dev/label-kit.mjs fills it) in headless Chrome, on a computer
// and on a phone, from start to end: the practice, the check, the videos, a stop half way, the file handed in, the same
// answers carried to another browser, a browser that keeps nothing, and the page that settles the disagreements. Every video
// here is made up, and the page may ask for nothing: it holds everything it needs.
//   node dev/label-check.mjs [--out <folder>]
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { check, done, launch, outFolder, sleep, text } from './chrome.mjs';

const OUT = outFolder('baitline-label');
const DIR = mkdtempSync(join(tmpdir(), 'baitline-label-kit-'));
const J = JSON.stringify;
const PAGE = readFileSync(new URL('./label.html', import.meta.url), 'utf8');
const LONG = Array.from({ length: 40 }, (_, n) => `Línea ${n + 1} de una descripción inventada, con un sitio[.]invalid/que-no-se-pulsa`).join('\n');
const solved = (n, label) => ({ title: `Práctica inventada ${n}`, description: 'Texto inventado.', label, why: 'porque es inventado.' });
const items = Array.from({ length: 6 }, (_, n) => ({ id: `fixture-${n}`, title: `Vídeo inventado ${n + 1} con un título bastante largo para ver cómo se parte`, description: LONG }));
const base = { practice: [solved(1, 'lure'), solved(2, 'legit')], check: [solved(3, 'lure'), solved(4, 'legit')] };
const kits = {
  label: { id: 'fixture-A', file: 'labels-A-1.jsonl', ...base, items },
  settle: { id: 'fixture-settle', file: 'adjudicated.json', practice: [], check: [], items: items.slice(0, 2).map((x) => ({ ...x, labels: ['lure', 'legit'] })) },
};
const url = {};
for (const [name, kit] of Object.entries(kits)) {
  const file = join(DIR, `${name}.html`);
  writeFileSync(file, PAGE.replace('<!-- kit -->', () => `<script type="application/json" id="kit">${J(kit).replace(/</g, '\\u003c')}</script>`));
  url[name] = pathToFileURL(file).href;
}

const cdp = await launch('es');
/** A tab in a browser profile of its own, so two of them are two computers. */
async function open(address, { phone = false, before = '' } = {}) {
  const { browserContextId } = await cdp.send('Target.createBrowserContext');
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank', browserContextId, newWindow: true });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const send = (m, p = {}) => cdp.send(m, p, sessionId);
  await Promise.all([send('Page.enable'), send('Runtime.enable'), send('DOM.enable')]);
  await send('Emulation.setDeviceMetricsOverride', phone ? { width: 360, height: 740, deviceScaleFactor: 2, mobile: true } : { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  // What the page would download is written down instead, with its errors and anything it asks for.
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.__errors = []; addEventListener('error', (e) => __errors.push(e.message));
      window.__files = []; const make = URL.createObjectURL; let last; URL.createObjectURL = (b) => { last = b.text(); return make.call(URL, b); };
      HTMLAnchorElement.prototype.click = function () { if (this.download) __files.push([this.download, last]); }; ${before}`,
  });
  const run = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  const go = async () => { await send('Page.navigate', { url: address }); for (let n = 0; n < 50 && !(await run(`!!document.querySelector('#begin') && document.readyState === 'complete' && location.href !== 'about:blank'`)); n++) await sleep(60); };
  await go();
  const tap = (selector) => run(`document.querySelector(${J(selector)}).click()`);
  const key = async (k) => { for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: k, ...(type === 'keyDown' && k.length === 1 ? { text: k } : {}) }); };
  const shot = async (name) => writeFileSync(join(OUT, `${name}.png`), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  const give = async (selector, file) => { const { root } = await send('DOM.getDocument'); const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector }); await send('DOM.setFileInputFiles', { nodeId, files: [file] }); await sleep(150); };
  const files = () => run(`Promise.all(__files.map(async ([n, t]) => [n, await t]))`);
  return { run, go, tap, key, shot, give, files, says: (s) => run(text(s)), clean: async () => (await run('__errors.length')) === 0 && (await run(`performance.getEntriesByType('resource').length`)) === 0 };
}
const fits = (t) => t.run('document.documentElement.scrollWidth <= innerWidth');

try {
  for (const phone of [false, true]) {
    const where = phone ? 'phone' : 'computer';
    const t = await open(url.label, { phone });
    check(await t.run(`document.querySelector('#noStore').hidden`), `${where}: a browser that keeps the answers gets no warning`);
    check(await fits(t), `${where}: the first page fits the screen`);
    await t.shot(`${where}-1-start`);
    await t.tap('#begin');
    await t.tap('[data-l="lure"]');
    check(/^Bien visto/.test(await t.says('#answer')), `${where}: the practice says the answer`);
    await t.shot(`${where}-2-practice`);
    await t.tap('#next');
    await t.tap('[data-l="lure"]');
    check(/Aquí la respuesta es «Legítimo»/.test(await t.says('#answer')), `${where}: and what it was when missed`);
    await t.tap('#next');
    await t.tap('#bGo');
    await t.tap('[data-l="lure"]');
    await t.tap('[data-l="legit"]');
    check(/acertado 2 de 2/.test(await t.says('#bText')), `${where}: the check counts the right answers`);
    await t.tap('#bGo');
    check(await fits(t) && /Vídeo 1 de 6 · 0 contestados/.test(await t.says('#count')), `${where}: the real videos begin, and fit`);
    check(await t.run(`[...document.querySelectorAll('#labels button')].every((b) => b.getBoundingClientRect().height >= 44)`), `${where}: the three answers are big enough for a thumb`);
    check(await t.run(`document.querySelector('#labels').getBoundingClientRect().bottom <= innerHeight`), `${where}: and in sight without scrolling, under a long description`);
    await t.shot(`${where}-3-video`);
    if (phone) for (const l of ['lure', 'legit']) await t.tap(`[data-l="${l}"]`);
    else for (const k of ['1', '2']) await t.key(k);
    await t.tap('#next'); // video 3 is left for later
    await t.go();
    check((await t.says('#begin')) === 'Seguir', `${where}: closed and opened again, it offers to go on`);
    await t.tap('#begin');
    check(/Vídeo 3 de 6 · 2 contestados/.test(await t.says('#count')), `${where}: at the first video without an answer`);
    await t.tap('#next');
    for (const l of ['unclear', 'lure', 'legit']) await t.tap(`[data-l="${l}"]`);
    check(/Te falta un vídeo/.test(await t.says('#bTitle')), `${where}: at the end it says that one is missing`);
    await t.tap('#bGo');
    check(/Vídeo 3 de 6/.test(await t.says('#count')), `${where}: and goes to it`);
    await t.tap('[data-l="lure"]');
    for (let n = 0; n < 3; n++) await t.tap('#next');
    await t.tap('#next');
    check(/Terminado/.test(await t.says('#bTitle')), `${where}: then it says that it is finished`);
    await t.tap('#bGo');
    await sleep(80);
    const [[name, data]] = await t.files();
    const got = data.split('\n').map((l) => JSON.parse(l));
    check(name === 'labels-A-1.jsonl' && got.map((x) => x.label).join() === 'lure,legit,lure,unclear,lure,legit' && got.every((x, n) => x.id === items[n].id), `${where}: the file has the six answers`);
    check(/Descargado: labels-A-1\.jsonl, con 6 respuestas/.test(await t.says('#bSays')), `${where}: and the page says so`);
    await t.shot(`${where}-4-end`);
    await t.tap('#bBack');
    check(/Vídeo 1 de 6 · 6 contestados/.test(await t.says('#count')), `${where}: the answers can be looked over`);
    check(await t.clean(), `${where}: no error, and nothing asked for outside the page`);
    if (phone) continue;
    const half = join(DIR, 'half.jsonl');
    writeFileSync(half, [...got.slice(0, 4), { id: 'another-round', label: 'lure', why: '' }, { id: items[5].id, label: '<b>', why: '' }].map((x) => J(x)).join('\n'));
    const other = await open(url.label);
    await other.give('#back', half);
    check(/Recuperadas 4 respuestas/.test(await other.says('#backSays')) || (await other.run(`document.querySelector('#backSays').textContent`)) === 'Recuperadas 4 respuestas.', 'another computer: a file saved before brings its answers, and only those of this page');
    writeFileSync(half, 'not a file of answers');
    await other.give('#back', half);
    check((await other.run(`document.querySelector('#backSays').textContent`)) === 'Ese archivo no tiene respuestas de esta página.', 'another computer: any other file changes nothing, and it says so');
    check(await other.clean(), 'another computer: no error');
  }

  const none = await open(url.label, { phone: true, before: `Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('no', 'SecurityError'); } });` });
  check(/no guarda tus respuestas/.test(await none.says('#noStore')) && (await none.run(`document.querySelector('#noStore').getBoundingClientRect().bottom <= innerHeight`)), 'a browser that keeps nothing: said on the first screen');
  await none.shot('phone-5-keeps-nothing');
  await none.tap('#begin');
  await none.tap('[data-l="lure"]');
  check(/^Bien visto/.test(await none.says('#answer')) && (await none.clean()), 'a browser that keeps nothing: the page still works');

  const s = await open(url.settle);
  await s.tap('#begin');
  check(/Las dos personas dijeron: «Cebo» y «Legítimo»/.test(await s.says('#two')), 'the disagreements: both answers are shown, not whose they are');
  await s.shot('computer-6-settle');
  await s.tap('[data-l="legit"]');
  await s.tap('[data-l="unclear"]');
  await s.tap('#bGo');
  await sleep(80);
  const [[name, data]] = await s.files();
  check(name === 'adjudicated.json' && data.replace(/\s/g, '') === '{"fixture-0":"legit","fixture-1":"unclear"}', 'the disagreements: the file is the one analysis/evaluate.ts reads');
  check(await s.clean(), 'the disagreements: no error');
} finally {
  await cdp.close();
  rmSync(DIR, { recursive: true, force: true });
}
done();

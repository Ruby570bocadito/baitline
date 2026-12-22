// End-to-end check of the real extension in Chrome, without touching YouTube: the warning and its quotes, held links with
// a choice, the caution note, the hashed census list, spoofed payloads, clicks made before the verdict, a slow navigation,
// the side-panel layout, and the tags on the lists (search results, home feed, "up next"). dev/e2e-youtube.mjs checks the
// same on real YouTube, on the author's machine only.
// Chrome loads extension/ unpacked (through the DevTools protocol), and every request the page makes is answered here:
// https://www.youtube.com/watch → dev/watch.html, /results and / → dev/lists.html, /extension/… and /dev/… → files of
// this repository; anything else is blocked. So the content script, the page bridge, the two languages, the toolbar badge and the popup all run for real
// on a page that only looks like YouTube, and no link of any lure is ever requested (the fixture's links are made up,
// and the page cancels every link it is asked to open).
//
// The language is the one chosen in the popup, never the browser's, so each run uses a browser in the other language:
//   en  Chrome in Spanish (--lang=es). The extension is in English by default (its name, description, default tooltip,
//       warning, notes and popup); every check runs in English; then "Español" is chosen in the popup with the mouse,
//       and the warning, the notes, an open held-link box, the popup and the toolbar tooltips turn Spanish at once,
//       without a reload; then "English" again, with the keyboard.
//   es  Chrome in English. "Español" is chosen in the popup with the keyboard before any page opens; every check runs in
//       Spanish, and nothing on the page is ever drawn in English first.
// The first run also compares Chrome's own chrome.i18n.getMessage with Baitline's copy of its rules
// (extension/src/messages.ts), case by case, on probe extensions made for that in a temporary folder.
// The look: the contrast of every text Baitline shows is measured as the browser draws it, on YouTube's light and dark
// themes, on the lists and in every popup (texts 7:1 or more, buttons 4.5:1 or more).
//   npm run build:extension && node dev/e2e-extension.mjs        (English and Spanish)
//   node dev/e2e-extension.mjs --lang=es --headed                 (one language, visible window)
//   node dev/e2e-extension.mjs --ext=<folder>                     (an unzipped store package instead of extension/)
// Screenshots go to <temp>/baitline-e2e/. Set CHROME to the browser's path if it is not in the usual place.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileBundle, fileProblems, formatMessage } from '../extension/src/messages.ts';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const EXT = join(ROOT, 'extension');
const OUT = join(tmpdir(), 'baitline-e2e');
const REPO = 'https://github.com/Ruby570bocadito/baitline';
const args = process.argv.slice(2);
const LANGS = args.find((a) => a.startsWith('--lang='))?.slice(7).split(',') ?? ['en', 'es'];
const HEADED = args.includes('--headed');
/** The words of each language, from this repository (an unzipped store package has the Spanish ones in its scripts). */
const FILES = { en: JSON.parse(readFileSync(join(EXT, '_locales', 'en', 'messages.json'), 'utf8')), es: JSON.parse(readFileSync(join(EXT, 'i18n', 'es.json'), 'utf8')) };
const BUNDLES = { en: compileBundle(FILES.en), es: compileBundle(FILES.es) };
const translateTo = (lang, key, ...subs) => formatMessage(BUNDLES[lang], key, subs);
const other = (lang) => (lang === 'en' ? 'es' : 'en');
const LANGUAGE_NAME = { en: 'English', es: 'Español' };
/** The folder Chrome loads: extension/ by default, or an unzipped store package to check exactly what will ship. */
const LOAD = args.find((a) => a.startsWith('--ext='))?.slice(6) ?? EXT;
const CHROME =
  process.env.CHROME ??
  [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ].find((p) => existsSync(p));

if (!existsSync(join(LOAD, 'dist', 'content.js'))) {
  console.error('Build the extension first: npm run build:extension');
  process.exit(1);
}
if (!CHROME) {
  console.error('Chrome not found; set CHROME to its path.');
  process.exit(1);
}
mkdirSync(OUT, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2' };
/** The census dates of the bundled list, of the free cheats and of the other fake downloads ('' while there are none);
 *  dist/census.json is only in an unpacked build, a store zip has them in popup.js. */
const CENSUS_AT = (() => {
  try {
    const { generatedAt, downloadsGeneratedAt } = JSON.parse(readFileSync(join(EXT, 'dist', 'census.json'), 'utf8'));
    return [generatedAt ?? '', downloadsGeneratedAt ?? ''];
  } catch {
    return ['', ''];
  }
})();

// --- a minimal DevTools protocol client over --remote-debugging-pipe ---------------------------------------------------
/** Chrome with its interface (and the pages' navigator.language) in `lang`. */
async function launch(lang) {
  const profile = mkdtempSync(join(tmpdir(), 'baitline-e2e-profile-'));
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

/** A real (trusted) mouse click in the middle of the element's first line box. */
async function click(page, selector, button = 'left') {
  const at = await page.evaluate(`(() => {
    const e = document.querySelector(${JSON.stringify(selector)});
    e.scrollIntoView({ block: 'center' });
    const r = e.getClientRects()[0];
    return { x: r.left + Math.min(r.width / 2, 40), y: r.top + r.height / 2 };
  })()`);
  const buttons = button === 'middle' ? 4 : 1;
  await page.s('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y });
  await page.s('Input.dispatchMouseEvent', { type: 'mousePressed', x: at.x, y: at.y, button, buttons, clickCount: 1 });
  await page.s('Input.dispatchMouseEvent', { type: 'mouseReleased', x: at.x, y: at.y, button, buttons: 0, clickCount: 1 });
  await sleep(250);
}

const KEYS = { Escape: { code: 'Escape', keyCode: 27 }, Tab: { code: 'Tab', keyCode: 9 }, Enter: { code: 'Enter', keyCode: 13, text: '\r' }, ' ': { code: 'Space', keyCode: 32, text: ' ' } };
/** A real key press, sent to whatever has the focus. */
async function press(page, key) {
  const { code, keyCode, text } = KEYS[key];
  await page.s('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: keyCode, ...(text ? { text } : {}) });
  await page.s('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: keyCode });
  await sleep(200);
}

async function shot(page, selector, file, pad = 16) {
  const clip = await page.evaluate(`(() => {
    const e = document.querySelector(${JSON.stringify(selector)});
    e.scrollIntoView({ block: 'start' });
    window.scrollBy(0, -${pad + 60});
    const r = e.getBoundingClientRect();
    return { x: Math.max(0, r.left - ${pad}), y: Math.max(0, r.top - ${pad} + window.scrollY), width: r.width + ${2 * pad}, height: r.height + ${2 * pad}, scale: 1 };
  })()`);
  const { data } = await page.s('Page.captureScreenshot', { format: 'png', clip, captureBeyondViewport: true });
  writeFileSync(join(OUT, file), Buffer.from(data, 'base64'));
  return join(OUT, file);
}

// What the page shows, read in the page.
const BANNER = `(() => {
  const b = document.getElementById('baitline-banner');
  if (!b) return null;
  const rows = [...b.querySelectorAll('.baitline-evidence')].map((li) => ({
    quote: li.querySelector('.baitline-quote')?.textContent ?? null,
    text: (li.querySelector('.baitline-reason') ?? li).textContent.replace(/^→/, ''),
  }));
  return {
    caution: b.classList.contains('baitline-caution'), collapsed: b.classList.contains('baitline-collapsed'),
    title: (b.querySelector('.baitline-title, .baitline-caution-title, .baitline-collapsed-text') || {}).textContent,
    lead: b.querySelector('.baitline-lead')?.textContent ?? null, head: b.querySelector('.baitline-evidence-head')?.textContent ?? null,
    rows, text: b.textContent, lang: b.lang, nextId: b.nextElementSibling && b.nextElementSibling.id,
    width: Math.round(b.getBoundingClientRect().width), descWidth: Math.round(document.querySelector('#description').getBoundingClientRect().width),
    animation: getComputedStyle(b).animationName, banners: document.querySelectorAll('.baitline-banner').length,
    notes: document.querySelectorAll('.baitline-note').length, h1: document.querySelector('#title h1').textContent,
  };
})()`;
const CHOICE = (link) => `(() => {
  const c = document.querySelector('.baitline-choice');
  if (!c) return null;
  const a = document.querySelector(${JSON.stringify(link)});
  const r = c.getBoundingClientRect();
  const l = a.getBoundingClientRect();
  const at = document.elementFromPoint(r.left + Math.min(r.width / 2, 60), r.top + r.height / 2);
  return {
    text: c.querySelector('.baitline-choice-text').textContent, back: c.querySelector('.baitline-choice-back').textContent,
    open: c.querySelector('.baitline-choice-open').textContent, focus: document.activeElement === c.querySelector('.baitline-choice-back'),
    visible: r.height > 0 && !!at && c.contains(at), near: r.top >= l.top && r.top - l.bottom < 120,
    afterLink: a.nextElementSibling === c, held: a.classList.contains('baitline-held'), choices: document.querySelectorAll('.baitline-choice').length,
  };
})()`;
/** Installed in every document before its own scripts: each box Baitline ever puts on the page (with its language and
 *  first words), when the video's data and the first warning came, and every layout shift, to show nothing is ever
 *  drawn in the wrong language first, that waiting for the language costs no visible time, and that tags move nothing. */
const RECORDER = `(() => {
  const seen = (window.__baitlineSeen = { payloadAt: null, bannerAt: null, boxes: [], shift: 0 });
  window.addEventListener('baitline:video', () => { if (seen.payloadAt === null) seen.payloadAt = performance.now(); }, true);
  const OURS = '.baitline-banner, .baitline-note, .baitline-choice, .baitline-tag';
  new MutationObserver((records) => {
    for (const r of records) for (const n of r.addedNodes) {
      if (!(n instanceof Element)) continue;
      for (const e of [n, ...n.querySelectorAll(OURS)]) {
        if (!e.matches(OURS)) continue;
        if (seen.bannerAt === null && e.matches('.baitline-banner')) seen.bannerAt = performance.now();
        seen.boxes.push({ kind: e.className, lang: e.lang, words: e.textContent.slice(0, 90), at: Date.now() });
      }
    }
  }).observe(document, { childList: true, subtree: true });
  try { new PerformanceObserver((list) => { for (const e of list.getEntries()) if (!e.hadRecentInput) seen.shift += e.value; }).observe({ type: 'layout-shift', buffered: true }); } catch {}
})();`;
/** The contrast of every text under `roots`, with the colours the browser uses: the ink over what is behind it. */
const CONTRAST = (roots) => `(() => {
  const read = (c) => { const n = (c.match(/[\\d.]+/g) ?? []).map(Number); return [n[0] ?? 0, n[1] ?? 0, n[2] ?? 0, n[3] ?? 1]; };
  const over = (top, under) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3]));
  const light = (c) => { const [r, g, b] = c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const behind = (e) => {
    const layers = [];
    for (let n = e; n; n = n.parentElement) { const c = read(getComputedStyle(n).backgroundColor); if (c[3] > 0) layers.push(c); if (c[3] === 1) break; }
    return layers.reverse().reduce((under, top) => over(top, under), [255, 255, 255]);
  };
  const found = [];
  for (const root of document.querySelectorAll(${JSON.stringify(roots)})) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let t = walker.nextNode(); t; t = walker.nextNode()) {
      const e = t.parentElement;
      const style = getComputedStyle(e);
      if (!t.data.trim() || !e.getClientRects().length || parseFloat(style.fontSize) === 0) continue; // "→" is drawn, not written
      const back = behind(e);
      const [a, b] = [light(over(read(style.color), back)), light(back)].sort((x, y) => y - x);
      found.push({ text: t.data.trim().slice(0, 40), ratio: Math.round(((a + 0.05) / (b + 0.05)) * 100) / 100, button: !!e.closest('button') });
    }
  }
  return found;
})()`;
/** Every Baitline tag on the page: the video it was drawn for, the video of the thumbnail it sits on, and where. */
const TAGS = `(() => [...document.querySelectorAll('.baitline-tag')].map((tag) => {
  const link = tag.previousElementSibling && tag.previousElementSibling.matches('a[href]') ? tag.previousElementSibling : tag.parentElement.querySelector('a[href*="/watch?v="]');
  const picture = link && (link.querySelector('yt-image, yt-thumbnail-view-model') || link);
  const t = tag.getBoundingClientRect();
  const p = picture ? picture.getBoundingClientRect() : null;
  const s = getComputedStyle(tag);
  return {
    video: tag.dataset.video, link: link ? new URL(link.href).searchParams.get('v') : null, list: link ? new URL(link.href).searchParams.has('list') : null,
    onPicture: !!p && t.left >= p.left && t.top >= p.top && t.right <= p.right + 0.5 && t.bottom <= p.bottom + 0.5 && t.left - p.left <= 10 && t.top - p.top <= 10,
    role: tag.getAttribute('role'), label: tag.getAttribute('aria-label'), lang: tag.lang, text: tag.textContent, events: s.pointerEvents, position: s.position,
    item: (tag.closest('ytd-video-renderer, yt-lockup-view-model') || {}).tagName?.toLowerCase() ?? null, visible: t.width > 40 && t.height > 10,
  };
}))()`;
/** The thumbnails of the lists that should carry a tag: links to a made-up listed video, not a playlist or a mix. */
const SHOULD_TAG = (ids) => `[...document.querySelectorAll('ytd-search a[href*="/watch?v="], ytd-browse[page-subtype="home"] a[href*="/watch?v="], ytd-watch-next-secondary-results-renderer a[href*="/watch?v="]')]
  .filter((a) => a.querySelector('yt-image, yt-thumbnail-view-model') && a.getBoundingClientRect().width > 0 && !new URL(a.href).searchParams.has('list') && ${JSON.stringify(ids)}.includes(new URL(a.href).searchParams.get('v')))
  .map((a) => new URL(a.href).searchParams.get('v'))`;
/** The words of every Baitline surface on the page, and whether the page is still the same document. */
const SURFACES = `(() => {
  const b = document.getElementById('baitline-banner');
  const n = document.querySelector('.baitline-note');
  const c = document.querySelector('.baitline-choice');
  return {
    sameDocument: window.__baitlineSameDocument === true,
    banner: b && { lang: b.lang, title: (b.querySelector('.baitline-title, .baitline-caution-title, .baitline-collapsed-text') || {}).textContent, lead: b.querySelector('.baitline-lead')?.textContent ?? null, head: b.querySelector('.baitline-evidence-head')?.textContent ?? null, rows: [...b.querySelectorAll('.baitline-evidence')].map((li) => ({ quote: li.querySelector('.baitline-quote')?.textContent ?? null, text: (li.querySelector('.baitline-reason') ?? li).textContent.replace(/^→/, '') })), button: b.querySelector('.baitline-button')?.textContent ?? null, privacy: b.querySelector('.baitline-privacy')?.textContent ?? null, caution: b.classList.contains('baitline-caution'), collapsed: b.classList.contains('baitline-collapsed') },
    note: n && { lang: n.lang, title: n.querySelector('.baitline-note-title').textContent, text: n.querySelector('.baitline-note-text').textContent, label: n.getAttribute('aria-label') },
    choice: c && { lang: c.lang, text: c.querySelector('.baitline-choice-text').textContent, back: c.querySelector('.baitline-choice-back').textContent, open: c.querySelector('.baitline-choice-open').textContent, focus: document.activeElement === c.querySelector('.baitline-choice-back'), afterHeld: !!c.previousElementSibling?.classList.contains('baitline-held') || !!document.querySelector('a.baitline-held') },
    counts: [document.querySelectorAll('.baitline-banner').length, document.querySelectorAll('.baitline-note').length, document.querySelectorAll('.baitline-choice').length],
  };
})()`;

// --- Chrome's own rules, compared with Baitline's copy of them ---------------------------------------------------------
/** Messages that exercise every rule of chrome.i18n.getMessage (extension/src/messages.ts). */
const PROBE = {
  named: { message: 'It goes through $HOST$.', placeholders: { host: { content: '$1' } } },
  anyCase: { message: 'A $Thing$ and a $thing$', placeholders: { THING: { content: 'hook' } } },
  order: { message: '$SECOND$ then $FIRST$', placeholders: { first: { content: '$1' }, second: { content: '$2' } } },
  direct: { message: 'Hello $1, $1 again' },
  dollars: { message: 'Costs $$5 · $$$ · $$1 · 50$' },
  dropped: { message: 'a$0b c$x d$' },
  missing: { message: '$1 and $2 and $3' },
  nine: { message: '$9 $8 $1' },
  content: { message: 'Price: $P$', placeholders: { p: { content: 'US$$9 $1' } } },
  notRescanned: { message: '$a$b$', placeholders: { a: { content: '[$b$]' } } },
  MixedCase: { message: 'Hi $1' },
  unicode: { message: '«$Q$» → $1', placeholders: { q: { content: 'señal $2' } } },
  'at@sign': { message: 'An @ in a name: $P@Q$', placeholders: { 'p@q': { content: '$1' } } },
};
/** Files Baitline's rules refuse: Chrome must refuse to load them too. */
const REFUSED = {
  undefinedPlaceholder: { a: { message: 'Hi $NOPE$' } },
  numberedName: { a: { message: '$1$2' } },
  badName: { 'bad-name': { message: 'x' } },
  noMessage: { a: { description: 'no message' } },
  noContent: { a: { message: '$X$', placeholders: { x: { example: 'no content' } } } },
  reservedName: { '@@ui_locale': { message: 'x' } },
};
const SUBS = [[], ['one'], ['one', 'two'], ['$2 $$', 'x$1'], ['1', '2', '3', '4', '5', '6', '7', '8', '9'], ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j']];

/** Loads `messages` as the English of a made-up extension in a temporary folder; returns its id, or the load error. */
async function probe(cdp, dir, name, messages) {
  const folder = join(dir, name);
  mkdirSync(join(folder, '_locales', 'en'), { recursive: true });
  writeFileSync(join(folder, 'manifest.json'), JSON.stringify({ manifest_version: 3, name: `Baitline probe ${name}`, version: '1', default_locale: 'en' }));
  writeFileSync(join(folder, '_locales', 'en', 'messages.json'), JSON.stringify(messages));
  writeFileSync(join(folder, 'probe.html'), '<!doctype html><meta charset="utf-8"><title>probe</title>');
  try {
    return { id: (await cdp.send('Extensions.loadUnpacked', { path: folder })).id };
  } catch (e) {
    return { error: e.message };
  }
}

/** Every message of `messages` with every list of substitutions (and the name in other cases), by Chrome and by Baitline. */
async function compareWithChrome(cdp, dir, name, messages) {
  const { id, error } = await probe(cdp, dir, name, messages);
  if (!id) return { cases: 0, differences: [`${name}: Chrome refused it (${error})`] };
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  try {
    const p = await attach(cdp, targetId);
    await p.s('Page.enable');
    await p.s('Page.navigate', { url: `chrome-extension://${id}/probe.html` });
    await waitFor(p, `typeof chrome !== 'undefined' && !!chrome.i18n`, `the probe page ${name}`);
    const names = Object.keys(messages).flatMap((k) => [k, k.toUpperCase(), k.toLowerCase()]);
    const asked = names.flatMap((key) => SUBS.map((subs) => ({ key, subs })));
    const chrome = await p.evaluate(`${JSON.stringify(asked)}.map(({ key, subs }) => chrome.i18n.getMessage(key, subs) ?? null)`);
    const bundle = compileBundle(messages);
    const differences = [];
    asked.forEach(({ key, subs }, i) => {
      const ours = formatMessage(bundle, key, subs);
      if (chrome[i] !== ours) differences.push(`${name}/${key} ${JSON.stringify(subs)}: Chrome ${JSON.stringify(chrome[i])}, Baitline ${JSON.stringify(ours)}`);
    });
    return { cases: asked.length, differences };
  } finally {
    await cdp.send('Target.closeTarget', { targetId }).catch(() => {});
  }
}

// --- one run per language -----------------------------------------------------------------------------------------
async function run(lang, { compare = false } = {}) {
  const bundle = BUNDLES[lang];
  const msg = (key, ...subs) => formatMessage(bundle, key, subs);
  const msgs = FILES[lang];
  const browser = other(lang);
  const results = [];
  const check = (ok, what, detail = '') => {
    results.push({ ok: !!ok, what });
    console.log(`  ${ok ? '✓' : '✗'} ${what}${ok || !detail ? '' : `: ${detail}`}`);
  };
  const problems = [];
  /** Every text measured so far, with where it was. */
  const contrasts = [];
  const measure = async (page, where, roots) => {
    const found = await page.evaluate(CONTRAST(roots));
    if (found.length === 0) problems.push(`nothing to measure: ${where}`);
    contrasts.push(...found.map((f) => ({ ...f, where })));
  };

  const cdp = await launch(browser);
  try {
    const { id } = await cdp.send('Extensions.loadUnpacked', { path: LOAD });
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const page = await attach(cdp, targetId);
    /** The content script's world in the page (the newest one: each full page load makes another). */
    let baitlineWorld = null;
    cdp.on((m) => {
      if (m.sessionId !== page.sessionId) return;
      if (m.method === 'Runtime.executionContextCreated' && m.params.context.auxData?.type === 'isolated' && m.params.context.name === FILES.en.extName.message && m.params.context.auxData?.isDefault === false) baitlineWorld = m.params.context.id;
      if (m.method === 'Runtime.exceptionThrown') problems.push(`exception: ${m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text}`);
      if (m.method === 'Runtime.consoleAPICalled' && (m.params.type === 'error' || m.params.type === 'warning')) problems.push(`console.${m.params.type}: ${m.params.args.map((a) => a.value ?? a.description).join(' ')}`);
      if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') problems.push(`log: ${m.params.entry.text} ${m.params.entry.url ?? ''}`);
      if (m.method === 'Fetch.requestPaused') serve(page, m.params);
    });
    await page.s('Runtime.enable');
    await page.s('Log.enable');
    await page.s('Page.enable');
    await page.s('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
    await page.s('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await page.s('Page.addScriptToEvaluateOnNewDocument', { source: RECORDER });

    console.log(`\n${lang}: extension ${id} loaded from ${LOAD}, Chrome in ${browser === 'es' ? 'Spanish' : 'English'}`);
    // The background worker (badge and tooltips), attached when first needed: an evaluation sent while a worker is still
    // starting can stall in Chrome, so the first facts come from an extension page (the popup) instead.
    let sw = null;
    const worker = async () => {
      for (let i = 0; i < 50 && !sw; i++) {
        const info = (await cdp.send('Target.getTargets')).targetInfos.find((t) => t.type === 'service_worker' && t.url.startsWith(`chrome-extension://${id}/`));
        if (info) sw = await attach(cdp, info.targetId);
        else await sleep(100);
      }
      return sw;
    };
    let tab = null;
    const findTab = `(async () => { for (const t of await chrome.tabs.query({})) { try { const state = await chrome.tabs.sendMessage(t.id, { type: 'baitline:get-state' }); if (state) return { tabId: t.id, state, badge: await chrome.action.getBadgeText({ tabId: t.id }), title: await chrome.action.getTitle({ tabId: t.id }) }; } catch {} } return null; })()`;
    const tabInfo = async () => (await worker()).evaluate(findTab);
    const defaultTitle = async () => (await worker()).evaluate(`chrome.action.getTitle({})`);
    /** The choice of language in a popup: "English / Español", each in its own language, the one in use pressed. */
    const choiceOk = (c, l) =>
      c.role === 'group' && c.outsideLive && c.label === translateTo(l, 'popupLanguage') && c.buttons.map((b) => `${b.text}/${b.lang}/${b.pressed}`).join() === `English/en/${l === 'en'},Español/es/${l === 'es'}`;
    /** What Chrome says about the extension and its settings, asked from one of its pages. */
    const FACTS = `(async () => ({ ui: chrome.i18n.getUILanguage(), page: navigator.language, self: await chrome.management.getSelf(), title: await chrome.action.getTitle({}), saved: await chrome.storage.local.get(null) }))()`;

    // The popup, pointed at the YouTube tab (a popup opened as a page would otherwise look at itself), or at no tab.
    const popupWords = [];
    const popup = async (name, { idle = false, record = true } = {}) => {
      // In a window of its own, as Chrome's popup floats over the page: the page stays visible (a hidden background tab
      // can be held back for seconds, which a real popup never does to it).
      const target = await cdp.send('Target.createTarget', { url: 'about:blank', newWindow: true });
      const p = await attach(cdp, target.targetId);
      await p.s('Page.enable');
      await p.s('Emulation.setDeviceMetricsOverride', { width: 340, height: 600, deviceScaleFactor: 2, mobile: false }); // Chrome's largest popup
      await p.s('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] }); // the picture, still
      await p.s('Page.addScriptToEvaluateOnNewDocument', { source: `chrome.tabs.query = async () => ${tab ? `[{ id: ${tab.tabId} }]` : '[]'}; window.__titles = []; window.__langAt = {}; new MutationObserver(() => { const l = document.documentElement?.lang; if (l && !window.__langAt[l]) window.__langAt[l] = Date.now(); }).observe(document, { subtree: true, attributes: true, attributeFilter: ['lang'] }); new MutationObserver(() => { const h = document.querySelector('.state-title'); if (h && window.__titles.at(-1) !== h.textContent) window.__titles.push(document.documentElement.lang + ':' + h.textContent); }).observe(document, { childList: true, subtree: true });` });
      await p.s('Page.navigate', { url: `chrome-extension://${id}/popup.html` });
      await waitFor(p, `!!document.querySelector('.state-title')${idle ? '' : ` && !document.querySelector('.tone-idle')`}`, `the ${name} popup`);
      const read = () => p.evaluate(`(async () => ({ tone: document.querySelector('.state').className, title: document.querySelector('.state-title').textContent, body: document.querySelector('.state-body')?.textContent ?? null, items: [...document.querySelectorAll('.state-items li')].map((li) => li.textContent), again: document.querySelector('.button')?.textContent ?? null, privacy: document.querySelector('.privacy').textContent, census: document.querySelector('.census')?.textContent ?? null, link: document.querySelector('.source').href, source: document.querySelector('.source').textContent, lang: document.documentElement.lang, choice: { label: document.querySelector('.lang').getAttribute('aria-label'), role: document.querySelector('.lang').getAttribute('role'), buttons: [...document.querySelectorAll('.lang button')].map((b) => ({ text: b.textContent, lang: b.lang, pressed: b.getAttribute('aria-pressed') })), outsideLive: !document.querySelector('.lang').closest('[aria-live]') }, titles: window.__titles, font: await document.fonts.ready.then((set) => [...set].some((f) => f.family.replace(/"/g, '') === 'Google Sans Flex' && f.status === 'loaded')), picture: document.querySelector('.state-icon[aria-hidden="true"] > .scene')?.getAttribute('class').split('scene-')[1] ?? null, wide: document.documentElement.scrollWidth, high: Math.ceil(document.body.getBoundingClientRect().height) }))()`);
      const info = await read();
      await measure(p, `${name} popup`, 'body');
      if (record) popupWords.push(...info.titles);
      const snap = async (file) => {
        const { data } = await p.s('Page.captureScreenshot', { format: 'png' });
        writeFileSync(join(OUT, file), Buffer.from(data, 'base64'));
        return join(OUT, file);
      };
      await snap(`${lang}-popup-${name}.png`);
      return { info, p, read, snap, close: () => cdp.send('Target.closeTarget', { targetId: target.targetId }).catch(() => {}) };
    };
    /** Chooses a language in an open popup, with the mouse or the keyboard (Tab to it, then Enter or Space). */
    const choose = async (pop, l, how = 'mouse') => {
      const button = `.lang button[data-lang="${l}"]`;
      if (how === 'mouse') await click(pop.p, button);
      else {
        await pop.p.s('Page.bringToFront');
        for (let i = 0; i < 8 && !(await pop.p.evaluate(`document.activeElement?.matches(${JSON.stringify(button)}) ?? false`)); i++) await press(pop.p, 'Tab');
        await press(pop.p, how === 'space' ? ' ' : 'Enter');
      }
      await waitFor(pop.p, `document.documentElement.lang === ${JSON.stringify(l)} && document.querySelector(${JSON.stringify(button)}).getAttribute('aria-pressed') === 'true'`, `the popup in ${l}`);
      return pop.read();
    };

    // 0. Chrome is in the other language; the extension is in English until "Español" is chosen in its popup.
    {
      const pop = await popup('start', { idle: true, record: false });
      const facts = await pop.p.evaluate(FACTS);
      check(facts.ui.toLowerCase().startsWith(browser) && facts.page.toLowerCase().startsWith(browser) && Object.keys(facts.saved).length === 0, `Chrome is in ${browser === 'es' ? 'Spanish' : 'English'} (${facts.ui}, pages see ${facts.page}) and nothing is saved yet`, JSON.stringify(facts));
      check(facts.self.name === FILES.en.extName.message && facts.self.description === FILES.en.extDescription.message && facts.title === FILES.en.actionTitle.message, "English by default: the extension's name, description and default tooltip, whatever the browser's language", JSON.stringify(facts));
      check(JSON.stringify(facts.self.permissions) === '["storage"]' && facts.self.hostPermissions.length === 0, 'its only permission is "storage" (no install warning), next to its content scripts on www.youtube.com', JSON.stringify(facts.self));
      check(pop.info.lang === 'en' && pop.info.title === FILES.en.popupNoPage.message && choiceOk(pop.info.choice, 'en') && pop.info.picture === 'video', 'the popup opens in English, with "English / Español" and English pressed, and a picture of a video to open', JSON.stringify(pop.info));
      if (lang !== 'en') {
        // Before any page opens: "Español" in the popup, with the keyboard.
        const chosen = await choose(pop, lang, 'keyboard');
        await sleep(300);
        const after = await pop.p.evaluate(FACTS);
        check(chosen.title === msg('popupNoPage') && chosen.lang === lang && choiceOk(chosen.choice, lang) && after.saved.lang === lang, `Tab and Enter on "${LANGUAGE_NAME[lang]}": the popup turns ${lang} at once, and the choice is saved (${JSON.stringify(after.saved)})`, JSON.stringify({ chosen, saved: after.saved }));
        check(after.title === msg('actionTitle'), 'the default toolbar tooltip follows', after.title);
        await pop.snap(`${lang}-popup-chosen.png`);
      }
      await pop.close();
    }

    await page.s('Page.navigate', { url: 'https://www.youtube.com/watch?v=fixture-lure&theme=light' });
    const log = () => page.evaluate(`[...document.querySelectorAll('#fx-log li')].map((li) => li.textContent).join('\\n')`);
    const opened = async (host) => (await log()).split('\n').filter((l) => l.includes(`link opened (not really): ${host}`)).length;
    const hasChoice = () => page.evaluate(`!!document.querySelector('.baitline-choice')`);

    // 1. The warning: what can be lost, and the video's own lines with why they give it away. No score.
    await waitFor(page, `!!document.querySelector('#baitline-banner .baitline-quote')`, 'the warning with its quotes');
    const banner = await page.evaluate(BANNER);
    check(banner.title === msg('bannerTitle'), `warning title in ${lang}`, banner.title);
    check(banner.lead === `${msg('bannerLead')} ${msg('bannerSpread')}`, 'it names the accounts, items, passwords, cards and friends at stake', banner.lead);
    const quotes = [
      { quote: msg('quote', 'Password: …'), text: msg('reason_archive_password') },
      { quote: msg('quote', 'mediafire.com/…'), text: msg('reason_file_host') },
      { quote: msg('quote', 'Undetected'), text: msg('reason_undetected_claim') },
    ];
    check(banner.head === msg('bannerEvidence') && JSON.stringify(banner.rows) === JSON.stringify(quotes), 'it quotes 3 lines of this video, each with a reason', JSON.stringify(banner.rows));
    check(!/\b\d+ (?:of|de) \d+\b/.test(banner.text) && !banner.text.includes('fixture'), 'no "3 of 8" score; the password and the full link are not repeated', banner.text);
    check(banner.lang === lang, 'lang attribute matches the language', banner.lang);
    check(banner.nextId === 'bottom-row' && banner.width === banner.descWidth, 'sits above the description row, same width', JSON.stringify(banner));
    check(banner.animation === 'none', 'no animation with reduced motion', banner.animation);
    check(banner.banners === 1, 'exactly one warning');

    // 2. The note above the pinned comment.
    await waitFor(page, `!!document.querySelector('.baitline-note')`, 'the pinned-comment note');
    const note = await page.evaluate(`(() => { const n = document.querySelector('.baitline-note'); return { pinned: n.parentElement.querySelector('#comment[pinned]') !== null, first: n.parentElement.firstElementChild === n, title: n.querySelector('.baitline-note-title').textContent }; })()`);
    check(note.pinned && note.first && note.title === msg('noteTitle'), 'note sits on the pinned comment', JSON.stringify(note));
    await shot(page, '#above-the-fold', `${lang}-light-warning.png`);
    await measure(page, 'light theme, warning and note', '.baitline-banner, .baitline-note');
    const looks = await page.evaluate(`(() => { const b = document.getElementById('baitline-banner'); const s = getComputedStyle(b); const fish = b.querySelector('.baitline-pal svg').getBoundingClientRect(); const title = b.querySelector('.baitline-title').getBoundingClientRect(); return { edge: s.borderTopColor, font: s.fontFamily, quote: getComputedStyle(b.querySelector('.baitline-quote')).backgroundColor, fish: fish.width > 40 && fish.left >= title.right, still: b.getAnimations({ subtree: true }).length }; })()`);
    check(looks.edge === 'rgb(255, 122, 107)' && looks.quote === 'rgb(255, 207, 63)' && /^"?Roboto/.test(looks.font) && looks.fish && looks.still === 0, "the warning's look: coral edge, the video's words in yellow, YouTube's own font, the fish still beside the title", JSON.stringify(looks));

    // 2b. Nothing was ever drawn in another language first, and waiting for the saved language cost no visible time.
    const seen = await page.evaluate(`window.__baitlineSeen`);
    const wrong = seen.boxes.filter((b) => b.lang !== lang || (lang === 'es' && b.words.includes(FILES.en.bannerTitle.message)));
    const delay = seen.payloadAt !== null && seen.bannerAt !== null ? Math.round(seen.bannerAt - seen.payloadAt) : null;
    check(seen.boxes.length >= 2 && wrong.length === 0, `every box Baitline put on the page since it loaded was in ${lang} (${seen.boxes.length} boxes): no flash of another language`, JSON.stringify(wrong));
    check(delay !== null && delay < 250, `the warning came ${delay} ms after the video's data reached the page`, JSON.stringify(seen));

    // 3. A click on the download link in the collapsed (clamped) description is held, with a choice by the link.
    await click(page, '#snippet a[href*="mediafire"]');
    let choice = await page.evaluate(CHOICE('#snippet a[href*="mediafire"]'));
    check(choice?.text === `${msg('choiceTitle')} ${msg('choiceFileHost', 'mediafire.com')}` && (await opened('www.mediafire.com')) === 0, 'click held: the choice names the real host and its kind', JSON.stringify(choice));
    check(choice?.visible && choice.near && choice.held, 'the choice shows right under the link, even in the clamped description', JSON.stringify(choice));
    check(choice?.focus && choice.back === msg('choiceBack') && choice.open === msg('choiceOpen'), 'big "Take me back" has the focus, small "Open anyway" next to it', JSON.stringify(choice));
    await shot(page, '#above-the-fold', `${lang}-light-choice.png`);
    await measure(page, 'light theme, held link', '.baitline-choice, a.baitline-held');
    const lit = await page.evaluate(`getComputedStyle(document.querySelector('a.baitline-held')).backgroundColor`);
    check(lit === 'rgb(255, 207, 63)', 'the held link is lit in yellow, like the words of the warning', lit);
    await click(page, '.baitline-choice-back');
    const back = await page.evaluate(`({ choice: !!document.querySelector('.baitline-choice'), focus: !!document.activeElement && document.activeElement.matches('#snippet a[href*="mediafire"]'), held: document.querySelectorAll('a.baitline-held').length })`);
    check(!back.choice && back.focus && back.held === 0 && (await opened('www.mediafire.com')) === 0, '"Take me back" only closes it, and gives the focus back to the link', JSON.stringify(back));

    // 4. "Open anyway" is the only way through, once; the next click is held again.
    await page.evaluate(`document.getElementById('expand').click()`);
    await click(page, '#expanded a[href*="mediafire"]');
    choice = await page.evaluate(CHOICE('#expanded a[href*="mediafire"]'));
    check(choice?.afterLink && choice.visible, 'in the expanded description the choice comes right after the link', JSON.stringify(choice));
    await click(page, '.baitline-choice-open');
    check((await opened('www.mediafire.com')) === 1 && !(await hasChoice()), '"Open anyway" opens the link');
    await click(page, '#expanded a[href*="mediafire"]');
    check((await opened('www.mediafire.com')) === 1 && (await hasChoice()), 'the next click is held again');
    await press(page, 'Escape');
    check(!(await hasChoice()) && (await opened('www.mediafire.com')) === 1, 'Esc closes the choice, like "Take me back"');
    await click(page, '#expanded a[href*="&t="]');
    check((await log()).includes('&t=30s'), 'timestamps are never held');

    // 4b. Baitline's buttons answer only to the person: a click a page script makes does nothing, and "Open anyway" opens
    //     only the link the box described.
    await page.evaluate(`document.querySelector('#baitline-banner .baitline-button').click()`);
    await sleep(300);
    check(await page.evaluate(`!document.getElementById('baitline-banner').classList.contains('baitline-collapsed')`), 'a click made by a page script cannot fold the warning (not a trusted event)');
    await click(page, '#expanded a[href*="mediafire"]');
    await page.evaluate(`document.querySelector('.baitline-choice-open').click()`);
    await sleep(300);
    check((await hasChoice()) && (await opened('www.mediafire.com')) === 1, 'a click made by a page script cannot open a held link through "Open anyway"');
    const sameHref = await page.evaluate(`(() => { const a = document.querySelector('#expanded a[href*="mediafire"]'); const old = a.getAttribute('href'); a.setAttribute('href', 'https://example.com/changed-fixture'); return old; })()`);
    await click(page, '.baitline-choice-open');
    check((await opened('www.mediafire.com')) === 1 && (await opened('example.com')) === 0 && !(await hasChoice()), '"Open anyway" opens nothing when the link changed after the box described it');
    await page.evaluate(`document.querySelector('#expanded a[href="https://example.com/changed-fixture"]').setAttribute('href', ${JSON.stringify(sameHref)})`);

    // 5. A middle click on a link of the pinned comment.
    await click(page, 'ytd-comment-thread-renderer #content a[href*="discord"]', 'middle');
    const inComment = await page.evaluate(`(() => { const c = document.querySelector('.baitline-choice'); const t = c && c.closest('ytd-comment-thread-renderer'); return c && { text: c.querySelector('.baitline-choice-text').textContent, pinned: !!t && !!t.querySelector('#comment[pinned]') }; })()`);
    check(inComment?.pinned && inComment.text === `${msg('choiceTitle')} ${msg('choiceChat', 'discord.gg')}` && !(await log()).includes('discord'), 'middle click on the pinned comment link is held too', JSON.stringify(inComment));
    await shot(page, 'ytd-comments', `${lang}-light-pinned-comment.png`);
    await press(page, 'Escape');

    // 6. Esc folds the warning; the links stay held after that, a quick second click included.
    await page.evaluate(`document.querySelector('#baitline-banner .baitline-button').focus()`);
    await press(page, 'Escape');
    const folded = await page.evaluate(`({ collapsed: document.getElementById('baitline-banner').classList.contains('baitline-collapsed'), focus: document.activeElement.textContent, text: document.querySelector('.baitline-collapsed-text').textContent })`);
    check(folded.collapsed && folded.focus === msg('bannerShow') && folded.text === msg('bannerCollapsed'), 'Esc folds the warning, focus stays on "show"', JSON.stringify(folded));
    await measure(page, 'light theme, folded', '.baitline-banner');
    await click(page, '#expanded a[href*="mediafire"]');
    await click(page, '#expanded a[href*="mediafire"]');
    check((await opened('www.mediafire.com')) === 1 && (await hasChoice()), 'folded, the warning still holds every click, a quick second one too');
    await press(page, 'Escape');

    // 7. The background worker: badge and tooltip for this tab.
    tab = await tabInfo();
    check(tab?.state.kind === 'lure' && tab.state.dismissed === true, 'content script answers with the tab state', JSON.stringify(tab?.state));
    check(tab?.badge === '!' && tab.title === msg('actionTitleLure'), 'toolbar badge "!" and tooltip on a lure', JSON.stringify(tab));

    // One date, or both when the list joins the two families of searches: the words around them, and each day and year (a
    // store zip has no census.json to read them from, so there the words are enough).
    const dates = CENSUS_AT.filter(Boolean).map((at) => [String(new Date(at).getUTCDate()), String(new Date(at).getUTCFullYear())]);
    const wordsOf = (m) => m.message.split(/\$(?:DATE|OTHER)\$/);
    const around = (text, words) => !!text && text.startsWith(words[0]) && text.endsWith(words.at(-1)) && (words.length < 3 || text.includes(words[1]));
    const censusOk = (text) => {
      if (dates.length === 0) return [msgs.popupCensus, msgs.popupCensusBoth].some((m) => around(text, wordsOf(m)));
      const words = wordsOf(dates.length > 1 ? msgs.popupCensusBoth : msgs.popupCensus);
      if (!around(text, words)) return false;
      const parts = words.length > 2 ? [text.slice(0, text.indexOf(words[1])), text.slice(text.indexOf(words[1]) + words[1].length)] : [text];
      return dates.every(([day, year], i) => parts[i]?.includes(day) && parts[i]?.includes(year));
    };

    // 8. The popup on the lure.
    let pop = await popup('lure');
    const labels = ['signal_archive_password', 'signal_file_host', 'signal_undetected_claim'].map((k) => msg(k));
    check(pop.info.title === msg('popupLure') && pop.info.body === msg('popupLureBody') && pop.info.again === msg('popupShowAgain'), 'popup shows the lure and "show again"', JSON.stringify(pop.info));
    check(JSON.stringify(pop.info.items) === JSON.stringify(labels), 'popup lists the signs, worded as warnings', JSON.stringify(pop.info.items));
    check(pop.info.privacy === msg('popupPrivacy') && pop.info.link === REPO && pop.info.source === msg('popupSource') && pop.info.lang === lang, 'popup: privacy line (only youtube.com, sends nothing), source link and language', JSON.stringify(pop.info));
    check(choiceOk(pop.info.choice, lang), `popup: "English / Español", each in its own language (lang attributes), ${lang} pressed, the group named "${msg('popupLanguage')}" and outside the part read out on changes`, JSON.stringify(pop.info.choice));
    check(censusOk(pop.info.census), 'popup: date of the census list', pop.info.census);
    check(pop.info.font && pop.info.picture === 'lure' && pop.info.wide === 340 && pop.info.high <= 600, `popup: its typeface loads from the extension, its picture shows the lure, and with 3 signs it fits without scrolling (${pop.info.high} px of 600)`, JSON.stringify(pop.info));
    await click(pop.p, '.button');
    await sleep(300);
    check(await page.evaluate(`!document.getElementById('baitline-banner').classList.contains('baitline-collapsed')`), '"Show the warning again" unfolds the warning on the page');
    await pop.close();

    // Single-page navigation through the other fixture videos.
    const go = async (key) => {
      await page.evaluate(`document.querySelector('#fx-videos [data-go="${key}"]').click()`);
      await sleep(1700);
      return page.evaluate(`({ banners: document.querySelectorAll('.baitline-banner').length, notes: document.querySelectorAll('.baitline-note').length, choices: document.querySelectorAll('.baitline-choice').length })`);
    };

    // 9. A clean video: nothing on the page, and a popup that does not reassure.
    let s = await go('fixture-clean');
    let state = await tabInfo();
    check(s.banners === 0 && s.notes === 0 && state?.badge === '' && state.state.kind === 'clean', 'clean video: no warning, no note, no badge', JSON.stringify({ s, state }));
    pop = await popup('clean');
    check(pop.info.title === msg('popupClean') && pop.info.body === msg('popupCleanBody') && pop.info.tone.includes('tone-clean') && pop.info.picture === 'clean', 'popup on a clean video: "no typical warning signs, that doesn’t make it safe"', JSON.stringify(pop.info));
    await pop.close();

    // 10. One warning sign: a smaller amber caution note, no pinned-comment note, no held clicks, no badge.
    s = await go('fixture-one');
    await waitFor(page, `!!document.querySelector('#baitline-banner.baitline-caution .baitline-quote')`, 'the caution note');
    const caution = await page.evaluate(BANNER);
    check(caution.caution && caution.title === msg('cautionTitle') && JSON.stringify(caution.rows) === JSON.stringify([{ quote: msg('quote', 'mediafire.com/…'), text: msg('reason_file_host') }]), 'one sign: a caution note that quotes it', JSON.stringify(caution));
    check(caution.notes === 0 && caution.nextId === 'bottom-row', 'no pinned-comment note with a single sign', JSON.stringify(caution));
    const edge = await page.evaluate(`getComputedStyle(document.getElementById('baitline-banner')).borderTopColor`);
    check(edge === 'rgb(255, 207, 63)', "the caution note's edge is yellow, not the coral of the warning", edge);
    await measure(page, 'light theme, caution note', '.baitline-banner');
    await click(page, '#snippet a[href*="mediafire"]');
    check((await opened('www.mediafire.com')) === 2 && !(await hasChoice()), 'its links are not held');
    state = await tabInfo();
    check(state?.state.kind === 'caution' && state.badge === '' && state.title === msg('actionTitleCaution'), 'no badge; the tooltip names the one sign', JSON.stringify(state));
    await shot(page, '#above-the-fold', `${lang}-light-caution.png`);
    pop = await popup('caution');
    check(pop.info.title === msg('popupCaution') && JSON.stringify(pop.info.items) === JSON.stringify([msg('signal_file_host')]) && pop.info.tone.includes('tone-caution') && pop.info.picture === 'caution', 'popup: "one warning sign, be careful with downloads here"', JSON.stringify(pop.info));
    await pop.close();

    // 10b. A lure that offers no download (an "undetected" claim and a line for AI readers): the title is about videos
    //      like it, in the warning, folded, the tooltip and the popup. It never says "download".
    s = await go('fixture-cheat');
    await waitFor(page, `!!document.querySelector('#baitline-banner .baitline-quote')`, 'the warning on the lure without a download');
    const cheat = await page.evaluate(BANNER);
    state = await tabInfo();
    check(cheat.title === msg('bannerTitleVideo') && !/download|descarga/i.test(cheat.title), 'no download offered: the title is about videos like it', cheat.title);
    check(state?.state.kind === 'lure' && state.badge === '!' && state.title === msg('actionTitleLureVideo'), 'its toolbar tooltip does not mention a download', JSON.stringify(state));
    await click(page, '#baitline-banner .baitline-button');
    const cheatFolded = await page.evaluate(`document.querySelector('.baitline-collapsed-text')?.textContent ?? ''`);
    check(cheatFolded === msg('bannerCollapsedVideo'), 'its folded line says the same', cheatFolded);
    pop = await popup('cheat');
    check(pop.info.title === msg('popupLureVideo'), 'its popup title says the same', JSON.stringify(pop.info));
    await pop.close();
    await click(page, '#baitline-banner .baitline-button');

    // 11. On the census list, with nothing to read: the list alone warns, in full, and holds nothing it cannot see.
    s = await go('tracked');
    await waitFor(page, `!!document.getElementById('baitline-banner')`, 'the warning on the census video');
    const listed = await page.evaluate(BANNER);
    state = await tabInfo();
    check(listed.h1 === '' && listed.title === msg('bannerTitleVideo') && listed.head === msg('bannerTrackedOnly') && listed.rows.length === 0, 'census video that cannot be read: full warning from the census list alone', JSON.stringify(listed));
    check(state?.state.kind === 'lure' && state.state.tracked && state.badge === '!', 'state "lure, in the census" and the badge', JSON.stringify(state));
    pop = await popup('census');
    check(pop.info.title === msg('popupLureVideo') && pop.info.body === msg('bannerTrackedOnly') && pop.info.items.length === 0 && censusOk(pop.info.census), 'popup: on the census list, with its date', JSON.stringify(pop.info));
    await pop.close();

    // 12. A page script posing as the bridge cannot lower the verdict: neither after the real payload nor before it.
    s = await go('fixture-lure');
    await waitFor(page, `document.querySelectorAll('#baitline-banner .baitline-quote').length === 3`, 'the warning again');
    await page.evaluate(`document.getElementById('fx-spoof').click()`);
    await sleep(600);
    let spoofed = await page.evaluate(BANNER);
    check(spoofed?.rows.length === 3 && !spoofed.caution && (await log()).includes('fake clean payload'), 'a fake clean payload after the real one changes nothing', JSON.stringify(spoofed));
    await page.evaluate(`document.getElementById('fx-spoof-first').click()`);
    await go('');
    await go('fixture-lure');
    await waitFor(page, `document.querySelectorAll('#baitline-banner .baitline-quote').length === 3`, 'the warning with fake payloads first');
    spoofed = await page.evaluate(BANNER);
    const fakes = (await log()).split('\n').filter((l) => l.includes('fake clean payload') && l.includes('before the bridge')).length;
    check(spoofed.rows.length === 3 && fakes >= 1, 'a fake clean payload sent before the real one changes nothing either', JSON.stringify({ fakes, rows: spoofed.rows.length }));
    await page.evaluate(`document.getElementById('fx-spoof-first').click()`);

    // 13. Home, back, and comment rows that YouTube re-uses.
    s = await go('');
    check(s.banners === 0 && s.notes === 0 && s.choices === 0, 'home page: nothing left behind', JSON.stringify(s));
    await go('fixture-lure');
    await waitFor(page, `!!document.querySelector('.baitline-note')`, 'the note after navigating back');
    s = await page.evaluate(`({ banners: document.querySelectorAll('.baitline-banner').length, notes: document.querySelectorAll('.baitline-note').length })`);
    check(s.banners === 1 && s.notes === 1, 'back on the lure: one warning, one note', JSON.stringify(s));
    await page.evaluate(`document.getElementById('fx-resort').click()`);
    await sleep(500);
    const moved = await page.evaluate(`(() => { const rows = [...document.querySelectorAll('ytd-comment-thread-renderer:not([hidden])')]; return { note: rows.findIndex((r) => r.querySelector('.baitline-note')), pinned: rows.findIndex((r) => r.querySelector('#comment[pinned]')), notes: document.querySelectorAll('.baitline-note').length }; })()`);
    check(moved.note === moved.pinned && moved.note === 2 && moved.notes === 1, 'note follows the pinned comment when YouTube re-uses rows', JSON.stringify(moved));

    // 14. A slow network (seen on youtube.com): the address moves to the next video at once, but the lure's page stays
    //     on screen until the next one is drawn. Its links must stay held until then, and nothing of it may stay after.
    await page.evaluate(`document.getElementById('fx-slow').click()`);
    const openedBefore = await opened('www.mediafire.com');
    await page.evaluate(`document.querySelector('#fx-videos [data-go="fixture-clean"]').click()`);
    await waitFor(page, `new URL(location.href).searchParams.get('v') === 'fixture-clean'`, 'the address of the next video');
    await sleep(700);
    const drawnBefore = await page.evaluate(`document.querySelector('ytd-watch-flexy').getAttribute('video-id')`);
    await click(page, '#snippet a[href*="mediafire"]');
    const loading = await page.evaluate(CHOICE('#snippet a[href*="mediafire"]'));
    await sleep(600); // the content script checks the page again meanwhile: the choice must stay
    const stays = await hasChoice();
    check(drawnBefore === 'fixture-lure' && loading?.visible && stays && (await opened('www.mediafire.com')) === openedBefore, 'while the next video loads, the lure still on screen keeps its links held', JSON.stringify({ drawnBefore, loading, stays }));
    await waitFor(page, `document.querySelector('ytd-watch-flexy').getAttribute('video-id') === 'fixture-clean'`, 'the next page, drawn late', 8000);
    await sleep(800);
    s = await page.evaluate(`({ banners: document.querySelectorAll('.baitline-banner').length, notes: document.querySelectorAll('.baitline-note').length, choices: document.querySelectorAll('.baitline-choice').length, held: document.querySelectorAll('.baitline-held').length })`);
    state = await tabInfo();
    check(s.banners === 0 && s.notes === 0 && s.choices === 0 && s.held === 0 && state?.state.kind === 'clean' && state.badge === '', 'once the clean video is drawn, nothing of the lure is left', JSON.stringify({ s, state }));
    await page.evaluate(`document.getElementById('fx-slow').click()`);

    // 15. No player data at all (YouTube changed it): after 3 s the title and description are read from the page.
    //     Until then there is no verdict, and a click on an outside link waits for it: here the verdict is "lure".
    await page.s('Page.navigate', { url: 'https://www.youtube.com/watch?v=fixture-lure&theme=light&player=off' });
    await waitFor(page, `!!document.querySelector('#snippet a[href*="mediafire"]') && !!document.querySelector('ytd-watch-flexy[video-id="fixture-lure"]')`, 'the page without player data');
    const early = await tabInfo();
    await click(page, '#snippet a[href*="mediafire"]');
    const waiting = await page.evaluate(`({ pending: !!document.querySelector('a.baitline-pending'), choice: !!document.querySelector('.baitline-choice') })`);
    await waitFor(page, `!!document.querySelector('.baitline-choice')`, 'the choice once the verdict is known', 6000);
    const decided = await page.evaluate(CHOICE('#snippet a[href*="mediafire"]'));
    check(early?.state.kind === 'checking' && waiting.pending && !waiting.choice && decided?.visible && (await opened('www.mediafire.com')) === 0, 'a click before the verdict waits for it, then the "lure" verdict holds it with the choice', JSON.stringify({ early: early?.state.kind, waiting, decided }));
    await press(page, 'Escape');
    await waitFor(page, `document.querySelectorAll('#baitline-banner .baitline-quote').length === 3`, 'the warning read from the page', 9000);
    const fromPage = await page.evaluate(BANNER);
    check(JSON.stringify(fromPage.rows) === JSON.stringify(quotes), 'without player data, the page text gives the same warning and quotes', JSON.stringify(fromPage.rows));
    await click(page, '#snippet a[href*="mediafire"]');
    check((await hasChoice()) && (await opened('www.mediafire.com')) === 0, 'and the same held click');
    await press(page, 'Escape');

    // Dark theme pictures.
    await page.evaluate(`document.querySelector('#fx-theme [data-theme="dark"]').click()`);
    await sleep(200);
    await shot(page, '#above-the-fold', `${lang}-dark-warning.png`);
    await click(page, '#snippet a[href*="mediafire"]');
    await shot(page, '#above-the-fold', `${lang}-dark-choice.png`);
    await measure(page, 'dark theme, warning, note and held link', '.baitline-banner, .baitline-note, .baitline-choice, a.baitline-held');
    await press(page, 'Escape');
    await shot(page, 'ytd-comments', `${lang}-dark-pinned-comment.png`);
    await go('fixture-one');
    await waitFor(page, `!!document.querySelector('#baitline-banner.baitline-caution')`, 'the caution note, dark');
    await shot(page, '#above-the-fold', `${lang}-dark-caution.png`);
    await measure(page, 'dark theme, caution note', '.baitline-banner');

    // 16. Still without player data, a clean video: a click before the verdict waits, and goes through the moment the
    //     verdict says "clean", with no choice shown.
    const discordBefore = (await log()).split('\n').filter((l) => l.includes('link opened (not really): discord.gg')).length;
    await page.evaluate(`document.querySelector('#fx-videos [data-go="fixture-clean"]').click()`);
    await waitFor(page, `!!document.querySelector('ytd-watch-flexy[video-id="fixture-clean"]') && !!document.querySelector('#snippet a[href*="discord"]')`, 'the clean video without player data');
    const t0 = Date.now();
    await click(page, '#snippet a[href*="discord"]');
    const held = (await log()).split('\n').filter((l) => l.includes('link opened (not really): discord.gg')).length - discordBefore;
    await waitFor(page, `[...document.querySelectorAll('#fx-log li')].filter((li) => li.textContent.includes('link opened (not really): discord.gg')).length > ${discordBefore}`, 'the clean link, let through', 6000);
    const waited = Date.now() - t0;
    state = await tabInfo();
    check(held === 0 && waited < 4000 && !(await hasChoice()) && state?.state.kind === 'clean', `on a clean video the waiting click goes through as soon as the verdict comes (${(waited / 1000).toFixed(1)} s, no choice)`, JSON.stringify({ held, waited, kind: state?.state.kind }));

    // 17. A layout YouTube showed some visitors (Dec 2026): no description under the title, it is in a side panel. The
    //     warning goes right under the channel row, and the download link in the panel is held.
    await page.s('Page.navigate', { url: 'https://www.youtube.com/watch?v=fixture-lure&theme=light&layout=side' });
    await waitFor(page, `document.querySelectorAll('#baitline-banner .baitline-quote').length === 3`, 'the warning without a description under the title');
    const side = await page.evaluate(`(() => { const b = document.getElementById('baitline-banner'); const r = b.getBoundingClientRect(); return { inMeta: !!b.closest('ytd-watch-metadata'), after: b.previousElementSibling && b.previousElementSibling.id, shown: r.width > 200 && r.height > 40, banners: document.querySelectorAll('.baitline-banner').length, description: !!document.querySelector('ytd-watch-metadata #description') }; })()`);
    check(!side.description && side.inMeta && side.after === 'top-row' && side.shown && side.banners === 1, 'no description under the title: the warning goes under the channel row', JSON.stringify(side));
    await click(page, 'ytd-engagement-panel-section-list-renderer a[href*="mediafire"]');
    const inPanel = await page.evaluate(CHOICE('ytd-engagement-panel-section-list-renderer a[href*="mediafire"]'));
    check(inPanel?.visible && inPanel.held && (await opened('www.mediafire.com')) === 0, 'the download link in the description panel is held', JSON.stringify(inPanel));
    await press(page, 'Escape');

    // 17b. Tags on the lists, before anything is opened (dev/lists.html as YouTube's search results and home feed, and
    //      "up next" in dev/watch.html): exactly the made-up listed videos get one, on their thumbnail, in the language
    //      chosen; nothing moves; each id is hashed once; a page without a listed video gets nothing at all.
    {
      const TAG_IDS = ['bltTagLure1', 'bltTagLure2', 'bltTagLure3'];
      const words = (l) => [translateTo(l, 'tagText'), translateTo(l, 'tagTextShort')];
      const tagsOk = (tags, l) => tags.every((t) => t.video === t.link && TAG_IDS.includes(t.video) && !t.list && t.onPicture && t.visible && t.role === 'img' && t.label === translateTo(l, 'tagLabel') && t.lang === l && words(l).includes(t.text) && t.events === 'none' && t.position === 'absolute');
      /** Waits until exactly these videos are tagged (YouTube's re-used items included), then a little more: no more come. */
      const tagged = async (ids, what, timeout = 6000) => {
        const want = JSON.stringify([...ids].sort());
        await waitFor(page, `JSON.stringify([...document.querySelectorAll('.baitline-tag')].map((t) => t.dataset.video).sort()) === ${JSON.stringify(want)}`, what, timeout).catch(() => {});
        await sleep(900);
        return { tags: await page.evaluate(TAGS), should: await page.evaluate(SHOULD_TAG(TAG_IDS)) };
      };
      const sameIds = (tags, should) => JSON.stringify(tags.map((t) => t.video).sort()) === JSON.stringify([...should].sort());

      // Search results: 2 listed videos among 4, a playlist and a Short of a listed video (never tagged).
      await page.s('Page.navigate', { url: 'https://www.youtube.com/results?search_query=fixture+executor' });
      await waitFor(page, `document.querySelectorAll('ytd-video-renderer').length === 5`, 'the search results');
      const rectsBefore = await page.evaluate(`[...document.querySelectorAll('ytd-video-renderer, ytd-thumbnail')].map((e) => JSON.stringify(e.getBoundingClientRect()))`);
      let s = await tagged(['bltTagLure1', 'bltTagLure2'], 'the tags on the search results');
      const rectsAfter = await page.evaluate(`[...document.querySelectorAll('ytd-video-renderer, ytd-thumbnail')].map((e) => JSON.stringify(e.getBoundingClientRect()))`);
      const shift = await page.evaluate(`window.__baitlineSeen.shift`);
      check(s.tags.length === 2 && sameIds(s.tags, s.should) && s.tags.every((t) => t.item === 'ytd-video-renderer'), `search results: a tag on each of the ${s.should.length} listed videos' thumbnails, none on the others, the playlist, the Short or the titles`, JSON.stringify(s));
      check(tagsOk(s.tags, lang) && s.tags.every((t) => t.text === msg('tagText')), `each tag sits on its thumbnail's top left corner, says "${msg('tagText')}", is named "${msg('tagLabel')}" (role img, lang ${lang}) and lets clicks through`, JSON.stringify(s.tags));
      check(shift === 0 && JSON.stringify(rectsBefore) === JSON.stringify(rectsAfter), 'nothing on the page moved (no layout shift, every result and thumbnail where it was)', JSON.stringify({ shift, moved: rectsBefore.filter((r, i) => r !== rectsAfter[i]).length }));
      await shot(page, 'ytd-search', `${lang}-tags-search.png`, 8);
      await measure(page, 'tags on the search results', '.baitline-tag');

      // YouTube re-uses its items; more results come; each video id is hashed only once (counted in Baitline's world).
      const counted = baitlineWorld !== null && (await page.s('Runtime.evaluate', { contextId: baitlineWorld, returnByValue: true, expression: `(() => { const digest = crypto.subtle.digest.bind(crypto.subtle); globalThis.__digests = 0; crypto.subtle.digest = (...a) => { globalThis.__digests++; return digest(...a); }; return true; })()` })).result.value;
      await page.evaluate(`document.getElementById('fx-reuse').click()`);
      s = await tagged(['bltTagLure3', 'bltTagLure2'], 'the tags after the results were re-used');
      check(s.tags.length === 2 && sameIds(s.tags, s.should) && tagsOk(s.tags, lang), 'a result re-used for an unlisted video loses its tag, one re-used for a listed video gets one', JSON.stringify(s));
      await page.evaluate(`document.getElementById('fx-more').click()`);
      s = await tagged(['bltTagLure3', 'bltTagLure2', 'bltTagLure2'], 'the tags after more results');
      const digests = counted ? (await page.s('Runtime.evaluate', { contextId: baitlineWorld, returnByValue: true, expression: 'globalThis.__digests' })).result.value : null;
      check(s.tags.length === 3 && sameIds(s.tags, s.should) && tagsOk(s.tags, lang), 'more results: the listed one gets its tag, even though the same video is already shown', JSON.stringify(s));
      check(digests === 4, `each video id is hashed once: ${digests} hashes for the 4 videos new to the page among the 5 results re-used or loaded (10 links, one video already known)`, JSON.stringify({ counted, digests }));
      await page.evaluate(`document.getElementById('fx-clean').click()`);
      s = await tagged([], 'no tag once no listed video is left');
      check(s.tags.length === 0 && s.should.length === 0, 'once every result shows another video, no tag is left', JSON.stringify(s));

      // A page of results with no listed video: Baitline adds nothing at all.
      await page.s('Page.navigate', { url: 'https://www.youtube.com/results?search_query=fixture+obby&fx=clean' });
      await waitFor(page, `document.querySelectorAll('ytd-video-renderer').length === 3`, 'the results without a listed video');
      await sleep(1500);
      const nothing = await page.evaluate(`({ added: window.__baitlineSeen.boxes.length, ours: document.querySelectorAll('[class*="baitline"]').length })`);
      check(nothing.added === 0 && nothing.ours === 0, 'results without a listed video: Baitline adds nothing at all to the page', JSON.stringify(nothing));

      // The home feed: lockups, picture on top.
      await page.s('Page.navigate', { url: 'https://www.youtube.com/' });
      await waitFor(page, `document.querySelectorAll('yt-lockup-view-model').length === 3`, 'the home feed');
      s = await tagged(['bltTagLure3'], 'the tag on the home feed');
      check(s.tags.length === 1 && sameIds(s.tags, s.should) && tagsOk(s.tags, lang) && s.tags[0].item === 'yt-lockup-view-model' && (await page.evaluate(`window.__baitlineSeen.shift`)) === 0, 'home feed: the listed video gets the tag on its picture, the others none, nothing moves', JSON.stringify(s));
      await shot(page, 'ytd-browse', `${lang}-tags-home.png`, 8);

      // "Up next" beside a video; YouTube fills the same items again for the next video.
      await page.s('Page.navigate', { url: 'https://www.youtube.com/watch?v=fixture-lure&theme=light&next=on' });
      await waitFor(page, `document.querySelectorAll('.fx-next-items yt-lockup-view-model').length === 4`, 'up next');
      s = await tagged(['bltTagLure1', 'bltTagLure2'], 'the tags up next');
      check(s.tags.length === 2 && sameIds(s.tags, s.should) && tagsOk(s.tags, lang) && s.tags.every((t) => t.item === 'yt-lockup-view-model'), `up next: the two listed videos are tagged, not the others or the mix; on these 168 px thumbnails the tag says "${s.tags[0]?.text}" and stays on the picture`, JSON.stringify(s));
      await shot(page, '#secondary', `${lang}-tags-up-next.png`, 8);
      await go('fixture-clean');
      s = await tagged(['bltTagLure3'], 'the tags up next for the next video');
      check(s.tags.length === 1 && sameIds(s.tags, s.should) && tagsOk(s.tags, lang), 'the next video: its "up next" re-uses the items, and the tags follow (one now, on another item)', JSON.stringify(s));
    }

    // 18. The language, changed in the popup while YouTube is open (the English run, in a Spanish Chrome): the warning,
    //     the pinned-comment note, an open held-link box, the popup and the toolbar tooltips turn Spanish at once, with no
    //     reload; the one-sign note follows on the next video; then English again, with the keyboard.
    if (lang === 'en') {
      const to = other(lang);
      const T = (key, ...subs) => translateTo(to, key, ...subs);
      await page.s('Page.navigate', { url: 'https://www.youtube.com/watch?v=fixture-lure&theme=light&next=on' });
      await waitFor(page, `document.querySelectorAll('#baitline-banner .baitline-quote').length === 3 && !!document.querySelector('.baitline-note') && document.querySelectorAll('.baitline-tag').length === 2`, 'the warning, the note and the tags up next before the change');
      await page.evaluate(`window.__baitlineSameDocument = true; for (const t of document.querySelectorAll('.baitline-tag')) t.dataset.before = 'yes'`);
      await click(page, '#snippet a[href*="mediafire"]'); // an open held-link box, the focus on "Take me back"
      const before = await page.evaluate(SURFACES);
      tab = await tabInfo();
      pop = await popup('switch');
      const started = Date.now();
      const inPopup = await choose(pop, to, 'mouse');
      await waitFor(page, `['#baitline-banner', '.baitline-note', '.baitline-choice'].every((s) => document.querySelector(s)?.lang === ${JSON.stringify(to)})`, 'the page in the new language', 3000);
      const switchedAt = (await pop.p.evaluate(`window.__langAt`))?.[to] ?? started; // the popup's own switch, after the click
      const firstNew = (await page.evaluate(`window.__baitlineSeen.boxes`)).find((box) => box.lang === to && box.at >= started);
      const took = firstNew ? Math.max(0, firstNew.at - switchedAt) : null;
      const now = await page.evaluate(SURFACES);
      const quotesTo = [
        { quote: T('quote', 'Password: …'), text: T('reason_archive_password') },
        { quote: T('quote', 'mediafire.com/…'), text: T('reason_file_host') },
        { quote: T('quote', 'Undetected'), text: T('reason_undetected_claim') },
      ];
      check(took !== null && took < 1000 && before.banner?.lang === 'en' && before.choice?.lang === 'en' && now.sameDocument && JSON.stringify(now.counts) === '[1,1,1]', `"Español" clicked in the popup: the page is redrawn in Spanish ${took} ms after the popup, with no reload, still one warning, one note and one open box`, JSON.stringify({ before: before.counts, now: now.counts, same: now.sameDocument, took }));
      const b = now.banner;
      check(b?.title === T('bannerTitle') && b.lead === `${T('bannerLead')} ${T('bannerSpread')}` && b.head === T('bannerEvidence') && JSON.stringify(b.rows) === JSON.stringify(quotesTo) && b.button === T('bannerDismiss') && b.privacy === T('bannerPrivacy'), 'the warning, its quotes and its button are in Spanish', JSON.stringify(b));
      check(now.note?.title === T('noteTitle') && now.note.text === T('noteText') && now.note.label === T('noteTitle'), 'the note on the pinned comment is in Spanish', JSON.stringify(now.note));
      check(now.choice?.text === `${T('choiceTitle')} ${T('choiceFileHost', 'mediafire.com')}` && now.choice.back === T('choiceBack') && now.choice.open === T('choiceOpen') && now.choice.focus && now.choice.afterHeld, 'the open held-link box is in Spanish, in the same place, with the focus still on its big button', JSON.stringify(now.choice));
      const tagsTo = await page.evaluate(`[...document.querySelectorAll('.baitline-tag')].map((t) => ({ same: t.dataset.before === 'yes', lang: t.lang, text: t.textContent, label: t.getAttribute('aria-label') }))`);
      check(tagsTo.length === 2 && tagsTo.every((t) => t.same && t.lang === to && [T('tagText'), T('tagTextShort')].includes(t.text) && t.label === T('tagLabel')), `the tags up next are in Spanish now, in place ("${tagsTo[0]?.text}", fitted to the thumbnail again)`, JSON.stringify(tagsTo));
      check(inPopup.title === T('popupLure') && JSON.stringify(inPopup.items) === JSON.stringify(['signal_archive_password', 'signal_file_host', 'signal_undetected_claim'].map((k) => T(k))) && inPopup.privacy === T('popupPrivacy') && inPopup.source === T('popupSource') && inPopup.lang === to && choiceOk(inPopup.choice, to), 'the popup itself is in Spanish at once, Español pressed', JSON.stringify(inPopup));
      await pop.snap(`${lang}-popup-switched-to-${to}.png`);
      await sleep(300);
      let tooltips = { tab: (await tabInfo())?.title, all: await defaultTitle() };
      check(tooltips.tab === T('actionTitleLure') && tooltips.all === T('actionTitle'), "the toolbar tooltip of this tab and of every other tab is in Spanish", JSON.stringify(tooltips));
      await pop.close();
      await press(page, 'Escape'); // closes the box
      await page.evaluate(`document.querySelector('#baitline-banner .baitline-button').focus()`);
      await press(page, 'Escape'); // folds the warning
      const foldedTo = await page.evaluate(SURFACES);
      check(foldedTo.banner?.collapsed && foldedTo.banner.title === T('bannerCollapsed') && foldedTo.banner.button === T('bannerShow'), 'folded, its line and button are in Spanish', JSON.stringify(foldedTo.banner));
      await click(page, '#baitline-banner .baitline-button');
      await go('fixture-one');
      await waitFor(page, `!!document.querySelector('#baitline-banner.baitline-caution')`, 'the caution note after the change');
      const cautionTo = await page.evaluate(SURFACES);
      tab = await tabInfo();
      check(cautionTo.banner?.caution && cautionTo.banner.lang === to && cautionTo.banner.title === T('cautionTitle') && tab?.title === T('actionTitleCaution'), 'the next video: the one-sign note and its tooltip in Spanish', JSON.stringify({ banner: cautionTo.banner, title: tab?.title }));
      await shot(page, '#above-the-fold', `${lang}-switched-${to}-caution.png`);

      // Back to English, with the keyboard: Tab to "English", then Space.
      pop = await popup('switch-back');
      check(pop.info.lang === to && pop.info.title === T('popupCaution'), 'the popup opens in Spanish now', JSON.stringify(pop.info));
      const backInPopup = await choose(pop, lang, 'space');
      await waitFor(page, `document.getElementById('baitline-banner')?.lang === ${JSON.stringify(lang)}`, 'the page in English again', 3000);
      const backOnPage = await page.evaluate(SURFACES);
      await sleep(300);
      tooltips = { tab: (await tabInfo())?.title, all: await defaultTitle() };
      const saved = await (await worker()).evaluate(`chrome.storage.local.get(null)`);
      check(backInPopup.lang === lang && backInPopup.title === msg('popupCaution') && choiceOk(backInPopup.choice, lang) && backOnPage.banner?.title === msg('cautionTitle') && backOnPage.sameDocument && tooltips.tab === msg('actionTitleCaution') && tooltips.all === msg('actionTitle') && saved.lang === lang, 'Tab and Space on "English": the popup, the note and both tooltips are English again, still with no reload', JSON.stringify({ backInPopup, banner: backOnPage.banner, tooltips, saved }));
      const tagsBack = await page.evaluate(TAGS);
      check(tagsBack.length === 1 && tagsBack[0].video === 'bltTagLure3' && tagsBack.every((t) => t.lang === lang && [msg('tagText'), msg('tagTextShort')].includes(t.text) && t.label === msg('tagLabel') && t.onPicture), `and so is the tag up next ("${tagsBack[0]?.text}", still on its picture)`, JSON.stringify(tagsBack));
      await pop.close();
    }

    // 19. Chrome's own chrome.i18n.getMessage and Baitline's copy of its rules give the same text, case by case: on
    //     made-up messages that use every rule, and on both of Baitline's files; and Chrome refuses the files they refuse.
    if (compare) {
      const dir = mkdtempSync(join(tmpdir(), 'baitline-i18n-probe-'));
      try {
        let cases = 0;
        const differences = [];
        for (const [name, messages] of [['rules', PROBE], ['english', FILES.en], ['spanish', FILES.es]]) {
          const r = await compareWithChrome(cdp, dir, name, messages);
          cases += r.cases;
          differences.push(...r.differences);
        }
        check(cases > 0 && differences.length === 0, `Chrome and Baitline fill messages the same way in all ${cases} cases (named placeholders in any case, $1–$9, $$, a dropped $x, missing and ten substitutions, names in any case, both files)`, differences.slice(0, 6).join(' | '));
        const refusals = [];
        for (const [name, messages] of Object.entries(REFUSED)) {
          const { id: probeId, error } = await probe(cdp, dir, `refused-${name}`, messages);
          refusals.push({ name, chrome: probeId ? 'loaded' : 'refused', baitline: fileProblems(messages).length > 0 ? 'refused' : 'loaded', error: error?.slice(0, 120) });
        }
        for (const r of refusals) console.log(`  · ${r.name}: Chrome says ${JSON.stringify(r.error ?? 'nothing (it loaded)')}`);
        check(refusals.every((r) => r.chrome === 'refused' && r.baitline === 'refused'), `Chrome refuses to load the ${refusals.length} messages files Baitline's rules refuse (a placeholder used but not defined, "$1$2", a bad name, a reserved name, no message, no content)`, JSON.stringify(refusals));
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }

    // 20. The contrast of everything measured on the way.
    {
      const lowest = (list) => list.reduce((a, b) => (b.ratio < a.ratio ? b : a), { ratio: 99 });
      const [texts, buttons] = [contrasts.filter((c) => !c.button), contrasts.filter((c) => c.button)];
      const [t, b] = [lowest(texts), lowest(buttons)];
      check(texts.length > 60 && t.ratio >= 7, `every text at 7:1 or more, on both themes and in every popup: ${texts.length} measured, the lowest ${t.ratio}:1 ("${t.text}", ${t.where})`, JSON.stringify(texts.filter((c) => c.ratio < 7)));
      check(buttons.length > 15 && b.ratio >= 4.5, `every button at 4.5:1 or more: ${buttons.length} measured, the lowest ${b.ratio}:1 ("${b.text}", ${b.where})`, JSON.stringify(buttons.filter((c) => c.ratio < 4.5)));
    }

    if (lang !== 'en') {
      const flashes = popupWords.filter((w) => !w.startsWith(`${lang}:`));
      check(popupWords.length > 0 && flashes.length === 0, `every popup opened after the choice showed ${lang} from its first words (${popupWords.length} titles)`, flashes.join(' | '));
    }
    check(problems.length === 0, 'no errors or warnings in the console', problems.join(' | '));
  } finally {
    await cdp.close();
  }
  return results;
}

// Answers the page's requests from the repository; blocks everything else.
async function serve(page, { requestId, request }) {
  const url = new URL(request.url);
  if (url.origin !== 'https://www.youtube.com') {
    return page.s('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }).catch(() => {});
  }
  let file = null;
  if (url.pathname === '/watch') file = join(ROOT, 'dev', 'watch.html');
  else if (url.pathname === '/results' || url.pathname === '/') file = join(ROOT, 'dev', 'lists.html');
  else if (url.pathname === '/favicon.ico') file = join(EXT, 'icons', 'icon32.png');
  else if (/^\/(extension|dev)\//.test(url.pathname)) {
    const p = normalize(join(ROOT, decodeURIComponent(url.pathname)));
    if (p.startsWith(join(ROOT, 'extension') + sep) || p.startsWith(join(ROOT, 'dev') + sep)) file = p;
  }
  if (!file || !existsSync(file)) return page.s('Fetch.fulfillRequest', { requestId, responseCode: 404, body: '' }).catch(() => {});
  const headers = [{ name: 'content-type', value: TYPES[extname(file)] ?? 'application/octet-stream' }];
  const body = readFileSync(file).toString('base64');
  await page.s('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: headers, body }).catch(() => {});
}

let failed = 0;
for (const [i, lang] of LANGS.entries()) {
  const results = await run(lang, { compare: i === 0 }).catch((e) => {
    console.log(`  ✗ ${e.message}`);
    return [{ ok: false }];
  });
  failed += results.filter((r) => !r.ok).length;
}
console.log(`\n${failed ? `${failed} check(s) failed` : 'all checks passed'} · screenshots in ${OUT}`);
process.exit(failed ? 1 : 0);

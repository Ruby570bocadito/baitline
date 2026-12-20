// End-to-end check of the real extension in Chrome, without touching YouTube.
// Chrome loads extension/ unpacked (through the DevTools protocol), and every request the page makes is answered here:
// https://www.youtube.com/watch → dev/watch.html, /extension/… and /dev/… → files of this repository; anything else is
// blocked. So the content script, the page bridge, the two languages, the toolbar badge and the popup all run for real
// on a page that only looks like YouTube, and no link of any lure is ever requested.
//   npm run build:extension && node dev/e2e-extension.mjs            (English and Spanish)
//   node dev/e2e-extension.mjs --lang=es --headed                     (one language, visible window)
//   node dev/e2e-extension.mjs --ext=<folder>                         (an unzipped store package instead of extension/)
// Screenshots go to <temp>/baitline-e2e/. Set CHROME to the browser's path if it is not in the usual place.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const EXT = join(ROOT, 'extension');
const OUT = join(tmpdir(), 'baitline-e2e');
const args = process.argv.slice(2);
const LANGS = args.find((a) => a.startsWith('--lang='))?.slice(7).split(',') ?? ['en', 'es'];
const HEADED = args.includes('--headed');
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

// --- a minimal DevTools protocol client over --remote-debugging-pipe ---------------------------------------------------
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

// --- one run per language -----------------------------------------------------------------------------------------
async function run(lang) {
  const msgs = JSON.parse(readFileSync(join(EXT, '_locales', lang, 'messages.json'), 'utf8'));
  const msg = (key, ...subs) => msgs[key].message.replace(/\$(\w+)\$/g, (_, p) => subs[Number(msgs[key].placeholders[p.toLowerCase()].content.slice(1)) - 1]);
  const results = [];
  const check = (ok, what, detail = '') => {
    results.push({ ok: !!ok, what });
    console.log(`  ${ok ? '✓' : '✗'} ${what}${ok || !detail ? '' : `: ${detail}`}`);
  };
  const problems = [];

  const cdp = await launch(lang);
  try {
    const { id } = await cdp.send('Extensions.loadUnpacked', { path: LOAD });
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const page = await attach(cdp, targetId);
    cdp.on((m) => {
      if (m.sessionId !== page.sessionId) return;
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

    console.log(`\n${lang}: extension ${id} loaded from ${LOAD}`);
    await page.s('Page.navigate', { url: 'https://www.youtube.com/watch?v=fixture-lure&theme=light' });

    // The warning above the description.
    await waitFor(page, `!!document.getElementById('baitline-banner')`, 'the warning');
    const banner = await page.evaluate(`(() => { const b = document.getElementById('baitline-banner'); return {
      title: b.querySelector('.baitline-title').textContent, count: b.querySelector('.baitline-count').textContent,
      items: [...b.querySelectorAll('.baitline-signals li')].map((li) => li.textContent), lang: b.lang,
      nextId: b.nextElementSibling && b.nextElementSibling.id, width: Math.round(b.getBoundingClientRect().width),
      descWidth: Math.round(document.querySelector('#description').getBoundingClientRect().width),
      animation: getComputedStyle(b).animationName, banners: document.querySelectorAll('.baitline-banner').length }; })()`);
    check(banner.title === msg('bannerTitle'), `warning shown in ${lang}`, banner.title);
    check(banner.count === msg('bannerCount', '3', '8') && banner.items.length === 3, 'it lists 3 of 8 signs', `${banner.count} ${banner.items.length}`);
    check(banner.lang === lang, 'lang attribute matches the language', banner.lang);
    check(banner.nextId === 'bottom-row' && banner.width === banner.descWidth, 'sits above the description row, same width', JSON.stringify(banner));
    check(banner.animation === 'none', 'no animation with reduced motion', banner.animation);
    check(banner.banners === 1, 'exactly one warning');

    // The note above the pinned comment.
    await waitFor(page, `!!document.querySelector('.baitline-note')`, 'the pinned-comment note');
    const note = await page.evaluate(`(() => { const n = document.querySelector('.baitline-note'); return { pinned: n.parentElement.querySelector('#comment').hasAttribute('pinned'), first: n.parentElement.firstElementChild === n, title: n.querySelector('.baitline-note-title').textContent }; })()`);
    check(note.pinned && note.first && note.title === msg('noteTitle'), 'note sits on the pinned comment', JSON.stringify(note));

    // Held first click in the description (a real mouse click), then the second click goes through.
    const log = () => page.evaluate(`[...document.querySelectorAll('#fx-log li')].map((li) => li.textContent).join('\\n')`);
    await page.evaluate(`document.getElementById('expand').click()`);
    await click(page, '#expanded a[href*="mediafire"]');
    const held = await page.evaluate(`document.querySelector('#baitline-banner .baitline-status').textContent`);
    check(held === msg('heldFileHost', 'mediafire.com') && !(await log()).includes('mediafire'), 'first click on the download link is held', held);
    await click(page, '#expanded a[href*="mediafire"]');
    check((await log()).includes('link opened (not really): www.mediafire.com'), 'second click goes through');
    await click(page, '#expanded a[href*="&t="]');
    check((await log()).includes('&t=30s'), 'timestamps are never held');

    // Middle click on a link of the pinned comment.
    await click(page, 'ytd-comment-thread-renderer #content a[href*="discord"]', 'middle');
    const noteHeld = await page.evaluate(`document.querySelector('.baitline-note .baitline-status').textContent`);
    check(noteHeld === msg('heldChat', 'discord.gg') && !(await log()).includes('discord'), 'middle click on the pinned comment link is held', noteHeld);
    await shot(page, '#above-the-fold', `${lang}-light-warning.png`);
    await shot(page, 'ytd-comments', `${lang}-light-pinned-comment.png`);

    // Keyboard: Esc folds the warning and keeps the focus on it.
    await page.evaluate(`document.querySelector('#baitline-banner .baitline-button').focus()`);
    await page.s('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await page.s('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await sleep(200);
    const folded = await page.evaluate(`({ collapsed: document.getElementById('baitline-banner').classList.contains('baitline-collapsed'), focus: document.activeElement.textContent })`);
    check(folded.collapsed && folded.focus === msg('bannerShow'), 'Esc folds the warning, focus stays on "show"', JSON.stringify(folded));

    // The background worker: badge and tooltip for this tab.
    const worker = (await cdp.send('Target.getTargets')).targetInfos.find((t) => t.type === 'service_worker' && t.url.startsWith(`chrome-extension://${id}/`));
    const sw = await attach(cdp, worker.targetId);
    const findTab = `(async () => { for (const t of await chrome.tabs.query({})) { try { const state = await chrome.tabs.sendMessage(t.id, { type: 'baitline:get-state' }); if (state) return { tabId: t.id, state, badge: await chrome.action.getBadgeText({ tabId: t.id }), title: await chrome.action.getTitle({ tabId: t.id }) }; } catch {} } return null; })()`;
    const tab = await sw.evaluate(findTab);
    check(tab?.state.kind === 'lure' && tab.state.dismissed === true, 'content script answers with the tab state', JSON.stringify(tab?.state));
    check(tab?.badge === '!' && tab.title === msg('actionTitleLure'), 'toolbar badge "!" and tooltip on a lure', JSON.stringify(tab));

    // The popup, pointed at the YouTube tab (a popup opened as a page would otherwise look at itself).
    const popupTarget = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const popup = await attach(cdp, popupTarget.targetId);
    await popup.s('Page.enable');
    await popup.s('Emulation.setDeviceMetricsOverride', { width: 340, height: 600, deviceScaleFactor: 2, mobile: false }); // Chrome's largest popup
    await popup.s('Page.addScriptToEvaluateOnNewDocument', { source: `chrome.tabs.query = async () => [{ id: ${tab.tabId} }];` });
    await popup.s('Page.navigate', { url: `chrome-extension://${id}/popup.html` });
    await waitFor(popup, `!!document.querySelector('.state-title')`, 'the popup');
    const pop = await popup.evaluate(`(async () => ({ title: document.querySelector('.state-title').textContent, items: document.querySelectorAll('.state-items li').length, again: document.querySelector('.button')?.textContent ?? null, privacy: document.querySelector('.privacy').textContent, link: document.querySelector('.source').href, lang: document.documentElement.lang, font: await document.fonts.ready.then((set) => [...set].some((f) => f.family.replace(/"/g, '') === 'Archivo' && f.status === 'loaded')) }))()`);
    check(pop.title === msg('popupLure') && pop.items === 3 && pop.again === msg('popupShowAgain'), 'popup shows the lure, its signs and "show again"', JSON.stringify(pop));
    check(pop.privacy === msg('popupPrivacy') && pop.link === 'https://github.com/Ruby570bocadito/baitline' && pop.lang === lang, 'popup privacy line, source link and language');
    check(pop.font, 'popup typeface loads from the extension');
    const { data } = await popup.s('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(OUT, `${lang}-popup-lure.png`), Buffer.from(data, 'base64'));
    await click(popup, '.button');
    await sleep(300);
    const unfolded = await page.evaluate(`!document.getElementById('baitline-banner').classList.contains('baitline-collapsed')`);
    check(unfolded, '"Show the warning again" unfolds the warning on the page');
    await cdp.send('Target.closeTarget', { targetId: popupTarget.targetId }).catch(() => {});

    // Single-page navigation: clean video, census video, home, and back.
    const go = async (key) => {
      await page.evaluate(`document.querySelector('#fx-videos [data-go="${key}"]').click()`);
      await sleep(1700);
      return page.evaluate(`({ banners: document.querySelectorAll('.baitline-banner').length, notes: document.querySelectorAll('.baitline-note').length, count: document.querySelector('.baitline-count')?.textContent ?? null })`);
    };
    let s = await go('fixture-clean');
    const cleanTab = await sw.evaluate(findTab);
    check(s.banners === 0 && s.notes === 0 && cleanTab?.badge === '' && cleanTab.state.kind === 'clean', 'clean video: no warning, no note, no badge', JSON.stringify({ s, cleanTab }));
    s = await go('tracked');
    check(s.banners === 1 && s.count === msg('bannerTrackedOnly'), 'census video with clean text still gets the warning', JSON.stringify(s));
    s = await go('');
    check(s.banners === 0 && s.notes === 0, 'home page: nothing left behind', JSON.stringify(s));
    s = await go('fixture-lure');
    await waitFor(page, `!!document.querySelector('.baitline-note')`, 'the note after navigating back');
    s = await page.evaluate(`({ banners: document.querySelectorAll('.baitline-banner').length, notes: document.querySelectorAll('.baitline-note').length })`);
    check(s.banners === 1 && s.notes === 1, 'back on the lure: one warning, one note', JSON.stringify(s));
    await page.evaluate(`document.getElementById('fx-resort').click()`);
    await sleep(500);
    const moved = await page.evaluate(`(() => { const rows = [...document.querySelectorAll('ytd-comment-thread-renderer:not([hidden])')]; return { note: rows.findIndex((r) => r.querySelector('.baitline-note')), pinned: rows.findIndex((r) => r.querySelector('#comment[pinned]')), notes: document.querySelectorAll('.baitline-note').length }; })()`);
    check(moved.note === moved.pinned && moved.note === 2 && moved.notes === 1, 'note follows the pinned comment when YouTube re-uses rows', JSON.stringify(moved));

    // Dark theme pictures.
    await page.evaluate(`document.querySelector('#fx-theme [data-theme="dark"]').click()`);
    await sleep(200);
    await shot(page, '#above-the-fold', `${lang}-dark-warning.png`);
    await shot(page, 'ytd-comments', `${lang}-dark-pinned-comment.png`);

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
for (const lang of LANGS) {
  const results = await run(lang).catch((e) => {
    console.log(`  ✗ ${e.message}`);
    return [{ ok: false }];
  });
  failed += results.filter((r) => !r.ok).length;
}
console.log(`\n${failed ? `${failed} check(s) failed` : 'all checks passed'} · screenshots in ${OUT}`);
process.exit(failed ? 1 : 0);

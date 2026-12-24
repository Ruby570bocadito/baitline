// Checks the built pages /demo and /week, the privacy policy, the 404 and the home page's links to them, in headless
// Chrome, served by web/preview.mjs exactly as Vercel serves them: every header of vercel.json, the CSP included, and its rewrites.
//
//   npm run web:build && node web/check-pages.mjs [--lang en|es] [--out <folder>] [--headed]
//
// For English and Spanish: no CSP violation, no script error, no request leaves 127.0.0.1 (each one is paused and only
// the preview server's are let through); /demo opens in the browser's language, shows the extension's warning with its
// quotes and the note on the pinned comment, holds the fake download link with "Baitline stopped this link" (mouse,
// middle button and keyboard), "Take me back" closes the choice and gives the focus back to the link, "Open anyway"
// goes nowhere and says so, the honest and the one-sign videos hold nothing, Back works, and on a phone the page works
// and says the extension is for Chrome on a computer; /week shows one language, has the line for tutors, says what the
// site's card says and prints on one A4 page; the policy shows one language at a time and its links land on their part; the
// 404 leads home. Screenshots and the printed PDFs go to --out (default <temp>/baitline-pages).
// Chrome is found where it usually is, or set CHROME to its path. Exit code 1 if any check fails.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startPreview } from './preview.mjs';
import { C, DEMO, WEEK } from './src/content.js';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const args = process.argv.slice(2);
const OUT = resolve(args.includes('--out') ? args[args.indexOf('--out') + 1] : join(tmpdir(), 'baitline-pages'));
const HEADED = args.includes('--headed');
const LANGS = args.includes('--lang') ? args[args.indexOf('--lang') + 1].split(',') : ['en', 'es'];
const CHROME =
  process.env.CHROME ??
  [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ].find((p) => existsSync(p));
if (!CHROME) {
  console.error('Chrome not found; set CHROME to its path.');
  process.exit(1);
}
if (!existsSync(join(ROOT, 'web', 'dist', 'demo', 'index.html')) || !existsSync(join(ROOT, 'web', 'dist', 'week', 'index.html'))) {
  console.error('Build the site first: npm run web:build');
  process.exit(1);
}
mkdirSync(OUT, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MSG = Object.fromEntries(Object.entries({ en: ['_locales', 'en', 'messages.json'], es: ['i18n', 'es.json'] }).map(([l, file]) => [l, JSON.parse(readFileSync(join(ROOT, 'extension', ...file), 'utf8'))]));
const msg = (lang, key, sub) => MSG[lang][key].message.replace(/\$[A-Z]+\$/, sub ?? '');

let failures = 0;
const results = [];
function check(ok, what, detail = '') {
  results.push({ ok: !!ok, what, detail });
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? ` (${detail})` : ''}`);
}

// --- a minimal DevTools protocol client over --remote-debugging-pipe --------------------------------------------------
async function launch(lang) {
  const profile = mkdtempSync(join(tmpdir(), 'baitline-pages-profile-'));
  const proc = spawn(
    CHROME,
    [
      ...(HEADED ? [] : ['--headless=new']),
      '--remote-debugging-pipe',
      `--user-data-dir=${profile}`,
      `--lang=${lang}`,
      `--accept-lang=${lang}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-networking',
      '--disable-component-update',
      '--disable-sync',
      '--window-size=1440,900',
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
      const message = JSON.parse(buffer.slice(0, end));
      buffer = buffer.slice(end + 1);
      if (message.id && pending.has(message.id)) {
        const { resolve: ok, reject, method } = pending.get(message.id);
        pending.delete(message.id);
        if (message.error) reject(new Error(`${method}: ${message.error.message}`));
        else ok(message.result);
      } else if (message.method) for (const fn of listeners) fn(message);
    }
  });
  const send = (method, params = {}, sessionId) =>
    new Promise((ok, reject) => {
      const n = ++id;
      pending.set(n, { resolve: ok, reject, method });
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
  await send('Target.setDiscoverTargets', { discover: true });
  return { send, on: (fn) => listeners.add(fn), off: (fn) => listeners.delete(fn), close };
}

/** A tab that records CSP violations, script errors, navigations, new tabs and requests, and lets only `origin` through. */
async function openTab(cdp, origin, { width = 1440, height = 900, mobile = false } = {}) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const s = (method, params) => cdp.send(method, params, sessionId);
  const log = { csp: [], errors: [], blocked: [], redirects: [], navigations: 0, newTabs: 0 };
  cdp.on((m) => {
    if (m.method === 'Target.targetCreated' && m.params.targetInfo.type === 'page' && m.params.targetInfo.openerId === targetId) log.newTabs++;
    if (m.sessionId !== sessionId) return;
    if (m.method === 'Fetch.requestPaused') {
      const { requestId, request } = m.params;
      if (new URL(request.url).pathname.startsWith('/redirect')) log.redirects.push(request.url);
      if (request.url.startsWith(origin)) s('Fetch.continueRequest', { requestId }).catch(() => {});
      else {
        log.blocked.push(request.url);
        s('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }).catch(() => {});
      }
    } else if (m.method === 'Page.frameNavigated' && !m.params.frame.parentId) log.navigations++;
    else if (m.method === 'Runtime.exceptionThrown') log.errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') {
      const text = m.params.entry.text;
      if (/Content Security Policy/i.test(text)) log.csp.push(text);
      else if (!/favicon|404 \(Not Found\)/.test(`${text} ${m.params.entry.url ?? ''}`)) log.errors.push(text);
    } else if (m.method === 'Audits.issueAdded' && m.params.issue.code === 'ContentSecurityPolicyIssue') {
      log.csp.push(JSON.stringify(m.params.issue.details.contentSecurityPolicyIssueDetails ?? {}));
    }
  });
  await s('Page.enable');
  await s('Runtime.enable');
  await s('Log.enable');
  await s('Audits.enable');
  await s('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
  // Violations the page itself sees (scripts added through DevTools are not under the page's CSP).
  await s('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.__csp = []; document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI));`,
  });
  await s('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile });
  if (mobile) await s('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  const evaluate = async (expression) => {
    const r = await s('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(`evaluate failed: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
    return r.result.value;
  };
  const go = async (url) => {
    const loaded = new Promise((ok) => {
      const fn = (m) => {
        if (m.sessionId === sessionId && m.method === 'Page.loadEventFired') {
          cdp.off(fn);
          ok();
        }
      };
      cdp.on(fn);
    });
    await s('Page.navigate', { url });
    await Promise.race([loaded, sleep(15000)]);
    await sleep(150);
  };
  const shot = async (name, full = false) => {
    let clip;
    if (full) {
      const { contentSize } = await s('Page.getLayoutMetrics');
      clip = { x: 0, y: 0, width: contentSize.width, height: Math.min(contentSize.height, 6000), scale: 1 };
    }
    const { data } = await s('Page.captureScreenshot', { format: 'png', ...(full ? { clip, captureBeyondViewport: true } : {}) });
    const file = join(OUT, name);
    writeFileSync(file, Buffer.from(data, 'base64'));
    return file;
  };
  return { s, evaluate, go, shot, log, close: () => cdp.send('Target.closeTarget', { targetId }) };
}

async function waitFor(tab, expression, what, timeout = 8000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await tab.evaluate(expression).catch(() => false)) return true;
    await sleep(100);
  }
  check(false, `waiting for ${what}`, 'timed out');
  return false;
}

/** The middle of the element's first line box, scrolled into view. */
async function pointOf(tab, selector) {
  return tab.evaluate(`(() => {
    const e = document.querySelector(${JSON.stringify(selector)});
    if (!e) return null;
    e.scrollIntoView({ block: 'center', behavior: 'instant' }); // the pages scroll smoothly; the click must not wait for it
    const r = e.getClientRects()[0] ?? e.getBoundingClientRect();
    return { x: r.left + Math.min(r.width / 2, 40), y: r.top + r.height / 2 };
  })()`);
}

/** A real (trusted) click, or a tap on a phone. */
async function click(tab, selector, { button = 'left', touch = false } = {}) {
  const at = await pointOf(tab, selector);
  if (!at) {
    check(false, `click ${selector}`, 'not found');
    return false;
  }
  if (touch) {
    await tab.s('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: at.x, y: at.y }] });
    await tab.s('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    const buttons = { left: 1, middle: 4 }[button];
    await tab.s('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y });
    await tab.s('Input.dispatchMouseEvent', { type: 'mousePressed', x: at.x, y: at.y, button, buttons, clickCount: 1 });
    await tab.s('Input.dispatchMouseEvent', { type: 'mouseReleased', x: at.x, y: at.y, button, buttons: 0, clickCount: 1 });
  }
  await sleep(250);
  return true;
}

async function key(tab, name) {
  const codes = { Enter: 13, Escape: 27, Tab: 9 };
  await tab.s('Input.dispatchKeyEvent', { type: 'keyDown', key: name, code: name, windowsVirtualKeyCode: codes[name], ...(name === 'Enter' ? { text: '\r' } : {}) });
  await tab.s('Input.dispatchKeyEvent', { type: 'keyUp', key: name, code: name, windowsVirtualKeyCode: codes[name] });
  await sleep(250);
}

/** Nothing the page did went against its CSP, threw, left this machine or opened a tab. */
async function clean(tab, where) {
  const seen = await tab.evaluate('window.__csp ?? []').catch(() => []);
  check(tab.log.csp.length === 0 && seen.length === 0, `${where}: no CSP violation`, [...tab.log.csp, ...seen].slice(0, 3).join(' | '));
  check(tab.log.errors.length === 0, `${where}: no script error`, tab.log.errors.slice(0, 3).join(' | '));
  check(tab.log.blocked.length === 0, `${where}: no request outside 127.0.0.1`, tab.log.blocked.slice(0, 3).join(' | '));
}

const DESC_LINK = '#snippet-text a.yt-link';
const PINNED_LINK = 'ytd-comment-view-model[pinned] a.yt-link';
const choiceText = (tab) => tab.evaluate(`document.querySelector('.baitline-choice')?.innerText ?? ''`);

async function checkDemo(cdp, origin, lang) {
  const tab = await openTab(cdp, origin);
  const L = (v) => v[lang];

  // Opened with no ?lang: the browser's language decides (Chrome runs with --lang=<lang>).
  await tab.go(`${origin}/demo`);
  await waitFor(tab, `!!document.querySelector('.baitline-banner')`, `/demo (${lang}): the warning`);
  check((await tab.evaluate('document.documentElement.lang')) === lang, `/demo (${lang}): opens in the browser's language`);
  // What the page is and that nothing on it is real: both in large type, on the first screen, before the imitation.
  const labels = await tab.evaluate(`['h1', '.fake'].map((s) => { const e = document.querySelector(s), r = e.getBoundingClientRect(); return { text: e.innerText.replace(/\\s+/g, ' ').trim(), size: parseFloat(getComputedStyle(e).fontSize), seen: r.top >= 0 && r.bottom <= innerHeight && r.height > 0 }; })`);
  check(labels[0].text === L(DEMO.h1) && labels[1].text === L(DEMO.h1Fake), `/demo (${lang}): the label in large type`, labels.map((x) => x.text).join(' '));
  check(labels[0].size >= 40 && labels[1].size >= 32 && labels.every((x) => x.seen), `/demo (${lang}): the label is large, on the first screen`, `${labels.map((x) => `${Math.round(x.size)}px`).join(' and ')} at 1440px`);
  check((await tab.evaluate(`document.querySelector('.stage-bar').innerText.trim()`)) === L(DEMO.stage), `/demo (${lang}): the imitation is labelled as one, on it`);
  check((await tab.evaluate('location.search')).includes('v=bltDemoLure'), `/demo (${lang}): the made-up lure's id is in the address`);
  // The player shows the drawn picture of the video on screen, and only that one.
  const picture = () => tab.evaluate(`[...document.querySelectorAll('#movie_player .pic')].filter((p) => p.querySelector('svg').getBoundingClientRect().width > 300).map((p) => p.dataset.pic).join()`);
  check((await picture()) === 'bltDemoLure', `/demo (${lang}): the lure's picture in the player`);
  const banner = await tab.evaluate(`document.querySelector('.baitline-banner .baitline-title')?.innerText ?? ''`);
  check(banner === msg(lang, 'bannerTitle'), `/demo (${lang}): the extension's warning`, banner);
  const quotes = await tab.evaluate(`[...document.querySelectorAll('.baitline-banner .baitline-quote')].map((q) => q.innerText)`);
  check(quotes.length >= 3, `/demo (${lang}): the warning quotes the video`, quotes.join(' · '));
  check(await tab.evaluate(`document.querySelector('.baitline-note')?.innerText.includes(${JSON.stringify(msg(lang, 'noteTitle'))}) ?? false`), `/demo (${lang}): the note on the pinned comment`);
  await tab.shot(`demo-${lang}-top.png`);
  await tab.evaluate(`document.querySelector('.baitline-banner').scrollIntoView({ block: 'start', behavior: 'instant' })`);
  await tab.shot(`demo-${lang}-warning.png`);

  // A click on the fake download link is held, with the extension's choice; nothing moves.
  const href = await tab.evaluate('location.href');
  const navigations = tab.log.navigations;
  await click(tab, DESC_LINK);
  await waitFor(tab, `!!document.querySelector('.baitline-choice')`, `/demo (${lang}): the choice by the held link`);
  const held = await choiceText(tab);
  check(held.includes(msg(lang, 'choiceTitle')), `/demo (${lang}): "${msg(lang, 'choiceTitle')}"`, held.replace(/\s+/g, ' '));
  check(held.includes(msg(lang, 'choiceFileHost', 'mediafire.com')), `/demo (${lang}): the choice names mediafire.com as a file-sharing site`);
  check(held.includes(msg(lang, 'choiceBack')) && held.includes(msg(lang, 'choiceOpen')), `/demo (${lang}): "${msg(lang, 'choiceBack')}" and "${msg(lang, 'choiceOpen')}"`);
  check(await tab.evaluate(`document.activeElement?.classList.contains('baitline-choice-back')`), `/demo (${lang}): the focus is on "${msg(lang, 'choiceBack')}"`);
  check(await tab.evaluate(`document.querySelector(${JSON.stringify(DESC_LINK)}).classList.contains('baitline-held')`), `/demo (${lang}): the held link is marked`);
  await tab.shot(`demo-${lang}-held.png`);

  // "Take me back" closes the choice and gives the focus back to the link.
  await click(tab, '.baitline-choice-back');
  check(!(await tab.evaluate(`!!document.querySelector('.baitline-choice')`)), `/demo (${lang}): "${msg(lang, 'choiceBack')}" closes the box`);
  check(await tab.evaluate(`document.activeElement === document.querySelector(${JSON.stringify(DESC_LINK)})`), `/demo (${lang}): the focus is back on the link`);
  check((await tab.evaluate(`document.querySelectorAll('#steps li.done').length`)) === 3, `/demo (${lang}): the three steps are ticked`);

  // The keyboard: Enter on the link holds it, Escape closes the choice.
  await tab.evaluate(`document.querySelector(${JSON.stringify(DESC_LINK)}).focus()`);
  await key(tab, 'Enter');
  check(await tab.evaluate(`!!document.querySelector('.baitline-choice') && document.activeElement?.classList.contains('baitline-choice-back')`), `/demo (${lang}): Enter on the link holds it`);
  await key(tab, 'Escape');
  check(await tab.evaluate(`!document.querySelector('.baitline-choice') && document.activeElement === document.querySelector(${JSON.stringify(DESC_LINK)})`), `/demo (${lang}): Escape closes the choice`);

  // The middle button is held too, and opens no tab.
  await click(tab, DESC_LINK, { button: 'middle' });
  check(await tab.evaluate(`!!document.querySelector('.baitline-choice')`), `/demo (${lang}): a middle click is held`);
  await click(tab, '.baitline-choice-back');

  // "Open anyway" goes nowhere, and the page says so.
  await click(tab, DESC_LINK);
  await click(tab, '.baitline-choice-open');
  await waitFor(tab, `!document.querySelector('#toast').hidden`, `/demo (${lang}): the message after "${msg(lang, 'choiceOpen')}"`);
  const toast = await tab.evaluate(`document.querySelector('#toast-text').innerText`);
  check(toast === L(DEMO.toast.open), `/demo (${lang}): "${msg(lang, 'choiceOpen')}" says the link leads nowhere`, toast);
  await sleep(200);
  check((await tab.evaluate(`document.querySelector('#announce').textContent`)) === L(DEMO.toast.open), `/demo (${lang}): a screen reader hears it (live region)`);
  await tab.shot(`demo-${lang}-open-anyway.png`);

  // The pinned comment's links are held as well (a shortener and a chat).
  await click(tab, PINNED_LINK);
  const pinned = await choiceText(tab);
  check(pinned.includes(msg(lang, 'choiceShortener', 'cutt.ly')), `/demo (${lang}): the pinned comment's link is held (cutt.ly, a shortener)`);
  await click(tab, '.baitline-choice-back');

  // An honest video: no warning, and its link is let through, then stopped by the page.
  await click(tab, '#videos button[data-video="bltDemoTips"]');
  await waitFor(tab, `location.search.includes('v=bltDemoTips') && document.querySelector('ytd-watch-flexy').getAttribute('video-id') === 'bltDemoTips'`, `/demo (${lang}): the honest video`);
  await sleep(600);
  check(!(await tab.evaluate(`!!document.querySelector('.baitline-banner, .baitline-note')`)), `/demo (${lang}): no warning on the honest video`);
  check((await picture()) === 'bltDemoTips', `/demo (${lang}): the honest video's own picture in the player`);
  await click(tab, DESC_LINK);
  check(!(await tab.evaluate(`!!document.querySelector('.baitline-choice')`)), `/demo (${lang}): the honest video's link is not held`);
  check((await tab.evaluate(`document.querySelector('#toast-text').innerText`)) === L(DEMO.toast.pass), `/demo (${lang}): ...and the page says it leads nowhere`);
  await tab.shot(`demo-${lang}-honest.png`);

  // One warning sign: the small note, nothing held.
  await click(tab, '#videos button[data-video="bltDemoSign"]');
  await waitFor(tab, `!!document.querySelector('.baitline-banner.baitline-caution')`, `/demo (${lang}): the caution note on the one-sign video`);
  check((await tab.evaluate(`document.querySelector('.baitline-caution-title')?.innerText`)) === msg(lang, 'cautionTitle'), `/demo (${lang}): "${msg(lang, 'cautionTitle')}"`);
  await click(tab, DESC_LINK);
  check(!(await tab.evaluate(`!!document.querySelector('.baitline-choice')`)), `/demo (${lang}): nothing held on the one-sign video`);

  // Back, as on YouTube: the previous video, then the lure with its warning again.
  await tab.evaluate('history.back()');
  await waitFor(tab, `document.querySelector('ytd-watch-flexy').getAttribute('video-id') === 'bltDemoTips' && !document.querySelector('.baitline-banner')`, `/demo (${lang}): Back to the honest video`);
  await tab.evaluate('history.back()');
  await waitFor(tab, `document.querySelector('ytd-watch-flexy').getAttribute('video-id') === 'bltDemoLure' && !!document.querySelector('.baitline-banner:not(.baitline-caution)')`, `/demo (${lang}): Back to the lure and its warning`);

  check((await tab.evaluate('location.pathname')) === new URL(href).pathname && tab.log.navigations === navigations, `/demo (${lang}): no click ever left the page`, `${tab.log.navigations - navigations} navigations`);
  check(tab.log.redirects.length === 0, `/demo (${lang}): no fake link was ever requested`, tab.log.redirects.slice(0, 2).join(' | '));
  check(tab.log.newTabs === 0, `/demo (${lang}): no tab was opened`);
  await clean(tab, `/demo (${lang})`);

  // /demo/ is the same page, and ?lang= wins over the browser's language.
  const other = lang === 'en' ? 'es' : 'en';
  await tab.go(`${origin}/demo/?lang=${other}`);
  await waitFor(tab, `!!document.querySelector('.baitline-banner')`, `/demo/?lang=${other}: the warning`);
  check((await tab.evaluate(`document.querySelector('.baitline-banner .baitline-title').innerText`)) === msg(other, 'bannerTitle'), `/demo/?lang=${other} (browser in ${lang}): the page and the warning in ${other}`);
  await clean(tab, `/demo/?lang=${other}`);
  await tab.close();

  // A phone: the page works, and says the real extension is for Chrome on a computer.
  const phone = await openTab(cdp, origin, { width: 390, height: 844, mobile: true });
  await phone.go(`${origin}/demo?lang=${lang}`);
  await waitFor(phone, `!!document.querySelector('.baitline-banner')`, `/demo on a phone (${lang}): the warning`);
  const note = await phone.evaluate(`(() => { const p = document.querySelector('.intro .phone'); return getComputedStyle(p).display !== 'none' ? p.querySelector('.phone-says').innerText : ''; })()`);
  check(note === L(DEMO.phone), `/demo on a phone (${lang}): says the extension is for Chrome on a computer`, note);
  check((await phone.evaluate(`document.querySelector('.intro .phone a')?.getAttribute('href')`)) === '/app', `/demo on a phone (${lang}): and leads to Baitline for phones`);
  check((await phone.evaluate('document.scrollingElement.scrollWidth')) <= 390, `/demo on a phone (${lang}): nothing wider than the screen`);
  await phone.shot(`demo-${lang}-phone-top.png`);
  await click(phone, DESC_LINK, { touch: true });
  await waitFor(phone, `!!document.querySelector('.baitline-choice')`, `/demo on a phone (${lang}): a tap on the link is held`);
  await phone.shot(`demo-${lang}-phone-held.png`);
  await click(phone, '.baitline-choice-back', { touch: true });
  check(!(await phone.evaluate(`!!document.querySelector('.baitline-choice')`)), `/demo on a phone (${lang}): "${msg(lang, 'choiceBack')}" closes the box`);
  await clean(phone, `/demo on a phone (${lang})`);
  await phone.close();
}

async function checkWeek(cdp, origin, lang, homeCard) {
  const tab = await openTab(cdp, origin, { width: 1280, height: 900 });
  await tab.go(`${origin}/week`);
  const L = (v) => v[lang];
  check((await tab.evaluate('document.documentElement.lang')) === lang, `/week (${lang}): opens in the browser's language`);
  const visible = await tab.evaluate(`[...document.querySelectorAll('article.sheet')].filter((a) => getComputedStyle(a).display !== 'none').map((a) => a.lang)`);
  check(visible.length === 1 && visible[0] === lang, `/week (${lang}): one sheet, in ${lang}`, visible.join(','));
  const text = await tab.evaluate(`document.querySelector('article.sheet[lang="${lang}"]').innerText`);
  check(text.includes(L(WEEK.tutor)), `/week (${lang}): the line for tutors`);
  check(text.includes(L(WEEK.notAntivirus)) && text.includes(L(C.schools.titleLabel)), `/week (${lang}): says it is not an antivirus and labels the cut title`);
  check(/\b017\b/.test(text), `/week (${lang}): the helpline for Spain`);
  const plain = (s) => s.replace(/\u00a0/g, ' '); // on the sheet, a dot stays at the end of its line
  const missing = homeCard.filter((line) => !plain(text).includes(plain(line)));
  check(homeCard.length > 5 && missing.length === 0, `/week (${lang}): says what the site's lure card says`, missing.slice(0, 2).join(' | '));
  check(await tab.evaluate(`!document.querySelector('[data-print]').hidden && getComputedStyle(document.querySelector('[data-print]')).display !== 'none'`), `/week (${lang}): the print button is there`);
  // Read from the back of a class. On a projector 1280px wide a CSS pixel is 0.75pt of a 16:9 slide, so these are the usual
  // sizes for slides: 18pt for the text, 24pt for what everyone must be able to read.
  const sizes = await tab.evaluate(`(() => { const px = (s) => parseFloat(getComputedStyle(document.querySelector('article.sheet[lang="${lang}"] ' + s)).fontSize); return { text: px('.promised dd'), say: px('.say dd'), title: px('.sheet-title') }; })()`);
  check(sizes.text >= 24 && sizes.say >= 32 && sizes.title >= 32, `/week (${lang}): large enough to project (1280px wide)`, `text ${Math.round(sizes.text)}px, what to say ${Math.round(sizes.say)}px, title ${Math.round(sizes.title)}px`);
  check(await tab.evaluate(`(() => { const a = document.querySelector('article.sheet[lang="${lang}"] svg.creature'); return !!a && a.getAttribute('role') === 'img' && a.getAttribute('aria-label').length > 10 && a.getBoundingClientRect().width > 150; })()`), `/week (${lang}): the creature of its kind, with its description`);
  await tab.shot(`week-${lang}.png`, true);
  const { data } = await tab.s('Page.printToPDF', { preferCSSPageSize: true, printBackground: true });
  const pdf = Buffer.from(data, 'base64');
  writeFileSync(join(OUT, `week-${lang}.pdf`), pdf);
  const raw = pdf.toString('latin1');
  const pages = (raw.match(/\/Type\s*\/Page(?![s\w])/g) ?? []).length;
  const box = /\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/.exec(raw);
  check(pages === 1, `/week (${lang}): prints on one page`, `${pages} page(s)`);
  const ink = Math.min(...[...raw.matchAll(/\/ca\s+([\d.]+)/g)].map((m) => Number(m[1])));
  check(ink === 1, `/week (${lang}): ...in full ink`, `opacity ${ink}`);
  check(box && Math.abs(Number(box[1]) - 595.3) < 2 && Math.abs(Number(box[2]) - 841.9) < 2, `/week (${lang}): the page is A4`, box ? `${box[1]} × ${box[2]} pt` : 'no MediaBox');
  // The switch shows the other language in place.
  const other = lang === 'en' ? 'es' : 'en';
  await click(tab, `[data-set-lang="${other}"]`);
  check((await tab.evaluate(`[...document.querySelectorAll('article.sheet')].filter((a) => getComputedStyle(a).display !== 'none').map((a) => a.lang).join()`)) === other, `/week (${lang}): the EN | ES switch shows the ${other} sheet`);
  await tab.go(`${origin}/week/?lang=${lang}`);
  check((await tab.evaluate(`document.querySelector('article.sheet[lang="${lang}"] h1').innerText`)).length > 0, `/week/ (${lang}): loads too`);
  await clean(tab, `/week (${lang})`);
  await tab.close();
}

/** The policy: both languages at one address with no script, so the address picks the one that shows, and the links to a
 *  part of it (the checker's, in the visitor's language) must land on that part. And the 404, at any missing address. */
async function checkByHand(cdp, origin, lang) {
  const shown = `[...document.querySelectorAll('article')].filter((a) => a.querySelector('h2').getClientRects().length > 0).map((a) => a.lang).join()`;
  const phone = await openTab(cdp, origin, { width: 390, height: 844, mobile: true });
  await phone.go(`${origin}/privacy.html`);
  check((await phone.evaluate(shown)) === 'en', `the policy (${lang}): one language at a time, English when the address does not say`);
  const other = await phone.evaluate(`(() => { const r = document.querySelector('.langs [href="#${lang}"]').getBoundingClientRect(); return Math.min(r.width, r.height); })()`);
  check(other >= 44, `the policy (${lang}): on a phone, its language is one tap away`, `${other}px`);
  await click(phone, `.langs [href="#${lang}"]`, { touch: true });
  check((await phone.evaluate(shown)) === lang, `the policy (${lang}): ...and the tap shows it`);
  check((await phone.evaluate(`document.querySelector('h1').innerText.trim()`)) === { en: 'Privacy policy', es: 'Política de privacidad' }[lang], `the policy (${lang}): its title too`);
  check(await phone.evaluate(`document.scrollingElement.scrollWidth <= innerWidth`), `the policy (${lang}): fits a phone`);
  await phone.shot(`privacy-${lang}-phone.png`);
  await clean(phone, `the policy (${lang})`);
  await phone.close();
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    const land = async (part) => {
      const tab = await openTab(cdp, origin, { width, height, mobile: width < 700 });
      await tab.go(`${origin}/privacy.html#${lang}-${part}`);
      await sleep(900);
      const top = await tab.evaluate(`Math.round(document.getElementById('${lang}-${part}').getBoundingClientRect().top)`);
      const ok = (await tab.evaluate(shown)) === lang && top >= 0 && top <= 60;
      await tab.close();
      return ok ? null : `#${lang}-${part} at ${top}px`;
    };
    // Twice off is a fault of the page. Once may be Chrome's: on a busy computer (1 in 177) it loses the place when the
    // fonts arrive in the very frame in which the page finishes loading, and the policy has no script to put it back.
    const off = [];
    for (const part of ['explain', 'video', 'post']) if (await land(part)) off.push(await land(part));
    check(!off.some(Boolean), `the policy (${lang}): a link to one of its parts lands on it (${width}px)`, off.filter(Boolean).join(', '));
  }

  const lost = await openTab(cdp, origin, { width: 390, height: 844, mobile: true });
  const missing = `${origin}/no/such/page`; // two levels down: its own files must load from there too
  check((await fetch(missing)).status === 404, `the 404 (${lang}): answers 404`);
  await lost.go(missing);
  const seen = await lost.evaluate(`({ h1: document.querySelector('h1').innerText.length, ground: getComputedStyle(document.body).backgroundColor, font: document.fonts.check('700 20px "Google Sans Flex"'), wide: document.scrollingElement.scrollWidth <= innerWidth, home: [...document.querySelectorAll('.home a')].map((a) => { const r = a.getBoundingClientRect(); return { to: a.getAttribute('href'), ok: r.height >= 44 && r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth }; }) })`);
  check(seen.h1 > 0 && seen.ground === 'rgb(6, 20, 27)' && seen.font && seen.wide, `the 404 (${lang}): in the site's look, at any address`, `${seen.ground}, font ${seen.font}`);
  check(seen.home.map((x) => x.to).join() === '/,/?lang=es' && seen.home.every((x) => x.ok), `the 404 (${lang}): the way home in each language, on the first screen of a phone`);
  await lost.shot(`404-${lang}-phone.png`);
  await clean(lost, `the 404 (${lang})`);
  await lost.close();
}

/** Every page with the keyboard alone (each Tab lands on something in sight, with its outline, until all have been
 *  reached) and for whoever asked for less motion (nothing moves by itself). */
async function checkHands(cdp, origin, lang) {
  const FOCUSED = `(() => {
    const e = document.activeElement;
    if (!e || e === document.body) return null;
    window.__stops ??= []; // the same element again: the round is over
    const again = window.__stops.includes(e);
    window.__stops.push(e);
    const shown = e.matches('input') && e.getBoundingClientRect().width < 30 ? e.labels[0] : e; // a hidden input is seen by its label
    const r = shown.getBoundingClientRect(), c = getComputedStyle(shown);
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { again, name: (e.getAttribute('aria-label') || shown.innerText || e.tagName).trim().slice(0, 40), seen: r.width > 0 && r.top >= 0 && r.bottom <= innerHeight + 1 && !!top && (shown.contains(top) || top.contains(shown)), ring: c.outlineStyle !== 'none' && parseFloat(c.outlineWidth) >= 2 };
  })()`;
  // Of a group of radio buttons, Tab stops at one.
  const REACHABLE = `(() => { const all = [...document.querySelectorAll('a[href], button, input, select, textarea, summary, [tabindex="0"]')].filter((e) => !e.disabled && e.tabIndex >= 0 && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden'); return all.filter((e) => e.type !== 'radio').length + new Set(all.filter((e) => e.type === 'radio').map((e) => e.name)).size; })()`;
  const PLACES = `JSON.stringify([...document.querySelectorAll('body *')].slice(0, 2500).map((e) => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return [Math.round(r.left * 10), Math.round(r.top * 10), Math.round(r.width * 10), c.opacity, c.clipPath].join(); }))`;
  for (const [name, path] of [['/check', `/check?lang=${lang}`], ['/demo', `/demo?lang=${lang}`], ['/week', `/week?lang=${lang}`], ['the policy', lang === 'en' ? '/privacy.html' : '/privacy.html#es'], ['the 404', '/no/such/page']]) {
    const tab = await openTab(cdp, origin, { width: 1280, height: 800 });
    await tab.go(origin + path);
    await sleep(1300); // the entrance
    const stops = [];
    for (let i = 0; i < 90; i++) {
      await tab.s('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
      await tab.s('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
      for (let last = -1, y = await tab.evaluate('scrollY'); y !== last; y = await tab.evaluate('scrollY')) { last = y; await sleep(70); }
      const at = await tab.evaluate(FOCUSED);
      if (!at ? stops.length : at.again) break;
      if (at) stops.push(at);
    }
    const lost = stops.filter((s) => !s.seen || !s.ring);
    check(stops.length > 0 && lost.length === 0, `${name} (${lang}): with the keyboard, each stop is in sight with its outline`, lost.map((s) => `${s.name}: ${s.seen ? '' : 'out of sight '}${s.ring ? '' : 'no outline'}`).slice(0, 4).join(' | ') || `${stops.length} stops`);
    const all = await tab.evaluate(REACHABLE);
    // An address with a part in it starts the round at that part, so what is above it comes at the end of the round.
    check(stops.length >= (path.includes('#') ? all - 4 : all), `${name} (${lang}): ...and everything is reached`, `${stops.length} of ${all}`);
    await tab.close();

    const calm = await openTab(cdp, origin, { width: 1280, height: 800 });
    await calm.s('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await calm.go(origin + path);
    await sleep(700);
    const before = await calm.evaluate(PLACES);
    await sleep(900);
    const running = await calm.evaluate(`document.getAnimations().filter((a) => a.playState === 'running').length`);
    check(before === (await calm.evaluate(PLACES)) && running === 0, `${name} (${lang}): with reduced motion, nothing moves by itself`, running ? `${running} animations` : '');
    await calm.close();
  }
}

/**
 * The home page, for what it has to do with the pages above: it leads to each of them, its checker limits what can be
 * pasted, and its card of the week is the sheet's (returned, for checkWeek).
 */
async function checkHome(cdp, origin, lang) {
  const tab = await openTab(cdp, origin);
  await tab.go(`${origin}/?lang=${lang}`);
  await waitFor(tab, `document.querySelectorAll('.hero-copy .actions a').length > 1`, `home (${lang}): the buttons of the first screen`);
  await sleep(600);
  await tab.shot(`home-${lang}-hero.png`);
  // Printing draws every part of the page at once, so the lower ones are there to look at.
  await tab.evaluate(`window.dispatchEvent(new Event('beforeprint'))`);
  const CARD = '#class .sheet';
  await waitFor(tab, `!!document.querySelector('${CARD}') && !!document.querySelector('footer a')`, `home (${lang}): the lower sections`);
  // Whoever comes finds the way: what is it, for my browser, try it, for my class, I already downloaded it.
  const ways = await tab.evaluate(`['#check', '#extension', '/demo', '/week', '/check'].map((h) => (document.querySelector('a[href="' + h + '"]') ? h : 'no link to ' + h))`);
  check(ways.every((w) => !w.startsWith('no ')), `home (${lang}): links to the checker, the extension, /demo, /week and /check`, ways.join(' '));
  // The policy shows one language, the one in its address: from the page in Spanish it must open in Spanish.
  const policy = await tab.evaluate(`[...document.querySelectorAll('a[href*="privacy.html"]')].map((a) => a.getAttribute('href'))`);
  check(policy.length > 0 && policy.every((h) => h.includes(`#${lang}`)), `home (${lang}): links to the policy, in ${lang}`, [...new Set(policy)].join(' '));
  const links = await tab.evaluate(`[...new Set([...document.querySelectorAll('a[href^="#"], a[href^="/"]')].map((a) => a.getAttribute('href')))]`);
  const lost = [];
  for (const href of links) {
    if (href.startsWith('#')) { if (href.length > 1 && !(await tab.evaluate(`!!document.getElementById(${JSON.stringify(href.slice(1))})`))) lost.push(href); }
    else if ((await fetch(origin + href)).status !== 200) lost.push(href);
  }
  check(lost.length === 0, `home (${lang}): every link inside the site leads somewhere`, lost.join(' ') || `${links.length} links`);
  const first = await tab.evaluate(`[...document.querySelectorAll('.hero-copy .actions a')].map((a) => a.getAttribute('href'))`);
  check(first.length > 1 && first.every((h) => links.includes(h) && !lost.includes(h)), `home (${lang}): the buttons of the first screen lead to a part of the site`, first.join(' '));
  const boxes = await tab.evaluate(`[...document.querySelectorAll('#check :is(textarea, input[type="text"], input[type="url"], input:not([type]))')].map((e) => ({ tag: e.tagName, max: e.maxLength }))`);
  check(boxes.some((x) => x.tag === 'TEXTAREA' && x.max === 10000) && boxes.every((x) => x.max > 0 && x.max <= 10000), `home (${lang}): the checker limits what can be pasted (10,000 characters at most)`, boxes.map((x) => `${x.tag.toLowerCase()} ${x.max}`).join(', '));
  // The extension is installed by hand, and a school computer may not allow it: its section says what works without it.
  const without = await tab.evaluate(`(() => { const e = document.querySelector('#extension'); const says = (h) => e.innerText.includes(h) || !!e.querySelector('a[href="' + h + '"]'); return !!e.querySelector('a[href="/demo"]') && ['/week', '#check'].some(says); })()`);
  check(without, `home (${lang}): the extension section says what to use without installing it`);
  check(await tab.evaluate(`!!document.querySelector('#class a[href="/week"]')`), `home (${lang}): the lure of the week links to /week`);
  await tab.evaluate(`document.querySelector('${CARD}').scrollIntoView({ block: 'center', behavior: 'instant' })`);
  await sleep(1200);
  await tab.shot(`home-${lang}-card.png`);
  const card = await tab.evaluate(`document.querySelector('${CARD}').innerText.split('\\n').map((l) => l.trim()).filter(Boolean)`);
  await clean(tab, `home (${lang})`);
  await tab.close();
  return card;
}

const server = await startPreview(0);
try {
  for (const lang of LANGS) {
    const cdp = await launch(lang);
    try {
      const card = await checkHome(cdp, server.url, lang);
      await checkDemo(cdp, server.url, lang);
      await checkWeek(cdp, server.url, lang, card);
      await checkByHand(cdp, server.url, lang);
      await checkHands(cdp, server.url, lang);
    } finally {
      await cdp.close();
    }
  }
} finally {
  await server.close();
}
writeFileSync(join(OUT, 'results.json'), JSON.stringify({ at: new Date().toISOString(), failures, results }, null, 1));
console.log(`\n${results.length - failures} of ${results.length} checks passed; screenshots and PDFs in ${OUT}`);
process.exit(failures ? 1 : 0);

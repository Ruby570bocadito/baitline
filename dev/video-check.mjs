// Checks "Check a YouTube link" in headless Chrome, on the built site served as Vercel serves it with both functions
// (dev/video-preview.mjs: every header of vercel.json, the CSP included; YouTube is the preview's stand-in, so nothing
// leaves this machine and no quota is spent).
//
//   node dev/video-check.mjs [--build | --dist <folder>] [--out <folder>] [--headed]
//
// --build builds the site aside first (dev/explain-preview.mjs buildAside: web/dist is not touched); --dist serves an
// existing build; with neither it serves web/dist (npm run web:build).
//
// For English and Spanish, at 1440 px: the description stays the default and works as before; "YouTube link" opens the
// form with the focus in it; a link to another site or to a channel is refused in the page, with nothing sent; a link
// pasted into the box is checked at once and only {"id": "<id>"} leaves the browser (not the "si" code, not the time);
// the card shows the verdict, the signals and the extension's quoted lines with no live link in them, and "Explain it to
// me" sends only listed facts; an honest video, a video not found, the quota spent, YouTube failing and being offline
// each say so; "Paste the description instead" goes back to the description; a link pasted into the description box is
// offered as a link check and sends nothing until pressed; switching the language translates the answer. At 390 px on a
// touch screen: the form is thumb-sized, nothing is wider than the screen and the answer is brought into view. With the
// kill switch off, the page says link checks are off. No CSP violation, no script error, no request leaves 127.0.0.1.
// The space the section takes is measured at 390, 768, 1024 and 1440 px against its placeholder (.ph-try in base.css).
// Screenshots go to --out. Chrome is found where it usually is, or set CHROME to its path. Exit code 1 if a check fails.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildAside } from './explain-preview.mjs';
import { FAILING, VIDEOS, startVideoPreview } from './video-preview.mjs';
import { validateFacts } from '../api/explain.js';
import { C } from '../web/src/content.js';
import { COPY } from '../web/src/explain/copy.js';
import { findBareHosts } from '../census/lib.ts';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const args = process.argv.slice(2);
const HEADED = args.includes('--headed');
const OUT = resolve(args.includes('--out') ? args[args.indexOf('--out') + 1] : join(tmpdir(), 'baitline-video'));
const CHROME =
  process.env.CHROME ??
  ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find((p) => existsSync(p));
if (!CHROME) {
  console.error('Chrome not found; set CHROME to its path.');
  process.exit(1);
}
const DIST = args.includes('--build') ? buildAside() : args.includes('--dist') ? resolve(args[args.indexOf('--dist') + 1]) : join(ROOT, 'web', 'dist');
if (!existsSync(join(DIST, 'index.html'))) {
  console.error(`No built site in ${DIST}: npm run web:build, or --build`);
  process.exit(1);
}
mkdirSync(OUT, { recursive: true });

const L = C.tryit.link;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
const shots = [];
function check(ok, what, detail = '') {
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? ` (${detail})` : ''}`);
}

// --- a minimal DevTools protocol client over --remote-debugging-pipe (as dev/explain-check.mjs) --------------------------
async function launch(lang) {
  const profile = mkdtempSync(join(tmpdir(), 'baitline-video-profile-'));
  const proc = spawn(
    CHROME,
    [...(HEADED ? [] : ['--headless=new']), '--remote-debugging-pipe', `--user-data-dir=${profile}`, `--lang=${lang}`, `--accept-lang=${lang}`, '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--window-size=1440,900', 'about:blank'],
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
        const { ok, fail, method } = pending.get(message.id);
        pending.delete(message.id);
        if (message.error) fail(new Error(`${method}: ${message.error.message}`));
        else ok(message.result);
      } else if (message.method) for (const fn of listeners) fn(message);
    }
  });
  const send = (method, params = {}, sessionId) =>
    new Promise((ok, fail) => {
      const n = ++id;
      pending.set(n, { ok, fail, method });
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
  return { send, on: (fn) => listeners.add(fn), off: (fn) => listeners.delete(fn), close };
}

/** A tab that records CSP violations, script errors and requests, lets only `origin` through, and keeps the requests to
 *  the two functions. */
async function openTab(cdp, origin, { width = 1440, height = 900, mobile = false } = {}) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const s = (method, params) => cdp.send(method, params, sessionId);
  const log = { csp: [], errors: [], blocked: [], video: [], explain: [] };
  cdp.on((m) => {
    if (m.sessionId !== sessionId) return;
    if (m.method === 'Fetch.requestPaused') {
      const { requestId, request } = m.params;
      if (request.url.startsWith(origin)) {
        const path = new URL(request.url).pathname;
        const seen = { method: request.method, body: request.postData ?? '', headers: request.headers };
        if (path === '/api/video') log.video.push(seen);
        if (path === '/api/explain') log.explain.push(seen);
        s('Fetch.continueRequest', { requestId }).catch(() => {});
      } else {
        log.blocked.push(request.url);
        s('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }).catch(() => {});
      }
    } else if (m.method === 'Runtime.exceptionThrown') log.errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') {
      const text = m.params.entry.text;
      if (/Content Security Policy/i.test(text)) log.csp.push(text);
      // A refused check answers with an error status on purpose (404 not found, 503 quota or off): not a script error.
      else if (!/favicon|\/api\/video/.test(`${text} ${m.params.entry.url ?? ''}`) && !/status of (?:404|503)/.test(text)) log.errors.push(text);
    } else if (m.method === 'Audits.issueAdded' && m.params.issue.code === 'ContentSecurityPolicyIssue') {
      log.csp.push(JSON.stringify(m.params.issue.details.contentSecurityPolicyIssueDetails ?? {}));
    }
  });
  await s('Page.enable');
  await s('Runtime.enable');
  await s('Log.enable');
  await s('Audits.enable');
  await s('Network.enable');
  await s('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
  await s('Page.addScriptToEvaluateOnNewDocument', { source: `window.__csp = []; document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI));` });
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
    await sleep(200);
  };
  /** A real click (or a tap) in the middle of the element, once it has stopped moving and only if it is what is under
   *  the pointer there. */
  const click = async (selector, { touch = false } = {}) => {
    const where = `(() => {
      const e = document.querySelector(${JSON.stringify(selector)});
      if (!e) return null;
      const r = e.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      const hit = document.elementFromPoint(x, y);
      return { x, y, on: !!hit && (hit === e || e.contains(hit) || hit.contains(e)), hit: hit ? hit.tagName + '.' + hit.className : null };
    })()`;
    await evaluate(`document.querySelector(${JSON.stringify(selector)})?.scrollIntoView({ block: 'center' })`);
    let p = null;
    for (let i = 0; i < 40; i++) {
      await sleep(100);
      const q = await evaluate(where);
      if (q && p && q.x === p.x && q.y === p.y && q.on) break;
      p = q;
    }
    if (!p) throw new Error(`nothing to click: ${selector}`);
    if (!p.on) throw new Error(`${selector} is covered by ${p.hit}`);
    if (touch) {
      await s('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y }] });
      await s('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else for (const type of ['mousePressed', 'mouseReleased']) await s('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', clickCount: 1 });
    await sleep(150);
  };
  /** Types into the link box, replacing what is there (an empty text clears it). */
  const type = async (text) => {
    await evaluate(`(() => { const i = document.querySelector('#try .try-link input'); i.focus(); i.select(); })()`);
    if (text) await s('Input.insertText', { text });
    else for (const type of ['keyDown', 'keyUp']) await s('Input.dispatchKeyEvent', { type, key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 });
    await sleep(80);
  };
  /** Pastes into the focused box, as the clipboard would: a paste event, then the text. */
  const paste = async (selector, text) => {
    await evaluate(`(() => { const i = document.querySelector(${JSON.stringify(selector)}); i.focus(); i.select(); i.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true })); })()`);
    await s('Input.insertText', { text });
    await sleep(80);
  };
  const key = async (name, code) => {
    await s('Input.dispatchKeyEvent', { type: 'keyDown', key: name, code: name, windowsVirtualKeyCode: code, ...(name === 'Enter' ? { text: '\r' } : {}) });
    await s('Input.dispatchKeyEvent', { type: 'keyUp', key: name, code: name, windowsVirtualKeyCode: code });
    await sleep(100);
  };
  /** A picture of the element (with some room around it), once its entrance is over, without the sticky header on it. */
  const shot = async (selector, name) => {
    await evaluate(`document.querySelector(${JSON.stringify(selector)})?.scrollIntoView({ block: 'start' })`);
    await sleep(1000);
    const r = await evaluate(`(() => {
      const e = document.querySelector(${JSON.stringify(selector)});
      if (!e) return null;
      document.querySelector('.hdr')?.style.setProperty('visibility', 'hidden');
      const b = e.getBoundingClientRect();
      return { x: b.left + scrollX, y: b.top + scrollY, w: b.width, h: b.height };
    })()`);
    if (!r) return null;
    const pad = 16;
    const { data } = await s('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: Math.max(0, r.x - pad), y: Math.max(0, r.y - pad), width: r.w + 2 * pad, height: r.h + 2 * pad, scale: 1 } });
    await evaluate(`document.querySelector('.hdr')?.style.removeProperty('visibility')`);
    const file = join(OUT, name);
    writeFileSync(file, Buffer.from(data, 'base64'));
    shots.push(file);
    return file;
  };
  return { s, evaluate, go, click, type, paste, key, shot, log, close: () => cdp.send('Target.closeTarget', { targetId }) };
}

async function waitFor(tab, expression, what, timeout = 10000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await tab.evaluate(expression).catch(() => false)) return true;
    await sleep(100);
  }
  check(false, `waiting for ${what}`, 'timed out');
  return false;
}

const text = (sel) => `(document.querySelector(${JSON.stringify(sel)})?.innerText ?? '').replace(/\\s+/g, ' ').trim()`;
const verdict = text('#try .try-verdict');
/** Fails if a text holds anything a browser or a chat app would turn into a link. */
const liveLinks = (t) => [...(t.match(/[a-z][a-z0-9+.-]*:\/\/\S*/gi) ?? []), ...findBareHosts(t).map((h) => h.host)];

async function noTrouble(tab, where) {
  const seen = await tab.evaluate('window.__csp ?? []').catch(() => []);
  check(tab.log.csp.length === 0 && seen.length === 0, `${where}: no CSP violation`, [...tab.log.csp, ...seen].slice(0, 2).join(' | '));
  check(tab.log.errors.length === 0, `${where}: no script error`, tab.log.errors.slice(0, 2).join(' | '));
  check(tab.log.blocked.length === 0, `${where}: no request leaves 127.0.0.1`, tab.log.blocked.slice(0, 2).join(' | '));
}

async function desktop(cdp, url, lang) {
  const other = lang === 'en' ? 'es' : 'en';
  const tr = (v) => v[lang];
  const tab = await openTab(cdp, url);
  await tab.go(`${url}/?lang=${lang}#try`);
  if (!(await waitFor(tab, `!!document.querySelector('#try .try-modes')`, `${lang}: the checker`))) return;

  // The description stays the default, and works as before.
  check((await tab.evaluate(`[...document.querySelectorAll('#try .try-modes button')].map((b) => b.innerText + ':' + b.getAttribute('aria-pressed')).join()`)) === `${tr(C.tryit.modes.text)}:true,${tr(C.tryit.modes.link)}:false`, `${lang}: "${tr(C.tryit.modes.text)}" | "${tr(C.tryit.modes.link)}", the description first`);
  const limits = await tab.evaluate(`({ t: document.querySelector('#try input')?.maxLength, d: document.querySelector('#try textarea')?.maxLength })`);
  check(limits.t === 200 && limits.d === 10000, `${lang}: the description form as it was (title first, 200 and 10,000 characters)`);
  await waitFor(tab, `${verdict} === ${JSON.stringify(tr(C.tryit.verdict.lure))}`, `${lang}: the first lure checked in the page`);
  check(tab.log.video.length === 0, `${lang}: a description sends nothing`);

  // A link pasted into the description box: offered as a link check, nothing sent until pressed.
  await tab.paste('#try textarea', `https://youtu.be/bltLureVid1?si=MadeUpShareCode`);
  await waitFor(tab, `${verdict} === ${JSON.stringify(tr(L.found.title))}`, `${lang}: "${tr(L.found.title)}" for a link in the description box`);
  check(tab.log.video.length === 0, `${lang}: ...and nothing is sent before the button`);
  await tab.shot('#try .try-grid', `video-${lang}-desktop-found.png`);
  await tab.click('#try .try-found');
  await waitFor(tab, `${verdict} === ${JSON.stringify(tr(C.tryit.verdict.lure))} && !!document.querySelector('#try .try-link')`, `${lang}: the link checked from the description box`);
  check(tab.log.video.length === 1 && tab.log.video[0].body === '{"id":"bltLureVid1"}', `${lang}: ...with the video's id only`, tab.log.video[0]?.body);

  // Back to a fresh page for the link form itself (another address: the same one with a #hash would not load again).
  await tab.go(`${url}/?lang=${lang}&again=1#try`);
  tab.log.video.length = 0;
  await waitFor(tab, `!!document.querySelector('#try .try-modes')`, `${lang}: the checker again`);
  await tab.click('#try .try-modes button:nth-child(2)');
  await waitFor(tab, `document.activeElement === document.querySelector('#try .try-link input')`, `${lang}: "${tr(C.tryit.modes.link)}" puts the focus in the link box`);
  const idle = await tab.evaluate(`({ verdict: ${verdict}, steps: document.querySelectorAll('#try .try-howto li').length })`);
  check(idle.verdict === tr(L.idle) && idle.steps === 3, `${lang}: "${tr(L.idle)}" and the three steps`, `${idle.verdict} · ${idle.steps}`);
  check((await tab.evaluate(`document.querySelector('#try .try-link-note a')?.getAttribute('href')`)) === `/privacy.html#${lang}-video`, `${lang}: the note links to what is sent`);
  check((await tab.evaluate(`document.querySelector('#try .try-link input').getAttribute('aria-describedby')`)) === 'try-link-note', `${lang}: the box is described by the note`);
  await tab.shot('#try .try-grid', `video-${lang}-desktop-idle.png`);

  // Refused in the page: another site, a channel, nothing. Nothing is sent.
  for (const [link, msg] of [['https://example.org/watch?v=bltLureVid1', L.errors.notYouTube], ['https://www.youtube.com/@madeupchannel', L.errors.notVideo], ['', L.errors.empty]]) {
    await tab.type(link);
    await tab.key('Enter', 13);
    await waitFor(tab, `${verdict} === ${JSON.stringify(tr(msg.title))}`, `${lang}: "${tr(msg.title)}" for ${link || 'an empty box'}`);
  }
  check(tab.log.video.length === 0, `${lang}: a link that is not a video sends nothing`);

  // A lure, pasted: checked at once, only the id sent.
  await tab.paste('#try .try-link input', 'https://youtu.be/bltLureVid1?si=MadeUpShareCode&t=42');
  await waitFor(tab, `${verdict} === ${JSON.stringify(tr(C.tryit.verdict.lure))}`, `${lang}: a pasted lure checked at once`);
  const req = tab.log.video[0];
  check(tab.log.video.length === 1 && req?.method === 'POST' && req.body === '{"id":"bltLureVid1"}', `${lang}: only {"id": "bltLureVid1"} is sent (no "si", no time)`, req?.body);
  check(/application\/json/.test(req?.headers['Content-Type'] ?? req?.headers['content-type'] ?? ''), `${lang}: as JSON`, JSON.stringify(req?.headers));
  const card = await tab.evaluate(`(() => { const c = document.querySelector('#try .try-result'); return { all: c.innerText, video: c.querySelector('.try-video')?.innerText ?? '', signals: [...c.querySelectorAll('.try-signals li')].map((l) => l.dataset.signal), quotes: [...c.querySelectorAll('.try-quotes li')].map((l) => l.innerText) }; })()`);
  check(card.video.includes(VIDEOS.bltLureVid1.title), `${lang}: the card names the video by its title`);
  check(card.signals.length === 5, `${lang}: its five signals`, card.signals.join(', '));
  check(card.quotes.length === 3 && card.quotes.every((q) => q.includes('→')), `${lang}: three quoted lines, each with why`, card.quotes.join(' | '));
  check(card.quotes.some((q) => q.includes('mediafire[.]com/…')), `${lang}: the download link quoted as its disarmed site`);
  check(liveLinks(card.all).length === 0, `${lang}: no live link anywhere in the card`, liveLinks(card.all).join(', '));
  check(!card.all.includes('madeupfolder') && !card.all.includes('2026\n'), `${lang}: no path of a link, no password`);
  await tab.shot('#try .try-grid', `video-${lang}-desktop-lure.png`);

  // "Explain it to me": the same widget, the same facts, never the text.
  await tab.click('#try .explain-go');
  await waitFor(tab, `!document.querySelector('#try .explain-out').hidden`, `${lang}: the explanation`);
  let facts = null;
  try {
    facts = JSON.parse(tab.log.explain[0]?.body ?? '');
  } catch {
    /* checked below */
  }
  check(tab.log.explain.length === 1 && !!facts && validateFacts(facts).ok && facts.context === 'video' && facts.lang === lang, `${lang}: "${COPY[lang].button}" sends only listed facts`, tab.log.explain[0]?.body);
  check(JSON.stringify(facts?.signals) === JSON.stringify(card.signals), `${lang}: ...the signals of the video`);

  // The language switch translates the answer.
  await tab.click(`.hdr .lang button:nth-child(${other === 'en' ? 1 : 2})`);
  await waitFor(tab, `${verdict} === ${JSON.stringify(C.tryit.verdict.lure[other])}`, `${lang} → ${other}: the answer in ${other}`);
  await tab.click(`.hdr .lang button:nth-child(${lang === 'en' ? 1 : 2})`);
  await waitFor(tab, `${verdict} === ${JSON.stringify(tr(C.tryit.verdict.lure))}`, `${other} → ${lang}: and back`);

  // An honest video, typed, and Enter.
  await tab.type('www.youtube.com/watch?v=bltFairVid1&list=PLmadeup');
  await tab.key('Enter', 13);
  await waitFor(tab, `${verdict} === ${JSON.stringify(tr(C.tryit.verdict.clean))}`, `${lang}: an honest video has no warning signs`);
  check((await tab.evaluate(text('#try .try-none'))) === tr(L.none) && !(await tab.evaluate(`!!document.querySelector('#try .explain')`)), `${lang}: ...says that is not proof, and offers no explanation`);
  check(tab.log.video.at(-1)?.body === '{"id":"bltFairVid1"}', `${lang}: ...with its id only (no playlist)`);

  // A Short, a lure written with look-alike letters: checked like any video.
  await tab.type('youtube.com/shorts/bltShortVd1?si=x');
  await tab.key('Enter', 13);
  await waitFor(tab, `${verdict} === ${JSON.stringify(tr(C.tryit.verdict.lure))} && ${text('#try .try-video')}.includes('#shorts')`, `${lang}: a Short`);
  await tab.type('https://m.youtube.com/watch?v=bltTricks01&pp=x');
  await tab.key('Enter', 13);
  await waitFor(tab, `${text('#try .try-video')}.includes('no key')`, `${lang}: a lure written with look-alike letters`);
  const tricks = await tab.evaluate(text('#try .try-result'));
  check((await tab.evaluate(verdict)) === tr(C.tryit.verdict.lure) && liveLinks(tricks).length === 0, `${lang}: ...is a lure, and its hidden links come back disarmed`, liveLinks(tricks).join(', '));

  // Not found, YouTube failing, the quota spent.
  for (const [id, msg] of [['bltGone0001', L.errors.notFound], [FAILING.broken, L.errors.generic], [FAILING.quota, L.errors.daily]]) {
    await tab.type(`https://youtu.be/${id}`);
    await tab.key('Enter', 13);
    await waitFor(tab, `${verdict} === ${JSON.stringify(tr(msg.title))}`, `${lang}: "${tr(msg.title)}" for ${id}`);
  }
  check((await tab.evaluate(text('#try .try-message'))) === tr(L.errors.daily.body), `${lang}: ...says why and what to do instead`);
  await tab.shot('#try .try-grid', `video-${lang}-desktop-quota.png`);
  await tab.click('#try .try-alt');
  await waitFor(tab, `document.activeElement === document.querySelector('#try textarea') && document.querySelector('#try textarea').value === ''`, `${lang}: "${tr(L.useText)}" goes back to an empty description box`);

  // Offline: nothing is tried, and the page says so.
  await tab.click('#try .try-modes button:nth-child(2)');
  await tab.s('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  const before = tab.log.video.length;
  await tab.type('https://youtu.be/bltOneSign1');
  await tab.key('Enter', 13);
  await waitFor(tab, `${verdict} === ${JSON.stringify(tr(L.errors.offline.title))}`, `${lang}: "${tr(L.errors.offline.title)}" offline`);
  check(tab.log.video.length === before, `${lang}: ...and nothing is tried`);
  await tab.s('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await tab.key('Enter', 13);
  await waitFor(tab, `${verdict} === ${JSON.stringify(tr(C.tryit.verdict.suspicious))}`, `${lang}: back online, the same link is checked (one warning sign)`);

  await noTrouble(tab, `${lang} desktop`);
  await tab.close();
}

async function phone(cdp, url, lang) {
  const tr = (v) => v[lang];
  const tab = await openTab(cdp, url, { width: 390, height: 844, mobile: true });
  await tab.go(`${url}/?lang=${lang}#try`);
  if (!(await waitFor(tab, `!!document.querySelector('#try .try-modes')`, `${lang} phone: the checker`))) return;
  await tab.click('#try .try-modes button:nth-child(2)', { touch: true });
  await waitFor(tab, `!!document.querySelector('#try .try-link input')`, `${lang} phone: the link box after a tap`);
  const sizes = await tab.evaluate(`(() => {
    const h = (s) => Math.round(document.querySelector(s).getBoundingClientRect().height);
    const w = (s) => Math.round(document.querySelector(s).getBoundingClientRect().width);
    return { modes: Math.min(...[...document.querySelectorAll('#try .try-modes button')].map((b) => b.getBoundingClientRect().height)), input: h('#try .try-link input'), go: h('#try .try-link-go'), goWidth: w('#try .try-link-go'), inputWidth: w('#try .try-link input'), page: document.scrollingElement.scrollWidth };
  })()`);
  check(sizes.modes >= 44 && sizes.input >= 48 && sizes.go >= 48, `${lang} phone: thumb-sized targets (switch ${sizes.modes}px, box ${sizes.input}px, button ${sizes.go}px tall)`);
  check(sizes.goWidth === sizes.inputWidth, `${lang} phone: the button as wide as the box`, `${sizes.goWidth} / ${sizes.inputWidth}px`);
  check(sizes.page <= 390, `${lang} phone: nothing wider than the screen`, `${sizes.page}px`);
  await tab.shot('#try .try-grid', `video-${lang}-phone-idle.png`);
  await tab.paste('#try .try-link input', 'https://youtube.com/shorts/bltLureVid1?si=MadeUpShareCode');
  await waitFor(tab, `${verdict} === ${JSON.stringify(tr(C.tryit.verdict.lure))}`, `${lang} phone: a pasted link checked at once`);
  await sleep(900);
  const seen = await tab.evaluate(`(() => { const r = document.querySelector('#try .try-result').getBoundingClientRect(); return { top: Math.round(r.top), focus: document.activeElement?.tagName }; })()`);
  check(seen.top >= 0 && seen.top < 844 - 120, `${lang} phone: the answer is brought into view`, `card at ${seen.top}px`);
  check(seen.focus !== 'INPUT', `${lang} phone: the keyboard closes (the box lets go of the focus)`, seen.focus);
  check((await tab.evaluate('document.scrollingElement.scrollWidth')) <= 390, `${lang} phone: still nothing wider than the screen`);
  await tab.shot('#try .try-result', `video-${lang}-phone-lure.png`);
  await noTrouble(tab, `${lang} phone`);
  await tab.close();
}

/** The space the section takes (its margin and its height) against its placeholder, at one width. */
async function measure(cdp, url, lang, width) {
  const tab = await openTab(cdp, url, { width, height: 900, mobile: width < 768 });
  await tab.go(`${url}/?lang=${lang}`);
  await tab.evaluate(`window.dispatchEvent(new Event('beforeprint'))`);
  await waitFor(tab, `!!document.querySelector('#try .try-result') && !!document.querySelector('section#blocklists')`, `${lang} ${width}px: every part`);
  await sleep(600);
  const m = await tab.evaluate(`(() => {
    const t = document.querySelector('section#try');
    const space = Math.round(parseFloat(getComputedStyle(t).marginTop) + t.getBoundingClientRect().height);
    const ph = document.createElement('div');
    ph.className = 'lazy-ph ph-try';
    t.after(ph);
    const reserved = ph.offsetHeight;
    ph.remove();
    return { space, reserved };
  })()`);
  await tab.close();
  return m;
}

const preview = await startVideoPreview({ port: 0, dist: DIST });
const off = await startVideoPreview({ port: 0, dist: DIST, enabled: false });
try {
  console.log(`site with /api/video (stand-in YouTube) and /api/explain on ${preview.url}; screenshots in ${OUT}`);
  for (const lang of ['en', 'es']) {
    const cdp = await launch(lang);
    try {
      await desktop(cdp, preview.url, lang);
      await phone(cdp, preview.url, lang);
      // The kill switch off: the page says so.
      const tab = await openTab(cdp, off.url);
      await tab.go(`${off.url}/?lang=${lang}#try`);
      if (await waitFor(tab, `!!document.querySelector('#try .try-modes')`, `${lang} (switched off): the checker`)) {
        await tab.click('#try .try-modes button:nth-child(2)');
        await tab.paste('#try .try-link input', 'https://youtu.be/bltLureVid1');
        await waitFor(tab, `${verdict} === ${JSON.stringify(L.errors.disabled.title[lang])}`, `${lang}: "${L.errors.disabled.title[lang]}" with the kill switch off`);
        check(tab.log.video.length === 1, `${lang}: ...after one request, answered "disabled"`);
        await noTrouble(tab, `${lang} switched off`);
      }
      await tab.close();
      // The space the section takes, against its placeholder (.ph-try in web/src/styles/base.css).
      for (const width of [390, 768, 1024, 1440]) {
        const m = await measure(cdp, preview.url, lang, width);
        const gap = m.reserved - m.space;
        check(Math.abs(gap) <= 120, `${lang} ${width}px: the placeholder holds the section's place`, `${m.space}px taken, ${m.reserved}px reserved (${gap > 0 ? '+' : ''}${gap})`);
      }
    } finally {
      await cdp.close();
    }
  }
} finally {
  await preview.close();
  await off.close();
}
console.log(`\nscreenshots:\n${shots.map((f) => `  ${f}`).join('\n')}`);
console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
process.exit(failures ? 1 : 0);

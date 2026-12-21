// Checks the "Explain it to me" button in headless Chrome, on the built site served as Vercel serves it
// (dev/explain-preview.mjs: every header of vercel.json, the CSP included) with /api/explain answered by api/explain.js.
//
//   node dev/explain-check.mjs [--build | --dist <folder>] [--live] [--out <folder>] [--headed]
//
// --build builds the site aside first (dev/explain-preview.mjs buildAside: web/dist is not touched); --dist serves an
// existing build; with neither it serves web/dist (npm run web:build).
//
// For English and Spanish: the button sits in the "Try it" result with the page's words; pressing it sends only facts
// from the fixed lists (the request body is read as it leaves the browser: no title, no description), and the
// explanation appears with the line that says an AI wrote it; choosing another age forgets it, and so does switching the
// language; clearing the description removes the button. No CSP violation, no script error, no request leaves
// 127.0.0.1; on a 390px phone nothing is wider than the screen. Without --live the model is the preview's stand-in (no
// cost); with --live it is Meta's API (MODEL_API_KEY in the shell, two calls). Screenshots go to --out.
// Chrome is found where it usually is, or set CHROME to its path. Exit code 1 if any check fails.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildAside, startExplainPreview } from './explain-preview.mjs';
import { FIELDS, LISTS, validateFacts } from '../api/explain.js';
import { COPY } from '../web/src/explain/copy.js';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const args = process.argv.slice(2);
const LIVE = args.includes('--live');
const HEADED = args.includes('--headed');
const OUT = resolve(args.includes('--out') ? args[args.indexOf('--out') + 1] : join(tmpdir(), 'baitline-explain'));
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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
function check(ok, what, detail = '') {
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? ` (${detail})` : ''}`);
}

// --- a minimal DevTools protocol client over --remote-debugging-pipe (as web/check-pages.mjs) ---------------------------
async function launch(lang) {
  const profile = mkdtempSync(join(tmpdir(), 'baitline-explain-profile-'));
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

/** A tab that records CSP violations, script errors and requests, lets only `origin` through, and keeps the bodies of
 *  the requests to /api/explain. */
async function openTab(cdp, origin, { width = 1440, height = 900, mobile = false } = {}) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const s = (method, params) => cdp.send(method, params, sessionId);
  const log = { csp: [], errors: [], blocked: [], explain: [] };
  cdp.on((m) => {
    if (m.sessionId !== sessionId) return;
    if (m.method === 'Fetch.requestPaused') {
      const { requestId, request } = m.params;
      if (request.url.startsWith(origin)) {
        if (new URL(request.url).pathname === '/api/explain') log.explain.push({ method: request.method, body: request.postData ?? '', headers: request.headers });
        s('Fetch.continueRequest', { requestId }).catch(() => {});
      } else {
        log.blocked.push(request.url);
        s('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }).catch(() => {});
      }
    } else if (m.method === 'Runtime.exceptionThrown') log.errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') {
      const text = m.params.entry.text;
      if (/Content Security Policy/i.test(text)) log.csp.push(text);
      else if (!/favicon/.test(`${text} ${m.params.entry.url ?? ''}`)) log.errors.push(text);
    } else if (m.method === 'Audits.issueAdded' && m.params.issue.code === 'ContentSecurityPolicyIssue') {
      log.csp.push(JSON.stringify(m.params.issue.details.contentSecurityPolicyIssueDetails ?? {}));
    }
  });
  await s('Page.enable');
  await s('Runtime.enable');
  await s('Log.enable');
  await s('Audits.enable');
  await s('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
  await s('Page.addScriptToEvaluateOnNewDocument', { source: `window.__csp = []; document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI));` });
  await s('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile });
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
  /** A real click in the middle of the element: scrolled into view, once it has stopped moving (the sections rise into
   *  place as they appear) and only if the element is what is under the pointer there. */
  const click = async (selector) => {
    const where = `(() => {
      const e = document.querySelector(${JSON.stringify(selector)});
      if (!e) return null;
      const r = e.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      const hit = document.elementFromPoint(x, y);
      return { x, y, on: !!hit && (hit === e || e.contains(hit) || hit.contains(e) || (e.labels && [...e.labels].some((l) => l.contains(hit)))), hit: hit ? hit.tagName + '.' + hit.className : null };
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
    for (const type of ['mousePressed', 'mouseReleased']) await s('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', clickCount: 1 });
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
    return file;
  };
  return { s, evaluate, go, click, shot, log, close: () => cdp.send('Target.closeTarget', { targetId }) };
}

async function waitFor(tab, expression, what, timeout = 15000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await tab.evaluate(expression).catch(() => false)) return true;
    await sleep(100);
  }
  check(false, `waiting for ${what}`, 'timed out');
  return false;
}

const text = (sel) => `(document.querySelector(${JSON.stringify(sel)})?.textContent ?? '').trim()`;

async function run(lang, url) {
  const other = lang === 'en' ? 'es' : 'en';
  const c = COPY[lang];
  const cdp = await launch(lang);
  try {
    const tab = await openTab(cdp, url);
    await tab.go(`${url}/?lang=${lang}#try`);
    if (!(await waitFor(tab, `!!document.querySelector('#try .explain-go')`, `${lang}: the button in "Try it"`))) return;
    check((await tab.evaluate(text('#try .explain-go'))) === c.button, `${lang}: the button says "${c.button}"`);
    check((await tab.evaluate(`document.querySelectorAll('#try .explain-radio').length`)) === 3, `${lang}: three choices of who it is for`);
    check((await tab.evaluate(text('#try .explain-legend'))) === c.ageLabel, `${lang}: "${c.ageLabel}"`);
    check((await tab.evaluate(`document.querySelector('#try .explain-note')?.textContent.startsWith(${JSON.stringify(c.note.video)})`)) === true, `${lang}: the note says what is sent`);
    check((await tab.evaluate(`document.querySelector('#try .explain-privacy')?.getAttribute('href')`)) === `/privacy.html#${lang}-explain`, `${lang}: the note links to the privacy page`);
    check((await tab.evaluate(`document.querySelector('#try .explain-out').hidden`)) === true, `${lang}: no explanation before the button is pressed`);
    check(tab.log.explain.length === 0, `${lang}: nothing is sent before the button is pressed`);
    await tab.shot('#try .try-result', `explain-${lang}-before.png`);

    // Who it is for: "under 13" in English, "an adult" in Spanish.
    const band = lang === 'en' ? 'under13' : 'adult';
    await tab.click(`#try .explain-radio[value="${band}"]`);
    check((await tab.evaluate(`document.querySelector('#try .explain-radio[value="${band}"]').checked`)) === true, `${lang}: "${c.ages[band]}" chosen`);

    const typed = await tab.evaluate(`({ title: document.querySelector('#try input').value, description: document.querySelector('#try textarea').value })`);
    await tab.click('#try .explain-go');
    if (!(await waitFor(tab, `!document.querySelector('#try .explain-out').hidden`, `${lang}: the explanation`, LIVE ? 20000 : 8000))) return;
    const out = await tab.evaluate(`(() => { const o = document.querySelector('#try .explain-out'); return { paragraphs: [...o.querySelectorAll(':scope > p:not(.explain-by)')].map((p) => p.textContent), steps: [...o.querySelectorAll('li')].map((l) => l.textContent), by: o.querySelector('.explain-by')?.textContent, focused: document.activeElement === o }; })()`);
    check(out.paragraphs.length > 0 && out.paragraphs.join(' ').length > 40, `${lang}: an explanation is shown`, out.paragraphs.join(' ').slice(0, 90));
    check(out.steps.length > 0 && out.steps.length <= 3, `${lang}: 1 to 3 steps`, String(out.steps.length));
    check(out.by === c.by, `${lang}: the line says an AI wrote it and the rules decide`);
    check(out.focused, `${lang}: the explanation takes the focus`);
    check((await tab.evaluate(text('#try .explain-status'))) === '', `${lang}: no error`);

    // What left the browser: one JSON POST of listed facts, nothing typed.
    check(tab.log.explain.length === 1, `${lang}: one request to /api/explain`, String(tab.log.explain.length));
    const req = tab.log.explain[0];
    let body = null;
    try {
      body = JSON.parse(req?.body ?? '');
    } catch {
      /* checked below */
    }
    check(req?.method === 'POST' && /application\/json/.test(req.headers['Content-Type'] ?? req.headers['content-type'] ?? ''), `${lang}: a JSON POST`);
    check(!!body && Object.keys(body).every((k) => FIELDS.includes(k)) && validateFacts(body).ok, `${lang}: the body holds only listed facts`, req?.body);
    check(body?.lang === lang && body?.ageBand === band && body?.context === 'video', `${lang}: language, age and context are right`);
    // What is left of the body once the field names and the listed values are taken out must hold no word typed.
    const listed = new Set(Object.values(LISTS).flat());
    const residue = JSON.stringify(Object.values(body ?? {}), (_k, v) => (typeof v === 'string' && listed.has(v) ? '' : v));
    const longest = (s) => s.split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 4);
    const leaked = [...longest(typed.title), ...longest(typed.description)].filter((w) => residue.toLowerCase().includes(w.toLowerCase()));
    check(leaked.length === 0, `${lang}: no word of the title or description is sent`, leaked.slice(0, 3).join(', '));
    await tab.shot('#try .try-result', `explain-${lang}-after.png`);

    // Another age forgets the explanation; so does switching the language.
    await tab.click(`#try .explain-radio[value="13to17"]`);
    check((await tab.evaluate(`document.querySelector('#try .explain-out').hidden`)) === true, `${lang}: choosing another age forgets the explanation`);
    await tab.click(`.hdr .lang button:nth-child(${other === 'en' ? 1 : 2})`);
    await waitFor(tab, `${text('#try .explain-go')} === ${JSON.stringify(COPY[other].button)}`, `${lang}: the button in ${other} after switching`);
    check((await tab.evaluate(text('#try .explain-legend'))) === COPY[other].ageLabel, `${lang} → ${other}: the widget follows the page's language`);

    // No description, no sign: no button.
    await tab.click('#try .btn-ghost');
    await waitFor(tab, `!document.querySelector('#try .explain')`, `${lang}: the button goes when there is no sign`);

    check(tab.log.csp.length === 0 && (await tab.evaluate('window.__csp.length')) === 0, `${lang}: no CSP violation`, tab.log.csp.slice(0, 2).join(' | '));
    check(tab.log.errors.length === 0, `${lang}: no script error`, tab.log.errors.slice(0, 2).join(' | '));
    check(tab.log.blocked.length === 0, `${lang}: no request leaves 127.0.0.1`, tab.log.blocked.slice(0, 2).join(' | '));
    await tab.close();

    // A phone: nothing wider than the screen.
    const phone = await openTab(cdp, url, { width: 390, height: 844, mobile: true });
    await phone.go(`${url}/?lang=${lang}#try`);
    if (await waitFor(phone, `!!document.querySelector('#try .explain-go')`, `${lang} phone: the button`)) {
      const wide = await phone.evaluate(`(() => { const w = document.documentElement.clientWidth; return [...document.querySelectorAll('#try .explain, #try .explain *')].filter((e) => e.getBoundingClientRect().right > w + 1).length; })()`);
      check(wide === 0, `${lang} phone: the widget fits a 390px screen`, String(wide));
      await phone.shot('#try .try-result', `explain-${lang}-phone.png`);
      check(phone.log.csp.length === 0 && phone.log.errors.length === 0, `${lang} phone: no CSP violation, no script error`);
    }
    await phone.close();
  } finally {
    await cdp.close();
  }
}

const preview = await startExplainPreview({ port: 0, live: LIVE, dist: DIST });
try {
  console.log(`site with /api/explain on ${preview.url} (${LIVE ? 'LIVE model' : 'stand-in model'}); screenshots in ${OUT}`);
  for (const lang of ['en', 'es']) await run(lang, preview.url);
} finally {
  await preview.close();
}
console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
process.exit(failures ? 1 : 0);

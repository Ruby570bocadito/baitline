// What the browser checks of the site share (dev/home-check.mjs, dev/video-check.mjs, dev/explain-check.mjs): a minimal
// DevTools client over --remote-debugging-pipe, with no dependency; a tab that lets only the site's own address through and
// writes down what goes wrong; and the count of checks. Chrome is found where it usually is, or set CHROME to its path.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const CHROME =
  process.env.CHROME ??
  ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find((p) => existsSync(p));

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const args = process.argv.slice(2);
export const flag = (name) => args.includes(`--${name}`);
export const option = (name) => (flag(name) ? args[args.indexOf(`--${name}`) + 1] : undefined);

/** Where the pictures go: --out, or a folder of its own in the temp folder. */
export function outFolder(name) {
  const out = resolve(option('out') ?? join(tmpdir(), name));
  mkdirSync(out, { recursive: true });
  return out;
}

let failures = 0;
export function check(ok, what, detail = '') {
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? ` (${detail})` : ''}`);
  return ok;
}
/** Says how it went and ends the process: 1 if a check failed. */
export function done(shots = []) {
  if (shots.length) console.log(`\npictures:\n${shots.map((f) => `  ${f}`).join('\n')}`);
  console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
  process.exit(failures ? 1 : 0);
}

/** Chrome with a profile of its own, in `lang`. */
export async function launch(lang) {
  if (!CHROME) {
    console.error('Chrome not found; set CHROME to its path.');
    process.exit(1);
  }
  const profile = mkdtempSync(join(tmpdir(), 'baitline-check-profile-'));
  const proc = spawn(
    CHROME,
    [...(flag('headed') ? [] : ['--headless=new']), '--remote-debugging-pipe', `--user-data-dir=${profile}`, `--lang=${lang}`, `--accept-lang=${lang}`, '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--window-size=1440,900', 'about:blank'],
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

const J = JSON.stringify;
/** The words of an element as they are read, in one line. */
export const text = (selector) => `(document.querySelector(${J(selector)})?.innerText ?? '').replace(/\\s+/g, ' ').trim()`;

/**
 * A tab that writes down CSP violations, script errors and the requests to /api/, and lets only `origin` through.
 *   mobile    a phone: its touch screen, and twice the pixels
 *   calm      with prefers-reduced-motion
 *   scripts   false: the page without JavaScript
 *   broken    the files the browser cannot read, as an old one would see them
 *   quiet     what may be an error in the log without being one of the page (a refused check answers 404 or 503 on purpose)
 */
export async function openTab(cdp, origin, { width = 1440, height = 900, mobile = false, calm = false, scripts = true, broken = null, quiet = /favicon/, out = '.' } = {}) {
  // In a window of its own: Chrome slows the clock of a tab that has another one in front, and checks run several at once.
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank', newWindow: true });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const s = (method, params) => cdp.send(method, params, sessionId);
  const log = { csp: [], errors: [], blocked: [], api: { video: [], post: [], explain: [] } };
  cdp.on((m) => {
    if (m.sessionId !== sessionId) return;
    if (m.method === 'Fetch.requestPaused') {
      const { requestId, request } = m.params;
      if (broken?.test(request.url)) {
        s('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: [{ name: 'content-type', value: 'text/javascript' }], body: Buffer.from('/(?<=/').toString('base64') }).catch(() => {});
      } else if (request.url.startsWith(origin)) {
        const [, name] = /^\/api\/(\w+)$/.exec(new URL(request.url).pathname) ?? [];
        if (name) (log.api[name] ??= []).push({ method: request.method, body: request.postData ?? '', headers: request.headers });
        s('Fetch.continueRequest', { requestId }).catch(() => {});
      } else {
        log.blocked.push(request.url);
        s('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }).catch(() => {});
      }
    } else if (m.method === 'Runtime.exceptionThrown') log.errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    else if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) log.errors.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
    else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') {
      const words = `${m.params.entry.text} ${m.params.entry.url ?? ''}`;
      if (/Content Security Policy/i.test(words)) log.csp.push(m.params.entry.text);
      else if (!quiet.test(words)) log.errors.push(words);
    } else if (m.method === 'Audits.issueAdded' && m.params.issue.code === 'ContentSecurityPolicyIssue') log.csp.push(J(m.params.issue.details.contentSecurityPolicyIssueDetails ?? {}));
  });
  for (const domain of ['Page', 'Runtime', 'Log', 'Audits', 'Network']) await s(`${domain}.enable`);
  await s('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
  await s('Page.addScriptToEvaluateOnNewDocument', { source: `window.__csp = []; document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI));` });
  await s('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile });
  if (mobile) await s('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  if (calm) await s('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  if (!scripts) await s('Emulation.setScriptExecutionDisabled', { value: true });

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
  /** Waits until it is true (10 seconds); a wait that runs out is a failed check. */
  const waitFor = async (expression, what, timeout = 10000) => {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      if (await evaluate(expression).catch(() => false)) return true;
      await sleep(100);
    }
    return check(false, `waiting for ${what}`, 'timed out');
  };
  const pointer = async (type, p, more = {}) => {
    if (mobile) await s('Input.dispatchTouchEvent', { type: { down: 'touchStart', move: 'touchMove', up: 'touchEnd' }[type], touchPoints: type === 'up' ? [] : [p] });
    else await s('Input.dispatchMouseEvent', { type: { down: 'mousePressed', move: 'mouseMoved', up: 'mouseReleased' }[type], ...p, button: 'left', buttons: type === 'up' ? 0 : 1, clickCount: 1, ...more });
  };
  /** A real click, or a tap on a phone, in the middle of the element: scrolled into view, once it has stopped moving, and
   *  only if it is what is under the pointer there. */
  const click = async (selector) => {
    const where = `(() => {
      const e = document.querySelector(${J(selector)});
      if (!e) return null;
      const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, hit = document.elementFromPoint(x, y);
      return { x, y, on: !!hit && (hit === e || e.contains(hit) || hit.contains(e) || [...(e.labels ?? [])].some((l) => l.contains(hit))), hit: hit ? hit.tagName + '.' + (hit.className.baseVal ?? hit.className) : null };
    })()`;
    await evaluate(`document.querySelector(${J(selector)})?.scrollIntoView({ block: 'center', behavior: 'instant' })`);
    let p = null;
    for (let i = 0; i < 40; i++) {
      await sleep(100);
      const q = await evaluate(where);
      if (q && p && q.x === p.x && q.y === p.y && q.on) break;
      p = q;
    }
    if (!p) throw new Error(`nothing to click: ${selector}`);
    if (!p.on) throw new Error(`${selector} is covered by ${p.hit}`);
    await pointer('down', { x: p.x, y: p.y });
    await pointer('up', { x: p.x, y: p.y });
    await sleep(150);
  };
  const key = async (name, code, more = {}) => {
    const k = { key: name, code: name === ' ' ? 'Space' : name, windowsVirtualKeyCode: code, ...more };
    await s('Input.dispatchKeyEvent', { type: 'keyDown', ...k, ...(name === 'Enter' ? { text: '\r' } : name === ' ' ? { text: ' ' } : {}) });
    await s('Input.dispatchKeyEvent', { type: 'keyUp', ...k });
    await sleep(100);
  };
  /** Types into a box, replacing what is there (an empty text clears it). */
  const type = async (selector, words) => {
    await evaluate(`(() => { const i = document.querySelector(${J(selector)}); i.focus(); i.select(); })()`);
    if (words) await s('Input.insertText', { text: words });
    else await key('Backspace', 8);
    await sleep(80);
  };
  /** Pastes into a box, as the clipboard would: a paste event, then the text. */
  const paste = async (selector, words) => {
    await evaluate(`(() => { const i = document.querySelector(${J(selector)}); i.focus(); i.select(); i.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true })); })()`);
    await s('Input.insertText', { text: words });
    await sleep(80);
  };
  /** Holds an element and moves it `dx` pixels aside, as a finger or a mouse would. */
  const drag = async (selector, dx) => {
    const c = await evaluate(`(() => { const r = document.querySelector(${J(selector)}).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height * 0.7 }; })()`);
    await pointer('down', c);
    for (let i = 1; i <= 12; i++) {
      await pointer('move', { x: c.x + (dx * i) / 12, y: c.y + i / 2 });
      await sleep(16);
    }
    await pointer('up', { x: c.x + dx, y: c.y + 6 });
    await sleep(150);
  };
  const pictures = [];
  /** A picture of the element with some room around it, or of the screen (no selector), once its entrance is over. */
  const shot = async (selector, name) => {
    let clip;
    if (selector) {
      await evaluate(`document.querySelector(${J(selector)})?.scrollIntoView({ block: 'center', behavior: 'instant' })`);
      await sleep(1000);
      const r = await evaluate(`(() => { const b = document.querySelector(${J(selector)})?.getBoundingClientRect(); return b && { x: b.left + scrollX, y: b.top + scrollY, w: b.width, h: b.height }; })()`);
      if (!r) return;
      clip = { x: Math.max(0, r.x - 16), y: Math.max(0, r.y - 16), width: r.w + 32, height: r.h + 32, scale: 1 };
    }
    const { data } = await s('Page.captureScreenshot', { format: 'png', ...(clip ? { captureBeyondViewport: true, clip } : {}) });
    pictures.push(join(out, name));
    writeFileSync(join(out, name), Buffer.from(data, 'base64'));
  };
  /** No CSP violation, no script error, no request to anywhere else. */
  const noTrouble = async (where) => {
    const seen = scripts ? await evaluate('window.__csp ?? []').catch(() => []) : [];
    check(log.csp.length + seen.length === 0, `${where}: no CSP violation`, [...log.csp, ...seen].slice(0, 2).join(' | '));
    check(log.errors.length === 0, `${where}: a clean console`, log.errors.slice(0, 2).join(' | '));
    check(log.blocked.length === 0, `${where}: no request leaves 127.0.0.1`, log.blocked.slice(0, 2).join(' | '));
  };
  return { s, evaluate, go, waitFor, click, drag, key, type, paste, shot, pictures, log, noTrouble, close: () => cdp.send('Target.closeTarget', { targetId }) };
}

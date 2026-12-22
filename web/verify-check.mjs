// Checks /check in headless Chrome, served the way Vercel serves the site: every header of vercel.json (its CSP
// included) and its rewrites, plus the two rewrites /check needs (/check and /check/ → /check/index.html, which
// vercel.json does not have yet). The server is web/preview.mjs's logic, copied so it can add them.
//
//   npm run web:build && node web/check-page.mjs && node web/verify-check.mjs [--out <folder>] [--headed]
//   node web/verify-check.mjs --serve [port]        just serve web/dist with the /check rewrites, to look at it
//
// The files are SYNTHETIC (web/src/check/synth.js), built inside the page from bytes: a locked ZIP with a program in
// it, a "program" that is headers plus made-up stealer text, a 120 MB program padded with zeros, a RAR, a 7z, a
// shortcut; nothing real, nothing written to disk but one plain text file. For English and Spanish: no CSP violation,
// no script error, no request outside 127.0.0.1 (each is paused and only the server's are let through), the reports
// say what they should, the fingerprint is right, the lookups open only on click, the page answers while a big file is
// read (the work is in a worker), part 2 gives its steps and prints on one A4 page, and at 390 px nothing is wider
// than the screen. Screenshots and PDFs go to --out (default <temp>/baitline-check). Exit code 1 if any check fails.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { readFile, realpath, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import * as S from './src/check/synth.js';
import { T, size } from './src/check/text.js';
import { plan } from './src/check/steps.js';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const ROOT = resolve(HERE, '..');
const DIST = resolve(HERE, 'dist');

// --- the server: web/preview.mjs, with the rewrites of /check -----------------------------------------------------------
const VERCEL = JSON.parse(readFileSync(join(ROOT, 'vercel.json'), 'utf8'));
const CHECK_REWRITES = [
  { source: '/check', destination: '/check/index.html' },
  { source: '/check/', destination: '/check/index.html' },
];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff': 'font/woff', '.woff2': 'font/woff2' };
function pattern(source) {
  const re = source
    .split(/(\(\.\*\)|:[A-Za-z]\w*)/)
    .map((part) => (part === '(.*)' ? '(.*)' : part.startsWith(':') ? '([^/]+)' : part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
    .join('');
  return new RegExp(`^${re}$`);
}
const HEADERS = (VERCEL.headers ?? []).map((h) => ({ match: pattern(h.source), headers: h.headers }));
const REWRITES = [...(VERCEL.rewrites ?? []), ...CHECK_REWRITES].map((r) => ({ match: pattern(r.source), destination: r.destination }));
function headersFor(path) {
  const out = {};
  for (const rule of HEADERS) if (rule.match.test(path)) for (const { key, value } of rule.headers) out[key.toLowerCase()] = value;
  return out;
}
async function fileFor(path) {
  const parts = path.split('/').filter(Boolean);
  if (parts.some((p) => p === '..' || (p.startsWith('.') && p !== '.well-known') || p.includes(':') || p.includes('\\'))) return null;
  try {
    const real = await realpath(resolve(DIST, ...parts));
    const inside = relative(await realpath(DIST), real);
    if (!inside || inside.startsWith(`..${sep}`) || inside === '..' || isAbsolute(inside)) return null;
    return (await stat(real)).isFile() ? real : null;
  } catch {
    return null;
  }
}
export async function startServer(port = 0) {
  const server = createServer(async (req, res) => {
    const plain = (status, body) => res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8' }).end(body);
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD') return plain(405, 'method not allowed');
      if (!new RegExp(`^(?:localhost|127\\.0\\.0\\.1|\\[::1\\])(?::${server.address()?.port})?$`, 'i').test(req.headers.host ?? '')) return plain(403, 'forbidden host');
      let path;
      try {
        path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      } catch {
        return plain(400, 'bad request');
      }
      if (path.includes('\0')) return plain(400, 'bad request');
      let status = 200;
      let file = await fileFor(path === '/' ? '/index.html' : path);
      if (!file) {
        const rewrite = REWRITES.find((r) => r.match.test(path));
        if (rewrite) file = await fileFor(rewrite.destination);
      }
      if (!file) {
        status = 404;
        file = await fileFor('/404.html');
        if (!file) return plain(404, 'not found');
      }
      const body = await readFile(file);
      res.writeHead(status, { ...headersFor(path), 'content-type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(req.method === 'HEAD' ? undefined : body);
    } catch {
      if (!res.headersSent) plain(500, 'error');
      else res.destroy();
    }
  });
  await new Promise((ok, fail) => server.once('error', fail).listen(port, '127.0.0.1', ok));
  const at = server.address().port;
  return { port: at, url: `http://127.0.0.1:${at}`, close: () => new Promise((ok) => server.close(ok)) };
}

const args = process.argv.slice(2);
if (!existsSync(join(DIST, 'check', 'index.html'))) {
  console.error('Build the site and /check first: npm run web:build && node web/check-page.mjs');
  process.exit(1);
}
if (args[0] === '--serve') {
  const { url } = await startServer(Number(args[1] ?? 4321));
  console.log(`web/dist as Vercel serves it, with /check: ${url}/check`);
  await new Promise(() => {});
}

const OUT = resolve(args.includes('--out') ? args[args.indexOf('--out') + 1] : join(tmpdir(), 'baitline-check'));
const HEADED = args.includes('--headed');
const CHROME =
  process.env.CHROME ??
  ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find((p) => existsSync(p));
if (!CHROME) {
  console.error('Chrome not found; set CHROME to its path.');
  process.exit(1);
}
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let failures = 0;
const results = [];
function check(ok, what, detail = '') {
  results.push({ ok: !!ok, what, detail });
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? ` (${detail})` : ''}`);
}

// --- a minimal DevTools protocol client over --remote-debugging-pipe (as web/check-pages.mjs) ----------------------------
async function launch(lang) {
  const profile = mkdtempSync(join(tmpdir(), 'baitline-check-profile-'));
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

async function openTab(cdp, origin, { width = 1440, height = 900, mobile = false } = {}) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const s = (method, params) => cdp.send(method, params, sessionId);
  const log = { csp: [], errors: [], blocked: [], requests: [], newTabs: 0 };
  cdp.on((m) => {
    if (m.method === 'Target.targetCreated' && m.params.targetInfo.type === 'page' && m.params.targetInfo.openerId === targetId) log.newTabs++;
    if (m.sessionId !== sessionId) return;
    if (m.method === 'Fetch.requestPaused') {
      const { requestId, request } = m.params;
      log.requests.push(request.url);
      if (request.url.startsWith(origin)) s('Fetch.continueRequest', { requestId }).catch(() => {});
      else {
        log.blocked.push(request.url);
        s('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }).catch(() => {});
      }
    } else if (m.method === 'Runtime.exceptionThrown') log.errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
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
      clip = { x: 0, y: 0, width: contentSize.width, height: Math.min(contentSize.height, 9000), scale: 1 };
    }
    const { data } = await s('Page.captureScreenshot', { format: 'png', ...(full ? { clip, captureBeyondViewport: true } : {}) });
    writeFileSync(join(OUT, name), Buffer.from(data, 'base64'));
  };
  return { s, evaluate, go, shot, log, close: () => cdp.send('Target.closeTarget', { targetId }) };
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

async function pointOf(tab, selector) {
  return tab.evaluate(`(() => {
    const e = document.querySelector(${JSON.stringify(selector)});
    if (!e) return null;
    e.scrollIntoView({ block: 'center', behavior: 'instant' }); // the page scrolls smoothly; the click must not wait for it
    const r = e.getBoundingClientRect();
    return { x: r.left + Math.min(r.width / 2, 40), y: r.top + r.height / 2 };
  })()`);
}

/** A real (trusted) click, or a tap on a phone. */
async function click(tab, selector, { touch = false } = {}) {
  const at = await pointOf(tab, selector);
  if (!at) {
    check(false, `click ${selector}`, 'not found');
    return false;
  }
  if (touch) {
    await tab.s('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: at.x, y: at.y }] });
    await tab.s('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    await tab.s('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y });
    await tab.s('Input.dispatchMouseEvent', { type: 'mousePressed', x: at.x, y: at.y, button: 'left', buttons: 1, clickCount: 1 });
    await tab.s('Input.dispatchMouseEvent', { type: 'mouseReleased', x: at.x, y: at.y, button: 'left', buttons: 0, clickCount: 1 });
  }
  await sleep(200);
  return true;
}

/** Waits until the page stands still (it goes to the answer by itself): a tap on a moving page only stops it. */
async function still(tab) {
  for (let last = -1, i = 0; i < 40; i++) {
    const y = await tab.evaluate('scrollY');
    if (y === last) return;
    last = y;
    await sleep(100);
  }
}

async function key(tab, name, shift = false) {
  const codes = { Enter: 13, Escape: 27, Tab: 9, ' ': 32, ArrowDown: 40 };
  const code = name === ' ' ? 'Space' : name;
  await tab.s('Input.dispatchKeyEvent', { type: 'keyDown', key: name, code, windowsVirtualKeyCode: codes[name], modifiers: shift ? 8 : 0, ...(name === 'Enter' ? { text: '\r' } : name === ' ' ? { text: ' ' } : {}) });
  await tab.s('Input.dispatchKeyEvent', { type: 'keyUp', key: name, code, windowsVirtualKeyCode: codes[name], modifiers: shift ? 8 : 0 });
  await sleep(120);
}

async function clean(tab, where) {
  const seen = await tab.evaluate('window.__csp ?? []').catch(() => []);
  check(tab.log.csp.length === 0 && seen.length === 0, `${where}: no CSP violation`, [...tab.log.csp, ...seen].slice(0, 3).join(' | '));
  check(tab.log.errors.length === 0, `${where}: no script error`, tab.log.errors.slice(0, 3).join(' | '));
  check(tab.log.blocked.length === 0, `${where}: no request outside 127.0.0.1`, tab.log.blocked.slice(0, 3).join(' | '));
  check(tab.log.newTabs === 0, `${where}: no tab opened`);
}

// --- the synthetic files, made inside the page ----------------------------------------------------------------------------
const synthBundle = (await build({ entryPoints: [join(HERE, 'src', 'check', 'synth.js')], bundle: true, format: 'iife', globalName: 'BaitlineSynth', write: false, logLevel: 'warning' })).outputFiles[0].text;
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const PADDED = 120 * 1024 * 1024;
const padded = S.paddedProgram(PADDED);
const paddedSha = createHash('sha256').update(padded.head).update(Buffer.alloc(padded.zeros)).digest('hex');

/** Makes a file in the page from synth.js and gives it to the page through its file input (change) or a drop. */
async function give(tab, make, name, how = 'input') {
  await tab.evaluate(`(() => {
    if (!window.BaitlineSynth) { ${synthBundle}; window.BaitlineSynth = BaitlineSynth; }
    const S = window.BaitlineSynth;
    const file = new File([${make}], ${JSON.stringify(name)}, { type: 'application/octet-stream' });
    const dt = new DataTransfer();
    dt.items.add(file);
    if (${JSON.stringify(how)} === 'drop') {
      document.querySelector('#drop').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
    } else {
      const input = document.querySelector('#file');
      input.files = dt.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }
    return true;
  })()`);
}
const verdict = (tab) => tab.evaluate(`document.querySelector('.verdict-text')?.textContent ?? ''`);
const resultShown = `!document.querySelector('#result').hidden && !!document.querySelector('.verdict-text')`;
const signTitles = (tab) => tab.evaluate(`[...document.querySelectorAll('.signs .sign b')].map((b) => b.textContent)`);

/** The names under the pictures of the X-ray, as they are seen. */
const xrayNames = (tab) => tab.evaluate(`[...document.querySelectorAll('.inside .thing bdi')].map((b) => ({ text: b.innerText.replace(/\\n/g, ''), clipped: [b, ...b.children].some((e) => e.scrollWidth > e.clientWidth + 1), size: parseFloat(getComputedStyle(b).fontSize) }))`);

async function checkPart1(tab, lang, origin) {
  const L = (v) => v[lang];
  const H = T.headlines;

  // The classic lure: a locked ZIP with a program inside, through the file input.
  await give(tab, 'S.lockedZipWithExe()', 'FortniteCheat_v2.zip');
  await waitFor(tab, resultShown, `/check (${lang}): the report of the locked ZIP`);
  check((await verdict(tab)) === L(H.lockedProgram)('ZIP'), `/check (${lang}): a locked ZIP with an .exe: "${L(H.lockedProgram)('ZIP').slice(0, 60)}…"`, await verdict(tab));
  check(await tab.evaluate(`document.querySelector('.verdict').classList.contains('verdict-danger')`), `/check (${lang}): ...as a danger`);
  check(await tab.evaluate(`!document.querySelector('.nosafe')`), `/check (${lang}): ...with no line about files without signs beside its signs`);
  const signs = await signTitles(tab);
  check(signs.includes(L(T.signs.locked.title)) && signs.some((t) => t.startsWith(L(T.signs['program-inside'].title)('').trim())), `/check (${lang}): signs "locked" and "a program inside"`, signs.join(' | '));
  const row = await tab.evaluate(`[...document.querySelectorAll('#result tbody tr')].map((tr) => [...tr.cells].map((c) => c.textContent))`);
  check(row.some((r) => r[0] === 'FortniteCheat/Loader.exe' && r[2] === L(T.report.locked)), `/check (${lang}): the list shows Loader.exe as locked`, JSON.stringify(row));
  const zipSha = sha(S.lockedZipWithExe());
  check((await tab.evaluate(`document.querySelector('#hash')?.textContent`)) === zipSha, `/check (${lang}): the SHA-256 matches node:crypto's`);
  const links = await tab.evaluate(`[...document.querySelectorAll('.lookups a')].map((a) => ({ href: a.href, target: a.target, rel: a.rel, ref: a.referrerPolicy }))`);
  check(
    links.length === 2 && links[0].href === `https://www.virustotal.com/gui/file/${zipSha}` && links[1].href === `https://bazaar.abuse.ch/sample/${zipSha}/`,
    `/check (${lang}): VirusTotal and MalwareBazaar links for that hash`,
  );
  check(links.every((l) => l.target === '_blank' && /noopener/.test(l.rel) && /noreferrer/.test(l.rel) && l.ref === 'no-referrer'), `/check (${lang}): ...in a new tab, no opener, no referrer`);
  check(!tab.log.requests.some((u) => /virustotal|abuse\.ch/.test(u)), `/check (${lang}): ...and nothing went to them unasked`);
  check(await tab.evaluate(`document.activeElement?.id === 'result-h'`), `/check (${lang}): the focus moves to the result`);
  // The page fills the live region a moment after the report (so screen readers announce it): wait for it, up to 3 s.
  let announced = false;
  for (const end = Date.now() + 3000; !announced && Date.now() < end; await sleep(100)) {
    announced = await tab.evaluate(`document.querySelector('#status')?.textContent.length > 0`).catch(() => false);
  }
  check(announced, `/check (${lang}): a screen reader hears it is done (live region)`);
  await tab.shot(`check-${lang}-locked-zip.png`);
  await tab.evaluate(`document.querySelector('#bench').scrollIntoView({ block: 'start', behavior: 'instant' })`);
  await tab.shot(`check-${lang}-locked-zip-full.png`, true);

  // A "program" with made-up stealer text, named cheat.pdf.exe, dropped on the page.
  await give(tab, 'S.stealerLike()', 'cheat.pdf.exe', 'drop');
  await waitFor(tab, resultShown, `/check (${lang}): the report of cheat.pdf.exe`);
  check((await verdict(tab)) === L(H.disguisedProgram)('pdf'), `/check (${lang}): cheat.pdf.exe is a program pretending to be a .pdf`, await verdict(tab));
  const words = await tab.evaluate(`[...document.querySelectorAll('.indicators li code')].map((c) => c.textContent)`);
  check(['Login Data', 'Local State', 'ROBLOSECURITY', 'discord[.]com'].every((w) => words.includes(w)), `/check (${lang}): the indicators are listed with their words (an address as its defanged host only)`, words.join(', '));
  check(!words.some((w) => /\/|https?:/.test(w)), `/check (${lang}): ...no full address is shown`, words.join(', '));
  const lines = await tab.evaluate(`[...document.querySelectorAll('.indicators li > b')].map((b) => b.textContent)`);
  check(JSON.stringify(lines) === JSON.stringify(['browser', 'discord', 'telegram', 'games', 'send-out'].map((g) => L(T.indicatorGroups[g]))), `/check (${lang}): the indicators are grouped, one plain line each ("${L(T.indicatorGroups.browser).slice(0, 48)}…")`, lines.join(' | '));
  check((await tab.evaluate(`document.querySelectorAll('.indicators li').length`)) === (await tab.evaluate(`document.querySelectorAll('.indicators li > span:last-child').length`)), `/check (${lang}): each indicator has its one-line explanation`);
  check((await tab.evaluate(`document.querySelector('#program-h') !== null && document.querySelector('#result').textContent.includes('.NET')`)), `/check (${lang}): the program's build (.NET, 32-bit) is shown`);
  await tab.shot(`check-${lang}-stealer.png`);

  // What built the program: a Python program packed with PyInstaller (its cookie at the end of the file).
  await give(tab, 'S.pyInstallerLike({ py: 311 })', 'FreeAimbot.exe');
  await waitFor(tab, `${resultShown} && document.querySelector('.result-file').textContent.includes('FreeAimbot')`, `/check (${lang}): the report of the PyInstaller program`);
  const madeWith = await tab.evaluate(`[...document.querySelectorAll('#program-h ~ dl dt')].find((d) => d.textContent === ${JSON.stringify(L(T.report.madeWith))})?.nextElementSibling?.textContent ?? ''`);
  check(madeWith === T.builds.pyinstaller.label[lang]('3.11'), `/check (${lang}): "Made with" says Python 3.11 with PyInstaller`, madeWith);
  const buildSigns = await signTitles(tab);
  check(buildSigns.includes(L(T.builds.pyinstaller.title)), `/check (${lang}): ...and a warning sign says so`, buildSigns.join(' | '));
  check((await tab.evaluate(`document.querySelector('#result .builds')?.textContent`)) === L(T.builds.pyinstaller.line), `/check (${lang}): ...with the one line on what it means for a free cheat`);
  check(!/malware|virus/i.test(await tab.evaluate(`document.querySelector('#result .builds').textContent`)), `/check (${lang}): ...never calling it malware`);
  await tab.evaluate(`document.querySelector('#bench').scrollIntoView({ block: 'start', behavior: 'instant' })`);
  await tab.shot(`check-${lang}-pyinstaller.png`, true);

  // Archives inside archives: an open ZIP with a locked ZIP in it, listed without unpacking.
  await give(tab, `S.zip([{ name: 'FreeAimbot/Part2.zip', data: S.zip([{ name: 'Loader.exe', data: S.noise(300, 3), encrypted: true }, { name: 'readme.txt', data: S.noise(40, 4), encrypted: true }]) }, { name: 'FreeAimbot/readme.txt' }])`, 'FreeAimbot.zip');
  await waitFor(tab, `${resultShown} && document.querySelector('#nested-h')`, `/check (${lang}): the report of the ZIP inside a ZIP`);
  check((await verdict(tab)) === L(H.archiveNestedLocked)('ZIP'), `/check (${lang}): an open ZIP holding a locked ZIP`, await verdict(tab));
  const nestedSigns = await signTitles(tab);
  check(nestedSigns.some((t) => t.startsWith(L(T.moreSigns['nested-locked'].title)('').trim())), `/check (${lang}): the sign "a locked archive inside an open one"`, nestedSigns.join(' | '));
  const nestedRows = await tab.evaluate(`[...document.querySelectorAll('#nested-h ~ .table-wrap tbody tr')].map((tr) => [...tr.cells].map((c) => c.textContent))`);
  check(nestedRows.some((r) => r[0] === 'Loader.exe' && r[2] === L(T.report.locked)), `/check (${lang}): the inner list shows Loader.exe as locked`, JSON.stringify(nestedRows));
  check((await tab.evaluate(`document.querySelector('.nested-name')?.textContent`)) === 'Part2.zip', `/check (${lang}): ...under the inner archive's name`);
  await tab.evaluate(`document.querySelector('#bench').scrollIntoView({ block: 'start', behavior: 'instant' })`);
  await tab.shot(`check-${lang}-nested.png`, true);

  // More things than fit in the X-ray: what is not drawn is counted, in sight.
  await give(tab, `S.zip([...Array(12)].map((_, i) => ({ name: 'pack/skin_' + i + '.png', data: S.noise(60, i + 1) })))`, 'skins.zip');
  await waitFor(tab, `${resultShown} && document.querySelector('.result-file').textContent.includes('skins')`, `/check (${lang}): the report of a ZIP with 12 pictures`);
  const crowd = await tab.evaluate(`(() => { const r = document.querySelector('.inside .thing.rest'), b = r?.getBoundingClientRect(); return { drawn: document.querySelectorAll('.inside .thing:not(.rest)').length, rest: r?.textContent ?? '', seen: !!b && b.width > 10 && b.height > 10 && getComputedStyle(r).visibility === 'visible' }; })()`);
  check(crowd.seen && crowd.drawn + Number(crowd.rest.slice(1)) === 12, `/check (${lang}): the X-ray counts the things it does not draw`, JSON.stringify(crowd));

  // A right-to-left override in the name.
  await give(tab, 'S.pe()', 'Fortnite_Hack\u202Egpj.exe');
  await waitFor(tab, resultShown, `/check (${lang}): the report of the reversed name`);
  check((await signTitles(tab)).includes(L(T.signs.rtlo.title)), `/check (${lang}): the right-to-left override is a sign`);
  check((await tab.evaluate(`document.querySelector('.signs').textContent`)).includes('Fortnite_Hackexe.jpg'), `/check (${lang}): ...showing how the name looks (Fortnite_Hackexe.jpg)`);
  check(!(await tab.evaluate(`document.querySelector('#result').textContent`)).includes('\u202E'), `/check (${lang}): no override character reaches the page`);

  // RAR 5 with a locked program, 7z with encrypted names, a shortcut that starts PowerShell.
  await give(tab, `S.rar5({ entries: [{ name: 'Loader.exe', encrypted: true, packed: 64 }, { name: 'password.txt' }] })`, 'cheat.rar');
  await waitFor(tab, resultShown, `/check (${lang}): the RAR`);
  check((await verdict(tab)) === L(H.lockedProgram)('RAR'), `/check (${lang}): a RAR 5 with a locked .exe`, await verdict(tab));
  await give(tab, `S.sevenZip({ header: 'encoded-aes' })`, 'cheat.7z');
  await waitFor(tab, resultShown, `/check (${lang}): the 7z`);
  check((await verdict(tab)) === L(H.lockedHidden)('7z'), `/check (${lang}): a 7z with encrypted names`, await verdict(tab));
  await give(tab, `S.lnk({ target: 'C:\\\\Windows\\\\System32\\\\WindowsPowerShell\\\\v1.0\\\\powershell.exe', args: '-w hidden -c "Write-Output synthetic-test"', show: 7 })`, 'Setup.pdf.lnk');
  await waitFor(tab, resultShown, `/check (${lang}): the shortcut`);
  check((await verdict(tab)) === L(H.shortcutRuns)('powershell'), `/check (${lang}): a shortcut that starts PowerShell`, await verdict(tab));

  // A plain text file chosen through the real file chooser (DevTools sets the input's file, as a person would).
  const txt = join(OUT, 'notes.txt');
  writeFileSync(txt, 'Synthetic test file for /check: plain text, nothing else.\n');
  const { root } = await tab.s('DOM.getDocument', {});
  const { nodeId } = await tab.s('DOM.querySelector', { nodeId: root.nodeId, selector: '#file' });
  await tab.s('DOM.setFileInputFiles', { nodeId, files: [txt] });
  await waitFor(tab, `${resultShown} && document.querySelector('.result-file').textContent.includes('notes.txt')`, `/check (${lang}): the text file from the file chooser`);
  check((await verdict(tab)) === L(H.text), `/check (${lang}): a text file chosen with the file chooser`, await verdict(tab));
  check(await tab.evaluate(`!document.querySelector('.verdict-link')`), `/check (${lang}): ...with no "go to part 2" link`);
  check((await tab.evaluate(`document.querySelector('.nosafe')?.textContent`)) === L(T.report.noSafe), `/check (${lang}): ...and "${L(T.report.noSafe)}"`);

  // 120 MB of a program padded with zeros: the worker reads it while the page keeps answering.
  await tab.evaluate(`(() => {
    window.__gaps = [];
    let last = performance.now();
    window.__tick = setInterval(() => { const now = performance.now(); window.__gaps.push(now - last); last = now; }, 20);
    window.__t0 = performance.now();
    return true;
  })()`);
  await give(tab, `S.paddedProgram(${PADDED}).head, new Uint8Array(${padded.zeros})`, 'FortniteLoader.exe');
  await waitFor(tab, `!document.querySelector('#busy').hidden || (${resultShown})`, `/check (${lang}): the progress bar`, 5000);
  const midway = await tab.evaluate(`({ busy: !document.querySelector('#busy').hidden, value: document.querySelector('#bar').value })`);
  await waitFor(tab, `${resultShown} && document.querySelector('.result-file').textContent.includes('FortniteLoader')`, `/check (${lang}): the report of the 120 MB program`, 90000);
  const timing = await tab.evaluate(`(() => { clearInterval(window.__tick); return { ms: performance.now() - window.__t0, maxGap: Math.max(...window.__gaps) }; })()`);
  check(midway.busy, `/check (${lang}): a progress bar while reading`, `at ${midway.value}%`);
  check((await verdict(tab)) === L(H.programInflated)(size(PADDED, lang)), `/check (${lang}): the 120 MB program is called inflated`, await verdict(tab));
  check((await tab.evaluate(`document.querySelector('#hash')?.textContent`)) === paddedSha, `/check (${lang}): its SHA-256 matches node:crypto's`);
  check(timing.maxGap < 300, `/check (${lang}): the page kept answering while 120 MB were read`, `longest pause ${Math.round(timing.maxGap)} ms, whole check ${(timing.ms / 1000).toFixed(1)} s`);
  results.push({ ok: true, what: `timing ${lang}`, detail: `${(timing.ms / 1000).toFixed(2)} s for 120 MB` });
  await tab.shot(`check-${lang}-inflated.png`);

  // The EN | ES switch redraws the report in the other language.
  const other = lang === 'en' ? 'es' : 'en';
  await click(tab, `[data-set-lang="${other}"]`);
  check((await verdict(tab)) === T.headlines.programInflated[other](size(PADDED, other)), `/check (${lang}): the switch redraws the report in ${other}`);
  await click(tab, `[data-set-lang="${lang}"]`);
}

async function answer(tab, a, { touch = false, oneByOne = false } = {}) {
  await tab.evaluate(`document.querySelector('#quiz').reset(); true`);
  await sleep(50);
  const steps = [['ran', [a.ran]], ['where', [a.where]], ['accounts', a.accounts], ['when', [a.when]]];
  for (const [i, [name, values]] of steps.entries()) {
    for (const value of values) await click(tab, `#quiz input[name="${name}"][value="${value}"]`, { touch });
    // On a phone the questions come one at a time, with "Next" between them.
    if (oneByOne && i < steps.length - 1) await click(tab, '#quiz-next', { touch });
  }
  await click(tab, '#quiz button[type="submit"]', { touch });
}
/** The questions that can be seen, by their place. */
const seenQuestions = (tab) => tab.evaluate(`[...document.querySelectorAll('#quiz fieldset')].flatMap((f, i) => (f.getClientRects().length ? [i + 1] : []))`);

async function checkPart2(tab, lang) {
  const L = (v) => v[lang];
  check(JSON.stringify(await seenQuestions(tab)) === '[1,2,3,4]', `/check (${lang}): the four questions are all there on a computer`);
  // Nothing answered: the first question says so and gets the focus.
  await tab.evaluate(`document.querySelector('#quiz').reset(); document.querySelector('#part2').scrollIntoView({ behavior: 'instant' }); true`);
  await click(tab, '#quiz button[type="submit"]');
  check((await tab.evaluate(`document.querySelector('#quiz-error').textContent`)) === L(T.part2.missing)(1), `/check (${lang}): an unanswered question 1 is pointed out`);
  check(await tab.evaluate(`document.activeElement?.name === 'ran'`), `/check (${lang}): ...and gets the focus`);

  const a = { ran: 'yes', where: 'family', accounts: ['discord', 'roblox', 'google', 'cards'], when: 'today' };
  await answer(tab, a);
  await waitFor(tab, `!document.querySelector('#plan').hidden`, `/check (${lang}): the steps`);
  const ids = await tab.evaluate(`[...document.querySelectorAll('.plan-steps > li')].map((li) => li.dataset.step)`);
  const want = plan(a).steps.map((st) => st.id);
  check(JSON.stringify(ids) === JSON.stringify(want), `/check (${lang}): the steps in order`, ids.join(' → '));
  check(ids[0] === 'tell' && ids.indexOf('email') < ids.indexOf('accounts') && ids.indexOf('accounts') < ids.indexOf('clean'), `/check (${lang}): tell an adult first, email before the other accounts, cleaning after`);
  const text = await tab.evaluate(`document.querySelector('#plan').textContent`);
  check(text.includes('017') && text.includes('Discord') && text.includes('Roblox') && text.includes('passwords.google.com'), `/check (${lang}): personalised (Discord, Roblox, Google) with INCIBE's 017`);
  check(await tab.evaluate(`document.activeElement?.id === 'plan-h'`), `/check (${lang}): the focus moves to the steps`);
  check(!tab.log.requests.some((u) => !/\/(check|shell|static|favicon)/.test(new URL(u).pathname)), `/check (${lang}): nothing was sent`, tab.log.requests.filter((u) => !/\/(check|shell|static|favicon)/.test(new URL(u).pathname)).slice(0, 2).join(' | '));
  await tab.evaluate(`document.querySelector('#plan').scrollIntoView({ block: 'start', behavior: 'instant' })`);
  await tab.shot(`check-${lang}-steps.png`);

  // Printed: the steps alone, on one A4 page, even with every answer that makes the list longest.
  const pages = async (name, scale = 1) => {
    const { data } = await tab.s('Page.printToPDF', { preferCSSPageSize: true, printBackground: true, scale });
    const pdf = Buffer.from(data, 'base64');
    writeFileSync(join(OUT, name), pdf);
    const raw = pdf.toString('latin1');
    const box = /\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/.exec(raw);
    // How strong the ink is: printed while the steps fade in, the whole sheet would come out grey.
    const ink = Math.min(...[...raw.matchAll(/\/ca\s+([\d.]+)/g)].map((m) => Number(m[1])));
    return { pages: (raw.match(/\/Type\s*\/Page(?![s\w])/g) ?? []).length, a4: !!box && Math.abs(Number(box[1]) - 595.3) < 2 && Math.abs(Number(box[2]) - 841.9) < 2, ink };
  };
  let printed = await pages(`check-${lang}-steps.pdf`);
  check(printed.pages === 1 && printed.a4, `/check (${lang}): the steps print on one A4 page`, `${printed.pages} page(s)`);
  check(printed.ink === 1, `/check (${lang}): ...in full black, however soon Print is pressed`, `opacity ${printed.ink}`);
  await answer(tab, { ran: 'unsure', where: 'family', accounts: ['discord', 'roblox', 'epic', 'steam', 'google', 'email', 'cards'], when: 'week' });
  await waitFor(tab, `document.querySelectorAll('.plan-steps > li').length >= 10`, `/check (${lang}): the longest list`);
  printed = await pages(`check-${lang}-steps-longest.pdf`);
  check(printed.pages === 1 && printed.a4, `/check (${lang}): the longest list prints on one A4 page too`, `${printed.pages} page(s)`);
  printed = await pages(`check-${lang}-steps-longest-105.pdf`, 1.05);
  check(printed.pages === 1, `/check (${lang}): ...with room to spare (still one page at 105%)`, `${printed.pages} page(s)`);
  await answer(tab, { ran: 'no', where: 'school', accounts: [], when: 'hour' });
  await waitFor(tab, `document.querySelector('.plan-steps > li')?.dataset.step === 'delete'`, `/check (${lang}): the steps when it never ran`);
  check(true, `/check (${lang}): "only downloaded" gives the short list (delete it first)`);
}

async function checkKeyboard(tab, lang) {
  // From the language switch, Tab reaches the jump links, then the file input (shown by its label's outline).
  await tab.evaluate(`document.querySelector('[data-set-lang="en"]').focus(); true`);
  let reached = false;
  for (let i = 0; i < 8 && !reached; i++) {
    await key(tab, 'Tab');
    reached = await tab.evaluate(`document.activeElement?.id === 'file'`);
  }
  check(reached, `/check (${lang}): Tab reaches the file input`);
  const outline = await tab.evaluate(`getComputedStyle(document.querySelector('label[for="file"]')).outlineStyle`);
  check(outline !== 'none', `/check (${lang}): ...and its button shows the focus`, outline);
  const names = await tab.evaluate(`[...document.querySelectorAll('input')].map((i) => (i.labels?.[0]?.innerText ?? '').trim()).filter((t) => !t).length`);
  check(names === 0, `/check (${lang}): every input has a visible label`);
  check(await tab.evaluate(`!!document.querySelector('#bar').getAttribute('aria-labelledby') && !!document.querySelector('#status[role="status"]')`), `/check (${lang}): the progress bar has a name and results are announced`);
  // What a screen reader is given: names and roles from the accessibility tree.
  await tab.s('Accessibility.enable');
  const { root } = await tab.s('DOM.getDocument', { depth: 0 });
  const ax = async (name, role) => (await tab.s('Accessibility.queryAXTree', { nodeId: root.nodeId, accessibleName: name, ...(role ? { role } : {}) })).nodes.filter((n) => !n.ignored).length;
  check((await ax(T.part1.choose[lang])) >= 1, `/check (${lang}): the file input is named "${T.part1.choose[lang]}"`);
  // The progress bar is only shown while a file is read: show its box a moment to read its name.
  await tab.evaluate(`document.querySelector('#busy').hidden = false; true`);
  check((await ax(T.part1.progress[lang], 'progressbar')) === 1, `/check (${lang}): the progress bar is named`);
  await tab.evaluate(`document.querySelector('#busy').hidden = true; true`);
  check((await ax(T.part2.q.ran.options.yes[lang], 'radio')) === 1, `/check (${lang}): the options are radio buttons with their words`);
  check((await ax(T.part2.q.accounts.options.discord[lang], 'checkbox')) === 1, `/check (${lang}): the accounts are checkboxes`);
  check((await ax(T.part2.q.ran.legend[lang], 'group')) === 1, `/check (${lang}): each question is a named group`);
  check((await ax(T.report.lookupVt[lang], 'link')) === 1 && (await ax(T.report.lookupMb[lang], 'link')) === 1, `/check (${lang}): the lookups are links named after their site`);
  check((await ax(T.page.lang[lang], 'group')) === 1, `/check (${lang}): the language switch is a named group`);
  // Arrow keys move within a question's options, Space ticks a box.
  await tab.evaluate(`document.querySelector('#quiz').reset(); document.querySelector('#quiz input[name="ran"]').focus(); true`);
  await key(tab, ' ');
  await key(tab, 'ArrowDown');
  check((await tab.evaluate(`document.querySelector('#quiz input[name="ran"]:checked')?.value`)) === 'zip', `/check (${lang}): arrow keys move between a question's options`);
}

async function checkPhone(cdp, origin, lang) {
  const phone = await openTab(cdp, origin, { width: 390, height: 844, mobile: true });
  await phone.go(`${origin}/check?lang=${lang}`);
  check((await phone.evaluate('document.scrollingElement.scrollWidth')) <= 390, `/check on a phone (${lang}): nothing wider than the screen`);
  await phone.shot(`check-${lang}-phone-top.png`);
  const button = await phone.evaluate(`Math.round(document.querySelector('label[for="file"]').getBoundingClientRect().bottom)`);
  check(button > 0 && button <= 844, `/check on a phone (${lang}): the button to choose the file is on the first screen`, `its end at ${button} px of 844`);
  await give(phone, 'S.lockedZipWithExe()', 'FortniteCheat_v2_UNDETECTED_2026_free_download.zip');
  await waitFor(phone, resultShown, `/check on a phone (${lang}): the report`);
  check((await verdict(phone)) === T.headlines.lockedProgram[lang]('ZIP'), `/check on a phone (${lang}): the locked ZIP's report`);
  check((await phone.evaluate('document.scrollingElement.scrollWidth')) <= 390, `/check on a phone (${lang}): the report fits the screen`, `${await phone.evaluate('document.scrollingElement.scrollWidth')} px`);
  await phone.evaluate(`document.querySelector('#bench').scrollIntoView({ block: 'start', behavior: 'instant' })`);
  await phone.shot(`check-${lang}-phone-report.png`);
  await phone.shot(`check-${lang}-phone-report-full.png`, true);
  const table = await phone.evaluate(`(() => { const w = document.querySelector('#result .table-wrap'); return w ? { scroll: w.scrollWidth, client: w.clientWidth } : null; })()`);
  check(table && table.scroll <= table.client, `/check on a phone (${lang}): the list of files fits without scrolling sideways`, table ? `${table.scroll} / ${table.client} px` : 'no table');
  await phone.evaluate(`document.querySelector('#archive-h').scrollIntoView({ block: 'start', behavior: 'instant' })`);
  await phone.shot(`check-${lang}-phone-table.png`);
  // The new parts of the report fit the phone too: what built the program, and an archive inside an archive.
  await give(phone, 'S.pyInstallerLike({ py: 311 })', 'FreeAimbot_UNDETECTED_2026_free_download_no_virus_no_password.exe');
  await waitFor(phone, `${resultShown} && document.querySelector('#result .builds')`, `/check on a phone (${lang}): the PyInstaller report`);
  check((await phone.evaluate('document.scrollingElement.scrollWidth')) <= 390, `/check on a phone (${lang}): the build line fits the screen`);
  await phone.evaluate(`document.querySelector('#program-h').scrollIntoView({ block: 'start', behavior: 'instant' })`);
  await phone.shot(`check-${lang}-phone-build.png`);
  await give(phone, `S.zip([{ name: 'FreeAimbot/Part2_with_a_very_long_name_to_make_it_wide.zip', data: S.zip([{ name: 'Loader_of_the_free_cheat_2026.exe', data: S.noise(300, 3), encrypted: true }]) }])`, 'FreeAimbot.zip');
  await waitFor(phone, `${resultShown} && document.querySelector('#nested-h')`, `/check on a phone (${lang}): the nested report`);
  check((await phone.evaluate('document.scrollingElement.scrollWidth')) <= 390, `/check on a phone (${lang}): the nested list fits the screen`, `${await phone.evaluate('document.scrollingElement.scrollWidth')} px`);
  const nestedTable = await phone.evaluate(`(() => { const w = document.querySelector('#nested-h ~ .table-wrap'); return w ? { scroll: w.scrollWidth, client: w.clientWidth } : null; })()`);
  check(nestedTable && nestedTable.scroll <= nestedTable.client, `/check on a phone (${lang}): ...without scrolling sideways`, nestedTable ? `${nestedTable.scroll} / ${nestedTable.client} px` : 'no table');
  // The X-ray: a name too long for its picture is cut in the middle, so its ending, the part that matters, is always read.
  const drawn = await xrayNames(phone);
  check(drawn.length === 1 && /^Part.+….+\.zip$/.test(drawn[0].text) && !drawn[0].clipped && drawn[0].size >= 13, `/check on a phone (${lang}): the X-ray shows a long name with its ending`, JSON.stringify(drawn));
  await phone.evaluate(`document.querySelector('#nested-h').scrollIntoView({ block: 'start', behavior: 'instant' })`);
  await phone.shot(`check-${lang}-phone-nested.png`);
  await give(phone, 'S.lockedZipWithExe()', 'FortniteCheat_v2_UNDETECTED_2026_free_download.zip');
  await waitFor(phone, `${resultShown} && document.querySelector('#archive-h') && !document.querySelector('#nested-h')`, `/check on a phone (${lang}): back to the first report`);
  await still(phone);
  // Part 2, one question at a time: "Next" waits for an answer, "Back" goes back and keeps it, the third may be empty.
  const at = () => seenQuestions(phone).then((q) => q.join());
  check((await at()) === '1', `/check on a phone (${lang}): one question at a time, the first`);
  await click(phone, '#quiz-next', { touch: true });
  check((await at()) === '1' && (await phone.evaluate(`document.querySelector('#quiz-error').textContent`)) === T.part2.missing[lang](1), `/check on a phone (${lang}): "${T.part2.next[lang]}" without an answer asks for it`);
  await click(phone, '#quiz input[value="yes"]', { touch: true });
  await click(phone, '#quiz-next', { touch: true });
  check((await at()) === '2' && (await phone.evaluate(`document.activeElement === document.querySelectorAll('#quiz fieldset')[1]`)), `/check on a phone (${lang}): then the second, and the focus moves to it`);
  await phone.shot(`check-${lang}-phone-question.png`);
  await click(phone, '#quiz-back', { touch: true });
  check((await at()) === '1' && (await phone.evaluate(`document.querySelector('#quiz input[value="yes"]').checked`)), `/check on a phone (${lang}): "${T.part2.back[lang]}" goes back and keeps the answer`);
  await answer(phone, { ran: 'yes', where: 'own', accounts: ['discord', 'steam'], when: 'hour' }, { touch: true, oneByOne: true });
  await waitFor(phone, `!document.querySelector('#plan').hidden`, `/check on a phone (${lang}): the steps after tapping`);
  check((await phone.evaluate('document.scrollingElement.scrollWidth')) <= 390, `/check on a phone (${lang}): the steps fit the screen`);
  const target = await phone.evaluate(`Math.min(...[...document.querySelectorAll('.opt, .btn, .link, .quiet, .lang button, .jump a, summary')].filter((e) => e.offsetParent).map((e) => e.getBoundingClientRect().height))`);
  check(target >= 44, `/check on a phone (${lang}): touch targets are at least 44 px high`, `${Math.round(target)} px`);
  await phone.evaluate(`document.querySelector('#plan').scrollIntoView({ block: 'start', behavior: 'instant' })`);
  await phone.shot(`check-${lang}-phone-steps.png`);
  await clean(phone, `/check on a phone (${lang})`);
  await phone.close();
}

const server = await startServer(0);
try {
  // The headers and types as Vercel would send them.
  const res = await fetch(`${server.url}/check`);
  const csp = res.headers.get('content-security-policy') ?? '';
  check(res.status === 200 && /script-src 'self'/.test(csp) && !/worker-src/.test(csp), '/check is served with the site\'s CSP (no worker-src: workers fall back to script-src \'self\')');
  const worker = await fetch(`${server.url}/check/worker.js`);
  check(worker.status === 200 && /text\/javascript/.test(worker.headers.get('content-type') ?? ''), '/check/worker.js is served as JavaScript');
  check((await fetch(`${server.url}/check/`)).status === 200, '/check/ is served too');

  for (const lang of ['en', 'es']) {
    const cdp = await launch(lang);
    try {
      const tab = await openTab(cdp, server.url);
      await tab.go(`${server.url}/check`);
      check((await tab.evaluate('document.documentElement.lang')) === lang, `/check (${lang}): opens in the browser's language`);
      check((await tab.evaluate(`document.querySelector('h1').innerText.trim().toLowerCase()`)) === T.page.h1[lang].toLowerCase(), `/check (${lang}): the title in large type`);
      check((await tab.evaluate('document.title')) === T.page.docTitle[lang], `/check (${lang}): the document title`);
      await tab.shot(`check-${lang}-top.png`);
      await checkPart1(tab, lang, server.url);
      await checkPart2(tab, lang);
      await checkKeyboard(tab, lang);
      await clean(tab, `/check (${lang})`);
      await tab.close();
      await checkPhone(cdp, server.url, lang);
    } finally {
      await cdp.close();
    }
  }
} finally {
  await server.close();
}
writeFileSync(join(OUT, 'results.json'), JSON.stringify({ at: new Date().toISOString(), failures, results }, null, 1));
console.log(`\n${results.filter((r) => !r.what.startsWith('timing')).length - failures} of ${results.filter((r) => !r.what.startsWith('timing')).length} checks passed; screenshots and PDFs in ${OUT}`);
process.exit(failures ? 1 : 0);

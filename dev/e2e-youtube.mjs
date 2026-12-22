// Real-YouTube check of the built extension: read-only, safe, and never run in CI (it needs a network connection and
// the git-ignored census data, and it visits real lure pages).
// It loads the built extension into a fresh, temporary Chrome profile, then visits one famous clean video and two live
// lure videos of the census (picked at run time from data/runs-private/, never written anywhere and never printed in
// full: only the first 6 characters of their public census key), and checks on the real page what dev/e2e-extension.mjs
// checks on its fixture: the warning and its quotes, the held click on a description link with "Take me back", Esc and
// a middle click, "Open anyway" letting the page try to leave, the clean video left alone, the pinned-comment note when
// there is one, a single-page navigation, and no error from the extension. It also opens the results of one census
// search (census/queries.json, by its address) and the "up next" list of each lure, and checks that exactly the videos
// on the census list carry Baitline's tag: no result is ever clicked, and no id is printed.
//
// Nothing from a description is ever opened, resolved or downloaded. Four locks, each enough on its own:
//   1. Every request of every tab, frame and worker is paused before it is sent (DevTools Fetch on the browser target).
//      Only YouTube's own hosts get through (www.youtube.com, *.youtube.com, *.ytimg.com, *.googlevideo.com, *.ggpht.com,
//      *.gstatic.com), and never YouTube's /redirect, the door out of a description. Everything else fails as "blocked by
//      client" before it leaves Chrome; every attempt to leave is recorded (which tab, which host), never followed.
//   2. Chrome resolves no other host name: --host-resolver-rules maps every other name to "not found".
//   3. Any other connection goes to a local proxy that refuses it and counts it; the count must stay at 0.
//   4. Downloads are denied, and preloading (prefetch, preconnect, prerender) is off in the profile.
// The only clicks: "Reject all" on YouTube's consent dialog, a description's "…more", a description or pinned-comment
// link (to see it held, and once through "Open anyway" to see the attempt cancelled), Baitline's own buttons, a related
// video's thumbnail and the YouTube logo (home). Before each one it checks that the element under the pointer is the one
// meant and that it is not part of the subscribe, like, comment, sign-in or menu controls.
//
// The language is the one chosen in Baitline's popup, never the browser's, so Chrome runs in the other language. In the
// English run Chrome is in Spanish: the extension must be English by default, then "Español" is chosen in the popup on a
// lure's page and the warning, the pinned-comment note, an open held-link box and the toolbar tooltips must turn Spanish
// with no reload; then English again, with the keyboard. In the Spanish run "Español" is chosen before YouTube opens, and
// nothing on its pages may be drawn in English first. The popup is Baitline's own page: its only clicks are "English"
// and "Español".
//
//   npm run build:extension && node dev/e2e-youtube.mjs        English (in a Spanish Chrome), then Spanish chosen live
//   node dev/e2e-youtube.mjs --lang=es --headed                 Spanish chosen first (in an English Chrome), visible window
//   node dev/e2e-youtube.mjs --theme=dark                       on YouTube's dark theme, chosen by its cookie; light otherwise
//   node dev/e2e-youtube.mjs --ext=<folder>                     an unzipped store package instead of extension/
//   node dev/e2e-youtube.mjs --also-ext=<folder>                also load another extension (the blur for filming)
//   node dev/e2e-youtube.mjs --allow-accounts                   only if YouTube ever insists on accounts.google.com for consent
//   BAITLINE_DEBUG=1 node dev/e2e-youtube.mjs                    also says where the description links are when none can be
//                                                                clicked (hosts defanged; YouTube sometimes draws it again)
// Screenshots go to <temp>/baitline-e2e-youtube/, never into the repository. Set CHROME to the browser's path if needed.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileBundle, formatMessage } from '../extension/src/messages.ts';
import { contrastOf, lowest } from './contrast.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const EXT = join(ROOT, 'extension');
/** The words of each language, from this repository (an unzipped store package has the Spanish ones in its scripts). */
const FILES = { en: JSON.parse(readFileSync(join(EXT, '_locales', 'en', 'messages.json'), 'utf8')), es: JSON.parse(readFileSync(join(EXT, 'i18n', 'es.json'), 'utf8')) };
const BUNDLES = { en: compileBundle(FILES.en), es: compileBundle(FILES.es) };
const translateTo = (lang, key, ...subs) => formatMessage(BUNDLES[lang], key, subs);
const other = (lang) => (lang === 'en' ? 'es' : 'en');
const PRIVATE = join(ROOT, 'data', 'runs-private');
const OUT = join(tmpdir(), 'baitline-e2e-youtube');
const args = process.argv.slice(2);
const option = (name) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const LANGS = (option('lang') ?? 'en').split(',');
const HEADED = args.includes('--headed');
const THEME = option('theme') ?? 'light';
const LOAD = option('ext') ?? EXT;
/** Another unpacked extension to load next to Baitline, e.g. the blur used when filming the demo (--also-ext=<folder>). */
const ALSO = option('also-ext');
const CHROME =
  process.env.CHROME ??
  [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ].find((p) => existsSync(p));

/** Famous videos with outside links in their description; the first that Baitline finds clean is used. */
const CLEAN = ['dQw4w9WgXcQ', 'kJQP7kiw5Fk', '9bZkp7q19f0'];
/** How many lures to check, and how many census candidates to try for them (some may be gone or restricted). */
const LURES = 2;
/** The census search whose results are checked for tags (census/queries.json; --query=<n> picks another one). */
const QUERIES = JSON.parse(readFileSync(join(ROOT, 'census', 'queries.json'), 'utf8'));
const QUERY = QUERIES[Number(option('query') ?? 1)] ?? QUERIES[1];
const TRIES = 8;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sha16 = (s) => createHash('sha256').update(s).digest('hex').slice(0, 16);
const defang = (host) => String(host ?? '?').replace(/\./g, '[.]');

if (process.env.CI) {
  console.error('dev/e2e-youtube.mjs visits real YouTube pages and needs the private census data: never in CI.');
  process.exit(1);
}
for (const [ok, why] of [
  [existsSync(join(LOAD, 'dist', 'content.js')), 'Build the extension first: npm run build:extension'],
  [existsSync(join(EXT, 'dist', 'census.json')), 'Build the extension first: npm run build:extension'],
  [CHROME, 'Chrome not found; set CHROME to its path.'],
  [existsSync(join(PRIVATE, 'tracker.json')), 'No data/runs-private/tracker.json: this check needs the private census data of a census run.'],
]) {
  if (!ok) {
    console.error(why);
    process.exit(1);
  }
}
mkdirSync(OUT, { recursive: true });

// --- what may be reached ------------------------------------------------------------------------------------------
const ALLOWED = ['www.youtube.com', '*.youtube.com', '*.ytimg.com', '*.googlevideo.com', '*.ggpht.com', '*.gstatic.com', ...(args.includes('--allow-accounts') ? ['accounts.google.com'] : [])];
const allowedHost = (host) => ALLOWED.some((p) => (p.startsWith('*.') ? host.endsWith(p.slice(1)) : host === p));
const isYouTubeHost = (host) => host === 'youtube.com' || host.endsWith('.youtube.com');
/** YouTube pages that lead out of YouTube: blocked like an outside host, and recorded as an attempt to leave. */
const WAY_OUT = new Set(['/redirect']);

// --- the census lures, from the private data ----------------------------------------------------------------------
/** Live lures of the census, most likely first: on the bundled list, alive in the tracker, links in the description. */
function lureCandidates() {
  const tracker = JSON.parse(readFileSync(join(PRIVATE, 'tracker.json'), 'utf8'));
  const runs = readdirSync(PRIVATE).filter((f) => /^\d{4}-\d{2}-\d{2}T\d{4}\.json$/.test(f)).sort();
  // The last two runs: the families of searches take turns, so they are usually one of each (census/families.ts).
  const newest = runs.slice(-2).map((f) => JSON.parse(readFileSync(join(PRIVATE, f), 'utf8')));
  const inRun = new Map(newest.flatMap((r) => r.videos ?? []).map((v) => [v.id, v]));
  const listed = new Set(JSON.parse(readFileSync(join(EXT, 'dist', 'census.json'), 'utf8')).hashes);
  return Object.entries(tracker.videos ?? {})
    .filter(([id, t]) => !t.removedAt && listed.has(sha16(id)))
    .map(([id, t]) => ({ id, key: sha16(id).slice(0, 6), links: inRun.get(id)?.destinations?.length ?? 0, seen: t.lastAlive ?? '', views: t.views ?? 0 }))
    .sort((a, b) => Math.sign(b.links) - Math.sign(a.links) || b.seen.localeCompare(a.seen) || b.views - a.views);
}

// --- Chrome over the DevTools protocol (--remote-debugging-pipe) ----------------------------------------------------
/** Chrome with its interface (and the pages' navigator.language and Accept-Language) in `lang`. */
async function launch(lang) {
  const refused = [];
  const refuser = createServer((socket) => {
    refused.push(Date.now());
    socket.destroy();
  });
  await new Promise((resolve) => refuser.listen(0, '127.0.0.1', resolve));
  const profile = mkdtempSync(join(tmpdir(), 'baitline-e2e-youtube-profile-'));
  mkdirSync(join(profile, 'Default'), { recursive: true });
  // "Preload pages": no preloading (no prefetch, preconnect or prerender of links).
  writeFileSync(join(profile, 'Default', 'Preferences'), JSON.stringify({ net: { network_prediction_options: 2 } }));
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
      '--disable-default-apps',
      '--disable-domain-reliability',
      '--disable-client-side-phishing-detection',
      '--mute-audio',
      '--autoplay-policy=user-gesture-required',
      `--host-resolver-rules=MAP * ~NOTFOUND, ${ALLOWED.map((h) => `EXCLUDE ${h}`).join(', ')}`,
      `--proxy-server=http://127.0.0.1:${refuser.address().port}`,
      `--proxy-bypass-list=${ALLOWED.join(';')}`,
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
    refuser.close();
    await sleep(500);
    try {
      rmSync(profile, { recursive: true, force: true });
    } catch {
      /* Chrome may still hold a file for a moment */
    }
  };
  return { send, on: (fn) => listeners.add(fn), close, refused };
}

async function attach(cdp, targetId) {
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const s = (method, params) => cdp.send(method, params, sessionId);
  const evaluate = async (expression) => {
    const r = await s('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(`evaluate failed: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
    return r.result.value;
  };
  return { targetId, sessionId, s, evaluate };
}

async function waitFor(page, expression, timeout = 10000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await page.evaluate(expression).catch(() => false)) return true;
    await sleep(200);
  }
  return false;
}

// --- safe clicks -----------------------------------------------------------------------------------------------------
/** Never clicked, whatever happens: subscribing, liking, commenting, signing in, menus, the masthead. */
const FORBIDDEN = [
  '#subscribe-button', 'ytd-subscribe-button-renderer', 'yt-subscribe-button-view-model', '#sponsor-button', '#join-button',
  'segmented-like-dislike-button-view-model', 'like-button-view-model', 'dislike-button-view-model', '#top-level-buttons-computed',
  'ytd-menu-renderer', '#actions', '#owner', 'ytd-video-owner-renderer', 'ytd-comment-simplebox-renderer', '#simplebox',
  'ytd-comment-engagement-bar', '#action-buttons', '#reply-button-end', 'ytd-masthead #center', 'ytd-masthead #end', '#guide-button',
  'a[href*="accounts.google.com"]', 'a[href*="ServiceLogin"]', '#sign-in', 'ytd-notification-topbar-button-renderer',
].join(', ');

/**
 * A real (trusted) click in the middle of the element that `expr` evaluates to in the page. It is not sent unless that
 * element is the topmost one at that point and is outside every FORBIDDEN control.
 */
async function click(page, expr, what, button = 'left') {
  // An element that is still sliding in (a dialog, a panel) is retried for a few seconds before giving up.
  let at = { error: 'not tried' };
  for (let i = 0; i < 12; i++) {
    at = await aim(page, expr);
    if (!at.error || !/^(covered|not visible)/.test(at.error)) break;
    await sleep(400);
  }
  if (at.error) throw new Error(`did not click ${what}: ${at.error}`);
  const buttons = button === 'middle' ? 4 : 1;
  await page.s('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y });
  await page.s('Input.dispatchMouseEvent', { type: 'mousePressed', x: at.x, y: at.y, button, buttons, clickCount: 1 });
  await page.s('Input.dispatchMouseEvent', { type: 'mouseReleased', x: at.x, y: at.y, button, buttons: 0, clickCount: 1 });
  await sleep(400);
}

/** Where to click the element, or why not: { x, y } or { error }. */
function aim(page, expr) {
  return page.evaluate(`(() => {
    const e = ${expr};
    if (!e) return { error: 'not found' };
    if (e.closest(${JSON.stringify(FORBIDDEN)})) return { error: 'inside a control that is never clicked' };
    e.scrollIntoView({ block: 'center' });
    const r = e.getClientRects()[0];
    if (!r || r.width < 2 || r.height < 2) return { error: 'not visible' };
    const x = r.left + Math.min(r.width / 2, 40), y = r.top + r.height / 2;
    let top = document.elementFromPoint(x, y);
    for (let i = 0; top && top.shadowRoot && i < 10; i++) { const inner = top.shadowRoot.elementFromPoint(x, y); if (!inner || inner === top) break; top = inner; }
    if (!top || !(top === e || e.contains(top))) return { error: 'covered by ' + (top ? top.tagName.toLowerCase() + (top.id ? '#' + top.id : '') : 'nothing') };
    if (top.closest(${JSON.stringify(FORBIDDEN)})) return { error: 'the point is on a control that is never clicked' };
    return { x, y };
  })()`);
}

async function press(page, key, code = key, keyCode = 27, text = '') {
  await page.s('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: keyCode, ...(text ? { text } : {}) });
  await page.s('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: keyCode });
  await sleep(300);
}

async function shot(page, file) {
  const { data } = await page.s('Page.captureScreenshot', { format: 'png' });
  writeFileSync(join(OUT, file), Buffer.from(data, 'base64'));
}

// --- what the page shows, read in the page ----------------------------------------------------------------------------
const PLAYABLE = `(() => { const p = document.querySelector('#movie_player'); const r = (p && p.getPlayerResponse && p.getPlayerResponse()) || window.ytInitialPlayerResponse; return (r && r.playabilityStatus && r.playabilityStatus.status) || 'UNKNOWN'; })()`;
const READY = `!!document.querySelector('ytd-watch-flexy') && !!(document.querySelector('ytd-watch-metadata #title h1')?.textContent.trim())`;
const CONSENT = `(() => { const root = location.hostname === 'consent.youtube.com' ? document : document.querySelector('ytd-consent-bump-v2-lightbox'); if (!root) return null; return [...root.querySelectorAll('button')].find((b) => /^(reject all|rechazar todo)$/i.test((b.textContent || '').trim()) && b.getBoundingClientRect().width > 0) || null; })()`;
/** The description: under the title, or in its side panel (a layout YouTube tries on some visitors). */
const DESCRIPTION_ZONE = 'ytd-watch-metadata #description, ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-structured-description"]';
const BANNER = `(() => {
  const b = document.getElementById('baitline-banner');
  if (!b) return null;
  const r = b.getBoundingClientRect();
  return {
    caution: b.classList.contains('baitline-caution'), collapsed: b.classList.contains('baitline-collapsed'), video: b.dataset.video,
    title: (b.querySelector('.baitline-title, .baitline-caution-title, .baitline-collapsed-text') || {}).textContent || '',
    quotes: b.querySelectorAll('.baitline-quote').length, rows: b.querySelectorAll('.baitline-evidence').length,
    shown: r.width > 200 && r.height > 40, inMetadata: !!b.closest('ytd-watch-metadata'),
    next: b.nextElementSibling ? b.nextElementSibling.tagName.toLowerCase() + (b.nextElementSibling.id ? '#' + b.nextElementSibling.id : '') : null,
    banners: document.querySelectorAll('.baitline-banner').length,
  };
})()`;
/** Marks the first description link that leaves YouTube and can really be clicked; returns its real host. */
const FIND_LINK = (zone) => `(() => {
  for (const old of document.querySelectorAll('[data-bltest]')) old.removeAttribute('data-bltest');
  const outbound = (href) => {
    try {
      const u = new URL(href, 'https://www.youtube.com/');
      const yt = u.hostname === 'youtube.com' || u.hostname.endsWith('.youtube.com') || u.hostname === 'youtu.be';
      return (u.protocol === 'https:' || u.protocol === 'http:') && (!yt || u.pathname === '/redirect');
    } catch { return false; }
  };
  const links = [...document.querySelectorAll(${JSON.stringify(zone)})].flatMap((z) => [...z.querySelectorAll('a[href]')]);
  links.sort((a, b) => Number(!!b.closest('ytd-text-inline-expander, yt-attributed-string')) - Number(!!a.closest('ytd-text-inline-expander, yt-attributed-string')));
  for (const a of links) {
    if (!outbound(a.getAttribute('href')) || a.closest('.baitline-banner, .baitline-note, .baitline-choice')) continue;
    a.scrollIntoView({ block: 'center' });
    const r = a.getClientRects()[0];
    if (!r || r.width < 4 || r.height < 4) continue;
    const x = r.left + Math.min(r.width / 2, 40), y = r.top + r.height / 2;
    const top = document.elementFromPoint(x, y);
    if (!top || !(top === a || a.contains(top))) continue;
    a.setAttribute('data-bltest', 'link');
    let host = null;
    try { const u = new URL(a.href); host = u.pathname === '/redirect' ? new URL(u.searchParams.get('q')).hostname : u.hostname; } catch {}
    return { host: host && host.replace(/^www\\./, ''), inText: !!a.closest('ytd-text-inline-expander, yt-attributed-string') };
  }
  return null;
})()`;
const LINK = `document.querySelector('[data-bltest="link"]')`;
/** The description's "…more", when it is folded. */
const EXPAND = `document.querySelector('ytd-watch-metadata #description ytd-text-inline-expander #expand, ytd-watch-metadata #description #expand')`;
/** YouTube re-draws a clamped description when something is inserted into it, which replaces its links: find the link
 *  again (the same one, first in the zone) if the marked element is gone. */
async function relink(page, zone, link) {
  for (let i = 0; i < 12; i++) {
    if (await page.evaluate(`!!${LINK}`)) return link;
    const found = await page.evaluate(FIND_LINK(zone));
    if (found) return found;
    // Drawn again folded up, its links cut off: unfold it once ("…more" is one of the clicks this check makes).
    if (i === 5 && (await page.evaluate(`!!(${EXPAND}) && ${EXPAND}.getBoundingClientRect().width > 0`).catch(() => false))) await click(page, EXPAND, 'the description\'s "…more"').catch(() => {});
    await sleep(300); // still being re-drawn
  }
  if (process.env.BAITLINE_DEBUG) console.log('  · relink found nothing:', JSON.stringify(await page.evaluate(LINKS_SEEN(zone)).catch((e) => e.message)));
  return link;
}
/** For BAITLINE_DEBUG: the outside links of a zone, where they are and what covers them (hosts defanged). */
const LINKS_SEEN = (zone) => `[...document.querySelectorAll(${JSON.stringify(zone)})].flatMap((z) => [...z.querySelectorAll('a[href]')]).map((a) => {
  const r = a.getClientRects()[0];
  const top = r ? document.elementFromPoint(r.left + Math.min(r.width / 2, 40), r.top + r.height / 2) : null;
  let host = '';
  try { const u = new URL(a.href); host = (u.pathname === '/redirect' ? new URL(u.searchParams.get('q')).hostname : u.hostname).replace(/\\./g, '[.]'); } catch {}
  return { host, rect: r ? [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)] : null, covered: top && top !== a && !a.contains(top) ? top.tagName.toLowerCase() + '#' + top.id + '.' + String(top.className).slice(0, 40) : null, inText: !!a.closest('ytd-text-inline-expander, yt-attributed-string'), scrollY: Math.round(scrollY) };
})`;
/** Clicks the marked description link, finding it again when YouTube re-draws the description meanwhile (it can, a
 *  moment after Baitline's box is taken out of it). Returns the link clicked. */
async function clickLink(page, zone, link, what, button = 'left') {
  for (let i = 0; ; i++) {
    link = await relink(page, zone, link);
    try {
      await click(page, LINK, what, button);
      return link;
    } catch (e) {
      if (i >= 3 || !/: not found$/.test(e.message)) throw e;
      await sleep(500);
    }
  }
}
const CHOICE = `(() => {
  const c = document.querySelector('.baitline-choice');
  if (!c) return null;
  const r = c.getBoundingClientRect();
  let at = document.elementFromPoint(r.left + Math.min(r.width / 2, 60), r.top + r.height / 2);
  return { text: c.querySelector('.baitline-choice-text').textContent, shown: r.height > 0 && !!at && c.contains(at), focus: document.activeElement === c.querySelector('.baitline-choice-back'), choices: document.querySelectorAll('.baitline-choice').length };
})()`;
/** Installed in every document before YouTube's own scripts: each box Baitline ever puts on the page, with its language,
 *  to show nothing is drawn in the wrong language first. It only reads the page. */
const RECORDER = `(() => {
  const seen = (window.__baitlineSeen = { boxes: [] });
  const OURS = '.baitline-banner, .baitline-note, .baitline-choice, .baitline-tag';
  new MutationObserver((records) => {
    for (const r of records) for (const n of r.addedNodes) {
      if (!(n instanceof Element)) continue;
      for (const e of [n, ...n.querySelectorAll(OURS)]) if (e.matches(OURS)) seen.boxes.push({ kind: e.className, lang: e.lang, at: Date.now() });
    }
  }).observe(document, { childList: true, subtree: true });
})();`;
/** The words of Baitline's boxes on the page. */
const SURFACES = `(() => {
  const b = document.getElementById('baitline-banner');
  const n = document.querySelector('.baitline-note');
  const c = document.querySelector('.baitline-choice');
  return {
    sameDocument: window.__baitlineCheck === 'same document',
    banner: b && { lang: b.lang, title: (b.querySelector('.baitline-title, .baitline-caution-title, .baitline-collapsed-text') || {}).textContent, lead: b.querySelector('.baitline-lead')?.textContent ?? null, quotes: b.querySelectorAll('.baitline-quote').length, rows: b.querySelectorAll('.baitline-evidence').length, button: b.querySelector('.baitline-button')?.textContent ?? null },
    note: n && { lang: n.lang, title: n.querySelector('.baitline-note-title').textContent },
    choice: c && { lang: c.lang, text: c.querySelector('.baitline-choice-text').textContent, back: c.querySelector('.baitline-choice-back').textContent, open: c.querySelector('.baitline-choice-open').textContent, focus: document.activeElement === c.querySelector('.baitline-choice-back') },
    counts: [document.querySelectorAll('.baitline-banner').length, document.querySelectorAll('.baitline-note').length, document.querySelectorAll('.baitline-choice').length],
  };
})()`;
/** Each thumbnail of a list (a plain video link holding its picture) and the tag on it, if any. Read only: the ids stay
 *  in this process, to be hashed here; they are never printed or written. */
const LIST_TAGS = (zone) => `(() => [...document.querySelectorAll(${JSON.stringify(zone)} + ' a[href*="/watch?v="]')].filter((a) => {
  const u = new URL(a.href);
  return !u.searchParams.has('list') && !!a.querySelector('img, yt-image, yt-thumbnail-view-model, .yt-core-image') && a.getBoundingClientRect().width > 0;
}).map((a) => {
  const id = new URL(a.href).searchParams.get('v');
  const tag = [...document.querySelectorAll('.baitline-tag')].find((t) => t.dataset.video === id && (t.previousElementSibling === a || t.parentElement.contains(a)));
  const p = a.getBoundingClientRect();
  const r = tag ? tag.getBoundingClientRect() : null;
  return { id, tag: !!tag, onPicture: !!r && r.left >= p.left && r.top >= p.top && r.right <= p.right + 0.5 && r.bottom <= p.bottom + 0.5 && r.left - p.left <= 10 && r.top - p.top <= 10, lang: tag?.lang ?? null, text: tag?.textContent ?? null, label: tag?.getAttribute('aria-label') ?? null, role: tag?.getAttribute('role') ?? null };
}))()`;

// --- one run per language ---------------------------------------------------------------------------------------------
async function run(lang) {
  const msg = (key, ...subs) => translateTo(lang, key, ...subs);
  const browser = other(lang);
  const results = [];
  const check = (ok, what, detail = '') => {
    results.push({ ok: !!ok, what });
    console.log(`  ${ok ? '✓' : '✗'} ${what}${ok || !detail ? '' : `: ${detail}`}`);
  };
  const note = (text) => console.log(`  · ${text}`);

  const cdp = await launch(browser);
  /** Every attempt to leave YouTube: { at, how, host, tab }. */
  const leaves = [];
  const blockedHosts = new Map();
  const downloads = [];
  const extErrors = [];
  let pageErrors = 0;
  let mainTarget = '';
  const subframes = new Set();
  const extraTabs = new Set();
  /** Tabs this check opens itself (Baitline's popup), never counted as a tab a link opened. */
  const ownTabs = new Set();
  const extContexts = new Set();
  let extId = '';
  let swSession = '';
  let page = null;
  const mentionsExt = (x) => !!extId && JSON.stringify(x ?? '').includes(`chrome-extension://${extId}`);

  cdp.on((m) => {
    if (m.method === 'Fetch.requestPaused' && !m.sessionId) return gate(m.params);
    if (m.method === 'Browser.downloadWillBegin') downloads.push(m.params.suggestedFilename ?? '?');
    if (m.method === 'Target.targetCreated' && m.params.targetInfo.type === 'page' && mainTarget && m.params.targetInfo.targetId !== mainTarget && !ownTabs.has(m.params.targetInfo.targetId) && !m.params.targetInfo.url.startsWith(`chrome-extension://${extId}/`)) extraTabs.add(m.params.targetInfo.targetId);
    if (m.sessionId && m.sessionId === swSession) {
      if (m.method === 'Runtime.exceptionThrown') extErrors.push(`worker: ${m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text}`);
      if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning', 'assert'].includes(m.params.type)) extErrors.push(`worker console.${m.params.type}: ${m.params.args.map((a) => a.value ?? a.description).join(' ')}`);
      return;
    }
    if (!m.sessionId || m.sessionId !== page?.sessionId) return;
    if (m.method === 'Page.frameAttached') subframes.add(m.params.frameId);
    if (m.method === 'Runtime.executionContextCreated') {
      const c = m.params.context;
      if (c.origin?.startsWith(`chrome-extension://${extId}`) || (c.auxData?.type === 'isolated' && (c.name === msg('extName') || mentionsExt(c)))) extContexts.add(c.id);
    }
    if (m.method === 'Runtime.exceptionThrown') {
      const d = m.params.exceptionDetails;
      if (extContexts.has(d.executionContextId) || mentionsExt(d)) extErrors.push(`page: ${d.exception?.description ?? d.text}`);
      else pageErrors++;
    }
    if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning', 'assert'].includes(m.params.type)) {
      if (extContexts.has(m.params.executionContextId) || mentionsExt(m.params.stackTrace)) extErrors.push(`console.${m.params.type}: ${m.params.args.map((a) => a.value ?? a.description).join(' ')}`);
    }
    if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error' && mentionsExt(m.params.entry.url)) extErrors.push(`log: ${m.params.entry.text}`);
  });

  /** Lock 1: decides every request before it is sent. */
  function gate({ requestId, request, resourceType, frameId }) {
    let u = null;
    try {
      u = new URL(request.url);
    } catch {
      /* unparseable: blocked below */
    }
    const host = u?.hostname.toLowerCase() ?? '';
    // Baitline's own packaged files (its popup page, script, style and fonts): no network.
    if (extId && u?.protocol === 'chrome-extension:' && host === extId) return cdp.send('Fetch.continueRequest', { requestId }).catch(() => {});
    const secure = u?.protocol === 'https:' || u?.protocol === 'wss:';
    const wayOut = secure && isYouTubeHost(host) && WAY_OUT.has(u.pathname);
    if (secure && allowedHost(host) && !wayOut) return cdp.send('Fetch.continueRequest', { requestId }).catch(() => {});
    cdp.send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }).catch(() => {});
    const topLevel = resourceType === 'Document' && !subframes.has(frameId);
    if (wayOut || topLevel) {
      let target = host;
      try {
        if (wayOut) target = new URL(u.searchParams.get('q')).hostname;
      } catch {
        target = '?';
      }
      leaves.push({ at: Date.now(), how: wayOut ? 'youtube.com/redirect' : 'direct', host: target.replace(/^www\./, ''), tab: frameId === mainTarget ? 'this tab' : 'a new tab' });
    } else blockedHosts.set(host || '(unparseable)', (blockedHosts.get(host || '(unparseable)') ?? 0) + 1);
  }

  try {
    await cdp.send('Fetch.enable', { patterns: [{ urlPattern: '*' }] }); // browser-wide: every target, before sending
    await cdp.send('Browser.setDownloadBehavior', { behavior: 'deny', eventsEnabled: true });
    await cdp.send('Target.setDiscoverTargets', { discover: true });
    ({ id: extId } = await cdp.send('Extensions.loadUnpacked', { path: LOAD }));
    if (ALSO) await cdp.send('Extensions.loadUnpacked', { path: ALSO });
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    mainTarget = targetId;
    page = await attach(cdp, targetId);
    await page.s('Page.enable');
    await page.s('Runtime.enable');
    await page.s('Log.enable');
    await page.s('Page.addScriptToEvaluateOnNewDocument', { source: RECORDER });
    // YouTube's own "Dark theme" setting, which it keeps in this cookie; only in this temporary profile.
    if (THEME === 'dark') await page.s('Network.setCookie', { name: 'PREF', value: 'f6=400', domain: '.youtube.com', path: '/', secure: true });
    let worker = null;
    for (let i = 0; i < 50 && !worker; i++) {
      worker = (await cdp.send('Target.getTargets')).targetInfos.find((t) => t.type === 'service_worker' && t.url.startsWith(`chrome-extension://${extId}/`));
      if (!worker) await sleep(100);
    }
    const sw = await attach(cdp, worker.targetId);
    swSession = sw.sessionId;
    await sw.s('Runtime.enable');
    console.log(`\n${lang}: extension ${extId} loaded from ${LOAD}, Chrome in ${browser === 'es' ? 'Spanish' : 'English'}; only ${ALLOWED.join(', ')} can be reached`);

    const tabState = () =>
      sw.evaluate(`(async () => { for (const t of await chrome.tabs.query({})) { try { const state = await chrome.tabs.sendMessage(t.id, { type: 'baitline:get-state' }); if (state) return { tabId: t.id, state, badge: await chrome.action.getBadgeText({ tabId: t.id }), title: await chrome.action.getTitle({ tabId: t.id }) }; } catch {} } return null; })()`);

    // Baitline's popup, opened as a tab of its own and pointed at the YouTube tab (or at no tab). It is Baitline's page:
    // nothing in it leads anywhere but its "Source code" link, which is never clicked.
    const FACTS = `(async () => ({ ui: chrome.i18n.getUILanguage(), page: navigator.language, self: await chrome.management.getSelf(), title: await chrome.action.getTitle({}), saved: await chrome.storage.local.get(null) }))()`;
    const choiceOk = (c, l) => c.label === translateTo(l, 'popupLanguage') && c.buttons.map((b) => `${b.text}/${b.lang}/${b.pressed}`).join() === `English/en/${l === 'en'},Español/es/${l === 'es'}`;
    const popup = async (tabId) => {
      // In a window of its own, as Chrome's popup floats over the page: the page stays visible (a hidden background tab
      // can be held back for seconds, which a real popup never does to it).
      const target = await cdp.send('Target.createTarget', { url: 'about:blank', newWindow: true });
      ownTabs.add(target.targetId);
      extraTabs.delete(target.targetId);
      const p = await attach(cdp, target.targetId);
      await p.s('Page.enable');
      await p.s('Emulation.setDeviceMetricsOverride', { width: 340, height: 600, deviceScaleFactor: 2, mobile: false });
      await p.s('Page.addScriptToEvaluateOnNewDocument', { source: `chrome.tabs.query = async () => ${tabId ? `[{ id: ${tabId} }]` : '[]'}; window.__langAt = {}; new MutationObserver(() => { const l = document.documentElement?.lang; if (l && !window.__langAt[l]) window.__langAt[l] = Date.now(); }).observe(document, { subtree: true, attributes: true, attributeFilter: ['lang'] });` });
      await p.s('Page.navigate', { url: `chrome-extension://${extId}/popup.html` });
      await waitFor(p, `!!document.querySelector('.state-title')`, 8000);
      const read = () => p.evaluate(`({ title: document.querySelector('.state-title').textContent, lang: document.documentElement.lang, choice: { label: document.querySelector('.lang')?.getAttribute('aria-label'), buttons: [...document.querySelectorAll('.lang button')].map((b) => ({ text: b.textContent, lang: b.lang, pressed: b.getAttribute('aria-pressed') })) } })`);
      const snap = async (file) => {
        const { data } = await p.s('Page.captureScreenshot', { format: 'png' });
        writeFileSync(join(OUT, file), Buffer.from(data, 'base64'));
      };
      return { p, read, snap, close: () => cdp.send('Target.closeTarget', { targetId: target.targetId }).catch(() => {}) };
    };
    /** Chooses a language in the popup: a click, or Tab to it and then Enter or Space. */
    const choose = async (pop, l, how = 'mouse') => {
      const button = `.lang button[data-lang="${l}"]`;
      if (how === 'mouse') await click(pop.p, `document.querySelector(${JSON.stringify(button)})`, `"${l}" in Baitline's popup`);
      else {
        await pop.p.s('Page.bringToFront');
        for (let i = 0; i < 8 && !(await pop.p.evaluate(`document.activeElement?.matches(${JSON.stringify(button)}) ?? false`)); i++) await press(pop.p, 'Tab', 'Tab', 9);
        if (how === 'space') await press(pop.p, ' ', 'Space', 32, ' ');
        else await press(pop.p, 'Enter', 'Enter', 13, '\r');
      }
      await waitFor(pop.p, `document.documentElement.lang === ${JSON.stringify(l)} && document.querySelector(${JSON.stringify(button)}).getAttribute('aria-pressed') === 'true'`, 5000);
      return pop.read();
    };

    // 0. Chrome is in the other language; Baitline is in English until "Español" is chosen in its popup.
    {
      const pop = await popup(null);
      const facts = await pop.p.evaluate(FACTS);
      const first = await pop.read();
      check(facts.ui.toLowerCase().startsWith(browser) && Object.keys(facts.saved).length === 0, `Chrome is in ${browser === 'es' ? 'Spanish' : 'English'} (${facts.ui}, pages see ${facts.page}) and nothing is saved yet`, JSON.stringify(facts));
      check(facts.self.description === FILES.en.extDescription.message && facts.title === FILES.en.actionTitle.message && first.lang === 'en' && choiceOk(first.choice, 'en'), 'English by default: its description, its default tooltip and its popup, with "English / Español"', JSON.stringify({ facts, first }));
      if (lang !== 'en') {
        const chosen = await choose(pop, lang, 'keyboard');
        const after = await pop.p.evaluate(FACTS);
        check(chosen.lang === lang && choiceOk(chosen.choice, lang) && after.saved.lang === lang, `"Español" chosen with the keyboard in the popup, before YouTube opens (saved: ${JSON.stringify(after.saved)})`, JSON.stringify({ chosen, after }));
      }
      await pop.close();
    }
    const settled = async (id, timeout = 15000) => {
      const end = Date.now() + timeout;
      let last = null;
      while (Date.now() < end) {
        last = await tabState().catch(() => null);
        if (last?.state?.videoId === id && last.state.kind !== 'checking') return last;
        await sleep(400);
      }
      return last;
    };
    const closeExtraTabs = async () => {
      for (const t of extraTabs) await cdp.send('Target.closeTarget', { targetId: t }).catch(() => {});
      extraTabs.clear();
    };
    const leavesSince = (t) => leaves.filter((l) => l.at >= t);
    const currentId = () => page.evaluate(`new URL(location.href).searchParams.get('v') || ''`).catch(() => '');

    let consentSeen = false;
    /** A full page load of a watch page; "Reject all" if YouTube asks for consent. Returns the playability status. */
    async function open(id) {
      subframes.clear();
      await page.s('Page.navigate', { url: `https://www.youtube.com/watch?v=${id}` });
      const end = Date.now() + 20000;
      let ready = false;
      while (Date.now() < end) {
        if (await page.evaluate(`!!(${CONSENT})`).catch(() => false)) {
          consentSeen = true;
          await click(page, CONSENT, '"Reject all" on the consent dialog');
          note('consent dialog: chose "Reject all"');
          await waitFor(page, `!(${CONSENT})`, 8000);
          continue;
        }
        if (!ready && (await page.evaluate(READY).catch(() => false))) ready = Date.now();
        // The consent dialog comes a few seconds after the page, and only to a profile that has not answered it.
        if (ready && (consentSeen || Date.now() - ready > 7000)) break;
        await sleep(300);
      }
      return { ready, playable: await page.evaluate(PLAYABLE).catch(() => 'UNKNOWN') };
    }

    /** The first description link that leaves YouTube, unfolding the description if needed. */
    async function findDescriptionLink() {
      let link = await page.evaluate(FIND_LINK(DESCRIPTION_ZONE));
      if (link) return link;
      const expand = EXPAND;
      if (await page.evaluate(`!!(${expand}) && ${expand}.getBoundingClientRect().width > 0`)) {
        await click(page, expand, 'the description\'s "…more"');
        await sleep(800);
        link = await page.evaluate(FIND_LINK(DESCRIPTION_ZONE));
      }
      if (link) return link;
      // The side-panel layout: the description opens from the panel menu next to the video.
      const panel = `[...document.querySelectorAll('#fixed-side-menu button, #fixed-side-menu [role="button"]')].find((b) => /^(description|descripción)$/i.test(((b.getAttribute('aria-label') || b.textContent) || '').trim()) && b.getBoundingClientRect().width > 0)`;
      if (await page.evaluate(`!!(${panel})`)) {
        await click(page, panel, 'the side menu\'s "Description"');
        await sleep(1500);
        link = await page.evaluate(FIND_LINK(DESCRIPTION_ZONE));
      }
      if (!link && process.env.BAITLINE_DEBUG) console.log('  · no description link:', JSON.stringify(await page.evaluate(`({ expand: !!(${EXPAND}), expandShown: !!(${EXPAND}) && ${EXPAND}.getBoundingClientRect().width > 0, zones: document.querySelectorAll(${JSON.stringify(DESCRIPTION_ZONE)}).length, links: ${LINKS_SEEN(DESCRIPTION_ZONE)} })`).catch((e) => e.message)));
      return link;
    }

    // 1. A famous clean video: no warning, no note, and a click on its description link is not held. The page really
    //    tries to leave, and lock 1 cancels it: proof, on a harmless link, before any lure link is touched.
    let clean = null;
    for (const id of CLEAN) {
      const { ready, playable } = await open(id);
      if (!ready || playable !== 'OK') {
        note(`clean candidate ${id}: page not usable (${playable})`);
        continue;
      }
      const s = await settled(id);
      if (s?.state.kind !== 'clean') {
        note(`clean candidate ${id}: Baitline says "${s?.state.kind}", trying the next one`);
        continue;
      }
      clean = { id, s };
      break;
    }
    check(clean, 'a famous clean video loads and Baitline finds no warning sign', 'none of the clean candidates was usable');
    if (clean) {
      check(!clean.s.state.tracked && !(await page.evaluate(`!!document.querySelector('.baitline-banner, .baitline-note')`)) && clean.s.badge === '', `clean video (${clean.id}): no warning, no note, no badge`, JSON.stringify(clean.s));
      await shot(page, `${lang}-clean.png`);
      const link = await findDescriptionLink();
      if (!link) note('the clean video shows no outside link in its description: the "not held" check is skipped');
      else {
        const t = Date.now();
        await click(page, LINK, `the clean video's link to ${link.host}`);
        await sleep(2500);
        const choice = await page.evaluate(CHOICE);
        const left = leavesSince(t);
        check(!choice && left.length >= 1, `its link to ${link.host} is not held: the page tries to leave and the check cancels it (${left.map((l) => `${l.how} → ${defang(l.host)} in ${l.tab}`).join(', ') || 'no attempt'})`, JSON.stringify({ choice, left }));
        await closeExtraTabs();
      }
    }

    // 1b. Tags before anything is opened: the results of a census search (census/queries.json), read only, nothing
    //     clicked. Every result whose video is on the bundled census list must carry Baitline's tag on its thumbnail,
    //     and no other result. The ids are hashed here, never printed (only the first 6 characters of a census key).
    const listed = new Set(JSON.parse(readFileSync(join(EXT, 'dist', 'census.json'), 'utf8')).hashes);
    const tagCheck = (results, where) => {
      const onList = results.filter((r) => listed.has(sha16(r.id)));
      const wrong = results.filter((r) => r.tag !== listed.has(sha16(r.id)));
      check(results.length > 0 && onList.length > 0 && wrong.length === 0, `${where}: ${onList.length} of ${results.length} thumbnails are videos on the census list, and exactly those ${onList.length} carry the tag`, JSON.stringify({ results: results.length, onList: onList.length, tagged: results.filter((r) => r.tag).length, wrong: wrong.map((r) => ({ key: sha16(r.id).slice(0, 6), tag: r.tag })) }));
      const tags = results.filter((r) => r.tag);
      check(tags.length > 0 && tags.every((r) => r.onPicture && r.role === 'img' && r.lang === lang && [msg('tagText'), msg('tagTextShort')].includes(r.text) && r.label === msg('tagLabel')), `${where}: each tag sits on its thumbnail's corner, in ${lang} ("${[...new Set(tags.map((r) => r.text))].join('", "')}"), named "${msg('tagLabel')}"`, JSON.stringify(tags.map((r) => ({ ...r, id: undefined }))));
    };
    {
      let results = [];
      let query = QUERY;
      for (const q of [QUERY, ...QUERIES.filter((x) => x !== QUERY)].slice(0, 3)) {
        query = q;
        subframes.clear();
        await page.s('Page.navigate', { url: `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}` });
        if (!(await waitFor(page, `document.querySelectorAll('ytd-search ytd-video-renderer').length >= 5`, 20000))) continue;
        await sleep(3000); // tags come about half a second after the list, once each id is hashed
        results = await page.evaluate(LIST_TAGS('ytd-search'));
        if (results.some((r) => listed.has(sha16(r.id)))) break;
        note(`search "${q}": no result on the census list today, trying another census query`);
      }
      tagCheck(results, `search "${query}" (read only, nothing clicked)`);
      await shot(page, `${lang}-search-tags.png`);
    }

    // 2. Two live lures of the census, each with a full page load.
    const candidates = lureCandidates();
    note(`${candidates.length} live census lures on the bundled list; trying up to ${TRIES}`);
    const checked = [];
    for (const lure of candidates.slice(0, TRIES)) {
      if (checked.length === LURES) break;
      const label = `lure ${String.fromCharCode(65 + checked.length)} (census key ${lure.key}…)`;
      const { ready, playable } = await open(lure.id);
      if (!ready || playable !== 'OK') {
        note(`census key ${lure.key}…: not usable (${ready ? playable : 'no watch page'}), next one`);
        continue;
      }
      const s = await settled(lure.id);
      const shown = await waitFor(page, `(() => { const b = document.getElementById('baitline-banner'); return !!b && b.dataset.video === ${JSON.stringify(lure.id)}; })()`, 12000);
      const banner = await page.evaluate(BANNER);
      const ok = shown && banner && !banner.caution && banner.title === msg('bannerTitle');
      check(ok && banner.quotes >= 1 && banner.quotes <= 3, `${label}: the warning appears, with ${banner?.quotes ?? 0} quote(s) of the video`, JSON.stringify({ banner: banner && { ...banner, video: undefined }, kind: s?.state.kind }));
      check(banner?.shown && banner.inMetadata && banner.banners === 1, `${label}: one warning, on screen, under the title (before ${banner?.next})`, JSON.stringify(banner && { ...banner, video: undefined }));
      check(s?.state.kind === 'lure' && s.state.tracked && s.badge === '!', `${label}: state "lure, on the census list" and the "!" badge`, JSON.stringify(s && { kind: s.state.kind, tracked: s.state.tracked, signals: s.state.signals, badge: s.badge }));
      const boxes = (await page.evaluate(`window.__baitlineSeen?.boxes ?? []`).catch(() => [])).filter((b) => !b.kind.includes('choice'));
      check(boxes.length > 0 && boxes.every((b) => b.lang === lang) && s?.title === msg('actionTitleLure'), `${label}: every box drawn since the page loaded was in ${lang} (${boxes.length}), and so is the tooltip`, JSON.stringify({ boxes, title: s?.title }));
      await sleep(500); // past its short entrance
      await shot(page, `${lang}-lure-${checked.length + 1}-warning.png`);
      const words = await page.evaluate(contrastOf('.baitline-banner'));

      let link = await findDescriptionLink();
      if (!link) {
        check(false, `${label}: an outside link in the description to hold`, 'none found');
      } else {
        const choiceText = `${msg('choiceTitle')} `;
        const t0 = Date.now();
        await click(page, LINK, `the description link to ${defang(link.host)}`);
        let choice = await page.evaluate(CHOICE);
        await sleep(1500);
        check(choice?.shown && choice.text.startsWith(choiceText) && choice.text.includes(link.host) && leavesSince(t0).length === 0 && extraTabs.size === 0, `${label}: the click on its link to ${defang(link.host)} is held, and the choice names the host`, JSON.stringify({ choice, left: leavesSince(t0) }));
        await shot(page, `${lang}-lure-${checked.length + 1}-choice.png`);
        words.push(...(await page.evaluate(contrastOf('.baitline-choice, a.baitline-held'))));
        check(choice?.focus, `${label}: "Take me back" has the focus`);
        if (choice) await click(page, `document.querySelector('.baitline-choice-back')`, '"Take me back"');
        check(!(await page.evaluate(CHOICE)) && leavesSince(t0).length === 0, `${label}: "Take me back" closes it, nothing opens`);

        link = await clickLink(page, DESCRIPTION_ZONE, link, 'the description link again');
        choice = await page.evaluate(CHOICE);
        await press(page, 'Escape');
        check(choice?.shown && !(await page.evaluate(CHOICE)) && leavesSince(t0).length === 0, `${label}: held again, and Esc closes it`, JSON.stringify(choice));

        link = await clickLink(page, DESCRIPTION_ZONE, link, 'the description link with the middle button', 'middle');
        await sleep(800);
        choice = await page.evaluate(CHOICE);
        check(choice?.shown && leavesSince(t0).length === 0 && extraTabs.size === 0, `${label}: a middle click is held too`, JSON.stringify({ choice, left: leavesSince(t0) }));
        if (choice) await press(page, 'Escape');

        // "Open anyway": the page tries to leave; lock 1 cancels it before anything is sent, and it is recorded.
        link = await clickLink(page, DESCRIPTION_ZONE, link, 'the description link, to choose "Open anyway"');
        const t1 = Date.now();
        if (await page.evaluate(`!!document.querySelector('.baitline-choice-open')`)) await click(page, `document.querySelector('.baitline-choice-open')`, '"Open anyway"');
        const end = Date.now() + 5000;
        while (Date.now() < end && leavesSince(t1).length === 0) await sleep(200);
        const left = leavesSince(t1);
        check(left.length >= 1 && left.every((l) => l.host === link.host || l.host === '?'), `${label}: "Open anyway" lets the page try to leave (${left.map((l) => `${l.how} → ${defang(l.host)} in ${l.tab}`).join(', ') || 'no attempt'}), and the check cancels it before anything loads`, JSON.stringify(left));
        await closeExtraTabs();
        if ((await currentId()) !== lure.id || !(await page.evaluate(READY).catch(() => false))) await open(lure.id); // it left in this tab
      }

      // The look on YouTube's own page, with all of its styles around: its theme, and the contrast of every word.
      {
        const dark = await page.evaluate(`document.documentElement.hasAttribute('dark')`);
        const [t, b] = [lowest(words.filter((w) => !w.button)), lowest(words.filter((w) => w.button))];
        check(dark === (THEME === 'dark') && t.ratio >= 7 && b.ratio >= 4.5 && words.length >= 8, `${label}: on YouTube's ${dark ? 'dark' : 'light'} theme, ${words.length} texts measured: the lowest contrast is ${t.ratio}:1, and ${b.ratio}:1 on a button`, JSON.stringify({ dark, texts: words.length, low: words.filter((w) => w.ratio < 7).map((w) => w.ratio) }));
      }

      // The pinned comment, when the video has comments and one is pinned.
      await page.evaluate(`(() => { const c = document.querySelector('ytd-comments#comments, ytd-comments'); if (c) c.scrollIntoView({ block: 'start' }); })()`);
      const threads = await waitFor(page, `document.querySelectorAll('ytd-comment-thread-renderer').length > 0`, 10000);
      const pinned = threads && (await waitFor(page, `[...document.querySelectorAll('ytd-comment-thread-renderer')].some((t) => t.querySelector('#comment[pinned], ytd-comment-view-model[pinned], ytw-pinned-comment-badge-renderer, ytd-pinned-comment-badge-renderer'))`, 3000));
      if (!threads) note(`${label}: comments are off or did not load`);
      else if (!pinned) note(`${label}: no pinned comment`);
      else {
        const noted = await waitFor(page, `!!document.querySelector('ytd-comment-thread-renderer .baitline-note')`, 4000);
        check(noted, `${label}: the note sits above the pinned comment`);
        await page.evaluate(`document.querySelector('ytd-comment-thread-renderer .baitline-note')?.closest('ytd-comment-thread-renderer').setAttribute('data-bltest-thread', '')`);
        const inComment = noted && (await page.evaluate(FIND_LINK('ytd-comment-thread-renderer[data-bltest-thread]')));
        if (!inComment) note(`${label}: the pinned comment has no outside link`);
        else {
          const t2 = Date.now();
          await click(page, LINK, `the pinned comment's link to ${defang(inComment.host)}`);
          const choice = await page.evaluate(CHOICE);
          await sleep(1000);
          check(choice?.shown && leavesSince(t2).length === 0, `${label}: the pinned comment's link to ${defang(inComment.host)} is held`, JSON.stringify({ choice, left: leavesSince(t2) }));
          if (choice) await press(page, 'Escape');
        }
      }

      // "Up next" beside the lure: its listed videos tagged, and only those (read only).
      await page.evaluate(`window.scrollTo(0, 0)`);
      if (await waitFor(page, `document.querySelectorAll('ytd-watch-next-secondary-results-renderer a[href*="/watch?v="]').length >= 5`, 10000)) {
        await sleep(1500);
        const next = await page.evaluate(LIST_TAGS('ytd-watch-next-secondary-results-renderer'));
        if (next.some((r) => listed.has(sha16(r.id)))) {
          tagCheck(next, `${label}: up next`);
          await shot(page, `${lang}-lure-${checked.length + 1}-up-next-tags.png`);
        } else check(!next.some((r) => r.tag), `${label}: up next has no video on the census list today (${next.length} thumbnails), and no tag`);
      } else note(`${label}: up next did not load`);
      checked.push(lure);
    }
    check(checked.length === LURES, `${LURES} live census lures checked`, `only ${checked.length}`);

    // 2b. The language, changed in the popup on a lure's page (the English run, in a Spanish Chrome): the warning, the
    //     pinned-comment note, an open held-link box and the toolbar tooltips turn Spanish at once, with no reload; then
    //     English again, with the keyboard. The only clicks: the description link (held), and the popup's languages.
    const switchOn = checked.at(-1);
    if (lang === 'en' && switchOn) try {
      const to = other(lang);
      const T = (key, ...subs) => translateTo(to, key, ...subs);
      const bannerOf = `(() => { const b = document.getElementById('baitline-banner'); return !!b && b.dataset.video === ${JSON.stringify(switchOn.id)}; })()`;
      if ((await currentId()) !== switchOn.id || !(await page.evaluate(READY).catch(() => false))) await open(switchOn.id);
      await waitFor(page, bannerOf, 12000);
      await page.evaluate(`(() => { const c = document.querySelector('ytd-comments#comments, ytd-comments'); if (c) c.scrollIntoView({ block: 'start' }); })()`);
      await waitFor(page, `!!document.querySelector('ytd-comment-thread-renderer .baitline-note')`, 4000);
      await page.evaluate(`window.scrollTo(0, 0); window.__baitlineCheck = 'same document'`);
      const t0 = Date.now();
      let link = await findDescriptionLink();
      if (link) {
        link = await clickLink(page, DESCRIPTION_ZONE, link, `the description link to ${defang(link.host)}`);
      }
      const before = await page.evaluate(SURFACES);
      if (link && !before.choice) {
        note('the held-link box did not open before the change: its language is checked offline only');
        link = null;
      }
      const s = await settled(switchOn.id);
      const pop = await popup(s?.tabId);
      const started = Date.now();
      const inPopup = await choose(pop, to, 'mouse');
      const redrawn = await waitFor(page, `document.getElementById('baitline-banner')?.lang === ${JSON.stringify(to)}`, 5000);
      const switchedAt = (await pop.p.evaluate(`window.__langAt`).catch(() => null))?.[to] ?? started; // the popup's own switch, after the click
      const firstNew = (await page.evaluate(`window.__baitlineSeen?.boxes ?? []`)).find((b) => b.lang === to && b.at >= started);
      const now = await page.evaluate(SURFACES);
      await sleep(400);
      const tooltips = { tab: (await tabState())?.title, all: await sw.evaluate(`chrome.action.getTitle({})`) };
      await pop.snap(`${lang}-popup-switched-to-${to}.png`);
      await shot(page, `${lang}-switched-to-${to}.png`);
      check(redrawn && now.sameDocument && JSON.stringify(now.counts) === JSON.stringify(before.counts) && firstNew, `"Español" clicked in the popup: the lure's page is redrawn in Spanish ${firstNew ? Math.max(0, firstNew.at - switchedAt) : '?'} ms after the popup did, with no reload (boxes ${JSON.stringify(now.counts)})`, JSON.stringify({ before: before.counts, now: now.counts, same: now.sameDocument }));
      check(now.banner?.title === T('bannerTitle') && now.banner.lead === `${T('bannerLead')} ${T('bannerSpread')}` && now.banner.quotes === before.banner?.quotes && now.banner.button === T('bannerDismiss'), `the warning is in Spanish, with the same ${now.banner?.quotes} quote(s)`, JSON.stringify(now.banner));
      if (before.note) check(now.note?.lang === to && now.note.title === T('noteTitle'), 'the note on the pinned comment is in Spanish', JSON.stringify(now.note));
      else note('no pinned-comment note on this lure: its language is checked offline only');
      if (link) check(before.choice && now.choice?.lang === to && now.choice.text.startsWith(T('choiceTitle')) && now.choice.text.includes(link.host) && now.choice.back === T('choiceBack') && now.choice.open === T('choiceOpen') && now.choice.focus, `the open held-link box is in Spanish, still naming ${defang(link.host)}, the focus still on "${T('choiceBack')}"`, JSON.stringify({ before: before.choice, now: now.choice }));
      check(inPopup.lang === to && inPopup.title === T('popupLure') && choiceOk(inPopup.choice, to), 'the popup is in Spanish at once', JSON.stringify(inPopup));
      const nextTags = (await page.evaluate(LIST_TAGS('ytd-watch-next-secondary-results-renderer'))).filter((r) => r.tag);
      if (nextTags.length) check(nextTags.every((r) => r.lang === to && [T('tagText'), T('tagTextShort')].includes(r.text) && r.label === T('tagLabel')), `the ${nextTags.length} tag(s) up next are in Spanish too`, JSON.stringify(nextTags.map((r) => ({ ...r, id: undefined }))));
      else note('no tag up next on this page right now: their language is checked offline only');
      check(tooltips.tab === T('actionTitleLure') && tooltips.all === T('actionTitle'), 'the toolbar tooltips (this tab, and the default) are in Spanish', JSON.stringify(tooltips));
      await pop.close();

      // Back to English, with the keyboard (Tab to "English", then Space), the box still open.
      const pop2 = await popup(s?.tabId);
      const backInPopup = await choose(pop2, lang, 'space');
      const back = await waitFor(page, `document.getElementById('baitline-banner')?.lang === ${JSON.stringify(lang)}`, 5000);
      const again = await page.evaluate(SURFACES);
      await sleep(400);
      const tooltipsBack = { tab: (await tabState())?.title, all: await sw.evaluate(`chrome.action.getTitle({})`) };
      check(back && again.sameDocument && backInPopup.lang === lang && again.banner?.title === msg('bannerTitle') && (!link || again.choice?.back === msg('choiceBack')) && tooltipsBack.tab === msg('actionTitleLure') && tooltipsBack.all === msg('actionTitle'), 'Tab and Space on "English": the popup, the warning, the box and the tooltips are English again, with no reload', JSON.stringify({ backInPopup, banner: again.banner, choice: again.choice, tooltipsBack }));
      await pop2.close();
      if (await page.evaluate(CHOICE)) await press(page, 'Escape');
      check(leavesSince(t0).length === 0 && extraTabs.size === 0, 'nothing left YouTube and no tab opened while the language changed', JSON.stringify({ left: leavesSince(t0), tabs: extraTabs.size }));
    } catch (e) {
      check(false, 'the language changed on a lure page', e.message);
    }

    // 3. YouTube's own single-page navigation, from the last lure.
    //  a. To a related video. Inside the allowlist YouTube cannot draw the next watch page (its player waits for a script
    //     from www.google.com, which is blocked), so the lure's page stays on screen under the next address, as it does
    //     for seconds on a slow connection: its links must stay held. If the next page is drawn after all, nothing of
    //     the lure may be left on it.
    //  b. Home through the YouTube logo (drawn inside the allowlist), then back to the lure.
    const last = checked.at(-1);
    if (last) {
      const lastLabel = `lure ${String.fromCharCode(64 + checked.length)}`;
      const bannerFor = (id) => `(() => { const b = document.getElementById('baitline-banner'); return !!b && b.dataset.video === ${JSON.stringify(id)}; })()`;
      if ((await currentId()) !== last.id || !(await page.evaluate(READY).catch(() => false))) await open(last.id);
      await waitFor(page, bannerFor(last.id), 12000);
      await page.evaluate(`window.scrollTo(0, 0); window.__baitlineCheck = 'same document'`);
      const thumb = `[...document.querySelectorAll('#related a[href^="/watch?v="]')].find((a) => !/[?&]list=/.test(a.getAttribute('href')) && (a.querySelector('img, yt-image, yt-thumbnail-view-model') || a.id === 'thumbnail') && a.getBoundingClientRect().width > 80)`;
      if (!(await page.evaluate(`!!(${thumb})`))) note('no related video to open: check 3a is skipped');
      else {
        await click(page, thumb, 'a related video');
        await waitFor(page, `new URL(location.href).searchParams.get('v') !== ${JSON.stringify(last.id)}`, 8000);
        await sleep(4000);
        const id = await currentId();
        const drawn = await page.evaluate(`(document.querySelector('ytd-watch-flexy:not([hidden])') || {}).getAttribute?.('video-id') || ''`);
        const spa = (await page.evaluate(`window.__baitlineCheck`)) === 'same document';
        if (spa && id && id !== last.id && drawn === last.id) {
          const link = await page.evaluate(FIND_LINK(DESCRIPTION_ZONE));
          if (!link) note(`${lastLabel}'s page shows no outside link to click: check 3a is skipped`);
          else {
            const t = Date.now();
            await click(page, LINK, `${lastLabel}'s link while the next video loads`);
            const choice = await page.evaluate(CHOICE);
            await sleep(1200);
            check(choice?.shown && leavesSince(t).length === 0 && extraTabs.size === 0, `single-page navigation to a related video: while YouTube still shows ${lastLabel}'s page under the new address, its links stay held`, JSON.stringify({ choice, left: leavesSince(t) }));
            if (choice) await press(page, 'Escape');
          }
        } else if (spa && id && id !== last.id && drawn === id) {
          const s = await settled(id);
          const banner = await page.evaluate(BANNER);
          const kind = s?.state.kind;
          const consistent = kind === 'lure' ? !!banner && !banner.caution && banner.video === id : kind === 'caution' ? !!banner?.caution && banner.video === id : kind === 'clean' ? !banner && !(await page.evaluate(`!!document.querySelector('.baitline-note')`)) : false;
          check(consistent, `single-page navigation to a related video (${kind ?? 'no state'}): no trace of ${lastLabel}, the page shows what the state says`, JSON.stringify({ kind, banner: banner && { ...banner, video: banner.video === id ? 'this video' : banner.video === last.id ? 'THE LURE' : 'another' } }));
        } else check(false, 'single-page navigation to a related video', JSON.stringify({ spa, moved: id !== last.id, drawnIsLure: drawn === last.id, drawnIsNext: drawn === id }));
      }

      await open(last.id);
      await waitFor(page, bannerFor(last.id), 12000);
      await page.evaluate(`window.scrollTo(0, 0); window.__baitlineCheck = 'same document'`);
      const logo = `document.querySelector('ytd-topbar-logo-renderer a#logo, a#logo')`;
      await click(page, logo, 'the YouTube logo');
      await waitFor(page, `location.pathname === '/'`, 8000);
      await sleep(1500);
      const home = await page.evaluate(`({ spa: window.__baitlineCheck === 'same document', path: location.pathname, banners: document.querySelectorAll('.baitline-banner').length, notes: document.querySelectorAll('.baitline-note').length, choices: document.querySelectorAll('.baitline-choice').length, held: document.querySelectorAll('.baitline-held, .baitline-pending').length })`);
      const atHome = await tabState().catch(() => null);
      check(home.spa && home.path === '/' && home.banners + home.notes + home.choices + home.held === 0 && atHome?.state.kind === 'not-video' && atHome.badge === '', `single-page navigation home through the YouTube logo: nothing of ${lastLabel} is left, no badge`, JSON.stringify({ home, state: atHome }));
      await page.evaluate(`history.back()`);
      const back = await waitFor(page, bannerFor(last.id), 12000);
      const again = await settled(last.id);
      const same = (await page.evaluate(`window.__baitlineCheck`)) === 'same document';
      check(back && same && again?.state.kind === 'lure' && again.badge === '!', `back to ${lastLabel} through the single-page app: the warning and the badge come back`, JSON.stringify({ back, same, state: again && { kind: again.state.kind, badge: again.badge } }));
    }

    // 4. Errors, and the locks.
    check(extContexts.size > 0, `the content script's world was watched for errors (${extContexts.size} context(s))`);
    check(extErrors.length === 0, 'the extension logged no error or warning (content script, page bridge, worker)', extErrors.join(' | '));
    check(cdp.refused.length === 0, 'no connection ever reached the refusing proxy (lock 3 never needed)', `${cdp.refused.length} connection(s)`);
    check(downloads.length === 0, 'no download started', downloads.join(', '));
    note(`attempts to leave YouTube, all cancelled before sending: ${leaves.length ? leaves.map((l) => `${l.how} → ${defang(l.host)} (${l.tab})`).join('; ') : 'none'}`);
    note(`other hosts blocked: ${[...blockedHosts].sort((a, b) => b[1] - a[1]).map(([h, n]) => `${defang(h)} ×${n}`).join(', ') || 'none'}`);
    note(`YouTube's own page errors ignored: ${pageErrors}`);
  } finally {
    await cdp.close();
  }
  return results;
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

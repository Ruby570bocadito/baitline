// Checks /app, Baitline on a phone (web/app-page.mjs), in headless Chrome, on the built site served as Vercel serves it with
// its functions (dev/video-preview.mjs: every header of vercel.json, the CSP included; YouTube, X and Bluesky are the
// preview's stand-ins, so nothing leaves this machine and no quota is spent).
//
//   npm run web:build && node dev/app-check.mjs [--lang en|es] [--axe <axe.min.js>] [--out <folder>] [--times] [--headed]
//
// For English and Spanish (--lang checks one; the two can run at the same time):
//   sharing      a video shared from the YouTube app, a browser or a chat is checked at once; only its id is sent; what was
//                shared leaves the address at once and, once the page's service worker is there, never reaches the server
//   answers      bait, one sign, no sign, a message, a command, a site nobody can read, a check that fails and works again
//   the box      a pasted link is checked straight away, a message is read in the page, an empty box says how to paste
//   asking       "What does it ask you to do?" by thumb and by keyboard, with the picture following
//   the group    "Warn your group" hands over a text that never has the link of the video
//   offline      the page opens again without a connection, and a message is still read
//   installing   Chrome finds nothing missing to install it; the button says how, on Android and on an iPhone
//   the screen   nothing wider than it from 320 to 1920 pixels, headlines in two lines, the video never over the words
//   the keyboard every stop of the Tab key can be seen, has a name and shows its focus ring
//   axe          with --axe (axe-core's file: npm i axe-core anywhere outside this repo), every state of the page
//   and          reduced motion, no scripts, no CSP violation, no script error, no request to anywhere else
// Pictures go to --out. Exit code 1 if a check fails.
import { readFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { MANIFEST } from '../web/src/app/address.js';
import { APP } from '../web/src/app/text.js';
import { TRYIT } from '../web/src/content.js';
import { T } from '../web/src/abismo/copy.js';
import { check, done, flag, launch, openTab, option, outFolder, sleep, text } from './chrome.mjs';
import { FAILING, VIDEOS, startVideoPreview } from './video-preview.mjs';

const OUT = outFolder('baitline-app');
const LANGS = option('lang') ? option('lang').split(',') : ['en', 'es'];
const AXE = option('axe') ? readFileSync(option('axe'), 'utf8') : null;
const J = JSON.stringify;
const V = T.check.verdict ?? T.check;
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';

/** The preview behind a door that writes down every address asked for, with the page it says it comes from, and that can be
 *  shut: a phone without a connection. */
async function startDoor() {
  const site = await startVideoPreview({ port: 0 });
  const door = { asked: /** @type {string[]} */ ([]), from: /** @type {string[]} */ ([]), shut: false };
  const server = createServer((req, res) => {
    if (door.shut) return req.socket.destroy();
    door.asked.push(`${req.method} ${req.url}`);
    if (req.headers.referer) door.from.push(req.headers.referer);
    const headers = { ...req.headers, host: `127.0.0.1:${site.port}` };
    if (headers.origin) headers.origin = `http://127.0.0.1:${site.port}`;
    if (headers.referer) headers.referer = headers.referer.replace(/^http:\/\/[^/]+/, `http://127.0.0.1:${site.port}`);
    const inner = request({ host: '127.0.0.1', port: site.port, path: req.url, method: req.method, headers }, (r) => {
      res.writeHead(r.statusCode ?? 502, r.headers);
      r.pipe(res);
    });
    inner.on('error', () => res.destroy());
    req.pipe(inner);
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(null)));
  door.url = `http://127.0.0.1:${/** @type {any} */ (server.address()).port}`;
  door.close = async () => {
    server.closeAllConnections();
    server.close();
    await site.close();
  };
  return /** @type {typeof door & { url: string, close: () => Promise<void> }} */ (door);
}

const say = (name) => `document.documentElement.dataset.say === ${J(name)}`;
const starts = `document.documentElement.dataset.at === 'start'`;
const share = (parts) => `/app?${new URLSearchParams(parts)}`;
const ytApp = (id) => ({ text: `https://youtube.com/watch?v=${id}&si=MadeUpShareCode0` });
/** What reached the server with a query in it, as the address asked for or as the page it came from. */
const told = (door) => [...door.asked, ...door.from].filter((a) => a.includes('?'));
/** The words of the answer that show, in the language of the page. */
const said = text('#answer');
const MESSAGE = 'Free Robux here, password: 1234, turn off your antivirus';
/** The value of an expression once it is true: what a tap sets off may take a moment in a tab that is not in front. */
async function soon(tab, expression, ms = 4000) {
  for (const end = Date.now() + ms; ; await sleep(80)) {
    const v = await tab.evaluate(expression).catch(() => false);
    if (v || Date.now() > end) return v;
  }
}
const has = (selector, words) => `(${text(selector)}).includes(${J(words)})`;
const is = (selector, words) => `(${text(selector)}) === ${J(words)}`;

async function sharing(tab, door, lang) {
  const { go, evaluate, waitFor, log } = tab;
  await go(`${door.url}/app`);
  check(await evaluate(starts), `${lang}: /app opens on its first screen`);
  check((await evaluate(text('#app-h'))) === APP.h[lang].join(' '), `${lang}: in the browser’s language`, await evaluate(text('#app-h')));
  check(await waitFor(`navigator.serviceWorker.ready.then((r) => r.active?.state === 'activated' && !!navigator.serviceWorker.controller)`, `${lang}: the service worker`), `${lang}: its service worker is in charge`);

  // From the YouTube app.
  door.asked.length = door.from.length = 0;
  log.api.video.length = 0;
  const history = await evaluate('history.length');
  await go(door.url + share(ytApp('bltLureVid1')));
  await waitFor(say('lure'), `${lang}: the answer about a lure`);
  const words = await evaluate(said);
  check(words.includes(V.lure[lang]) && words.includes(APP.dont[lang]), `${lang}: a video shared from the YouTube app: looks like bait`, words.slice(0, 80));
  check((await evaluate(`document.querySelectorAll('#answer .signs > li').length`)) >= 5, `${lang}: with its signs`);
  check((await evaluate(text('#catch-says'))).startsWith(VIDEOS.bltLureVid1.title.slice(0, 20)), `${lang}: its title is on the hook`, await evaluate(text('#catch-says')));
  check((await evaluate('location.pathname + location.search + location.hash')) === '/app', `${lang}: what was shared is out of the address`, await evaluate('location.href'));
  check((await evaluate('history.length')) <= history + 1, `${lang}: and adds nothing to go back through`);
  check(log.api.video.length === 1 && log.api.video[0].body === J({ id: 'bltLureVid1' }), `${lang}: only the id is sent`, J(log.api.video.map((r) => r.body)));
  check(door.asked.includes('GET /app') && door.from.length > 0 && !told(door).length, `${lang}: what was shared never reaches the server, in an address or in a Referer`, told(door).join(' '));
  check(await evaluate(`document.activeElement?.id === 'answer'`), `${lang}: a screen reader goes to the answer`);
  await tab.shot(null, `share-lure-${lang}.png`);
  // The words of the other language are already there.
  const other = lang === 'en' ? 'es' : 'en';
  await tab.click(`[data-set-lang="${other}"]`);
  check((await soon(tab, has('#answer', V.lure[other]))) && (await evaluate('document.title')) === APP.docTitle[other], `${lang}: EN | ES changes the answer too`);
  await tab.click(`[data-set-lang="${lang}"]`);
  await evaluate(`localStorage.clear()`);
  await tab.click('#answer .row .btn.quiet');
  check((await soon(tab, starts)) && (await soon(tab, is('#catch-says', APP.bait[lang].split('\n')[0]))), `${lang}: "${APP.another[lang]}" goes back to the first screen`);

  // From a browser, a chat, and a post.
  for (const [what, parts, end] of /** @type {const} */ ([
    ['a browser', { title: `${VIDEOS.bltFairVid1.title} - YouTube`, url: 'https://www.youtube.com/watch?v=bltFairVid1' }, 'clean'],
    ['a chat, with one sign', { text: 'look at this https://youtu.be/bltOneSign1' }, 'one'],
    ['a post nobody has', { url: 'https://x.com/someone/status/1234567890123456789' }, 'error'],
  ])) {
    await go(door.url + share(parts));
    await waitFor(say(end), `${lang}: shared from ${what}`);
  }
  check(!told(door).length, `${lang}: none of them reached the server with what was shared`, told(door).join(' '));
}

async function answers(tab, door, lang) {
  const { go, evaluate, waitFor, log } = tab;
  const open = async (parts, end) => {
    await go(door.url + share(parts));
    await waitFor(say(end), `${lang}: ${J(parts).slice(0, 60)}`);
    return evaluate(said);
  };
  const clean = await open(ytApp('bltFairVid1'), 'clean');
  check(clean.includes(V.clean[lang]) && clean.includes(TRYIT.link.none[lang]), `${lang}: an honest video: no warning signs, and what that does not mean`, clean.slice(0, 60));
  check(!(await evaluate(`!!document.querySelector('#answer .signs')`)), `${lang}: and no sign listed`);
  const one = await open(ytApp('bltOneSign1'), 'one');
  check(one.includes(V.one[lang]) && one.includes(V.oneText[lang]), `${lang}: one sign is not proof`, one.slice(0, 60));

  log.api.video.length = 0;
  const message = await open({ text: MESSAGE }, 'lure');
  check(message.includes(V.lure[lang]) && log.api.video.length === 0, `${lang}: a message is read in the page and never sent`);
  const both = await open({ text: `${MESSAGE} https://youtu.be/bltFairVid1` }, 'lure');
  check(both.includes(APP.cameWith[lang]), `${lang}: a message with the link of an honest video: its words give it away`, both.slice(0, 90));
  const command = await open({ text: T.check.samples.find((s) => s.id === 'command').text.en }, 'lure');
  check(command.includes(V.command[lang]) && !/hxxps?:|https?:/.test(command.replace(/hxxps?:\/\/\S+/g, '')), `${lang}: a command is said in words`, command.slice(0, 70));
  const host = await open({ text: 'https://www.mediafire.com/file/madeup/setup.zip/file' }, 'one');
  check(host.includes('mediafire[.]com'), `${lang}: a link to a file host is one sign, disarmed`, host.slice(0, 80));

  const closed = await open({ text: 'https://vm.tiktok.com/ZNmadeup/' }, 'error');
  check(closed.includes(TRYIT.post.errors.closed.title[lang]('TikTok')) && (await evaluate(`document.querySelectorAll('#answer [data-ask]').length`)) === 14, `${lang}: TikTok cannot be read: say what it asks`);
  const spent = await open(ytApp(FAILING.quota), 'error');
  check(spent.includes(TRYIT.link.errors.daily.title[lang]), `${lang}: the day’s checks are spent, and it says so`);
  const list = await open({ text: 'https://www.youtube.com/playlist?list=PLmadeup' }, 'error');
  check(list.includes(TRYIT.link.errors.notVideo.title[lang]), `${lang}: a playlist is not a video`);

  // A check that fails, and works the second time.
  await open(ytApp(FAILING.broken), 'error');
  log.api.video.length = 0;
  await tab.click('#answer .row .btn');
  for (const end = Date.now() + 5000; !log.api.video.length && Date.now() < end; ) await sleep(50);
  check(log.api.video.length === 1 && (await soon(tab, say('error'))), `${lang}: "${APP.again[lang]}" asks again`);
}

async function box(tab, door, lang) {
  const { go, evaluate, waitFor, log } = tab;
  await go(`${door.url}/app`);
  check((await evaluate(text('#go'))) === APP.paste[lang], `${lang}: an empty box offers to paste`);
  log.api.video.length = 0;
  await tab.paste('#field', 'https://youtu.be/bltLureVid1?si=abc&t=12');
  await waitFor(say('lure'), `${lang}: a pasted link`);
  check(log.api.video.length === 1 && log.api.video[0].body === J({ id: 'bltLureVid1' }), `${lang}: a pasted link is checked at once, and only its id is sent`);
  await tab.click('#answer .row .btn.quiet');
  check(await soon(tab, `${starts} && document.querySelector('#field').value === ''`), `${lang}: the box is empty again`);
  await soon(tab, starts);
  // Written by hand, letter by letter, nothing is checked until it is asked for.
  await evaluate(`(() => { const f = document.querySelector('#field'); f.focus(); for (const c of ${J('free robux')}) { f.value += c; f.dispatchEvent(new InputEvent('input', { data: c, inputType: 'insertText', bubbles: true })); } })()`);
  check(await soon(tab, is('#go', APP.look[lang])), `${lang}: with something in it, the button checks it`);
  check(await evaluate(starts), `${lang}: what is written by hand waits for the button`);
  await tab.key('Enter', 13);
  await waitFor(say('clean'), `${lang}: a typed message`);
  await tab.click('#answer .row .btn.quiet');
  await soon(tab, starts);
  // The keyboard's own clipboard bar: the whole text arrives at once, with no paste event.
  log.api.video.length = 0;
  await evaluate(`document.querySelector('#field').focus()`);
  await tab.s('Input.insertText', { text: 'https://youtu.be/bltLureVid1?si=abc' });
  await waitFor(say('lure'), `${lang}: a link pasted by the keyboard`);
  check(log.api.video.length === 1, `${lang}: a link pasted from the keyboard’s own bar is checked at once too`);
  await tab.click('#answer .row .btn.quiet');
  // The person says no to the clipboard: the page says how to do it by hand.
  await evaluate(`navigator.clipboard.readText = () => Promise.reject(new Error('no'))`);
  await tab.click('#go');
  check(await soon(tab, `!document.querySelector('#by-hand').hidden && document.activeElement?.id === 'field'`), `${lang}: without the clipboard, it says how to paste by hand`);
  await evaluate(`navigator.clipboard.readText = () => Promise.resolve('https://youtu.be/bltFairVid1')`);
  await tab.click('#go');
  await waitFor(say('clean'), `${lang}: the Paste button`);
  await tab.click('#answer .row .btn.quiet');
  await tab.click('#example');
  await waitFor(say('lure'), `${lang}: the example`);
  check(await soon(tab, is('#catch-from', APP.madeUp[lang])), `${lang}: the example says that it is made up`);
}

async function asking(tab, door, lang) {
  const { go, evaluate, waitFor } = tab;
  await go(`${door.url}/app`);
  await tab.click('#no-link');
  await waitFor(say('idle'), `${lang}: what does it ask`);
  check(await soon(tab, is('#answer h1', TRYIT.asks.legend[lang])), `${lang}: "${APP.noLink[lang]}" opens the questions`);
  await tab.click('[data-ask]:not(:checked)');
  await tab.click('.ask:nth-child(2) input');
  await tab.click('.ask:nth-child(3) input');
  await waitFor(say('lure'), `${lang}: two bad things`);
  check(await evaluate(`(() => { const b = document.querySelector('.see'); const r = b.getBoundingClientRect(); return !b.hidden && r.bottom <= innerHeight && r.top >= 0; })()`), `${lang}: the answer stays at hand at the foot of the screen`);
  await tab.shot(null, `asks-${lang}.png`);
  await tab.click('.see');
  await sleep(700);
  check(await soon(tab, `(() => { const t = document.querySelector('.asks-answer').getBoundingClientRect().top; return t > -4 && t < 200 && getComputedStyle(document.querySelector('.see')).visibility === 'hidden'; })()`), `${lang}: and leads to it`);
  check((await evaluate(`document.querySelectorAll('.whys li').length`)) === 3, `${lang}: with a reason for each thing chosen`);
  await evaluate(`[...document.querySelectorAll('[data-ask]')].at(-1).click()`);
  await waitFor(say('clean'), `${lang}: none of these`);
  check((await evaluate(`[...document.querySelectorAll('[data-ask]')].filter((i) => i.checked).length`)) === 1, `${lang}: "none of these" is alone`);
  // By keyboard.
  await go(`${door.url}/app?new=1#asks`); // the query makes it a page loaded anew, not a jump inside the one open
  await evaluate(`document.querySelector('[data-ask]').focus()`);
  await tab.key(' ', 32);
  check(await evaluate(`document.querySelector('[data-ask]').checked && document.documentElement.dataset.say !== 'idle'`), `${lang}: the keyboard chooses too`);
}

async function group(tab, door, lang) {
  const { go, evaluate, waitFor } = tab;
  await go(door.url + share(ytApp('bltLureVid1')));
  await waitFor(say('lure'), `${lang}: a lure`);
  await evaluate(`window.__told = []; navigator.share = (d) => { __told.push(d); return Promise.resolve(); }`);
  await tab.click('#answer .row .btn');
  await soon(tab, 'window.__told.length > 0');
  const [told] = await evaluate('window.__told');
  check(told?.url === 'https://baitline.vercel.app/app' && told.text.includes('Fortnite Hack 2026'), `${lang}: "${APP.warn.button[lang]}" opens the Share menu with the title`, told?.text);
  check(!/youtu|bltLureVid1|https?:/.test(told?.text ?? 'https:'), `${lang}: and never the link of the video`);
  await evaluate(`navigator.share = undefined; navigator.clipboard.writeText = (t) => { __told.push(t); return Promise.resolve(); }`);
  await tab.click('#answer .row .btn');
  check((await soon(tab, is('.told', APP.warn.copied[lang]))) && (await evaluate('window.__told[1]')).endsWith('https://baitline.vercel.app/app'), `${lang}: without a Share menu, it is copied, and it says so`);
}

async function offline(tab, door, lang) {
  const { go, evaluate, waitFor } = tab;
  await go(`${door.url}/app`);
  await waitFor(`navigator.serviceWorker.ready.then(() => !!navigator.serviceWorker.controller)`, `${lang}: the service worker`);
  door.shut = true;
  await go(door.url + share({ text: MESSAGE }));
  await waitFor(say('lure'), `${lang}: a message without a connection`);
  check((await evaluate(said)).includes(V.lure[lang]), `${lang}: without a connection it opens, and a message is still read`);
  check(await evaluate(`document.fonts.check('700 20px "Google Sans Flex"') || [...document.fonts].some((f) => f.status === 'loaded')`), `${lang}: with its own letters`);
  await go(door.url + share(ytApp('bltFairVid1')));
  await waitFor(say('error'), `${lang}: a video without a connection`);
  const words = await evaluate(said);
  check([TRYIT.link.errors.offline, TRYIT.link.errors.generic].some((e) => words.includes(e.title[lang])), `${lang}: a video needs one, and it says so`, words.slice(0, 60));
  await tab.shot(null, `offline-${lang}.png`);
  door.shut = false;
  tab.log.errors.length = 0; // the refused connections are the point
}

async function installing(cdp, tab, door, lang) {
  const { go, evaluate, s } = tab;
  // Chrome's own offer is written down and kept from the page: its window to install would stop every tab of the check.
  const OFFER = `addEventListener('beforeinstallprompt', (e) => { if (e.isTrusted) { window.__offered = true; e.preventDefault(); e.stopImmediatePropagation(); } }, true)`;
  await s('Page.addScriptToEvaluateOnNewDocument', { source: OFFER });
  await go(`${door.url}/app`);
  const { url, errors } = await s('Page.getAppManifest');
  check(url.endsWith(MANIFEST[lang]) && errors.length === 0, `${lang}: Chrome reads the manifest of its language without a complaint`, `${url} ${J(errors)}`);
  const { installabilityErrors } = await s('Page.getInstallabilityErrors');
  // A headless window is a private one: that is the only thing Chrome may say.
  const missing = installabilityErrors.filter((e) => e.errorId !== 'in-incognito');
  const offered = await soon(tab, 'window.__offered === true', 2500);
  check(missing.length === 0, `${lang}: nothing is missing to install it`, missing.length ? J(missing) : offered ? 'Chrome offers it' : 'Chrome has not offered it yet');
  check(await evaluate(`document.querySelector('#put').offsetParent !== null && document.querySelector('.scan').offsetParent === null`), `${lang}: a phone gets a button`);
  await tab.click('#put');
  check(await soon(tab, is('#put-how', APP.put.menu[lang])), `${lang}: which says how when the browser has not offered it`, await evaluate(text('#put-how')));
  await tab.click('#put');
  await soon(tab, `document.querySelector('#put').getAttribute('aria-expanded') === 'false'`);
  // The browser offers it: the button asks.
  await evaluate(`(() => { const e = new Event('beforeinstallprompt', { cancelable: true }); e.prompt = () => (window.__asked = true); e.userChoice = Promise.resolve({ outcome: 'accepted' }); dispatchEvent(e); })()`);
  await tab.click('#put');
  check((await soon(tab, 'window.__asked === true')) && (await soon(tab, is('.put-done', APP.put.done[lang]))), `${lang}: when it has, the button installs it and says what to do next`);

  const phone = async (what, before) => {
    const t = await openTab(cdp, door.url, { width: 390, height: 844, mobile: true, out: OUT });
    await t.s('Page.addScriptToEvaluateOnNewDocument', { source: OFFER });
    await before(t);
    await t.go(`${door.url}/app`);
    await sleep(500);
    await t.shot(null, `${what}-${lang}.png`);
    return t;
  };
  const apple = await phone('iphone', (t) => t.s('Emulation.setUserAgentOverride', { userAgent: IPHONE, platform: 'iPhone' }));
  check((await apple.evaluate(text('#app-h'))) === APP.hIphone[lang].join(' '), `${lang}: an iPhone is told to paste the link`, await apple.evaluate(text('#app-h')));
  check(await apple.evaluate(`document.querySelector('.menu-part').offsetParent === null`), `${lang}: and is promised no Share menu`);
  await apple.click('#put');
  check(await soon(apple, is('#put-how', APP.put.iphone[lang])), `${lang}: its button says how it is done there`);
  await apple.noTrouble(`${lang}, iPhone`);
  await apple.close();
  const app = await phone('installed', (t) => t.s('Page.addScriptToEvaluateOnNewDocument', { source: `Object.defineProperty(navigator, 'standalone', { value: true })` }));
  check(await app.evaluate(`[...document.querySelectorAll('.get, .scan, .menu-part')].every((e) => e.offsetParent === null) && !!document.querySelector('#box').offsetParent`), `${lang}: once installed, it does not offer to install itself`);
  await app.noTrouble(`${lang}, installed`);
  await app.close();
}

/** Nothing wider than the screen, short headlines, and the video never over the words. */
async function screens(cdp, door, lang) {
  const sizes = [[320, 640], [360, 740], [390, 844], [430, 932], [768, 1024], [844, 390], [1024, 768], [1366, 768], [1536, 864], [1920, 1080]];
  await Promise.all(
    sizes.map(async ([width, height]) => {
      const mobile = width < 900;
      const t = await openTab(cdp, door.url, { width, height, mobile, calm: true, out: OUT });
      const at = `${lang}, ${width} × ${height}`;
      const wrong = [];
      for (const [name, path, end] of [['start', '/app', starts], ['lure', share(ytApp('bltLureVid1')), say('lure')], ['clean', share(ytApp('bltFairVid1')), say('clean')], ['asks', '/app?new=1#asks', say('idle')]]) {
        await t.go(door.url + path);
        await t.waitFor(end, `${at}: ${name}`);
        await sleep(350);
        const seen = await t.evaluate(`(() => {
          const box = (s) => document.querySelector(s).getBoundingClientRect();
          const h = [...document.querySelectorAll('.say h1')].find((e) => e.offsetParent);
          const c = box('.catch'), s = box('.say'), scene = box('.scene'), words = [...document.querySelectorAll('.say h1, .say p, .say .btn')].filter((e) => e.offsetParent && !e.closest('.visually-hidden')).map((e) => e.getBoundingClientRect());
          const over = words.some((w) => w.left < c.right && w.right > c.left && w.top < c.bottom && w.bottom > c.top);
          return { wide: document.documentElement.scrollWidth > innerWidth, lines: Math.round(h.getBoundingClientRect().height / parseFloat(getComputedStyle(h).lineHeight)), over, off: c.left < 0 || c.right > innerWidth || c.top < 40 || c.bottom > scene.bottom + 1, eye: document.querySelector('.scene').classList.contains('glare') };
        })()`);
        if (seen.wide) wrong.push(`${name}: wider than the screen`);
        if (seen.lines > 2) wrong.push(`${name}: a headline of ${seen.lines} lines`);
        if (seen.over) wrong.push(`${name}: the video over the words`);
        if (seen.off) wrong.push(`${name}: the video off the picture`);
        if (name === 'lure' && !seen.eye) wrong.push('lure: the light is not on the anglerfish');
        if (width === 1536 || width === 844) await t.shot(null, `${width}-${name}-${lang}.png`);
      }
      check(wrong.length === 0, `${at}: everything in its place`, wrong.join('; '));
      if (width === 1536) {
        await t.go(`${door.url}/app`);
        check(await t.evaluate(`document.querySelector('.scan').offsetParent !== null && document.querySelector('.get').offsetParent === null`), `${lang}: a computer gets the QR code instead of the button`);
      }
      await t.noTrouble(at);
      await t.close();
    }),
  );
}

/** Tab, from the top of the page to its end, on the first screen and with an answer. */
async function keyboard(cdp, door, lang) {
  const states = /** @type {const} */ ([['start', '/app', starts], ['a lure', share(ytApp('bltLureVid1')), say('lure')], ['what it asks', '/app?new=1#asks', say('idle')]]);
  await Promise.all(
    [[390, 844], [1366, 768]].flatMap(([width, height]) =>
      states.map(async ([name, path, end]) => {
        const where = `${lang}, Tab key, ${name}, ${width}px`;
        const t = await openTab(cdp, door.url, { width, height, calm: true, out: OUT });
        await t.go(door.url + path);
        await t.waitFor(end, where);
        await t.evaluate(`(document.activeElement?.blur(), scrollTo(0, 0), getSelection().removeAllRanges())`);
        const stops = [], bad = [];
        for (let i = 0; i < 60; i++) {
          await t.key('Tab', 9);
          const at = await t.evaluate(`(async () => {
            const e = document.activeElement;
            if (!e || e === document.body) return null;
            for (let y = NaN, i = 0; i < 25 && y !== e.getBoundingClientRect().top; i++) { y = e.getBoundingClientRect().top; await new Promise((ok) => setTimeout(ok, 30)); }
            const seen = [e, e.closest('.ask'), e.closest('.box')].filter(Boolean);
            const b = seen.map((x) => x.getBoundingClientRect()).sort((a, b) => b.width * b.height - a.width * a.height)[0];
            const ring = seen.some((x) => { const s = getComputedStyle(x); return s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2; });
            const name = (e.innerText || e.getAttribute('aria-label') || e.labels?.[0]?.innerText || '').replace(/\\s+/g, ' ').trim();
            const x = Math.max(1, Math.min(innerWidth - 2, b.left + b.width / 2)), y = Math.max(1, Math.min(innerHeight - 2, b.top + b.height / 2)), hit = document.elementFromPoint(x, y);
            return { id: e.id || e.href || e.dataset.ask || name, name: name.slice(0, 40), ring, y: Math.round(b.top), h: Math.round(b.height), w: Math.round(b.width), free: seen.some((s) => s === hit || s.contains(hit) || hit?.contains(s)) };
          })()`);
          if (!at || (stops.length && at.id === stops[0].id)) break;
          stops.push(at);
          if (!at.ring) bad.push(`${at.name || at.id}: no focus ring`);
          if (!at.name) bad.push(`${at.id}: no name`);
          if (at.w < 24 || at.h < 24) bad.push(`${at.name}: ${at.w} × ${at.h}`);
          if (at.y < -4 || at.y + Math.min(at.h, 40) > height) bad.push(`${at.name}: out of view at ${at.y}px`);
          if (!at.free) bad.push(`${at.name}: something lies on it`);
        }
        check(bad.length === 0 && stops.length > 6, `${where}: ${stops.length} stops, each one seen, named and with its focus ring`, bad.slice(0, 5).join(' · '));
        await t.close();
      }),
    ),
  );
}

async function audit(cdp, door, lang) {
  const states = /** @type {const} */ ([
    ['start', '/app', starts],
    ['a lure', share(ytApp('bltLureVid1')), say('lure')],
    ['one sign', share(ytApp('bltOneSign1')), say('one')],
    ['no signs', share(ytApp('bltFairVid1')), say('clean')],
    ['a site nobody can read', share({ text: 'https://vm.tiktok.com/ZNmadeup/' }), say('error')],
    ['what it asks', '/app?new=1#asks', say('idle')],
  ]);
  await Promise.all(
    [{ width: 390, height: 844, mobile: true }, { width: 1366, height: 768 }].map(async (size) => {
      const t = await openTab(cdp, door.url, { ...size, calm: true, out: OUT });
      const wrong = [], unsure = new Set();
      let passes = 0;
      for (const [name, path, end] of states) {
        await t.go(door.url + path);
        await t.waitFor(end, `${lang} axe: ${name}`);
        await t.evaluate(AXE);
        if (name === 'what it asks') await t.evaluate(`[...document.querySelectorAll('[data-ask]')].slice(1, 4).forEach((i) => i.click())`);
        await t.evaluate(`document.querySelectorAll('details').forEach((d) => { d.open = true; })`);
        await sleep(400);
        const r = await t.evaluate(`axe.run(document, { resultTypes: ['violations', 'incomplete'] }).then((r) => ({ bad: r.violations.map((v) => v.id + ' (' + v.impact + '): ' + v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(', ')), unsure: r.incomplete.map((v) => v.id), passes: r.passes.length }))`);
        wrong.push(...r.bad.map((b) => `${name}: ${b}`));
        r.unsure.forEach((u) => unsure.add(u));
        passes = Math.max(passes, r.passes);
      }
      check(wrong.length === 0, `${lang} axe, ${size.width}px, ${states.length} states: up to ${passes} rules pass, none fails`, wrong.length ? wrong.slice(0, 6).join(' · ') : unsure.size ? `to look at: ${[...unsure].join(', ')}` : '');
      await t.close();
    }),
  );
}

async function plain(cdp, door, lang) {
  const t = await openTab(cdp, door.url, { width: 390, height: 844, mobile: true, scripts: false, out: OUT });
  await t.go(`${door.url}/app`);
  await t.shot(null, `no-scripts-${lang}.png`);
  await t.s('Emulation.setScriptExecutionDisabled', { value: false });
  const seen = await t.evaluate(`({ h: document.querySelector('#app-h').offsetParent !== null, dead: [...document.querySelectorAll('.say button, .say input, .say summary')].filter((e) => e.offsetParent).length })`);
  check(seen.h && seen.dead === 0, `${lang}: without scripts it says what it is, and has nothing to press that does nothing`, J(seen));
  await t.close();
}

for (const lang of LANGS) {
  const door = await startDoor();
  const cdp = await launch(lang);
  try {
    // One tab after the other where they share the door's record or shut it; the rest at the same time.
    const quiet = /favicon|\/api\/(?:video|post)/;
    const phone = () => openTab(cdp, door.url, { width: 390, height: 844, mobile: true, quiet, out: OUT });
    const run = async (name, fn) => {
      const since = Date.now();
      const tab = await phone();
      await fn(tab);
      await tab.noTrouble(`${lang}, ${name}`);
      await tab.close();
      if (flag('times')) console.log(`-- ${lang}, ${name}: ${((Date.now() - since) / 1000).toFixed(1)} s`);
    };
    await run('sharing', (t) => sharing(t, door, lang));
    await Promise.all([
      run('answers', (t) => answers(t, door, lang)),
      run('the box', (t) => box(t, door, lang)),
      (async () => {
        await run('asking', (t) => asking(t, door, lang));
        await run('the group', (t) => group(t, door, lang));
      })(),
      (async () => {
        await run('installing', (t) => installing(cdp, t, door, lang));
        await plain(cdp, door, lang);
      })(),
    ]);
    await screens(cdp, door, lang);
    await keyboard(cdp, door, lang);
    if (AXE) await audit(cdp, door, lang);
    await run('offline', (t) => offline(t, door, lang));
  } finally {
    await cdp.close();
    await door.close();
  }
}
done();

// The script of /app (bundled to /app/page.js by web/app-page.mjs, loaded at the end of <body>). It gets what an app shared,
// or what was pasted, and says whether it looks like bait:
//   a video on YouTube, or a post on X or Bluesky   only its id goes to /api/video or /api/post, as on the home page
//   a message, a title, a description                read here by the census's rules, never sent
//   a link nobody can read from outside              "What does it ask you to do?" (src/asks.ts), answered here
// What was shared arrives in the page's own address: it is read and taken out of it at once, and the service worker
// (worker.js) keeps that address from ever reaching the server. Nothing is stored but the EN | ES choice.
// Everything is built with DOM nodes and textContent: titles, quotes and messages are untrusted text. Every text is written
// in both languages and the stylesheet shows one, so the EN | ES switch redraws nothing. The picture is scene.js.
import WORDS from 'virtual:app-words';
import { orderSignals, reasonKey } from '../../../extension/src/logic.ts';
import { ASKS, combine, toggle } from '../../../src/asks.ts';
import { readText } from '../abismo/lib/read-text.js';
import { iconPath } from '../ask-icons.js';
import { TRYIT } from '../content.js';
import { rememberLang } from '../lang-pick.js';
import { calm } from '../shell/motion.js';
import { SITE, messageKey, needsAsks, whyNot } from '../video/check-state.js';
import { checkPost, checkVideo } from '../video/client.js';
import { MANIFEST, sharedIn } from './address.js';
import { makeScene } from './scene.js';
import { readShared, short, wordsSayMore } from './shared.js';
import { ADDRESS, APP } from './text.js';

const html = document.documentElement;
const LANGS = /** @type {const} */ (['en', 'es']);
/** @returns {'en' | 'es'} */
const lang = () => (html.dataset.lang === 'es' ? 'es' : 'en');
const $ = (/** @type {string} */ sel) => /** @type {any} */ (document.querySelector(sel));
const sleep = (/** @type {number} */ ms) => new Promise((ok) => setTimeout(ok, ms));
const { verdict: V, reasons: REASONS } = WORDS;
const { link: L, post: P, asks: Q } = TRYIT;
/** The shortest time the light looks at a video, so an answer is seen being found. */
const LOOK = 650;

/** A DOM element; strings among the children become text nodes (never HTML). */
function h(/** @type {string} */ tag, /** @type {Record<string, any>} */ props = {}, /** @type {any[]} */ ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children.flat(4)) if (c !== null && c !== undefined && c !== false && c !== '') el.append(c);
  return el;
}
/** A text in both languages; one that names something is a function of it. */
const two = (/** @type {any} */ v, /** @type {any[]} */ ...named) =>
  LANGS.map((l) => h('span', { 'data-l': l, lang: l }, typeof v[l] === 'function' ? v[l](...named) : v[l]));
const button = (/** @type {any} */ words, /** @type {() => void} */ onclick, cls = 'btn') => h('button', { type: 'button', class: cls, onclick }, two(words));
function askIcon(/** @type {string} */ name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  svg.setAttribute('class', 'ask-i');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  path.setAttribute('d', iconPath(name));
  svg.append(path);
  return svg;
}

const answer = $('#answer');
const field = $('#field');
const go = $('#go');
const status = $('#status');
const scene = makeScene($('#scene'));

// --- language --------------------------------------------------------------------------------------------------------

function showLang(/** @type {'en' | 'es'} */ l) {
  html.lang = l;
  html.dataset.lang = l;
  document.title = html.dataset[l === 'es' ? 'titleEs' : 'titleEn'] ?? document.title;
  for (const b of document.querySelectorAll('[data-set-lang]')) b.setAttribute('aria-pressed', String(/** @type {HTMLElement} */ (b).dataset.setLang === l));
  const link = document.querySelector('link[rel="manifest"]');
  if (link && link.getAttribute('href') !== MANIFEST[l]) link.setAttribute('href', MANIFEST[l]);
}
for (const b of document.querySelectorAll('[data-set-lang]')) {
  b.addEventListener('click', () => {
    const l = /** @type {HTMLElement} */ (b).dataset.setLang === 'es' ? 'es' : 'en';
    rememberLang(l);
    showLang(l);
  });
}
showLang(lang());

/** Says something to screen readers: a new text after a beat, so the same words twice are read twice. */
function announce(/** @type {any} */ words, /** @type {any[]} */ ...named) {
  status.replaceChildren();
  setTimeout(() => status.replaceChildren(...two(words, ...named)), 60);
}

// --- what hangs from the rod ----------------------------------------------------------------------------------------

const catchFrom = $('#catch-from');
const catchSays = $('#catch-says');
const MESSAGES = new Set([APP.from.words, APP.from.command, ...Object.values(SITE)]);
const first = { from: [...catchFrom.childNodes], says: [...catchSays.childNodes] };
/** The card: where it comes from and its words, or a text of the site in both languages. Without them, the made-up video of
 *  the first screen; a "?" stands for something Baitline has not seen. */
function hang(/** @type {any} */ from, /** @type {any} */ says = '') {
  catchFrom.replaceChildren(...(!from ? first.from : typeof from === 'string' ? [from] : two(from)));
  catchSays.replaceChildren(...(!from ? first.says : typeof says === 'string' ? [short(says)] : two(says)));
  catchSays.classList.toggle('unknown', says === '?');
  catchFrom.parentElement.dataset.kind = from === APP.from.seen ? 'seen' : MESSAGES.has(from) ? 'words' : 'video';
}

// --- the answer -------------------------------------------------------------------------------------------------------

const now = { turn: 0, stop: /** @type {AbortController | null} */ (null), parts: /** @type {any} */ (null) };

/** Puts an answer on the page. `say` and `mood` are the picture's (scene.js). */
function show(/** @type {string} */ say, /** @type {string} */ mood, /** @type {any[]} */ ...nodes) {
  html.dataset.at = 'answer';
  html.dataset.say = say;
  answer.replaceChildren(...nodes.flat(3).filter(Boolean));
  scene.say(say, mood);
}
/** The answer is read from its top, whether it was found with a tap or from the Share menu. */
function read() {
  scrollTo({ top: 0, behavior: calm() ? 'auto' : 'smooth' });
  answer.focus({ preventScroll: true });
}

const signsOf = (/** @type {{ quote: string | null, reason: string }[]} */ signs) =>
  h('ul', { class: 'signs' }, signs.map((s) => h('li', {}, s.quote && h('q', {}, breaks(s.quote)), h('span', {}, two({ en: REASONS.en[s.reason], es: REASONS.es[s.reason] })))));
/** A quote, which may break after each slash of an address and not in the middle of a word. */
const breaks = (/** @type {string} */ s) => s.split('/').flatMap((t, i) => (i ? ['/', document.createElement('wbr'), t] : [t]));
const already = () => h('a', { class: 'link', href: '/check' }, two(APP.already));
const another = (cls = 'btn quiet') => button(APP.another, home, cls);
const sayAsks = (cls = 'btn') => button(APP.sayAsks, () => asks(null, true), cls);
const row = (/** @type {any[]} */ ...kids) => h('div', { class: 'row' }, kids);
/** The title of what was checked is drawn on the card; here it is for whoever cannot see it. */
const about = (/** @type {any} */ label, /** @type {string} */ words) => words && h('p', { class: 'visually-hidden' }, two(label), ' ', words);

/** "Warn your group", and where it says that the text is copied. */
function warnRow(/** @type {(l: 'en' | 'es') => string} */ text) {
  const told = h('p', { class: 'told', role: 'status' });
  return [row(button(APP.warn.button, () => warn(text(lang()), told)), another()), told];
}

/** "Looks like bait", one sign or none: the same for a video, a post and a text. */
function verdictNodes(/** @type {{ verdict: string, signs: any[], title: string, label: any, none: any, note?: any, first?: any }} */ a) {
  const { verdict, signs, title } = a;
  const head = [h('h1', {}, two(verdict === 'lure' ? V.lure : verdict === 'clean' ? V.clean : V.one)), about(a.label, title)];
  if (verdict === 'lure') {
    const count = { en: `${TRYIT.found.en(signs.length, verdict)}.`, es: `${TRYIT.found.es(signs.length, verdict)}.` };
    return [head, h('p', { class: 'count' }, two(count), ' ', h('span', { class: 'whole' }, two(APP.dont))), a.first, a.note && h('p', {}, two(a.note)), signsOf(signs), warnRow((l) => APP.warn.text[l](short(title, 100), signs.length)), already()];
  }
  if (verdict === 'suspicious') return [head, h('p', {}, two(V.oneText)), a.note && h('p', {}, two(a.note)), signsOf(signs), row(sayAsks(), another()), already()];
  return [head, h('p', {}, two(a.none)), a.note && h('p', {}, two(a.note)), row(sayAsks(), another())];
}
const LOOKS = /** @type {const} */ ({ lure: ['lure', 'alarmed'], suspicious: ['one', 'doubt'], clean: ['clean', 'curious'] });

/** The answer of the server about a video or a post. */
function linkAnswer(/** @type {any} */ of, /** @type {any} */ out) {
  const post = of.of === 'post';
  const ids = orderSignals(out.signals.map((/** @type {any} */ s) => s.id));
  const signs = ids.map((id) => {
    const { quote } = out.signals.find((/** @type {any} */ s) => s.id === id);
    return { quote, reason: quote ? reasonKey(id, quote, ids) : `signal_${id}` };
  });
  const title = post ? out.excerpt : out.title;
  hang(post ? of.site : APP.from.video, title);
  const [say, mood] = LOOKS[/** @type {keyof typeof LOOKS} */ (out.verdict)];
  show(say, mood, verdictNodes({
    verdict: out.verdict, signs, title, label: post ? P.label : L.video, none: post ? P.none : L.none,
    note: of.site === SITE.x && out.verdict !== 'lure' ? P.xLinks : null,
  }));
}

/** The answer about words read here: a message, a description, a command, or the example. */
function wordsAnswer(/** @type {any} */ r, /** @type {string} */ says, /** @type {{ from?: any, note?: any }} */ { from = APP.from.words, note } = {}) {
  const c = r.command;
  hang(c ? APP.from.command : from, c ? c.quote : says);
  // A command says what it would do; a well-known one is a warning only when nothing else is.
  if (c && (c.known ? !r.ids.length : r.ids.includes('run_command'))) {
    const rest = r.signs.filter((/** @type {any} */ s) => s.id !== 'run_command');
    const steps = h('div', { class: 'signs' }, h('q', {}, breaks(c.quote)), h('ul', { class: 'steps' }, c.steps.map((/** @type {any} */ s) => h('li', {}, two(s)))));
    show(c.known ? 'one' : 'lure', c.known ? 'doubt' : 'alarmed',
      h('h1', {}, two(c.known ? V.known : V.command)), h('p', {}, two(c.known ? V.knownText : V.commandText)), steps, rest.length > 0 && signsOf(rest),
      h('p', {}, h('b', {}, two(c.known ? V.knownEnd : V.commandEnd))), c.known ? row(another('btn')) : [warnRow((l) => APP.warn.command[l]), already()]);
    return;
  }
  const [say, mood] = LOOKS[/** @type {keyof typeof LOOKS} */ (r.verdict)];
  show(say, mood, verdictNodes({ verdict: r.verdict, signs: r.signs, title: says, label: from, none: APP.wordsNone, note }));
}

/** Why there is no answer, and the way on: say what it asks, or try again. */
function errorAnswer(/** @type {any} */ of) {
  const state = { status: 'error', ...of };
  const key = messageKey(state);
  const m = (state.of === 'post' ? P : L).errors[key];
  const says = [h('h1', {}, two(m.title, state.site)), h('p', { class: 'message' }, two(m.body, state.site))];
  if (needsAsks(state)) return asks(says);
  const retry = ['rate', 'offline', 'generic'].includes(key);
  const wrong = ['notVideo', 'notPost', 'notLink', 'empty'].includes(key);
  if (retry) show('error', 'doubt', says, row(button(APP.again, () => look(now.parts)), sayAsks('btn quiet')), another('link'));
  else show('error', 'doubt', says, row(!wrong && sayAsks(), another(wrong ? 'btn' : 'btn quiet')));
}

/** "What does it ask you to do?": under a message (`says`), about the video that is already on the hook (`keep`), or about
 *  something Baitline has not seen. The picture says how bad it is. */
function asks(/** @type {any} */ says = null, keep = false) {
  now.stop?.abort();
  now.turn++;
  /** @type {any[]} */
  let chosen = [];
  const out = h('div', { class: 'asks-answer', tabindex: '-1' });
  const see = h('button', { type: 'button', class: 'see', hidden: true, onclick: () => { out.focus({ preventScroll: true }); out.scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' }); } });
  const say = (/** @type {string} */ to, /** @type {string} */ mood) => { html.dataset.say = to; scene.say(to, mood); };
  const update = () => {
    const a = combine(chosen);
    if (!says && !keep) hang(APP.from.seen, ASKS.find((x) => x.id === chosen.at(-1))?.label ?? '?'); // what it asks, on the hook
    see.hidden = !a;
    if (!a) {
      out.replaceChildren();
      say(says ? 'error' : 'idle', 'focus');
      return;
    }
    const [to, mood] = LOOKS[/** @type {const} */ ({ stop: 'lure', careful: 'suspicious', none: 'clean' })[a.level]];
    say(to, mood);
    see.replaceChildren(h('b', {}, two(a.title)), h('span', {}, two(Q.see)));
    out.replaceChildren(
      h('h2', {}, two(a.title)), h('p', {}, two(a.lead)),
      h('ul', { class: 'whys' }, a.asks.map((x) => h('li', {}, askIcon(x.icon), h('span', {}, two(x.why))))),
      h('h3', {}, two(a.level === 'none' ? Q.next : Q.instead)),
      h('ul', { class: 'advice' }, a.advice.map((t) => h('li', {}, two(t)))),
      row(another('btn')), a.level === 'none' ? '' : already(),
    );
  };
  const tiles = ASKS.map((a) => {
    const box = h('input', { type: 'checkbox', 'data-ask': a.id });
    box.addEventListener('change', () => {
      chosen = toggle(chosen, a.id);
      for (const t of tiles) {
        const on = chosen.includes(/** @type {any} */ (t.firstChild).dataset.ask);
        /** @type {any} */ (t.firstChild).checked = on;
        t.classList.toggle('on', on);
      }
      update();
    });
    return h('label', { class: 'ask' }, box, askIcon(a.icon), h('span', {}, two(a.label)));
  });
  if (!says && !keep) hang(APP.from.seen, '?');
  show(says ? 'error' : 'idle', 'focus',
    says ?? h('h1', {}, two(Q.legend)),
    h('fieldset', {}, h('legend', says ? {} : { class: 'visually-hidden' }, two(Q.legend)), h('p', { class: 'hint' }, two({ en: `${Q.hint.en}. ${Q.stays.en}`, es: `${Q.hint.es}. ${Q.stays.es}` })), h('div', { class: 'asks' }, tiles)),
    see, out);
  // The bar at the foot leads to the answer, so it goes once the answer is on the screen.
  new IntersectionObserver(([e]) => see.classList.toggle('there', e.isIntersecting), { rootMargin: '0px 0px -30% 0px' }).observe(out);
  read();
}

/** Looks at what was shared or pasted. */
async function look(/** @type {{ title?: string, text?: string, url?: string }} */ parts) {
  now.stop?.abort();
  const stop = new AbortController();
  const turn = ++now.turn;
  Object.assign(now, { stop, parts });
  const { target, words, says, host } = readShared(parts);
  if (target.kind === 'empty' && !words) return home();
  const alarm = !!words && words.verdict !== 'clean';
  if (target.kind !== 'video' && target.kind !== 'post') {
    scene.cast();
    const from = target.kind === 'not-video' ? APP.from.video : host && !says ? APP.from.link : APP.from.words;
    if (words && (alarm || target.kind === 'not-link')) wordsAnswer(words, says || host, { from });
    else {
      const why = whyNot(target);
      hang(why.site ?? from, says || host);
      errorAnswer(why);
    }
    return read();
  }
  const of = target.kind === 'post' ? { of: 'post', site: SITE[target.post.platform] } : { of: 'video' };
  const asking = of.of === 'post' ? P.asking : L.asking;
  hang(of.site ?? APP.from.video, says);
  scene.cast();
  show('checking', 'focus', h('h1', {}, two(APP.looking)), h('p', {}, two(asking, of.site)));
  read();
  announce(asking, of.site);
  const since = performance.now();
  const options = { signal: stop.signal };
  const out = target.kind === 'post' ? await checkPost(target.post, options) : await checkVideo(target.id, options);
  if (!calm()) await sleep(Math.max(0, LOOK - (performance.now() - since)));
  if (turn !== now.turn) return; // something else is being looked at
  if (out.ok && !wordsSayMore(words, out.verdict)) linkAnswer(of, out);
  else if (alarm) wordsAnswer(words, says, { note: APP.cameWith });
  else errorAnswer({ ...of, error: /** @type {any} */ (out).error });
  read();
}

/** The made-up video of the first screen, read like any other. */
function example() {
  now.stop?.abort();
  now.turn++;
  const text = APP.bait[lang()];
  scene.cast();
  wordsAnswer(readText(text), text.split('\n')[0], { from: APP.madeUp });
  read();
}

/** Back to the first screen, with nothing on it of what was there. */
function home() {
  now.stop?.abort();
  now.turn++;
  now.parts = null;
  html.dataset.at = 'start';
  delete html.dataset.say;
  answer.replaceChildren();
  hang(null);
  scene.say('idle', 'curious');
  scene.cast();
  field.value = '';
  goSays();
  scrollTo({ top: 0, behavior: calm() ? 'auto' : 'smooth' });
  $('#app-h').focus({ preventScroll: true });
}

/** Tells the group: the phone's own Share menu, or the clipboard where there is none. */
async function warn(/** @type {string} */ text, /** @type {HTMLElement} */ told) {
  const url = `https://${ADDRESS}`;
  try {
    if (navigator.share) return await navigator.share({ text, url });
  } catch (e) {
    if (/** @type {any} */ (e)?.name === 'AbortError') return; // closed without sending it
  }
  try {
    await navigator.clipboard.writeText(`${text} ${url}`);
    told.replaceChildren(...two(APP.warn.copied));
  } catch {
    told.replaceChildren(`${text} ${url}`); // to copy by hand
  }
}

// --- the box ----------------------------------------------------------------------------------------------------------

const byHand = $('#by-hand');
const typed = { before: 0, pasted: false };
/** Empty, the button pastes; with something in the box, it checks it. */
function goSays() {
  go.replaceChildren(...two(field.value.trim() ? APP.look : APP.paste));
  byHand.hidden = true;
  typed.before = field.value.length;
}
goSays();
// What is pasted is looked at straight away: that is what the box is for. A phone's keyboard can paste from its own bar, and
// then no paste event says so: a whole link, or a whole message, arrives in one go.
field.addEventListener('paste', () => (typed.pasted = true));
field.addEventListener('input', (/** @type {any} */ e) => {
  const grew = field.value.length - typed.before;
  const inOneGo = !e.isComposing && (grew > 60 || (grew > 8 && ['video', 'post'].includes(readShared({ text: field.value }).target.kind)));
  const pasted = typed.pasted || inOneGo;
  typed.pasted = false;
  goSays();
  if (pasted && field.value.trim()) look({ text: field.value });
});
$('#box').addEventListener('submit', async (/** @type {Event} */ e) => {
  e.preventDefault();
  field.blur();
  if (field.value.trim()) return look({ text: field.value });
  let text = '';
  try {
    text = await navigator.clipboard.readText();
  } catch {
    /* the browser or the person said no */
  }
  if (text.trim()) return look({ text });
  byHand.hidden = false;
  field.focus();
});
$('#example').addEventListener('click', example);
$('.catch').addEventListener('click', () => html.dataset.at === 'start' && example());
$('#no-link').addEventListener('click', () => asks());

// --- putting it on the phone -------------------------------------------------------------------------------------------

const put = $('#put');
// On an iPhone pasting comes first (the stylesheet shows it so); here the reading order follows.
if (html.dataset.on === 'iphone') $('.sent').before($('.get'));
/** @type {any} */
let offer = null;
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault(); // the button asks, not the browser
  offer = e;
});
addEventListener('appinstalled', () => (html.dataset.put = 'done'));
put.addEventListener('click', async () => {
  const from = offer;
  offer = null;
  try {
    if (from) {
      await from.prompt();
      if ((await from.userChoice)?.outcome === 'accepted') html.dataset.put = 'done';
      return;
    }
  } catch {
    /* the browser took its offer back: its menu still can */
  }
  html.dataset.put = html.dataset.put === 'how' ? '' : 'how';
  put.setAttribute('aria-expanded', String(html.dataset.put === 'how'));
});

// --- how it starts -----------------------------------------------------------------------------------------------------

const shared = sharedIn(location.search);
// What was shared leaves the address: a reload does not check it again, and it is not in the browser's history.
if (shared || location.search) history.replaceState(null, '', location.pathname + location.hash);
if (shared) look(shared);
else if (location.hash === '#asks') asks();
else {
  scene.say('idle', 'curious');
  scene.cast();
}
addEventListener('hashchange', () => location.hash === '#asks' && asks());

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/app-sw.js', { scope: '/app', updateViaCache: 'none' }).catch(() => {});

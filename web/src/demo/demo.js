// The test page at /demo: it plays YouTube's part, and the extension's own scripts play theirs. web/pages.mjs loads
// this first, then the extension's content script and page bridge (extension/src/content.ts and bridge.ts, bundled
// unchanged), so everything Baitline does here is what it does on youtube.com.
//
// What this script does, and nothing else:
//   - draws a made-up video (videos.js) with the same element names and nesting as a YouTube watch page (as in
//     dev/watch.html), puts its id in the address (?v=, where the extension looks for it) and holds its player data
//     (#movie_player.getPlayerResponse(), where the bridge reads the title and full description);
//   - switches between the three videos the way YouTube does (yt-navigate-start, a new address, the new page,
//     yt-navigate-finish), and back with the browser's Back button;
//   - makes sure no link goes anywhere: every link here is fake, and a click the extension lets through ("Open anyway",
//     or any link of a video without the warning) is stopped here and explained;
//   - ticks the three steps of "Try it in a minute" as they happen.
import { DEMO } from '../content.js';
import { rememberLang } from '../lang-pick.js';
import { VIDEOS, plain, redirect } from './videos.js';

const lang = document.documentElement.dataset.lang === 'es' ? 'es' : 'en';
const tr = (v) => (v == null ? '' : typeof v === 'string' ? v : (v[lang] ?? v.en));
const $ = (selector, root = document) => root.querySelector(selector);
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

const BY_ID = new Map(VIDEOS.map((v) => [v.id, v]));
const FIRST = VIDEOS[0].id;
const stage = $('ytd-app');
const flexy = $('ytd-watch-flexy');

/** The video in the address, or null. */
const idInAddress = () => {
  const id = new URL(location.href).searchParams.get('v');
  return id && BY_ID.has(id) ? id : null;
};

// --- the page of one video ---------------------------------------------------------------------------------------

/** A description or comment: text, and fake outside links written as YouTube writes them. */
function rich(parts, event, id) {
  const frag = document.createDocumentFragment();
  for (const p of parts) {
    if (typeof p === 'string') {
      frag.append(p);
      continue;
    }
    const a = document.createElement('a');
    a.href = redirect(p.out, event, id);
    a.target = '_blank';
    a.rel = 'nofollow noopener';
    a.className = 'yt-link';
    a.dataset.out = '';
    a.textContent = p.out;
    frag.append(a);
  }
  return frag;
}

function comment(c, id) {
  const thread = document.createElement('ytd-comment-thread-renderer');
  const view = document.createElement('ytd-comment-view-model');
  view.id = 'comment';
  view.toggleAttribute('pinned', !!c.pinned);
  const avatar = document.createElement('span');
  avatar.className = 'yt-avatar yt-avatar-small';
  const main = document.createElement('div');
  main.className = 'yt-comment-main';
  if (c.pinned) {
    const badge = document.createElement('div');
    badge.id = 'pinned-comment-badge';
    const mark = document.createElement('ytw-pinned-comment-badge-renderer');
    mark.textContent = tr(DEMO.yt.pinned)(c.author);
    badge.append(mark);
    main.append(badge);
  }
  const head = document.createElement('div');
  head.id = 'header-author';
  const who = document.createElement('strong');
  who.textContent = c.author;
  const when = document.createElement('span');
  when.id = 'published-time-text';
  when.textContent = c.ago;
  head.append(who, ' ', when);
  const text = document.createElement('p');
  text.id = 'content';
  text.append(rich(c.text, 'comments', id));
  main.append(head, text);
  view.append(avatar, main);
  thread.append(view);
  return thread;
}

/** Draws the video's page. YouTube's player data follows the page on screen, as on YouTube. */
function draw(id) {
  const video = BY_ID.get(id);
  const v = video[lang];
  flexy.setAttribute('video-id', id);
  for (const p of document.querySelectorAll('.pic')) p.hidden = p.dataset.pic !== id;
  $('#yt-title').textContent = v.title;
  $('#yt-channel').textContent = v.channel;
  $('#yt-subscribers').textContent = v.subscribers;
  $('#yt-likes').textContent = v.likes;
  $('#info').textContent = v.info;
  $('#snippet-text').replaceChildren(rich(v.description, 'video_description', id));
  $('#expanded-text').replaceChildren(rich(v.description, 'video_description', id));
  setExpanded(false, false);
  $('#comments-header').textContent = tr(DEMO.yt.comments)(v.comments.length);
  $('#contents').replaceChildren(...v.comments.map((c) => comment(c, id)));
  for (const b of document.querySelectorAll('#videos button')) b.setAttribute('aria-pressed', String(b.dataset.video === id));
  // Baitline's fish, on top of the imitation and outside it, makes the face each kind of video deserves.
  $('#mate .fish').dataset.mood = { lure: 'alarmed', one: 'doubt' }[video.kind] ?? 'curious';
}

$('#movie_player').getPlayerResponse = () => {
  const id = flexy.getAttribute('video-id') ?? '';
  const v = BY_ID.get(id)?.[lang];
  return v ? { videoDetails: { videoId: id, title: v.title, shortDescription: plain(v.description) } } : {};
};

// The description: three lines until "…more", as on YouTube.
function setExpanded(open, moveFocus = true) {
  $('#expanded').hidden = !open;
  $('#snippet').hidden = open;
  if (moveFocus) $(open ? '#collapse' : '#expand').focus();
}
$('#expand').textContent = tr(DEMO.yt.more);
$('#collapse').textContent = tr(DEMO.yt.less);
$('#subscribe').textContent = tr(DEMO.yt.subscribe);
$('#expand').addEventListener('click', () => setExpanded(true));
$('#collapse').addEventListener('click', () => setExpanded(false));

// --- moving between the videos, as YouTube does ------------------------------------------------------------------

function navigate(id) {
  if (id === flexy.getAttribute('video-id')) return;
  document.dispatchEvent(new Event('yt-navigate-start'));
  setTimeout(() => {
    const u = new URL(location.href);
    u.searchParams.set('v', id);
    history.pushState(null, '', u);
    draw(id);
    document.dispatchEvent(new Event('yt-navigate-finish'));
    const top = stage.getBoundingClientRect().top;
    if (top < 0 || top > innerHeight * 0.6) stage.scrollIntoView({ block: 'start', behavior: reduceMotion.matches ? 'auto' : 'smooth' });
  }, 150);
}
for (const b of document.querySelectorAll('#videos button')) b.addEventListener('click', () => navigate(b.dataset.video));
addEventListener('popstate', () => {
  document.dispatchEvent(new Event('yt-navigate-start'));
  const id = idInAddress() ?? FIRST;
  if (!idInAddress()) putInAddress(id);
  draw(id);
  document.dispatchEvent(new Event('yt-navigate-finish'));
});

/** Writes the video into the address without a new history entry: the extension reads its id from there. */
function putInAddress(id) {
  const u = new URL(location.href);
  u.searchParams.set('v', id);
  history.replaceState(null, '', u);
}

// The EN | ES switch: the extension reads its language once, from its own setting (chrome.storage, which the stand-in
// answers with the page's language), so the page starts again.
for (const b of document.querySelectorAll('[data-set-lang]')) {
  b.setAttribute('aria-pressed', String(b.dataset.setLang === lang));
  b.addEventListener('click', () => {
    if (b.dataset.setLang === lang) return;
    rememberLang(b.dataset.setLang);
    const u = new URL(location.href);
    u.searchParams.set('lang', b.dataset.setLang);
    location.assign(u);
  });
}

// --- no link goes anywhere ---------------------------------------------------------------------------------------

// The message shows at the bottom of the screen for 12 seconds (longer while the pointer or the focus is on it); a
// screen reader hears it from a live region of its own, emptied first so the same words are announced again.
const toast = $('#toast');
let toastTimer = 0;
const hideLater = () => {
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.hidden = true;
  }, 12000);
};
function say(kind) {
  const words = tr(DEMO.toast[kind]);
  $('#toast-text').textContent = words;
  toast.hidden = false;
  hideLater();
  const live = $('#announce');
  live.textContent = '';
  setTimeout(() => {
    live.textContent = words;
  }, 60);
}
$('#toast-close').setAttribute('aria-label', tr(DEMO.close));
$('#toast-close').addEventListener('click', () => {
  clearTimeout(toastTimer);
  toast.hidden = true;
});
toast.addEventListener('mouseenter', () => clearTimeout(toastTimer));
toast.addEventListener('mouseleave', hideLater);
toast.addEventListener('focusin', () => clearTimeout(toastTimer));
toast.addEventListener('focusout', hideLater);

// "Open anyway" lets the click through by clicking the link again: remember that it was that button.
let viaOpenAnyway = false;
addEventListener(
  'click',
  (ev) => {
    if (!(ev.target instanceof Element) || !ev.target.closest('.baitline-choice-open')) return;
    viaOpenAnyway = true;
    setTimeout(() => {
      viaOpenAnyway = false;
    }, 0);
  },
  true,
);

// The extension listens first (on window, while the click goes down); a click it holds never comes back up to here.
// Every click it lets through does, and stops here: the links of this page lead nowhere.
function stop(ev) {
  if (ev.type === 'auxclick' && ev.button !== 1) return;
  const a = ev.target instanceof Element ? ev.target.closest('a[href]') : null;
  if (!a || !stage.contains(a)) return;
  ev.preventDefault();
  say(viaOpenAnyway ? 'open' : 'out' in a.dataset ? 'pass' : 'other');
  if (viaOpenAnyway) a.focus({ preventScroll: true }); // the choice that had the focus is gone: back to its link
}
document.addEventListener('click', stop);
document.addEventListener('auxclick', stop);
// The extension opens the link in a new tab only if the page drew it again meanwhile: here that opens nothing either.
window.open = () => {
  say('open');
  return null;
};

// --- "Try it in a minute" ----------------------------------------------------------------------------------------

const steps = [...document.querySelectorAll('#steps li')];
const tick = (i) => steps[i]?.classList.add('done');
new MutationObserver(() => {
  if ($('.baitline-banner:not(.baitline-caution)')) tick(0);
  if ($('.baitline-choice')) tick(1);
}).observe(document.body, { childList: true, subtree: true });
addEventListener(
  'click',
  (ev) => {
    if (ev.target instanceof Element && ev.target.closest('.baitline-choice-back, .baitline-choice-open')) tick(2);
  },
  true,
);
addEventListener(
  'keydown',
  (ev) => {
    if (ev.key === 'Escape' && ev.target instanceof Element && ev.target.closest('.baitline-choice')) tick(2);
  },
  true,
);

// --- start: the address decides the video -------------------------------------------------------------------------

const start = idInAddress() ?? FIRST;
if (!idInAddress()) putInAddress(start);
draw(start);

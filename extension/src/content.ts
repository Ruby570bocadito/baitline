// Baitline content script for youtube.com (isolated world).
// Gets the video's title and full description from bridge.ts (YouTube's player data), scores them on the device with
// the census signals, warns above the description and above the pinned comment, and holds the first click on a link
// that leaves YouTube from either place. It makes no network requests.

import trackedLures from '../dist/lures.json';
import { t } from './i18n.ts';
import { heldKey, heldMessage, parseVideo, tabState, videoFromPage, warningModel, type LureState, type TabState, type Video } from './logic.ts';
import { hookIcon } from './mark.ts';
import { commentIdFromHref, isOutboundLink, watchVideoId } from './youtube.ts';

declare const chrome: any;

const TRACKED: ReadonlySet<string> = new Set(trackedLures as string[]);

// Selectors, most recent layout first. Every lookup is optional: if YouTube changes its markup, Baitline goes quiet
// instead of breaking the page.
const DESCRIPTION = ['ytd-watch-metadata #description', 'ytd-video-secondary-info-renderer #description'];
/** Places whose outside links get the held first click: the description inline, expanded, or in its side panel. */
const DESCRIPTION_ZONE = [
  ...DESCRIPTION,
  'ytd-text-inline-expander',
  'ytd-structured-description-content-renderer',
  'ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-structured-description"]',
].join(', ');
const TITLE = 'ytd-watch-metadata #title h1, ytd-watch-metadata h1, ytd-video-primary-info-renderer h1';
const THREAD = 'ytd-comment-thread-renderer';
/** Any one of these marks the pinned comment. In Dec 2026 the comment element carries [pinned] and its badge slot
 *  holds a ytw-pinned-comment-badge-renderer; older layouts used ytd-pinned-comment-badge-renderer. */
const PINNED = ['#comment[pinned]', '#pinned-comment-badge > *', 'ytw-pinned-comment-badge-renderer', 'ytd-pinned-comment-badge-renderer']
  .map((mark) => `${THREAD} ${mark}`)
  .join(', ');

/** If the bridge has said nothing about the video after this long, read the title and description from the page. */
const FALLBACK_AFTER_MS = 3000;

let video: Video | null = null;
let videoFromBridge = false;
let waitingFor = '';
let waitingSince = 0;
const dismissed = new Set<string>();
let held = new Set<string>();
let heldVideo = '';
let state: TabState = { kind: 'not-video' };
let banner: HTMLElement | null = null;
let note: HTMLElement | null = null;
let navigating = false;
let stopped = false;
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

// --- extension plumbing -------------------------------------------------------------------------------------------

function runtime(): any {
  try {
    return typeof chrome !== 'undefined' && chrome.runtime?.id ? chrome.runtime : null;
  } catch {
    return null;
  }
}
const IN_EXTENSION = runtime() !== null;

let reported = '';
/** Tells the background worker (toolbar badge) when the state of this tab changes. */
function report() {
  const key = JSON.stringify(state);
  if (key === reported) return;
  reported = key;
  try {
    runtime()?.sendMessage({ type: 'baitline:state', state })?.catch?.(() => {});
  } catch {
    /* no background worker to tell */
  }
}

// --- small DOM helpers --------------------------------------------------------------------------------------------

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function mark(size: 'large' | 'small'): HTMLElement {
  const box = el('span', `baitline-mark baitline-mark-${size}`);
  box.append(hookIcon());
  return box;
}

function button(label: string, onClick: () => void): HTMLButtonElement {
  const b = el('button', 'baitline-button', label);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}

function query(selector: string): Element | null {
  try {
    return document.querySelector(selector);
  } catch {
    return null;
  }
}

const motion = (): ScrollBehavior => (reduceMotion.matches ? 'auto' : 'smooth');

function pulse(box: HTMLElement) {
  if (reduceMotion.matches) return;
  box.classList.remove('baitline-pulse');
  void box.offsetWidth; // restart the animation
  box.classList.add('baitline-pulse');
}

// --- the warning above the description ----------------------------------------------------------------------------

/** The element the warning goes before: the description's row in the 2023–2026 layout, else the description. */
function bannerSpot(): Element | null {
  const description = query(DESCRIPTION.join(', '));
  if (!description?.parentElement) return null;
  const row = description.parentElement;
  return row.id === 'bottom-row' && row.parentElement ? row : description;
}

function buildBanner(s: LureState): HTMLElement {
  const box = el('section', 'baitline-banner');
  box.id = 'baitline-banner';
  box.lang = t('lang');
  box.dataset.video = s.videoId;
  box.addEventListener('animationend', () => box.classList.remove('baitline-pulse'));

  if (s.dismissed) {
    box.classList.add('baitline-collapsed');
    box.setAttribute('aria-label', t('bannerCollapsed'));
    box.append(mark('small'), el('span', 'baitline-collapsed-text', t('bannerCollapsed')), button(t('bannerShow'), () => setDismissed(s.videoId, false, true)));
    return box;
  }

  box.tabIndex = -1; // focus target when the student unfolds it again
  box.setAttribute('aria-labelledby', 'baitline-banner-title');
  const alert = el('div', 'baitline-alert');
  alert.setAttribute('role', 'alert');
  const head = el('div', 'baitline-head');
  const titles = el('div', 'baitline-titles');
  const title = el('strong', 'baitline-title', t('bannerTitle'));
  title.id = 'baitline-banner-title';
  titles.append(el('span', 'baitline-eyebrow', 'Baitline'), title);
  head.append(mark('large'), titles);
  alert.append(head, el('p', 'baitline-lead', t('bannerLead')));
  box.append(alert);

  const w = warningModel(s);
  box.append(el('p', 'baitline-count', t(w.count.key, w.count.subs)));
  if (w.items.length > 0) {
    const list = el('ul', 'baitline-signals');
    for (const key of w.items) list.append(el('li', '', t(key)));
    box.append(list);
  }
  const status = el('p', 'baitline-status');
  status.setAttribute('role', 'status');
  box.append(status);

  const actions = el('div', 'baitline-actions');
  const hide = button(t('bannerDismiss'), () => setDismissed(s.videoId, true, true));
  hide.setAttribute('aria-keyshortcuts', 'Escape');
  actions.append(hide, el('span', 'baitline-privacy', t('bannerPrivacy')));
  box.append(actions);

  box.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Escape') return;
    ev.preventDefault();
    ev.stopPropagation(); // keep YouTube from also leaving full screen or closing the mini player
    setDismissed(s.videoId, true, true);
  });
  return box;
}

function renderBanner(s: LureState) {
  for (const stray of document.querySelectorAll('.baitline-banner')) if (stray !== banner) stray.remove();
  const spot = bannerSpot();
  if (!spot) return; // YouTube has not drawn the description yet; the next change of the page tries again
  const key = [s.videoId, s.signals.join(','), s.tracked, s.dismissed, t('lang')].join('|');
  const inPlace = banner?.isConnected && banner.nextElementSibling === spot;
  if (inPlace && banner?.dataset.key === key) return;

  const fresh = buildBanner(s);
  fresh.dataset.key = key;
  const hadFocus = !!banner && banner.contains(document.activeElement);
  if (banner && inPlace) banner.replaceWith(fresh);
  else {
    banner?.remove();
    spot.before(fresh);
  }
  banner = fresh;
  if (hadFocus) (fresh.querySelector('button') ?? fresh).focus({ preventScroll: true });
}

function removeBanner() {
  banner?.remove();
  banner = null;
  for (const stray of document.querySelectorAll('.baitline-banner')) stray.remove();
}

function setDismissed(id: string, value: boolean, moveFocus: boolean) {
  if (value) dismissed.add(id);
  else dismissed.delete(id);
  check();
  if (!moveFocus || !banner) return;
  if (value) {
    banner.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
  } else {
    banner.focus({ preventScroll: true });
    banner.scrollIntoView({ block: 'nearest', behavior: motion() });
  }
}

// --- the note above the pinned comment ----------------------------------------------------------------------------

function pinnedThread(): HTMLElement | null {
  let marks: NodeListOf<Element>;
  try {
    marks = document.querySelectorAll(PINNED);
  } catch {
    return null;
  }
  for (const m of marks) {
    if (m.closest('#replies, [hidden]')) continue; // replies cannot be pinned; hidden badges belong to recycled rows
    if (!m.matches('[pinned]') && !m.textContent?.trim()) continue; // an empty placeholder, not a "Pinned by" badge
    const thread = m.closest<HTMLElement>(THREAD);
    if (thread) return thread;
  }
  return null;
}

function buildNote(): HTMLElement {
  const box = el('div', 'baitline-note');
  box.lang = t('lang');
  box.setAttribute('role', 'note');
  box.setAttribute('aria-label', t('noteTitle'));
  box.addEventListener('animationend', () => box.classList.remove('baitline-pulse'));
  const body = el('div', 'baitline-note-body');
  const status = el('p', 'baitline-status');
  status.setAttribute('role', 'status');
  body.append(el('strong', 'baitline-note-title', t('noteTitle')), el('span', 'baitline-note-text', t('noteText')), status);
  box.append(mark('small'), body);
  return box;
}

function renderNote(s: LureState) {
  const thread = pinnedThread();
  // YouTube re-uses comment elements when the list is re-sorted: drop notes that no longer sit on the pinned one.
  for (const stray of document.querySelectorAll<HTMLElement>('.baitline-note')) {
    if (stray !== note || stray.parentElement !== thread) stray.remove();
  }
  if (!thread) {
    note = null;
    return;
  }
  const permalink = thread.querySelector('#published-time-text a, a[href*="lc="]')?.getAttribute('href');
  const key = [s.videoId, commentIdFromHref(permalink) ?? '', t('lang')].join('|');
  if (note?.isConnected && note.parentElement === thread && note.dataset.key === key) return;
  note?.remove();
  note = buildNote();
  note.dataset.key = key;
  thread.prepend(note);
}

function removeNote() {
  note?.remove();
  note = null;
  for (const stray of document.querySelectorAll('.baitline-note')) stray.remove();
}

// --- holding the first click on a link that leaves YouTube --------------------------------------------------------

function linkOf(ev: Event): HTMLAnchorElement | null {
  for (const node of ev.composedPath()) {
    if (node === document.body) break;
    if (node instanceof Element && node.tagName === 'A' && node.hasAttribute('href')) return node as HTMLAnchorElement;
  }
  return null;
}

/** The Baitline box that explains a held click on this link, or null if the link is not in a guarded place. */
function explainerFor(a: Element): HTMLElement | null {
  if (a.closest('.baitline-banner, .baitline-note')) return null;
  try {
    if (a.closest(DESCRIPTION_ZONE)) return banner?.isConnected ? banner : null;
  } catch {
    return null;
  }
  const thread = a.closest(THREAD);
  return thread && note?.isConnected && note.parentElement === thread ? note : null;
}

function onActivate(ev: MouseEvent) {
  if (ev.type === 'auxclick' && ev.button !== 1) return; // middle click opens a tab; right click is the menu
  if (state.kind !== 'lure' || state.dismissed) return;
  const a = linkOf(ev);
  const href = a?.getAttribute('href') ?? '';
  if (!a || !isOutboundLink(href)) return;
  const box = explainerFor(a);
  if (!box) return;
  const key = heldKey(href);
  if (held.has(key)) return; // second click: the student has read why, and decides
  ev.preventDefault();
  ev.stopImmediatePropagation();
  held.add(key);
  a.classList.add('baitline-held');
  const msg = heldMessage(href);
  const status = box.querySelector('.baitline-status');
  if (status) status.textContent = t(msg.key, msg.subs);
  pulse(box);
  box.scrollIntoView({ block: 'nearest', behavior: motion() });
}

// --- the loop -----------------------------------------------------------------------------------------------------

/** Reads the title and description from the page, unless it still shows the previous video. */
function readPage(id: string): Video | null {
  const shown = query('ytd-watch-flexy')?.getAttribute('video-id');
  if (shown && shown !== id) return null;
  return videoFromPage(id, query(TITLE)?.textContent, query(DESCRIPTION.join(', '))?.textContent);
}

function check() {
  if (stopped) return;
  if (IN_EXTENSION && !runtime()) return stop(); // the extension was updated or removed under this page

  const id = watchVideoId(location.href);
  if (id && (!videoFromBridge || video?.id !== id)) {
    if (waitingFor !== id) {
      waitingFor = id;
      waitingSince = Date.now();
      setTimeout(() => schedule(0), FALLBACK_AFTER_MS + 50);
    } else if (Date.now() - waitingSince >= FALLBACK_AFTER_MS) {
      const page = readPage(id);
      if (page) {
        video = page;
        videoFromBridge = false;
      }
    }
  }
  if (id !== heldVideo) {
    held = new Set();
    heldVideo = id ?? '';
  }

  state = tabState(location.href, video, { tracked: TRACKED, dismissed });
  report();
  if (state.kind === 'lure' && !navigating) {
    renderBanner(state);
    renderNote(state);
  } else {
    removeBanner();
    removeNote();
  }
}

// Throttled, not debounced: YouTube changes the page all the time, and a check must still run while it does.
let timer = 0;
function schedule(delay = 200) {
  if (timer) {
    if (delay > 0) return;
    clearTimeout(timer);
  }
  timer = window.setTimeout(() => {
    timer = 0;
    check();
  }, delay);
}

function onVideo(ev: Event) {
  const v = parseVideo((ev as CustomEvent).detail);
  if (!v) return;
  video = v;
  videoFromBridge = true;
  schedule(0);
}

let navTimer = 0;
function onNavigateStart() {
  // YouTube is a single-page app: take the warning down at once, before the next video's page is drawn.
  navigating = true;
  clearTimeout(navTimer);
  navTimer = window.setTimeout(onNavigateFinish, 5000); // in case the finish event never comes
  removeBanner();
  removeNote();
}

function onNavigateFinish() {
  navigating = false;
  clearTimeout(navTimer);
  schedule(0);
}

const observer = new MutationObserver(() => schedule());

function onMessage(msg: any, _sender: unknown, sendResponse: (response: unknown) => void) {
  if (msg?.type === 'baitline:get-state') {
    check();
    sendResponse(state);
  } else if (msg?.type === 'baitline:show-warning') {
    if (state.kind === 'lure') setDismissed(state.videoId, false, true);
    sendResponse(state);
  }
}

function stop() {
  stopped = true;
  observer.disconnect();
  clearTimeout(timer);
  clearTimeout(navTimer);
  window.removeEventListener('baitline:video', onVideo);
  window.removeEventListener('click', onActivate, true);
  window.removeEventListener('auxclick', onActivate, true);
  document.removeEventListener('yt-navigate-start', onNavigateStart);
  document.removeEventListener('yt-navigate-finish', onNavigateFinish);
  removeBanner();
  removeNote();
}

window.addEventListener('baitline:video', onVideo);
// Capture on window runs before YouTube's own link handlers, so a held click never opens anything.
window.addEventListener('click', onActivate, true);
window.addEventListener('auxclick', onActivate, true);
document.addEventListener('yt-navigate-start', onNavigateStart);
document.addEventListener('yt-navigate-finish', onNavigateFinish);
observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['pinned', 'hidden', 'video-id'] });
try {
  runtime()?.onMessage.addListener(onMessage);
} catch {
  /* no popup to answer */
}
window.dispatchEvent(new Event('baitline:ask')); // the bridge may have spoken before this script was listening
schedule(0);

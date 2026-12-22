// Baitline content script for youtube.com (isolated world).
// Gets the video's title and full description from bridge.ts (YouTube's player data), scores them on the device with
// the census signals and looks the video up in the census list (by a hash of its id). On a lure it warns above the
// description and above the pinned comment, and holds every click on a link that leaves YouTube from either place with
// a choice next to the link; on a video with a single warning sign it shows a smaller caution note instead.
// Everything it shows is in the language chosen in the popup (English by default): it waits for that choice before it
// draws anything, and redraws in the new language at once when the choice changes.
// It makes no network requests.

import { hashes } from '../dist/census.json';
import { stepText } from '../../src/command-text.ts';
import { censusKey } from './census.ts';
import { language, loadLanguage, onLanguageChange, t } from './i18n.ts';
import {
  choiceMessage,
  evidence,
  keepReading,
  lureTitleKey,
  parseVideo,
  tabState,
  videoFromPage,
  type CautionState,
  type Evidence,
  type LureState,
  type Reading,
  type TabState,
  type Video,
} from './logic.ts';
import { fishIcon, type Mood } from './fish.ts';
import { hookIcon } from './mark.ts';
import { createTagger } from './tags.ts';
import { commentIdFromHref, isOutboundLink, watchVideoId } from './youtube.ts';

declare const chrome: any;

const CENSUS: ReadonlySet<string> = new Set(hashes as string[]);

// Selectors, most recent layout first. Every lookup is optional: if YouTube changes its markup, Baitline goes quiet
// instead of breaking the page.
const DESCRIPTION = ['ytd-watch-metadata #description', 'ytd-video-secondary-info-renderer #description'];
/** Where the warning goes when there is no description to sit above (it could not be drawn or read). */
const DESCRIPTION_ROW = 'ytd-watch-metadata #bottom-row';
/** ...and when there is not even that row: in a layout YouTube tries on some visitors (Dec 2026) the description lives in
 *  a side panel, so the warning goes right under the row with the channel. */
const UNDER_OWNER = 'ytd-watch-metadata #top-row + *';
/** Places whose outside links are held: the description inline, expanded, or in its side panel. */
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
const OURS = '.baitline-banner, .baitline-note, .baitline-choice';

/** If the bridge has said nothing about the video after this long, read the title and description from the page. */
const FALLBACK_AFTER_MS = 3000;

/** The video id of the current visit to a watch page ('' elsewhere). Readings and held links belong to one visit. */
let visit = '';
let visitSince = 0;
let reading: Reading | null = null;
/** Videos found on the census list, and videos already looked up. */
const tracked = new Set<string>();
const lookedUp = new Set<string>();
const dismissed = new Set<string>();
/** The verdict on each video seen in this tab, so a page YouTube still shows after the address moved on keeps it. */
const verdicts = new Map<string, 'lure' | 'caution' | 'clean'>();
let state: TabState = { kind: 'not-video' };
/** The box above the description: the warning, the warning folded into one line, or the caution note. */
let banner: HTMLElement | null = null;
let note: HTMLElement | null = null;
/** The choice next to a held link, while it is open. */
let choice: { box: HTMLElement; link: HTMLAnchorElement; href: string } | null = null;
/** The link the student chose to open anyway: its click is let through once. */
let passThrough: HTMLAnchorElement | null = null;
/** A click on an outside link made before the page's verdict was known: decided as soon as it is (see settlePending). */
let pending: { link: HTMLAnchorElement; href: string; at: number } | null = null;
let pendingTimer = 0;
/** How long such a click may wait. Chrome lets a page open a tab for about 5 s after a click, and the bridge normally
 *  answers within a fraction of a second, so on an honest video nobody notices the wait. */
const PENDING_MAX_MS = 4000;
let navigating = false;
let stopped = false;
/** Whether the language chosen in the popup is known (a few milliseconds after the page starts). Nothing is drawn
 *  before, so a Spanish reader never sees a flash of English; a click on a lure's link waits for it meanwhile. */
let languageReady = false;
let unfollowLanguage = () => {};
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
/** Tells the background worker (toolbar badge and tooltip) when the state of this tab or the language changes. */
function report() {
  if (!languageReady) return; // the tooltip says it in this page's language: wait for it (a few milliseconds)
  const key = JSON.stringify([state, language()]);
  if (key === reported) return;
  reported = key;
  try {
    runtime()?.sendMessage({ type: 'baitline:state', state, lang: language() })?.catch?.(() => {});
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

/** The companion fish, still, with a face for what Baitline found. The words next to it say the same, so it is not read out. */
function companion(mood: Mood): HTMLElement {
  const box = el('span', 'baitline-pal');
  box.append(fishIcon(mood));
  return box;
}

/** Baitline's own buttons act only on a click the person made: a script on the page can dispatch a click event, but its
 *  isTrusted is false, so it cannot fold the warning or open a held link through Baitline's buttons. */
function button(label: string, onClick: () => void, cls = 'baitline-button'): HTMLButtonElement {
  const b = el('button', cls, label);
  b.type = 'button';
  b.addEventListener('click', (ev) => {
    if (!ev.isTrusted) return;
    onClick();
  });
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

// --- the box above the description ---------------------------------------------------------------------------------

/** The element the box goes before: the description's row in the 2023–2026 layout, else the description. */
function bannerSpot(): Element | null {
  const description = query(DESCRIPTION.join(', '));
  if (!description?.parentElement) return query(DESCRIPTION_ROW) ?? query(UNDER_OWNER);
  const row = description.parentElement;
  return row.id === 'bottom-row' && row.parentElement ? row : description;
}

/** One line of evidence: the quoted words of this video and why they are a warning sign, or the signal's label. */
function evidenceItem(row: Evidence): HTMLLIElement {
  const li = el('li', row.quote ? 'baitline-evidence' : 'baitline-evidence baitline-evidence-label');
  if (!row.quote) {
    li.textContent = t(row.text);
    return li;
  }
  const arrow = el('span', 'baitline-arrow', '→');
  arrow.setAttribute('aria-hidden', 'true');
  const reason = el('span', 'baitline-reason');
  // A command says what it would do, and why this one sign is enough for the full warning.
  reason.append(arrow, row.step ? `${stepText(row.step, language())} ${t('commandEnough')}` : t(row.text));
  li.append(el('span', 'baitline-quote', t('quote', [row.quote])), reason);
  return li;
}

function buildBanner(s: LureState, rows: Evidence[]): HTMLElement {
  const box = el('section', 'baitline-banner');
  box.id = 'baitline-banner';
  box.lang = t('lang');
  box.dataset.video = s.videoId;

  if (s.dismissed) {
    box.classList.add('baitline-collapsed');
    const folded = t(lureTitleKey(s.signals, 'bannerCollapsed'));
    box.setAttribute('aria-label', folded);
    box.append(mark('small'), el('span', 'baitline-collapsed-text', folded), button(t('bannerShow'), () => setDismissed(s.videoId, false, true)));
    return box;
  }

  box.tabIndex = -1; // focus target when the student unfolds it again
  box.setAttribute('aria-labelledby', 'baitline-banner-title');
  const alert = el('div', 'baitline-alert');
  alert.setAttribute('role', 'alert');
  const head = el('div', 'baitline-head');
  const titles = el('div', 'baitline-titles');
  const title = el('strong', 'baitline-title', t(lureTitleKey(s.signals, 'banner')));
  title.id = 'baitline-banner-title';
  titles.append(el('span', 'baitline-eyebrow', 'Baitline'), title);
  head.append(mark('large'), titles, companion('alarmed'));
  const lead = el('p', 'baitline-lead', `${t('bannerLead')} `);
  lead.append(el('strong', 'baitline-spread', t('bannerSpread')));
  alert.append(head, lead);
  box.append(alert);

  if (rows.length > 0) {
    box.append(el('p', 'baitline-evidence-head', t('bannerEvidence')));
    const list = el('ul', 'baitline-signals');
    for (const row of rows) list.append(evidenceItem(row));
    if (s.tracked) list.append(el('li', 'baitline-evidence baitline-evidence-label', t('trackedItem')));
    box.append(list);
  } else {
    box.append(el('p', 'baitline-evidence-head', t('bannerTrackedOnly')));
  }

  const actions = el('div', 'baitline-actions');
  const hide = button(t('bannerDismiss'), () => setDismissed(s.videoId, true, true));
  hide.setAttribute('aria-keyshortcuts', 'Escape');
  actions.append(hide, el('span', 'baitline-privacy', t('bannerPrivacy')));
  box.append(actions);

  box.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Escape' || !ev.isTrusted) return;
    ev.preventDefault();
    ev.stopPropagation(); // keep YouTube from also leaving full screen or closing the mini player
    setDismissed(s.videoId, true, true);
  });
  return box;
}

/** The smaller note for a video with one warning sign: no click is held, it only says what to be careful with. */
function buildCaution(s: CautionState, rows: Evidence[]): HTMLElement {
  const box = el('section', 'baitline-banner baitline-caution');
  box.id = 'baitline-banner';
  box.lang = t('lang');
  box.dataset.video = s.videoId;
  box.setAttribute('role', 'note');
  box.setAttribute('aria-labelledby', 'baitline-caution-title');
  const body = el('div', 'baitline-caution-body');
  const title = el('strong', 'baitline-caution-title', t('cautionTitle'));
  title.id = 'baitline-caution-title';
  const list = el('ul', 'baitline-signals');
  for (const row of rows) list.append(evidenceItem(row));
  body.append(title, list);
  box.append(mark('small'), body, companion('doubt'));
  return box;
}

function renderBanner(s: LureState | CautionState, rows: Evidence[]) {
  for (const stray of document.querySelectorAll('.baitline-banner')) if (stray !== banner) stray.remove();
  const spot = bannerSpot();
  if (!spot) return; // YouTube has not drawn the description yet; the next change of the page tries again
  const lure = s.kind === 'lure' ? s : null;
  const key = JSON.stringify([s.kind, s.videoId, lure?.tracked, lure?.dismissed, rows, t('lang')]);
  const inPlace = banner?.isConnected && banner.nextElementSibling === spot;
  if (inPlace && banner?.dataset.key === key) return;

  const fresh = lure ? buildBanner(lure, rows) : buildCaution(s as CautionState, rows);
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
  const body = el('div', 'baitline-note-body');
  body.append(el('strong', 'baitline-note-title', t('noteTitle')), el('span', 'baitline-note-text', t('noteText')));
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

// --- holding a click on a link that leaves YouTube ------------------------------------------------------------------

function linkOf(ev: Event): HTMLAnchorElement | null {
  for (const node of ev.composedPath()) {
    if (node === document.body) break;
    if (node instanceof Element && node.tagName === 'A' && node.hasAttribute('href')) return node as HTMLAnchorElement;
  }
  return null;
}

/** Links whose clicks are held on a lure: in the description (any of its forms) or in the pinned comment's thread. */
function guarded(a: Element): boolean {
  if (a.closest(OURS)) return false;
  try {
    if (a.closest(DESCRIPTION_ZONE)) return true;
  } catch {
    return false;
  }
  const thread = a.closest(THREAD);
  return !!thread && thread === pinnedThread();
}

/** The nearest ancestor that cuts the box off (a clamped description or a "Read more" comment), if any. */
function clippingAncestor(box: Element): Element | null {
  const r = box.getBoundingClientRect();
  for (let e = box.parentElement; e && e !== document.body; e = e.parentElement) {
    const { overflowX, overflowY } = getComputedStyle(e);
    if (![overflowX, overflowY].some((o) => o === 'hidden' || o === 'clip')) continue;
    const p = e.getBoundingClientRect();
    if (r.top < p.top - 1 || r.bottom > p.bottom + 1 || r.left < p.left - 1 || r.right > p.right + 1) return e;
  }
  return null;
}

function closeChoice(returnFocus: boolean) {
  if (!choice) return;
  const { box, link } = choice;
  choice = null;
  const hadFocus = box.contains(document.activeElement);
  box.remove();
  link.classList.remove('baitline-held');
  if (returnFocus && hadFocus && link.isConnected) link.focus({ preventScroll: true });
}

/** Opens the link the way the student's own click would have, letting that one click through. */
function openAnyway(link: HTMLAnchorElement, href: string) {
  closeChoice(false);
  // The box told the student where this link goes. If the page changed the link since, it is another link now: do not open.
  if (link.isConnected && link.getAttribute('href') !== href) return;
  if (link.isConnected) {
    passThrough = link;
    try {
      link.click();
    } finally {
      passThrough = null;
    }
  } else {
    window.open(new URL(href, location.href).href, '_blank', 'noopener'); // YouTube re-drew the description meanwhile
  }
}

/** The words of the choice by a held link, in the language chosen now. Called again when that changes, so the box stays
 *  where it is, with the focus where it was. */
function wordChoice(box: HTMLElement, href: string) {
  const msg = choiceMessage(href);
  box.lang = t('lang');
  box.querySelector('.baitline-choice-text')?.replaceChildren(el('strong', 'baitline-choice-title', t('choiceTitle')), ' ', t(msg.key, msg.subs));
  const back = box.querySelector('.baitline-choice-back');
  const open = box.querySelector('.baitline-choice-open');
  if (back) back.textContent = t('choiceBack');
  if (open) open.textContent = t('choiceOpen');
}

/** Right after the held link: a big "Take me back", a small "Open anyway", and where the link really goes. */
function openChoice(link: HTMLAnchorElement, href: string) {
  closeChoice(false);
  const box = el('span', 'baitline-choice');
  box.setAttribute('role', 'group');
  box.setAttribute('aria-labelledby', 'baitline-choice-text');
  const text = el('span', 'baitline-choice-text');
  text.id = 'baitline-choice-text';
  const back = button('', () => closeChoice(true), 'baitline-choice-back');
  const open = button('', () => openAnyway(link, href), 'baitline-choice-open');
  const actions = el('span', 'baitline-choice-actions');
  actions.append(back, open);
  const body = el('span', 'baitline-choice-body');
  body.append(text, actions);
  box.append(mark('small'), body);
  wordChoice(box, href);
  box.addEventListener('keydown', (ev) => {
    ev.stopPropagation(); // Space or K on our buttons must not also pause the video (YouTube's hotkeys)
    if (ev.key !== 'Escape') return;
    ev.preventDefault();
    closeChoice(true);
  });
  // Clicks inside stay ours: on YouTube a click anywhere in the collapsed description would also unfold it.
  for (const type of ['click', 'auxclick']) box.addEventListener(type, (ev) => ev.stopPropagation());

  link.after(box);
  for (let i = 0, clip = clippingAncestor(box); clip && i < 8; i++, clip = clippingAncestor(box)) clip.after(box);
  link.classList.add('baitline-held');
  choice = { box, link, href };
  back.focus({ preventScroll: true });
  box.scrollIntoView({ block: 'nearest', behavior: motion() });
}

/**
 * The video whose watch page is on screen, or '' when none is. YouTube changes the address as soon as a navigation
 * starts, but draws the next page only when its data arrives: on a slow connection (or when that data never comes) the
 * previous video's page, links and all, stays on screen for seconds under the new address.
 */
function drawnVideo(): string {
  const flexy = query('ytd-watch-flexy');
  if (!flexy || flexy.hasAttribute('hidden')) return '';
  return flexy.getAttribute('video-id') ?? '';
}

/**
 * What a click on a guarded outside link gets: held with the choice ('hold', on a lure, folded warning or not), held
 * until the verdict is known ('wait'), or let through ('pass'). Under a new address YouTube can still show the previous
 * video's page, so both count: the video in the address and the one on screen. A click goes through only when neither
 * is a lure and both verdicts are known.
 */
function decision(): 'hold' | 'wait' | 'pass' {
  const drawn = drawnVideo();
  const shown = drawn && drawn !== visit ? (verdicts.get(drawn) ?? 'checking') : null;
  if (state.kind === 'lure' || shown === 'lure') return languageReady ? 'hold' : 'wait'; // the choice waits for its words
  if (state.kind === 'checking' || shown === 'checking') return 'wait';
  return 'pass';
}

function onActivate(ev: MouseEvent) {
  if (ev.type === 'auxclick' && ev.button !== 1) return; // middle click opens a tab; right click is the menu
  const link = linkOf(ev);
  if (!link || link === passThrough) return;
  const verdict = decision();
  if (verdict === 'pass') return;
  const href = link.getAttribute('href') ?? '';
  if (!isOutboundLink(href) || !guarded(link)) return;
  ev.preventDefault();
  ev.stopImmediatePropagation();
  if (verdict === 'hold') openChoice(link, href);
  else waitForVerdict(link, href);
}

/** Holds a click until the page's verdict is known; check() decides it (settlePending). */
function waitForVerdict(link: HTMLAnchorElement, href: string) {
  clearPending();
  closeChoice(false);
  pending = { link, href, at: Date.now() };
  link.classList.add('baitline-pending');
  pendingTimer = window.setTimeout(() => schedule(0), PENDING_MAX_MS + 20);
}

function clearPending() {
  if (!pending) return;
  pending.link.classList.remove('baitline-pending');
  clearTimeout(pendingTimer);
  pending = null;
}

/** A click that waited: through at once on a video without the warning, the choice on a lure, and the choice too if
 *  there is still no verdict after PENDING_MAX_MS. */
function settlePending() {
  if (!pending) return;
  const verdict = decision();
  if (verdict === 'wait' && Date.now() - pending.at < PENDING_MAX_MS) return;
  const { link, href } = pending;
  clearPending();
  if (verdict === 'pass') openAnyway(link, href);
  else openChoice(link, href);
}

// --- the loop -----------------------------------------------------------------------------------------------------

/** The text of an element without Baitline's own words (the choice by a held link can sit inside the description). */
function textOf(root: Element | null): string | undefined {
  if (!root) return undefined;
  let text = '';
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
    if (!n.parentElement?.closest(OURS)) text += n.data;
  }
  return text;
}

/** Reads the title and description from the page, unless it still shows the previous video. */
function readPage(id: string): Video | null {
  const shown = query('ytd-watch-flexy')?.getAttribute('video-id');
  if (shown && shown !== id) return null;
  return videoFromPage(id, textOf(query(TITLE)), textOf(query(DESCRIPTION.join(', '))));
}

/** Looks the video up in the census list by the hash of its id (once per video). */
function lookUp(id: string) {
  if (lookedUp.has(id)) return;
  lookedUp.add(id);
  censusKey(id).then(
    (key) => {
      if (!CENSUS.has(key)) return;
      tracked.add(id);
      schedule(0);
    },
    () => {
      /* no SubtleCrypto (not a secure page): the video's own text still decides */
    },
  );
}

function startVisit(id: string) {
  visit = id;
  visitSince = Date.now();
  reading = null;
  closeChoice(false);
  clearPending();
  if (!id) return;
  lookUp(id);
  setTimeout(() => schedule(0), FALLBACK_AFTER_MS + 50);
  // A fresh payload from the bridge for this visit, whatever any other script on the page has sent before.
  setTimeout(() => window.dispatchEvent(new Event('baitline:ask')), 0);
}

function check() {
  if (stopped) return;
  if (IN_EXTENSION && !runtime()) return stop(); // the extension was updated or removed under this page

  const id = watchVideoId(location.href) ?? '';
  if (id !== visit) startVisit(id);
  if (id && reading?.from !== 'bridge' && Date.now() - visitSince >= FALLBACK_AFTER_MS) {
    const page = readPage(id);
    if (page) reading = keepReading(reading, { video: page, from: 'page' });
  }

  state = tabState(location.href, reading?.video ?? null, { tracked, dismissed });
  if (state.kind === 'lure' || state.kind === 'caution' || state.kind === 'clean') verdicts.set(state.videoId, state.kind);
  report();
  if (navigating || (state.kind !== 'lure' && state.kind !== 'caution')) {
    removeBanner();
    removeNote();
    if (decision() !== 'hold') closeChoice(false); // a click held on a lure's page still on screen keeps its choice
  } else if (languageReady) {
    renderBanner(state, evidence(reading?.video ?? null, state.signals));
    if (state.kind === 'lure') renderNote(state);
    else {
      removeNote();
      if (decision() !== 'hold') closeChoice(false);
    }
  }
  settlePending(); // last, so a choice it opens shows where it stays, below a warning that has just been drawn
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

/** A payload from the bridge, or from any script on the page that sends one the same way: it can only add warnings. */
function onVideo(ev: Event) {
  const v = parseVideo((ev as CustomEvent).detail);
  const id = watchVideoId(location.href);
  if (!v || !id || v.id !== id) return; // only the video on screen
  if (id !== visit) startVisit(id);
  reading = keepReading(reading, { video: v, from: 'bridge' });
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
  closeChoice(false);
  clearPending();
}

function onNavigateFinish() {
  navigating = false;
  clearTimeout(navTimer);
  schedule(0);
}

/** The tags on the lists (search results, home feed, "up next"): videos on the census list, before they are opened. */
const tagger = createTagger({ listed: CENSUS, t, ready: () => languageReady });

/** The one observer of the page: the open video's checks, and the lists' tags. */
const observer = new MutationObserver(() => {
  schedule();
  tagger.schedule();
});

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
  unfollowLanguage();
  observer.disconnect();
  tagger.stop();
  clearTimeout(timer);
  clearTimeout(navTimer);
  window.removeEventListener('baitline:video', onVideo);
  window.removeEventListener('click', onActivate, true);
  window.removeEventListener('auxclick', onActivate, true);
  document.removeEventListener('yt-navigate-start', onNavigateStart);
  document.removeEventListener('yt-navigate-finish', onNavigateFinish);
  removeBanner();
  removeNote();
  closeChoice(false);
  clearPending();
}

window.addEventListener('baitline:video', onVideo);
// Capture on window runs before YouTube's own link handlers, so a held click never opens anything. The script runs at
// document_start, so these come before any listener of the page's own scripts, and hold from the page's first moment.
window.addEventListener('click', onActivate, true);
window.addEventListener('auxclick', onActivate, true);
document.addEventListener('yt-navigate-start', onNavigateStart);
document.addEventListener('yt-navigate-finish', onNavigateFinish);
// "href" too: YouTube re-uses the items of its lists for other videos by changing their links.
observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['pinned', 'hidden', 'video-id', 'href'] });
try {
  runtime()?.onMessage.addListener(onMessage);
} catch {
  /* no popup to answer */
}
// The language: everything waits for the saved choice (a few milliseconds), and follows a change at once, with no
// reload. The warning and the notes are drawn again (their keys hold the language); an open choice keeps its place and
// focus, and only its words change; the tooltip follows through report().
unfollowLanguage = onLanguageChange(() => {
  if (choice) wordChoice(choice.box, choice.href);
  tagger.relabel();
  check();
});
loadLanguage().then(() => {
  languageReady = true;
  check();
  tagger.schedule();
});
schedule(0);

// Pure decisions behind the extension: which videos get the warning or the smaller caution note, what they and the
// popup say, which lines of the video they quote, and what the choice next to a held link tells the student.
// No DOM and no chrome.* APIs here, so test/extension.test.ts runs it in Node. Texts are message keys
// (extension/_locales); the caller translates them.

import { hostOf } from '../../src/defang.ts';
import { SIGNALS, isChatHost, isFileHost, isShortener, scoreVideo, signalSpans, type SignalId } from '../../src/signals.ts';
import { displayHost, linkTarget, watchVideoId } from './youtube.ts';

export interface Video {
  id: string;
  title: string;
  description: string;
}

/** Longest payload the bridge may send, in characters. A YouTube description holds 5,000 characters, so this leaves room
 *  for the title, the id and JSON escaping, and no more: anything bigger is not from the bridge. */
export const MAX_PAYLOAD = 20_000;

/** The video the page bridge sends, as a JSON string. Anything malformed or oversized is ignored. */
export function parseVideo(detail: unknown): Video | null {
  if (typeof detail !== 'string' || detail.length > MAX_PAYLOAD) return null;
  try {
    const v = JSON.parse(detail);
    if (v && typeof v.id === 'string' && typeof v.title === 'string' && typeof v.description === 'string') {
      return { id: v.id, title: v.title, description: v.description };
    }
  } catch {
    /* not JSON */
  }
  return null;
}

/**
 * Fallback when the bridge cannot read YouTube's player data: the title and the description text shown on the page.
 * The collapsed description may be cut short, so this can find fewer signals, but the census list still works.
 */
export function videoFromPage(id: string, title: string | null | undefined, description: string | null | undefined): Video | null {
  const t = title?.trim();
  if (!t) return null;
  return { id, title: t, description: (description ?? '').trim() };
}

/** One reading of the open video's text: from the page bridge (the full description) or from the page itself. */
export interface Reading {
  video: Video;
  from: 'bridge' | 'page';
}

const signsIn = (v: Video) => scoreVideo(v.title, v.description).signals.length;

/**
 * Which reading of the open video to keep when another one arrives during a visit to it. Any script on YouTube can send
 * a payload the way the bridge does, so the first reading stays, and a later payload or the page's own text replaces it
 * only when it finds more warning signs: a verdict once reached is never lowered. With as many signs, the bridge's full
 * description replaces the page's text, which may be cut short.
 */
export function keepReading(kept: Reading | null, next: Reading): Reading {
  if (!kept || kept.video.id !== next.video.id) return next;
  const before = signsIn(kept.video);
  const after = signsIn(next.video);
  if (after > before) return next;
  if (after === before && kept.from === 'page' && next.from === 'bridge') return next;
  return kept;
}

/** What the content script knows about its tab. The popup and the toolbar badge show the same thing. */
export type TabState =
  | { kind: 'not-video' }
  | { kind: 'checking'; videoId: string }
  | { kind: 'clean'; videoId: string; signals: SignalId[] }
  | { kind: 'caution'; videoId: string; signals: SignalId[] }
  | { kind: 'lure'; videoId: string; signals: SignalId[]; tracked: boolean; dismissed: boolean };

export type LureState = Extract<TabState, { kind: 'lure' }>;
export type CautionState = Extract<TabState, { kind: 'caution' }>;

export interface Context {
  /** Videos found on the census list of live lures (looked up by the hash of their id: see census.ts). */
  tracked: ReadonlySet<string>;
  /** Videos whose warning the student folded in this tab. */
  dismissed: ReadonlySet<string>;
}

/**
 * The state of the page at href. The census list comes first: a listed video gets the full warning even while (or if
 * ever) its title and description cannot be read. Otherwise its own text decides: 2 or more signals is a lure (the
 * census rule), exactly one is a caution, none is clean.
 */
export function tabState(href: string, video: Video | null, ctx: Context): TabState {
  const id = watchVideoId(href);
  if (!id) return { kind: 'not-video' };
  const tracked = ctx.tracked.has(id);
  const score = video?.id === id ? scoreVideo(video.title, video.description) : null;
  const signals = score?.signals ?? [];
  if (tracked || score?.verdict === 'lure') return { kind: 'lure', videoId: id, signals, tracked, dismissed: ctx.dismissed.has(id) };
  if (!score) return { kind: 'checking', videoId: id };
  if (score.verdict === 'suspicious') return { kind: 'caution', videoId: id, signals };
  return { kind: 'clean', videoId: id, signals: [] };
}

/** The signals that mean the video offers a download: a locked archive, a file host, a shortened link, a chat download, a
 *  link in the pinned comment, or a request to turn off the antivirus. */
const DOWNLOAD_SIGNALS: readonly SignalId[] = ['archive_password', 'file_host', 'link_shortener', 'chat_download', 'link_in_pinned_comment', 'disable_antivirus'];

/** Whether the evidence shows a download being offered. Without it (only "undetected" claims, a sentence for AI readers, or
 *  a census listing whose text cannot be read) the warning must not say there is a download. */
export const offersDownload = (signals: readonly SignalId[]): boolean => signals.some((s) => DOWNLOAD_SIGNALS.includes(s));

/** Which title the warning, its folded line, the popup and the toolbar tooltip use: the download one only when a download
 *  is offered, else the one about free cheats. */
export function lureTitleKey(signals: readonly SignalId[], base: 'banner' | 'bannerCollapsed' | 'popup' | 'action'): string {
  const dl = offersDownload(signals);
  switch (base) {
    case 'banner':
      return dl ? 'bannerTitle' : 'bannerTitleCheat';
    case 'bannerCollapsed':
      return dl ? 'bannerCollapsed' : 'bannerCollapsedCheat';
    case 'popup':
      return dl ? 'popupLure' : 'popupLureCheat';
    case 'action':
      return dl ? 'actionTitleLure' : 'actionTitleLureCheat';
  }
}

/** A message key with its substitutions. */
export interface Line {
  key: string;
  subs: string[];
}

const line = (key: string, ...subs: string[]): Line => ({ key, subs });

/** The signal's label, worded as a warning ("Hides the download link in a pinned comment"). */
export const signalKey = (id: SignalId): string => `signal_${id}`;

/** Signals in the order of src/signals.ts, whatever order they came in. */
export function orderSignals(ids: readonly SignalId[]): SignalId[] {
  return SIGNALS.map((s) => s.id).filter((id) => ids.includes(id));
}

// --- quoting the video ---------------------------------------------------------------------------------------------

/** At most this many quotes in a warning: enough to convince, short enough to read. */
export const MAX_QUOTES = 3;
/** Longest quote, in characters, before it is cut at a word with "…". */
export const QUOTE_MAX = 60;

const LINK = /\b(?:hxxps?|https?):\/\/(?:\[\.\]|[^\s<>"'()[\]])+/gi;
const linkHost = (link: string) => hostOf(link.replace(/[.,;:!?]+$/, '').replace(/^hxxp/i, 'http').replace(/\[\.\]/g, '.'));

/**
 * The words behind a signal, made fit to show: links become their site ("mediafire.com/…"), an archive password is
 * never repeated ("Password: …"), spaces are folded and anything long is cut at a word.
 */
export function quoteOf(raw: string, signal: SignalId): string {
  let q = raw.replace(LINK, (link) => {
    const host = linkHost(link);
    return host ? `${host}/…` : '…';
  });
  if (signal === 'archive_password') q = q.replace(/([:：=])\s*\S+\s*$/, '$1 …');
  q = q.replace(/\s+/g, ' ').replace(/^[\s:：=*_|>•·–—-]+/, '').replace(/[\s*_]+$/, '');
  if (q.length > QUOTE_MAX) {
    const cut = q.slice(0, QUOTE_MAX - 1);
    const space = cut.lastIndexOf(' ');
    q = `${(space > QUOTE_MAX / 2 ? cut.slice(0, space) : cut).replace(/[\s,;:.]+$/, '')}…`;
  }
  return q;
}

/** Why the quoted words are a warning sign, as a message key ("reason_…"). */
export function reasonKey(signal: SignalId, quote: string, signals: readonly SignalId[]): string {
  // "files are completely clean" next to "turn off your antivirus": the two lines answer each other.
  if (signal === 'undetected_claim' && signals.includes('disable_antivirus') && /clean|virus|safe/i.test(quote)) return 'reason_clean_claim';
  return `reason_${signal}`;
}

/** One line of evidence in the warning. */
export interface Evidence {
  signal: SignalId;
  /** The words of this video that set the signal off (see quoteOf), or null when there is nothing to quote. */
  quote: string | null;
  /** Message key: why the quote is a warning sign, or the signal's label when there is no quote. */
  text: string;
}

/**
 * The evidence for a warning: for the first MAX_QUOTES signals (in census order) that can be quoted, the first stretch of
 * the description (else the title) behind them, with a one-line reason; then the other signals by their label.
 */
export function evidence(video: Video | null, signals: readonly SignalId[]): Evidence[] {
  const ordered = orderSignals(signals);
  const found = new Map<SignalId, string>();
  if (video) {
    for (const text of [video.description, video.title]) {
      for (const span of signalSpans(text, ordered)) {
        if (!found.has(span.signal)) found.set(span.signal, quoteOf(text.slice(span.start, span.end), span.signal));
      }
    }
  }
  const quoted = ordered.filter((id) => found.get(id)).slice(0, MAX_QUOTES);
  return [
    ...quoted.map((signal) => {
      const quote = found.get(signal) as string;
      return { signal, quote, text: reasonKey(signal, quote, ordered) };
    }),
    ...ordered.filter((id) => !quoted.includes(id)).map((signal) => ({ signal, quote: null, text: signalKey(signal) })),
  ];
}

// --- the popup -------------------------------------------------------------------------------------------------------

export type Tone = 'lure' | 'caution' | 'clean' | 'idle';

export interface PopupModel {
  tone: Tone;
  title: Line;
  body: Line | null;
  items: string[];
  /** The student folded the warning on the page: offer to show it again. */
  showAgain: boolean;
}

/** What the toolbar popup shows. null means Baitline is not running in the tab (not YouTube, or opened before install). */
export function popupModel(state: TabState | null): PopupModel {
  const quiet = { body: null, items: [], showAgain: false };
  if (state === null) return { ...quiet, tone: 'idle', title: line('popupNoPage'), body: line('popupNoPageBody') };
  const labels = (ids: readonly SignalId[]) => orderSignals(ids).map(signalKey);
  switch (state.kind) {
    case 'not-video':
      return { ...quiet, tone: 'idle', title: line('popupNotVideo'), body: line('popupNotVideoBody') };
    case 'checking':
      return { ...quiet, tone: 'idle', title: line('popupChecking') };
    case 'lure': {
      const body = line(state.signals.length > 0 ? 'popupLureBody' : 'bannerTrackedOnly');
      const items = state.signals.length > 0 ? [...labels(state.signals), ...(state.tracked ? ['trackedItem'] : [])] : [];
      return { tone: 'lure', title: line(lureTitleKey(state.signals, 'popup')), body, items, showAgain: state.dismissed };
    }
    case 'caution':
      return { ...quiet, tone: 'caution', title: line('popupCaution'), items: labels(state.signals) };
    case 'clean':
      // A clean state that carries a sign comes from an older content script (or the dev mocks): it is a caution.
      if (state.signals?.length) return { ...quiet, tone: 'caution', title: line('popupCaution'), items: labels(state.signals) };
      return { ...quiet, tone: 'clean', title: line('popupClean'), body: line('popupCleanBody') };
  }
}

// --- the choice next to a held link ------------------------------------------------------------------------------------

export type LinkKind = 'file_host' | 'link_shortener' | 'chat' | 'other';

/** What kind of place a host is, from the same host lists the signals use (src/signals.ts), so the two never drift. */
export function hostKind(host: string): LinkKind {
  if (isFileHost(host)) return 'file_host';
  if (isShortener(host)) return 'link_shortener';
  if (isChatHost(host)) return 'chat';
  return 'other';
}

const CHOICE_KEYS: Record<LinkKind, string> = {
  file_host: 'choiceFileHost',
  link_shortener: 'choiceShortener',
  chat: 'choiceChat',
  other: 'choiceOther',
};

/** What the choice next to a held link says: the real host behind YouTube's /redirect, and what kind of place it is. */
export function choiceMessage(href: string): Line {
  const target = linkTarget(href);
  if (!target) return line('choiceUnknown');
  const host = displayHost(target);
  return line(CHOICE_KEYS[hostKind(host)], host);
}

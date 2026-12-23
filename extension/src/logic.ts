// Pure decisions behind the extension: which videos get the warning or the smaller caution note, what they and the
// popup say, which lines of the video they quote, and what the choice next to a held link tells the student.
// No DOM and no chrome.* APIs here, so test/extension.test.ts runs it in Node. Texts are message keys
// (extension/_locales); the caller translates them.

import { quoteCommand, type Step } from '../../src/command.ts';
import { hostOf } from '../../src/defang.ts';
import {
  SIGNALS, commandsIn, isChatHost, isFileHost, isShortener, linksIn, normalise, offerSpan, passwordsIn, scoreVideo, signalSpans, withoutPasswords, type SignalId,
} from '../../src/signals.ts';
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

/** What a reading's signs add up to (a strong one counts as two), so a reading that turns a note into a warning wins. */
const signsIn = (v: Video) => scoreVideo(v.title, v.description).score;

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
 * ever) its title and description cannot be read. Otherwise its own text decides: 2 or more signals, or a strong one alone,
 * is a lure (the census rule), exactly one is a caution, none is clean.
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

/** The signals that mean the video offers a download: a command that brings one, a game with no official version for that
 *  device, a locked archive, a file host, a shortened link, a chat download, a link in a comment or a post, a link to the
 *  download on a site that is no store, or a request to turn off a protection. */
const DOWNLOAD_SIGNALS: readonly SignalId[] = [
  'run_command', 'fake_release', 'archive_password', 'file_host', 'link_shortener', 'chat_download', 'link_in_pinned_comment', 'disable_antivirus', 'download_link',
];

/** Whether the evidence shows a download being offered. Without it (only "undetected" claims, a sentence for AI readers, or
 *  a census listing whose text cannot be read) the warning must not say there is a download. */
export const offersDownload = (signals: readonly SignalId[]): boolean => signals.some((s) => DOWNLOAD_SIGNALS.includes(s));

/** Which title the warning, its folded line, the popup and the toolbar tooltip use: the one about a command when the video
 *  asks for one (there may be no download link at all), the download one only when a download is offered, else the one
 *  about videos like this one, true for every kind of fake download and for a listed video nobody can read. */
export function lureTitleKey(signals: readonly SignalId[], base: 'banner' | 'bannerCollapsed' | 'popup' | 'action'): string {
  if (signals.includes('run_command')) {
    return { banner: 'bannerTitleCommand', bannerCollapsed: 'bannerCollapsedCommand', popup: 'popupLureCommand', action: 'actionTitleLureCommand' }[base];
  }
  const dl = offersDownload(signals);
  switch (base) {
    case 'banner':
      return dl ? 'bannerTitle' : 'bannerTitleVideo';
    case 'bannerCollapsed':
      return dl ? 'bannerCollapsed' : 'bannerCollapsedVideo';
    case 'popup':
      return dl ? 'popupLure' : 'popupLureVideo';
    case 'action':
      return dl ? 'actionTitleLure' : 'actionTitleLureVideo';
  }
}

/** A message key with its substitutions. */
export interface Line {
  key: string;
  subs: string[];
}

const line = (key: string, ...subs: string[]): Line => ({ key, subs });

/** The signal's label, worded as a warning ("Hides the download link in a comment or a post"). */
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

/** Some words with every link cut to its site ("mediafire.com/…"): written in full, without "https://" ("discord.gg/abc"),
 *  defanged, hidden or broken up ("www .mediafire .com/file/abc"). */
function sitesOnly(words: string): string {
  const site = (host: string | null) => (host ? `${host}/…` : '…');
  let out = '';
  let at = 0;
  for (const l of [...linksIn(words)].sort((a, b) => a.start - b.start || b.end - a.end)) {
    if (l.start < at) continue;
    out += words.slice(at, l.start) + site(hostOf(l.url));
    at = l.end;
  }
  return (out + words.slice(at)).replace(LINK, (link) => site(linkHost(link))).replace(/…[.,;:!?]+$/, '…');
}

/**
 * The words behind a signal, made fit to show: links become their site ("mediafire.com/…"), an archive password is
 * never repeated ("Password: …"), spaces are folded and anything long is cut at a word. A command keeps its words, with
 * its addresses disarmed ("irm example[.]com/… | iex").
 */
export function quoteOf(raw: string, signal: SignalId): string {
  if (signal === 'run_command') return quoteCommand(raw, QUOTE_MAX);
  let q = sitesOnly(raw);
  if (signal === 'archive_password') q = q.replace(/([:：=])\s*\S+\s*$/, '$1 …');
  q = q.replace(/\s+/g, ' ').replace(/^[\s:：=*_|>•·–—-]+/, '').replace(/[\s*_,;]+$/, '');
  if (q.length > QUOTE_MAX) {
    const cut = q.slice(0, QUOTE_MAX - 1);
    const space = cut.lastIndexOf(' ');
    q = `${(space > QUOTE_MAX / 2 ? cut.slice(0, space) : cut).replace(/[\s,;:.]+$/, '')}…`;
  }
  return q;
}

/** Longest stretch of a video read for one quote, in characters: far more than is shown. */
const QUOTE_FROM = 400;

/** The words from start to end of a text, made fit to show (quoteOf) and without any of the video's passwords: hidden before
 *  the quote is cut, so no half of one is left, and again after it. Null when nothing is left to read. */
function quoteFrom(text: string, start: number, end: number, signal: SignalId, passwords: readonly string[]): string | null {
  let raw = text.slice(start, Math.min(end, start + QUOTE_FROM));
  if (raw.length < end - start) raw = raw.replace(/(?<=\s)\S+$/, '');
  const quote = withoutPasswords(quoteOf(withoutPasswords(raw, passwords), signal), passwords);
  return /[\p{L}\p{N}]/u.test(quote) ? quote : null;
}

/** The protections disable_antivirus reads besides the antivirus, each with its own reason: the line says what was asked. */
const PROTECTIONS: readonly [asked: RegExp, reason: string][] = [
  [/smart ?screen/i, 'reason_smartscreen'],
  [/unknown|untrusted|desconocid/i, 'reason_unknown_sources'],
  [/developer mode|desarrollador|unpacked|descomprimida|sin empaquetar|chrome:/i, 'reason_developer_mode'],
  [/exclusi|excep|white ?list/i, 'reason_exclusion'],
  [/play protect|windows security|seguridad de windows|threat|tamper|protecci[oó]n contra/i, 'reason_protection'],
];

/** Why the quoted words are a warning sign, as a message key ("reason_…"). */
export function reasonKey(signal: SignalId, quote: string, signals: readonly SignalId[]): string {
  if (signal === 'disable_antivirus') {
    const words = normalise(quote).text;
    const other = PROTECTIONS.find(([asked]) => asked.test(words));
    if (other) return other[1];
  }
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
  /** For a quoted command: what it would do, to say instead of text (stepText() in src/command-text.ts). */
  step?: Step;
}

/**
 * The evidence for a warning: for the first MAX_QUOTES signals (in census order) that can be quoted, the first stretch of
 * the description (else the title) behind them, with a one-line reason; then the other signals by their label. No quote
 * holds a password of the video, whatever signal it is for.
 */
export function evidence(video: Video | null, signals: readonly SignalId[]): Evidence[] {
  const ordered = orderSignals(signals);
  const found = new Map<SignalId, string>();
  let step: Step | undefined;
  if (video && ordered.length > 0) {
    const passwords = [...new Set([...passwordsIn(video.description), ...passwordsIn(video.title)])];
    const keep = (text: string, start: number, end: number, signal: SignalId) => {
      const quote = found.has(signal) ? null : quoteFrom(text, start, end, signal, passwords);
      if (quote) found.set(signal, quote);
    };
    for (const text of [video.description, video.title]) {
      if (ordered.includes('run_command') && !step) {
        // The command itself, when the text shows it, before an instruction to paste one.
        const commands = commandsIn(text);
        const c = commands.find((x) => x.kind === 'command') ?? commands[0];
        if (c) {
          step = c.steps[0];
          keep(text, c.start, c.end, 'run_command');
        }
      }
      for (const span of signalSpans(text, ordered)) keep(text, span.start, span.end, span.signal);
    }
    // The words of the title that offer it: never shown for a title that carries no such sign.
    const offer = ordered.includes('bait_title') ? offerSpan(video.title) : null;
    if (offer) keep(video.title, offer.start, offer.end, 'bait_title');
  }
  const quoted = ordered.filter((id) => found.get(id)).slice(0, MAX_QUOTES);
  return [
    ...quoted.map((signal) => {
      const quote = found.get(signal) as string;
      return { signal, quote, text: reasonKey(signal, quote, ordered), ...(signal === 'run_command' && step ? { step } : {}) };
    }),
    ...ordered.filter((id) => !quoted.includes(id)).map((signal) => ({ signal, quote: null, text: signalKey(signal) })),
  ];
}

// --- the popup -------------------------------------------------------------------------------------------------------

export type Tone = 'lure' | 'caution' | 'clean' | 'idle';

/** How many lines the popup lists on a lure. Chrome caps a popup at 600 px: with more, "Show the warning again" would be out of
 *  sight. The warning on the page has them all. */
export const POPUP_LINES = 3;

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
      const all = labels(state.signals);
      const listed = state.tracked ? ['trackedItem'] : [];
      const main = all.slice(0, POPUP_LINES - listed.length);
      const body = all.length === 0 ? line('bannerTrackedOnly') : all.length > main.length ? line('popupLureMore', String(all.length)) : line('popupLureBody');
      const items = all.length > 0 ? [...main, ...listed] : [];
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

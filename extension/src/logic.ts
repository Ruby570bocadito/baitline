// Pure decisions behind the extension: which videos get a warning, what the warning and the popup say, and what a
// held link click tells the student. No DOM and no chrome.* APIs here, so test/extension.test.ts runs it in Node.
// Texts are message keys (extension/_locales); the caller translates them.

import { SIGNALS, scoreVideo, type SignalId } from '../../src/signals.ts';
import { displayHost, linkTarget, watchVideoId } from './youtube.ts';

export interface Video {
  id: string;
  title: string;
  description: string;
}

/** The video the page bridge sends, as a JSON string. Anything malformed or oversized is ignored. */
export function parseVideo(detail: unknown): Video | null {
  if (typeof detail !== 'string' || detail.length > 100_000) return null;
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
 * The collapsed description is truncated, so this finds fewer signals, but the census list still works.
 */
export function videoFromPage(id: string, title: string | null | undefined, description: string | null | undefined): Video | null {
  const t = title?.trim();
  if (!t) return null;
  return { id, title: t, description: (description ?? '').trim() };
}

/** What the content script knows about its tab. The popup and the toolbar badge show the same thing. */
export type TabState =
  | { kind: 'not-video' }
  | { kind: 'checking'; videoId: string }
  | { kind: 'clean'; videoId: string; signals: SignalId[] }
  | { kind: 'lure'; videoId: string; signals: SignalId[]; tracked: boolean; dismissed: boolean };

export type LureState = Extract<TabState, { kind: 'lure' }>;

export interface Context {
  /** Videos in the census list of live lures (data/public/latest.json). */
  tracked: ReadonlySet<string>;
  /** Videos whose warning the student hid in this tab. */
  dismissed: ReadonlySet<string>;
}

/**
 * The state of the page at href. A video gets a warning when its title and description carry 2 or more signals
 * (the census rule) or when the census already lists it as a lure.
 */
export function tabState(href: string, video: Video | null, ctx: Context): TabState {
  const id = watchVideoId(href);
  if (!id) return { kind: 'not-video' };
  if (!video || video.id !== id) return { kind: 'checking', videoId: id };
  const score = scoreVideo(video.title, video.description);
  const tracked = ctx.tracked.has(id);
  if (score.verdict === 'lure' || tracked) {
    return { kind: 'lure', videoId: id, signals: score.signals, tracked, dismissed: ctx.dismissed.has(id) };
  }
  return { kind: 'clean', videoId: id, signals: score.signals };
}

/** A message key with its substitutions. */
export interface Line {
  key: string;
  subs: string[];
}

const line = (key: string, ...subs: string[]): Line => ({ key, subs });

export const signalKey = (id: SignalId): string => `signal_${id}`;

/** Signals in the order of src/signals.ts, whatever order they came in. */
export function orderSignals(ids: readonly SignalId[]): SignalId[] {
  return SIGNALS.map((s) => s.id).filter((id) => ids.includes(id));
}

export interface WarningModel {
  /** The line above the list. */
  count: Line;
  /** The list: one message key per signal, then the census entry. */
  items: string[];
}

export function warningModel(s: { signals: readonly SignalId[]; tracked: boolean }): WarningModel {
  const items = orderSignals(s.signals).map(signalKey);
  if (items.length === 0) return { count: line('bannerTrackedOnly'), items };
  if (s.tracked) items.push('trackedItem');
  return { count: line('bannerCount', String(s.signals.length), String(SIGNALS.length)), items };
}

export type Tone = 'lure' | 'note' | 'clean' | 'idle';

export interface PopupModel {
  tone: Tone;
  title: Line;
  body: Line | null;
  items: string[];
  /** The student hid the warning on the page: offer to show it again. */
  showAgain: boolean;
}

/** What the toolbar popup shows. null means Baitline is not running in the tab (not YouTube, or opened before install). */
export function popupModel(state: TabState | null): PopupModel {
  const quiet = { body: null, items: [], showAgain: false };
  if (state === null) return { ...quiet, tone: 'idle', title: line('popupNoPage'), body: line('popupNoPageBody') };
  switch (state.kind) {
    case 'not-video':
      return { ...quiet, tone: 'idle', title: line('popupNotVideo'), body: line('popupNotVideoBody') };
    case 'checking':
      return { ...quiet, tone: 'idle', title: line('popupChecking') };
    case 'lure': {
      const w = warningModel(state);
      return { tone: 'lure', title: line('popupLure'), body: w.count, items: w.items, showAgain: state.dismissed };
    }
    case 'clean':
      if (state.signals.length > 0) {
        return { ...quiet, tone: 'note', title: line('popupOneSign'), body: line('popupOneSignBody'), items: orderSignals(state.signals).map(signalKey) };
      }
      return { ...quiet, tone: 'clean', title: line('popupClean'), body: line('popupCleanBody') };
  }
}

export type LinkKind = 'file_host' | 'link_shortener' | 'chat' | 'other';

const FILE_HOST = SIGNALS.find((s) => s.id === 'file_host');
const SHORTENER = SIGNALS.find((s) => s.id === 'link_shortener');
const CHAT_HOSTS = new Set(['discord.gg', 'discord.com', 'discordapp.com', 't.me', 'telegram.me', 'telegram.dog']);

/** What kind of place a host is. Asks the same host lists the signals use (src/signals.ts), so the two never drift. */
export function hostKind(host: string): LinkKind {
  const probe = `https://${host}/`;
  if (FILE_HOST?.test('', probe)) return 'file_host';
  if (SHORTENER?.test('', probe)) return 'link_shortener';
  if (CHAT_HOSTS.has(host)) return 'chat';
  return 'other';
}

const HELD_KEYS: Record<LinkKind, string> = {
  file_host: 'heldFileHost',
  link_shortener: 'heldShortener',
  chat: 'heldChat',
  other: 'heldOther',
};

/** What the student reads when Baitline holds the first click on a link: where it really leads, in plain words. */
export function heldMessage(href: string): Line {
  const target = linkTarget(href);
  if (!target) return line('heldUnknown');
  const host = displayHost(target);
  return line(HELD_KEYS[hostKind(host)], host);
}

/** Remembers a held link by its real target, so the second click opens it even after YouTube re-draws the link. */
export function heldKey(href: string): string {
  return linkTarget(href)?.href ?? href;
}

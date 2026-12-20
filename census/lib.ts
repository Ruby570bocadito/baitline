// Pure logic of one census pass: no network and no files, so every step can be tested on fixtures.
// census/pipeline.ts does the API calls and the writing and calls these functions in order.
//
// Safety: nothing here visits, resolves or downloads a link. A description is read to score it and to reduce each
// link to a defanged host plus a short hash; the description itself never leaves this module.

import { createHash } from 'node:crypto';
import { SIGNALS, scoreVideo, type SignalId, type Verdict } from '../src/signals.ts';
import { defang, defangText, extractUrls, hostOf } from '../src/defang.ts';

export const WINDOW_DAYS = 60;
export const DAY = 864e5;
/** Signals active in this version of src/signals.ts. Stored in every run file, so a later reader knows which signal
 *  set produced its verdicts (a lure is 2 or more of them). */
export const SIGNAL_SET: SignalId[] = SIGNALS.map((s) => s.id);
/** Links to these hosts are social profiles or official sites, not downloads, so they are not kept as destinations. */
export const SOCIAL =
  /(^|\.)(youtube\.com|youtu\.be|discord\.gg|discord\.com|twitter\.com|x\.com|instagram\.com|tiktok\.com|fortnite\.com|roblox\.com|t\.me|whatsapp\.com|facebook\.com|twitch\.tv|patreon\.com|paypal\.me|linktr\.ee)$/;

export type Group = 'census' | 'control';

export interface Destination {
  /** Defanged host, e.g. mediafire[.]com. */
  host: string;
  /** First 16 hex characters of the SHA-256 of the normalised link: the same folder gives the same key. */
  key: string;
}

export interface VideoRow {
  id: string;
  /** Defanged title (public; needed for the lure of the week). The description is never stored. */
  title: string;
  group: Group;
  published: string;
  views: number;
  channelId: string;
  channelAgeDays: number | null;
  channelVideos: number | null;
  /** Channel older than 5 years with 20 videos or fewer: a pattern of bought or hijacked channels. Context only. */
  oldQuietChannel: boolean;
  signals: SignalId[];
  score: number;
  verdict: Verdict;
  queries: string[];
  destinations: Destination[];
}

export interface Tracked {
  published?: string;
  firstSeen: string;
  lastAlive: string;
  removedAt: string | null;
  views: number;
  channelId: string;
  signals: SignalId[];
}

export type Tracker = Record<string, Tracked>;

export interface SharedDestination {
  key: string;
  host: string;
  channels: number;
  videos: number;
  views: number;
}

// The few fields of YouTube Data API v3 resources that the census reads.
export interface YtVideo {
  id: string;
  snippet: { title: string; description?: string; publishedAt: string; channelId: string };
  statistics?: { viewCount?: string | number };
}
export interface YtChannel {
  id: string;
  snippet?: { publishedAt?: string };
  statistics?: { videoCount?: string | number };
}
export interface YtStatus {
  id: string;
  status?: { privacyStatus?: string };
  statistics?: { viewCount?: string | number };
}

export const chunks = <T>(a: T[], n: number): T[][] =>
  Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

/** A count from the API ("1234") as a number; anything that is not a finite number gives the fallback. */
export function count(value: unknown, fallback: number): number {
  if (value === undefined || value === null || value === '') return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/** Destinations become a defanged host plus a hash of the full link: enough to see that 14 channels share one
 *  folder, without ever publishing the folder. Social profiles and official sites return null. */
export function destination(url: string): Destination | null {
  const host = hostOf(url);
  if (!host || SOCIAL.test(host)) return null;
  const normalized = url.replace(/[?#].*$/, '').replace(/\/+$/, '').toLowerCase();
  return { host: defang(host), key: createHash('sha256').update(normalized).digest('hex').slice(0, 16) };
}

/** Every distinct download destination in a description, in order of first appearance. */
export function destinationsOf(description: string): Destination[] {
  const out = new Map<string, Destination>();
  for (const u of extractUrls(description)) {
    const d = destination(u);
    if (d) out.set(d.key, d);
  }
  return [...out.values()];
}

// Bare domains ("get it at krnl.gg") are not live links for the published-data test, but chat apps and some
// renderers still turn them into links, so titles get their dots defanged too.
const BARE_DOMAIN =
  /\b(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+(?:com|net|org|gg|io|to|lol|xyz|me|cc|ru|su|site|online|app|dev|pro|club|top|link|win|vip|fun|shop|store|co|tk|ml|ga|cf|gq|pw|biz|info|ly|gl|sh|so|ws|zip|mov|cloud|tech|live|space|website|ink|bz|ai|tv|nz|ee|ms|fr|de|es|uk|ac|cx|wtf|rip|exe)\b/gi;

/** A title safe to publish: full links defanged by src/defang.ts, then bare domains defanged as well. */
export function defangTitle(title: string): string {
  return defangText(title).replace(BARE_DOMAIN, (d) => d.replace(/\./g, '[.]'));
}

export interface SearchResult {
  query: string;
  control: boolean;
  ids: string[];
}

/** Merges search results (census queries first, then control queries) into the queries that found each video and
 *  the set of videos found only by control queries. A video found by any census query belongs to the census. */
export function mergeSearch(results: SearchResult[]): { found: Map<string, string[]>; controlOnly: Set<string> } {
  const found = new Map<string, string[]>();
  const controlOnly = new Set<string>();
  for (const { query, control, ids } of results) {
    for (const id of ids) {
      if (control && !found.has(id)) controlOnly.add(id);
      if (!control) controlOnly.delete(id);
      found.set(id, [...(found.get(id) ?? []), query]);
    }
  }
  return { found, controlOnly };
}

/** One published row per video: scores and context, a defanged title, and no description. */
export function buildRow(v: YtVideo, ch: YtChannel | undefined, ctx: { now: number; group: Group; queries: string[] }): VideoRow {
  const description = v.snippet.description ?? '';
  const s = scoreVideo(v.snippet.title, description);
  const created = ch?.snippet?.publishedAt ? Date.parse(ch.snippet.publishedAt) : NaN;
  const channelAgeDays = ch && Number.isFinite(created) ? Math.floor((ctx.now - created) / DAY) : null;
  const channelVideos = ch ? count(ch.statistics?.videoCount, 0) : null;
  return {
    id: v.id,
    title: defangTitle(v.snippet.title),
    group: ctx.group,
    published: v.snippet.publishedAt,
    views: count(v.statistics?.viewCount, 0),
    channelId: v.snippet.channelId,
    channelAgeDays,
    channelVideos,
    oldQuietChannel: channelAgeDays !== null && channelVideos !== null && channelAgeDays > 5 * 365 && channelVideos <= 20,
    signals: s.signals,
    score: s.score,
    verdict: s.verdict,
    queries: ctx.queries,
    destinations: destinationsOf(description),
  };
}

/** Census lures of this pass join the tracker (first sight keeps its date); views are updated for all of them. */
export function addLures(tracker: Tracker, rows: VideoRow[], stamp: string): Tracker {
  const next = structuredClone(tracker);
  for (const r of rows) {
    if (r.group !== 'census' || r.verdict !== 'lure') continue;
    next[r.id] ??= { firstSeen: stamp, lastAlive: stamp, removedAt: null, views: r.views, channelId: r.channelId, signals: r.signals };
    next[r.id].views = r.views;
    next[r.id].published ??= r.published;
  }
  return next;
}

/** Tracked lures that were still up at the last check: the ones to ask YouTube about. */
export const openLureIds = (tracker: Tracker): string[] => Object.keys(tracker).filter((id) => !tracker[id].removedAt);

/** Applies YouTube's answer for the open lures: public ones are alive (views refreshed); any open lure YouTube did not
 *  return as public was deleted, made private or unlisted, or lost its channel, and is marked removed now. */
export function applyAliveCheck(tracker: Tracker, open: string[], answer: YtStatus[], stamp: string): Tracker {
  const next = structuredClone(tracker);
  const alive = new Set<string>();
  for (const v of answer) {
    if (!next[v.id] || v.status?.privacyStatus !== 'public') continue;
    alive.add(v.id);
    next[v.id].views = count(v.statistics?.viewCount, next[v.id].views);
  }
  for (const id of open) {
    if (!next[id]) continue;
    if (alive.has(id)) next[id].lastAlive = stamp;
    else next[id].removedAt = stamp;
  }
  return next;
}

const isCensusLure = (r: Pick<VideoRow, 'group' | 'verdict'>) => r.group !== 'control' && r.verdict === 'lure';

/** The same hidden link used by 2 or more channels among this pass's census lures, most channels first. */
export function sharedDestinations(rows: VideoRow[]): SharedDestination[] {
  const shared = new Map<string, { host: string; channels: Set<string>; videos: Set<string>; views: number }>();
  for (const r of rows.filter(isCensusLure)) {
    for (const d of r.destinations) {
      const e = shared.get(d.key) ?? { host: d.host, channels: new Set<string>(), videos: new Set<string>(), views: 0 };
      e.channels.add(r.channelId);
      e.videos.add(r.id);
      e.views += r.views;
      shared.set(d.key, e);
    }
  }
  return [...shared.entries()]
    .filter(([, e]) => e.channels.size >= 2)
    .sort((a, b) => b[1].channels.size - a[1].channels.size)
    .map(([key, e]) => ({ key, host: e.host, channels: e.channels.size, videos: e.videos.size, views: e.views }));
}

/** latest.json: the summary read by the web page (web/sync-data.mjs) and the extension (liveLureIds). Fields are only
 *  ever added, never renamed or removed. */
export function summarize(input: { rows: VideoRow[]; tracker: Tracker; stamp: string; run: string; queries: number }) {
  const { rows, tracker, stamp } = input;
  const census = rows.filter((r) => r.group === 'census');
  const lures = census.filter((r) => r.verdict === 'lure');
  const control = rows.filter((r) => r.group === 'control');
  const talking = census.filter((r) => r.signals.includes('talks_to_ai'));
  return {
    generatedAt: stamp,
    run: input.run,
    windowDays: WINDOW_DAYS,
    queries: input.queries,
    videosSeen: census.length,
    lures: lures.length,
    suspicious: census.filter((r) => r.verdict === 'suspicious').length,
    lureChannelsOldQuiet: new Set(lures.filter((r) => r.oldQuietChannel).map((r) => r.channelId)).size,
    lureChannels: new Set(lures.map((r) => r.channelId)).size,
    control: { videos: control.length, flaggedAsLure: control.filter((r) => r.verdict === 'lure').length },
    talksToAi: { videos: talking.length, channels: new Set(talking.map((r) => r.channelId)).size },
    viewsOnLures: lures.reduce((a, r) => a + r.views, 0),
    tracked: Object.keys(tracker).length,
    trackedRemoved: Object.values(tracker).filter((t) => t.removedAt).length,
    liveLureIds: openLureIds(tracker),
    sharedDestinations: sharedDestinations(rows),
  };
}

export type Summary = ReturnType<typeof summarize>;

/** File name of a run: 2026-12-20T15:30:12.345Z → 2026-12-20T1530. */
export const runName = (stamp: string): string => stamp.replace(/[:]/g, '').slice(0, 15);

/** runs/<name>.json: every video seen in this pass. Compact JSON (it is the largest file). */
export function runFile(input: { stamp: string; queries: string[]; controlQueries: string[]; rows: VideoRow[] }) {
  return {
    generatedAt: input.stamp,
    queries: input.queries,
    controlQueries: input.controlQueries,
    windowDays: WINDOW_DAYS,
    signalSet: SIGNAL_SET,
    videos: input.rows,
  };
}

/** One line of the git-ignored raw export (BAITLINE_RAW=1): defanged description and the raw links, never published. */
export function rawLine(v: YtVideo, group: Group): string {
  const description = v.snippet.description ?? '';
  return JSON.stringify({
    id: v.id,
    group,
    title: defangText(v.snippet.title),
    description: defangText(description),
    links: extractUrls(description).filter((u) => !SOCIAL.test(hostOf(u) ?? '')),
  });
}

// Pure logic of one census pass: no network and no files, so every step can be tested on fixtures.
// census/pipeline.ts does the API calls and the writing and calls these functions in order.
//
// Safety: nothing here visits, resolves or downloads a link. A description is read to score it and to reduce each
// link to a defanged host plus a short hash; the description itself never leaves this module.
//
// Minimisation: a run row carries a channel key, never a channel id. The key is an HMAC of the channel id under a
// random salt made for that run and never stored, so it groups one channel's videos inside one run (shared links, the
// network) but cannot be reversed or matched across runs. The tracker keeps no channel at all.
//
// Families: a run searches one family (census/families.ts). The tracker holds the lures of both, each entry with the family
// that first flagged it, and every run refreshes all of them; the numbers of a summary are those of its own family.

import { createHash, createHmac } from 'node:crypto';
import { SIGNALS, SIGNAL_SET, isChatHost, isFileHost, isShortener, scoreVideo, type SignalId, type Verdict } from '../src/signals.ts';
import { defang, defangText, extractUrls, findLinks, hostOf } from '../src/defang.ts';
import { FAMILIES, familyOf, type Family } from './families.ts';
import { querySetOf } from './query-set.ts';
import { TEMPLATE_METHOD, TEMPLATE_THRESHOLD, templateFingerprint, templateGroups } from './templates.ts';

export const WINDOW_DAYS = 60;
/** The country every search is asked as (search.list's regionCode). YouTube answers a search differently by country and,
 *  when the question names none, by the place of the machine that asks; with one always named, a run sees the same from
 *  GitHub's machines and from anyone's computer. Written into every run file and summary. */
export const SEARCH_REGION = 'US';
export const DAY = 864e5;
/** YouTube API Services terms: API data that is not refreshed is not kept longer than this. */
export const RETENTION_DAYS = 30;
/** Version of the signal rules in src/signals.ts ("v2.3"): written into every run file, tracker entry and history line,
 *  so a change of rules is never read as a change in the world. The searches have their own version, the query set
 *  (census/query-set.ts), written into every run file, latest.json and history line for the same reason. */
export { SIGNAL_SET };
/** Runs and tracker entries from before the set was recorded (20 Dec 2026) were all scored with set v1. */
export const LEGACY_SIGNAL_SET = 'v1';
/** Ids of the signals active in this version of src/signals.ts (a lure is 2 or more of them). */
export const SIGNAL_IDS: SignalId[] = SIGNALS.map((s) => s.id);
/** Links to these hosts are social profiles or official sites, not downloads, so they are not kept as destinations. */
export const SOCIAL =
  /(^|\.)(youtube\.com|youtu\.be|discord\.gg|discord\.com|twitter\.com|x\.com|instagram\.com|tiktok\.com|fortnite\.com|roblox\.com|t\.me|whatsapp\.com|facebook\.com|twitch\.tv|patreon\.com|paypal\.me|linktr\.ee)$/;
/** An alive check that returns nothing for a chunk of at least this many open lures is a glitch, not a mass removal. */
export const MIN_CHUNK_FOR_GLITCH = 10;

export type Group = 'census' | 'control';

export interface Destination {
  /** Defanged host, e.g. mediafire[.]com. */
  host: string;
  /** First 16 hex characters of the SHA-256 of the normalised link: the same folder gives the same key. */
  key: string;
}

export interface VideoRow {
  id: string;
  /** Defanged title (kept in the private run file for the lure of the week; never published as is). */
  title: string;
  group: Group;
  published: string;
  views: number;
  /** HMAC of the channel id under this run's random salt: the same channel has the same key within this run only. */
  channelKey: string;
  channelAgeDays: number | null;
  channelVideos: number | null;
  /** Channel older than 5 years with 20 videos or fewer: a pattern of bought or hijacked channels. Context only. */
  oldQuietChannel: boolean;
  signals: SignalId[];
  score: number;
  verdict: Verdict;
  queries: string[];
  destinations: Destination[];
  /** Fingerprint of the description's template (census/templates.ts), or null for a description under 10 words. Kept in
   *  the private run file only; public files get template cluster sizes. */
  template: string | null;
}

/** One tracked lure in the private tracker (data/runs-private/tracker.json), keyed by video id. No channel and no
 *  title, ever, since the file travels in the Actions cache. */
export interface Tracked {
  /** First census that flagged it as a lure. */
  firstSeen: string;
  /** Last census that found it public. */
  lastAlive: string;
  /** First census that found it gone (deleted, private, unlisted, or channel removed); null while it is public. */
  removedAt: string | null;
  /** Last census that found a removed or cleaned lure public and a lure again. */
  reopenedAt?: string;
  /** First census that found it public but no longer a lure; it is not followed after that. */
  cleanedAt?: string;
  /** Signal set that judged it no longer a lure. If it differs from signalSet, the rules may have changed, not the video. */
  cleanedSet?: string;
  published?: string;
  /** Views at lastAlive. Dropped once lastAlive is more than RETENTION_DAYS old (API data that can no longer be refreshed). */
  views?: number;
  /** Views at firstSeen, when the census first flagged it: where "views gained after it was flagged" starts. A snapshot
   *  that is never refreshed, so it is dropped once firstSeen is more than RETENTION_DAYS old, and the lure's gain up to
   *  then is folded into the tracker's gainArchive (a sum, no video). */
  firstViews?: number;
  /** Signals at first sight, under signalSet. */
  signals: SignalId[];
  /** Signal set that flagged it. */
  signalSet: string;
  /** The family whose census first flagged it, for good: a run of the other family may find it again, but it counts once.
   *  Entries from before 22 Dec 2026 are cheats. */
  family: Family;
}

export type Tracker = Record<string, Tracked>;

/** Views gained after being flagged by the lures whose firstViews were dropped (RETENTION_DAYS after their first flag):
 *  a running sum kept at the top of the tracker file, never per video. `views` can be negative for a lure whose count
 *  went down (YouTube removes invalid views). */
export interface GainArchive {
  lures: number;
  views: number;
}

/** Two archives added up; a missing or malformed one counts as empty. */
export function addGains(a: Partial<GainArchive> | null | undefined, b: Partial<GainArchive> | null | undefined): GainArchive {
  const n = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : 0);
  return { lures: n(a?.lures) + n(b?.lures), views: n(a?.views) + n(b?.views) };
}

/** What the tracker file keeps about one family besides its lures. */
export interface FamilyTop {
  /** The first run of this family that this tracker saw: its lures are followed since then. */
  startedAt?: string;
  gainArchive?: GainArchive;
}

/** The tracker file without its videos. The cheats family keeps the top-level fields it always had (startedAt, the start of
 *  the tracker itself, and gainArchive); any other family has its own under `families`. */
export interface TrackerTop {
  startedAt?: string;
  updatedAt?: string;
  gainArchive?: GainArchive;
  families?: Partial<Record<Family, FamilyTop>>;
}

/** The archived gains of one family (null when it has none yet). */
export const gainArchiveOf = (top: TrackerTop | null | undefined, family: Family): GainArchive | null =>
  (family === 'cheats' ? top?.gainArchive : top?.families?.[family]?.gainArchive) ?? null;

/** The top of the tracker file with the gains that just aged out (compactTracker) added to their families' archives. An
 *  empty archive is left out, so the file says nothing about a family that has none. */
export function withGains(top: TrackerTop, gains: Record<Family, GainArchive>): TrackerTop {
  const { gainArchive: _old, families: old, ...rest } = top;
  const cheats = addGains(top.gainArchive, gains.cheats);
  const families: Partial<Record<Family, FamilyTop>> = { ...old };
  for (const family of FAMILIES) {
    if (family === 'cheats') continue;
    const { gainArchive: _own, ...own } = families[family] ?? {};
    const archive = addGains(families[family]?.gainArchive, gains[family]);
    if (archive.lures > 0) families[family] = { ...own, gainArchive: archive };
    else if (Object.keys(own).length > 0) families[family] = own;
    else delete families[family];
  }
  return { ...rest, ...(cheats.lures > 0 ? { gainArchive: cheats } : {}), ...(Object.keys(families).length > 0 ? { families } : {}) };
}

/** The entries of one family (those that record none are cheats). */
export const trackerOf = (tracker: Tracker, family: Family): Tracker =>
  Object.fromEntries(Object.entries(tracker).filter(([, t]) => familyOf(t) === family));

/** A download link that 2 or more lure channels of one run hand out, as latest.json publishes it: no key (a hash of a
 *  vendor's own page could be guessed), the host only when it is generic, views rounded. */
export interface SharedDestination {
  host: string;
  channels: number;
  videos: number;
  /** Rounded to two significant figures. */
  views: number;
}

// The few fields of YouTube Data API v3 resources that the census reads.
export interface YtVideo {
  id: string;
  snippet: { title: string; description?: string; publishedAt: string; channelId: string };
  statistics?: { viewCount?: string | number };
  status?: { privacyStatus?: string };
}
export interface YtChannel {
  id: string;
  snippet?: { publishedAt?: string };
  statistics?: { videoCount?: string | number };
}
/** A videos.list item of the tracker refresh (part=snippet,status,statistics); any part may be missing. */
export interface YtRefreshed {
  id: string;
  snippet?: { title?: string; description?: string; publishedAt?: string };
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

const sha256hex = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex');

/** The key of a video id as latest.json (liveLureHashes) and week.json (idHash) publish it and the extension computes
 *  it: the first 16 hex characters of the SHA-256 of the id in UTF-8. */
export const lureHash = (id: string): string => sha256hex(id).slice(0, 16);

/** Channel keys for one run: HMAC-SHA-256 of the channel id under `salt`, first 16 hex characters. The pipeline makes
 *  a new random salt for every run and never writes it anywhere. */
export function channelKeyer(salt: Uint8Array): (channelId: string) => string {
  return (channelId) => createHmac('sha256', salt).update(channelId, 'utf8').digest('hex').slice(0, 16);
}

/** The grouping key of a run row: its channelKey, or the channelId of run files written before 20 Dec 2026 (those are
 *  local only; the value is only compared, never written out). */
export const channelOf = (row: { channelKey?: string; channelId?: string }): string => row.channelKey ?? row.channelId ?? '';

/** Query parameters that carry the file, folder or target of a link: Google Drive's id, OneDrive's cid/resid/authkey,
 *  Dropbox's rlkey, a redirector's url/u/q, a lure site's post p, a key-system link's l. Every other parameter
 *  (tracking, download tokens such as MediaFire's dkey, dl=1, usp=sharing...) is dropped, so it does not split one link
 *  into several keys. */
const ID_PARAMS = new Set([
  'id', 'ids', 'fid', 'file', 'fileid', 'file_id', 'folder', 'folderid', 'folder_id', 'resid', 'cid', 'authkey', 'rlkey',
  'p', 'l', 'u', 'url', 'q', 'link', 'target', 'dest', 'destination', 'redirect', 'redir', 'to', 'go', 'out',
]);

/** The part of a link that names what it points to: host without www, path without trailing slashes, the query
 *  parameters that carry an id (sorted, so their order does not matter), a bare query (mediafire.com/?abc123,
 *  loot-link.com/s?abc) and a hash-route fragment (mega.nz/#!id!key, #F!id, #/s/id). Lower case. */
export function normalizeLink(url: string): string | null {
  const host = hostOf(url);
  if (!host) return null;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  const path = u.pathname.replace(/\/+$/, '');
  const query = u.search
    .slice(1)
    .split('&')
    .filter(Boolean)
    .filter((part) => {
      const eq = part.indexOf('=');
      return eq < 0 || ID_PARAMS.has(decodeSafe(part.slice(0, eq)).toLowerCase());
    })
    .sort();
  const fragment = /^#(?:\/|[a-z]?!)/i.test(u.hash) ? u.hash : '';
  return `${host}${path}${query.length ? `?${query.join('&')}` : ''}${fragment}`.toLowerCase();
}

function decodeSafe(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/** Destinations become a defanged host plus a hash of the normalised link: enough to see that 14 channels share one
 *  folder, without ever publishing the folder. Social profiles and official sites return null. */
export function destination(url: string): Destination | null {
  const host = hostOf(url);
  if (!host || SOCIAL.test(host)) return null;
  const normalized = normalizeLink(url);
  if (!normalized) return null;
  return { host: defang(host), key: sha256hex(normalized).slice(0, 16) };
}

/** Every distinct download destination in a description, in order of first appearance. */
export function destinationsOf(description: string): Destination[] {
  const out = new Map<string, Destination>();
  for (const l of findLinks(description)) {
    // a link written without "https://" counts only on a generic host ("Node.js/React" is not a download)
    if (l.bare && !isGenericHost(hostOf(l.url) ?? '')) continue;
    const d = destination(l.url);
    if (d) out.set(d.key, d);
  }
  return [...out.values()];
}

// --- what public files may say about a destination and about views ----------------------------------------------------

/** How a download host appears in public files when it is not a generic one. */
export const OTHER_SITE = 'other site';

const plainHost = (host: string) => host.replaceAll('[.]', '.').toLowerCase().replace(/^www\./, '').replace(/\.$/, '');
const genericKind = (h: string) => isFileHost(h) || isShortener(h) || isChatHost(h);

/** A generic host: a file host, a link shortener or locker, or a chat that src/signals.ts names (MediaFire, MEGA, cutt.ly,
 *  Linkvertise, Discord...), or a subdomain of one. Takes a host as written, defanged or not, with or without www. */
export const isGenericHost = (host: string): boolean => genericKind(plainHost(host));

/** The host as public files may name it: the generic host it belongs to (download9999.mediafire.com is mediafire[.]com),
 *  defanged; any other host as "other site", so the data never advertises a cheat vendor's own domain. */
export function publicHost(host: string): string {
  const h = plainHost(host);
  if (!genericKind(h)) return OTHER_SITE;
  const labels = h.split('.');
  let base = h;
  for (let i = 1; i < labels.length - 1; i++) {
    const suffix = labels.slice(i).join('.');
    if (genericKind(suffix)) base = suffix;
  }
  return defang(base);
}

/** How published views are rounded, stated in every file that rounds them. */
export const VIEWS_ROUNDING = 'two significant figures';

/** Views rounded to two significant figures (16,008 → 16,000; 1,417 → 1,400; under 100 they stay as they are): an exact
 *  count is a fingerprint of one video or one channel. */
export function roundViews(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.abs(n) < 100 ? Math.round(n) : Number(Math.round(n).toPrecision(2));
}

/** A number about fewer videos than this could be traced to one of them: their views are rounded, and a topic with fewer
 *  gives no counts at all. */
export const FEW_VIDEOS = 5;

/** The views of a whole run's lures, exact as every published total (they describe the run, not a video), except over
 *  fewer than FEW_VIDEOS lures: then rounded, since a total over one lure would be its exact views. */
export function viewsTotal(lures: { views?: number }[]): number {
  const total = lures.reduce((a, r) => a + (r.views ?? 0), 0);
  return lures.length > 0 && lures.length < FEW_VIDEOS ? roundViews(total) : total;
}

// Bare domains ("get it at krnl.gg") are not caught by the http(s) check, but chat apps and many renderers still turn
// them into links. Any dotted host-like token is defanged, whatever its ending: labels of letters, digits and hyphens
// joined by a dot, or by one of the look-alike dots that browsers accept in host names (。．｡), ending in a label of 2 or
// more letters (every top-level domain is alphabetic, or punycode xn--). A list of endings would always miss the next
// one (.click, .lat, .cfd, .sbs...). The price is that "ft.Broke" also becomes "ft[.]Broke", which is harmless.
const DOTS = '.\u3002\uFF0E\uFF61';
const LABEL = '[\\p{L}\\p{N}](?:[\\p{L}\\p{N}-]{0,61}[\\p{L}\\p{N}])?';
const BARE_HOST = new RegExp(
  `(?<![\\p{L}\\p{N}_-])(?:${LABEL}[${DOTS}])+(?:\\p{L}{2,63}|xn--[a-z0-9-]{1,59})(?![\\p{L}\\p{N}_-])`,
  'giu',
);
// Bare IPv4 addresses (45.12.3.4/x.exe) too.
const IPV4 = /(?<![\p{L}\p{N}.])(?:\d{1,3}\.){3}\d{1,3}(?![\p{L}\p{N}]|\.\d)/gu;
const ANY_DOT = /[.\u3002\uFF0E\uFF61]/g;

/** Every bare host-like token (or IPv4 address) in a text, as written, with where it starts. The tests use it to prove
 *  that nothing published contains one. */
export function findBareHosts(text: string): { host: string; at: number }[] {
  return [...text.matchAll(BARE_HOST), ...text.matchAll(IPV4)].map((m) => ({ host: m[0], at: m.index }));
}

/** A title safe to publish: full links defanged by src/defang.ts, then every bare host-like token and IP address. */
export function defangTitle(title: string): string {
  return defangText(title)
    .replace(BARE_HOST, (d) => d.replace(ANY_DOT, '[.]'))
    .replace(IPV4, (ip) => ip.replace(ANY_DOT, '[.]'));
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

/** One run row per video: scores and context, a defanged title, a salted channel key, and no description. */
export function buildRow(
  v: YtVideo,
  ch: YtChannel | undefined,
  ctx: { now: number; group: Group; queries: string[]; channelKey: string },
): VideoRow {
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
    channelKey: ctx.channelKey,
    channelAgeDays,
    channelVideos,
    oldQuietChannel: channelAgeDays !== null && channelVideos !== null && channelAgeDays > 5 * 365 && channelVideos <= 20,
    signals: s.signals,
    score: s.score,
    verdict: s.verdict,
    queries: ctx.queries,
    destinations: destinationsOf(description),
    template: templateFingerprint(description),
  };
}

// --- tracker ----------------------------------------------------------------------------------------------------------

const isOpen = (t: Tracked) => !t.removedAt && !t.cleanedAt;

/** A lure closed by another signal set than the one that flagged it: the rules changed, maybe not the video, and by the
 *  newer ones it is no lure. No number about the lures the census follows counts it (analysis/survival.ts), nor the views it
 *  gained: a false alarm on a much watched video would be most of them. */
export const unflaggedByRules = (t: { cleanedAt?: string; cleanedSet?: string; signalSet?: string }): boolean =>
  Boolean(t.cleanedAt) && t.cleanedSet !== t.signalSet;

/** A tracker entry in its current, minimal form, fields in a fixed order. Entries from before 20 Dec 2026 lose their
 *  channelId and get signal set v1; unknown fields are dropped. */
export function normalizeTracked(t: any): Tracked {
  const out: Tracked = { firstSeen: t.firstSeen, lastAlive: t.lastAlive ?? t.firstSeen, removedAt: t.removedAt ?? null } as Tracked;
  if (t.reopenedAt) out.reopenedAt = t.reopenedAt;
  if (t.cleanedAt) {
    out.cleanedAt = t.cleanedAt;
    out.cleanedSet = typeof t.cleanedSet === 'string' ? t.cleanedSet : 'unknown';
  }
  if (t.published) out.published = t.published;
  if (typeof t.views === 'number') out.views = t.views;
  if (typeof t.firstViews === 'number') out.firstViews = t.firstViews;
  out.signals = Array.isArray(t.signals) ? [...t.signals] : [];
  out.signalSet = typeof t.signalSet === 'string' ? t.signalSet : LEGACY_SIGNAL_SET;
  out.family = familyOf(t);
  return out;
}

export function normalizeTracker(videos: Record<string, any>): Tracker {
  const out: Tracker = {};
  for (const [id, t] of Object.entries(videos ?? {})) out[id] = normalizeTracked(t);
  return out;
}

/** Applies this pass's rows to the tracker. A tracked video the search found is public now: lastAlive, views and a
 *  missing publication date are refreshed, a removed one is re-opened (reopenedAt), and one that is no longer a lure
 *  is closed as cleaned (re-opened if it is a lure again later). New census lures join with their first sight and the
 *  family of this pass; a lure the other family already follows keeps its own. Control-group videos are never added. The
 *  input tracker is not modified. */
export function addLures(tracker: Tracker, rows: VideoRow[], stamp: string, family: Family): Tracker {
  const next = normalizeTracker(structuredClone(tracker));
  for (const r of rows) {
    const t = next[r.id];
    if (!t) continue;
    t.lastAlive = stamp;
    t.views = r.views;
    t.published ??= r.published;
    if (r.verdict === 'lure') {
      if (t.removedAt || t.cleanedAt) {
        t.removedAt = null;
        delete t.cleanedAt;
        delete t.cleanedSet;
        t.reopenedAt = stamp;
      }
    } else {
      t.removedAt = null;
      if (!t.cleanedAt) {
        t.cleanedAt = stamp;
        t.cleanedSet = SIGNAL_SET;
      }
    }
    next[r.id] = normalizeTracked(t);
  }
  for (const r of rows) {
    if (r.group !== 'census' || r.verdict !== 'lure' || next[r.id]) continue;
    next[r.id] = normalizeTracked({
      firstSeen: stamp,
      lastAlive: stamp,
      removedAt: null,
      published: r.published,
      views: r.views,
      firstViews: r.views,
      signals: r.signals,
      signalSet: SIGNAL_SET,
      family,
    });
  }
  return next;
}

/** Tracked lures still followed: not removed and not cleaned. */
export const openLureIds = (tracker: Tracker): string[] => Object.keys(tracker).filter((id) => isOpen(tracker[id]));

export interface RefreshPlan {
  /** Open lures this pass did not find: are they still up, and still lures? */
  open: string[];
  /** Lures marked removed in the last RETENTION_DAYS that this pass did not find: has one come back? */
  removed: string[];
}

/** The tracked lures to ask YouTube about. Lures the search found this pass are already refreshed by their row. */
export function refreshPlan(tracker: Tracker, seen: Set<string>, now: number, days = RETENTION_DAYS): RefreshPlan {
  const open: string[] = [];
  const removed: string[] = [];
  for (const [id, t] of Object.entries(tracker)) {
    if (seen.has(id) || t.cleanedAt) continue;
    if (!t.removedAt) open.push(id);
    else if (now - Date.parse(t.removedAt) <= days * DAY) removed.push(id);
  }
  return { open, removed };
}

/** One videos.list answer of the refresh. items is null when the answer was not a list at all. */
export interface RefreshChunk {
  ids: string[];
  items: YtRefreshed[] | null;
  /** A chunk of removed lures asked again: an empty answer is the normal case there, not a glitch. */
  recheck: boolean;
}

export interface CheckStats {
  /** Open lures asked (the ones this pass's search did not find). */
  asked: number;
  /** Of those, public at this census. */
  alive: number;
  /** Marked removed at this census. */
  removed: number;
  /** Closed as cleaned at this census (public, no longer a lure under the current signals). */
  cleaned: number;
  /** Removed lures found public and a lure again. */
  reopened: number;
  /** Open lures left as they were: their chunk looked broken, or this pass's own search had just returned them. */
  unchecked: number;
  /** Removed lures asked again. */
  rechecked: number;
}

const noStats = (): CheckStats => ({ asked: 0, alive: 0, removed: 0, cleaned: 0, reopened: 0, unchecked: 0, rechecked: 0 });

/** Applies YouTube's answers to the tracker. Each chunk is judged on its own: a chunk that is not a list, or an empty
 *  list for MIN_CHUNK_FOR_GLITCH or more open lures, is a glitch and marks nothing removed. A video the search of this
 *  very pass returned is never marked removed (it was public minutes ago). A public video is re-scored with the
 *  current signals from its title and description: still a lure, it stays open (or is re-opened); not a lure any
 *  more, it is closed as cleaned. A missing publication date is filled from the same answer. The stats count every lure
 *  asked, and byFamily the lures of each family (a summary gives its own family's). */
export function applyRefresh(
  tracker: Tracker,
  answers: RefreshChunk[],
  ctx: { stamp: string; protect: Set<string> },
): { tracker: Tracker; stats: CheckStats; byFamily: Record<Family, CheckStats>; untrustedChunks: number } {
  const next = structuredClone(tracker);
  const stats = noStats();
  const byFamily = Object.fromEntries(FAMILIES.map((f) => [f, noStats()])) as Record<Family, CheckStats>;
  let untrustedChunks = 0;
  for (const chunk of answers) {
    const trusted = trustedChunk(chunk);
    if (!chunk.recheck && !trusted) untrustedChunks++;
    const byId = new Map((chunk.items ?? []).map((v) => [v.id, v]));
    for (const id of chunk.ids) {
      const t = next[id];
      if (!t) continue;
      const tally = (what: keyof CheckStats) => {
        stats[what]++;
        byFamily[familyOf(t)][what]++;
      };
      tally(chunk.recheck ? 'rechecked' : 'asked');
      const item = byId.get(id);
      const privacy = item?.status?.privacyStatus;
      if (item && privacy === 'public') {
        if (!chunk.recheck) tally('alive');
        t.lastAlive = ctx.stamp;
        t.views = count(item.statistics?.viewCount, t.views ?? 0);
        if (!t.published && item.snippet?.publishedAt) t.published = item.snippet.publishedAt;
        const s = typeof item.snippet?.title === 'string' ? scoreVideo(item.snippet.title, item.snippet.description ?? '') : null;
        if (s && s.verdict !== 'lure') {
          t.removedAt = null;
          t.cleanedAt = ctx.stamp;
          t.cleanedSet = SIGNAL_SET;
          tally('cleaned');
        } else if (t.removedAt) {
          t.removedAt = null;
          t.reopenedAt = ctx.stamp;
          tally('reopened');
        }
        next[id] = normalizeTracked(t);
        continue;
      }
      if (chunk.recheck) continue; // still gone or not public: it stays removed
      if (ctx.protect.has(id) || !trusted || (item && privacy === undefined)) {
        tally('unchecked');
        continue;
      }
      t.removedAt = ctx.stamp;
      tally('removed');
    }
  }
  return { tracker: next, stats, byFamily, untrustedChunks };
}

/** Whether a chunk's answer can be read: a list, and not an empty one for MIN_CHUNK_FOR_GLITCH or more ids. */
export const trustedChunk = (chunk: { ids: string[]; items: unknown[] | null }): boolean =>
  chunk.items !== null && !(chunk.items.length === 0 && chunk.ids.length >= MIN_CHUNK_FOR_GLITCH);

/** What the refresh answers say about each id they settle: 'up' (public) or 'gone' (missing or not public). Chunks that
 *  look broken settle nothing, and neither does an item without a status. The removal cohort (census/cohort.ts) reads
 *  this so that no video is asked about twice in one pass. */
export function statusFromRefresh(answers: { ids: string[]; items: { id: string; status?: { privacyStatus?: string } }[] | null }[]): Map<string, 'up' | 'gone'> {
  const out = new Map<string, 'up' | 'gone'>();
  for (const chunk of answers) {
    if (!trustedChunk(chunk)) continue;
    const byId = new Map((chunk.items ?? []).map((v) => [v.id, v]));
    for (const id of chunk.ids) {
      const item = byId.get(id);
      if (!item) out.set(id, 'gone');
      else if (item.status?.privacyStatus === 'public') out.set(id, 'up');
      else if (item.status?.privacyStatus !== undefined) out.set(id, 'gone');
    }
  }
  return out;
}

/** Retention of the tracker: an entry whose lastAlive is more than `days` old can no longer be refreshed, so its views
 *  are dropped; id, dates and signals stay (the survival analysis needs them). An entry whose firstSeen is more than
 *  `days` old loses firstViews, a snapshot nothing refreshes: its gain since the first flag (views − firstViews) moves
 *  into the `archived` of its family, which the caller adds to that family's gainArchive (withGains). So a lure's gain
 *  counts for about its first `days` days after it was flagged, and only as part of a sum; that of a video a newer signal
 *  set no longer flags is not added. Also brings every entry to the minimal form. Returns how many entries lost their
 *  views. */
export function compactTracker(
  tracker: Tracker,
  now: number,
  days = RETENTION_DAYS,
): { tracker: Tracker; dropped: number; archived: Record<Family, GainArchive> } {
  const next: Tracker = {};
  let dropped = 0;
  const archived = Object.fromEntries(FAMILIES.map((f) => [f, { lures: 0, views: 0 }])) as Record<Family, GainArchive>;
  for (const [id, entry] of Object.entries(tracker)) {
    const t = normalizeTracked(entry);
    if (t.firstViews !== undefined && now - Date.parse(t.firstSeen) > days * DAY) {
      if (t.views !== undefined && !unflaggedByRules(t)) {
        archived[t.family].lures++;
        archived[t.family].views += t.views - t.firstViews;
      }
      delete t.firstViews;
    }
    if (t.views !== undefined && now - Date.parse(t.lastAlive) > days * DAY) {
      delete t.views;
      dropped++;
    }
    next[id] = t;
  }
  return { tracker: next, dropped, archived };
}

// --- summaries ----------------------------------------------------------------------------------------------------------

const isCensusLure = (r: { group?: string; verdict: string }) => r.group !== 'control' && r.verdict === 'lure';

/** The same hidden link used by 2 or more channels among this pass's census lures, most channels first. */
export function sharedDestinations(rows: { id: string; group?: string; verdict: string; views: number; channelKey?: string; channelId?: string; destinations: Destination[] }[]): SharedDestination[] {
  const shared = new Map<string, { host: string; channels: Set<string>; videos: Set<string>; views: number }>();
  for (const r of rows.filter(isCensusLure)) {
    for (const d of r.destinations) {
      const e = shared.get(d.key) ?? { host: d.host, channels: new Set<string>(), videos: new Set<string>(), views: 0 };
      e.channels.add(channelOf(r));
      e.videos.add(r.id);
      e.views += r.views;
      shared.set(d.key, e);
    }
  }
  return [...shared.values()]
    .filter((e) => e.channels.size >= 2)
    .sort((a, b) => b.channels.size - a.channels.size || b.videos.size - a.videos.size || b.views - a.views)
    .map((e) => ({ host: publicHost(e.host), channels: e.channels.size, videos: e.videos.size, views: roundViews(e.views) }));
}

// --- topics of the downloads family ------------------------------------------------------------------------------------

/** A topic's counts are given only when at least this many videos were found (and the views on its lures only with this
 *  many lures), so no small count points at a single video. */
export const TOPIC_MIN = FEW_VIDEOS;
export const TOPIC_RULE = `videos found by at least one census search of the topic: a video that searches of two topics found counts in both, so the topics do not add up to the totals. A topic with fewer than ${TOPIC_MIN} videos gives no counts (null), and its views on lures are given only with 0 or at least ${TOPIC_MIN} lures`;

export interface TopicCount {
  topic: string;
  /** Census searches of the topic in this run. */
  searches: number;
  videos: number | null;
  lures: number | null;
  /** Rounded to two significant figures. */
  viewsOnLures: number | null;
}

/** Census videos, flagged lures and views on them by topic, in the order of the searches (see TOPIC_RULE). Videos found
 *  only by a topic's control searches do not count. */
export function topicCounts(
  rows: { group?: string; verdict: string; views: number; queries?: string[] }[],
  queries: readonly string[],
  topics: Readonly<Record<string, string>>,
  min = TOPIC_MIN,
): TopicCount[] {
  const order = [...new Set(queries.flatMap((q) => (topics[q] ? [topics[q]] : [])))];
  return order.map((topic) => {
    const searches = new Set(queries.filter((q) => topics[q] === topic));
    const found = rows.filter((r) => r.group === 'census' && (r.queries ?? []).some((q) => searches.has(q)));
    const lures = found.filter((r) => r.verdict === 'lure');
    const shown = found.length >= min;
    return {
      topic,
      searches: searches.size,
      videos: shown ? found.length : null,
      lures: shown ? lures.length : null,
      viewsOnLures: shown && (lures.length === 0 || lures.length >= min) ? roundViews(lures.reduce((a, r) => a + r.views, 0)) : null,
    };
  });
}

/** latest.json (cheats) or latest-downloads.json: the summary read by the web page (web/sync-data.mjs), claims.json and
 *  the extension (liveLureHashes). Only counts, hashes and defanged hosts: the tracker itself, with its video ids, stays
 *  private. The tracked counts, the refresh and the live lures are those of this summary's family; the downloads summary
 *  also counts by topic. */
export function summarize(input: {
  rows: VideoRow[];
  /** The whole tracker: the lures of the other family are left out here. */
  tracker: Tracker;
  stamp: string;
  run: string;
  queries: number;
  family?: Family;
  /** Topic id of every search of this run, and its census searches (downloads only). */
  topics?: { of: Readonly<Record<string, string>>; queries: readonly string[] } | null;
  /** The query set of this pass's searches (census/query-set.ts); null when unknown. */
  querySet?: string | null;
  /** What this pass's refresh did to the lures of this family. */
  check?: CheckStats | null;
  /** When the tracker began following this family's lures (a lost cache starts a new tracker). */
  trackingSince?: string | null;
}) {
  const { rows, stamp } = input;
  const family = input.family ?? 'cheats';
  const tracker = trackerOf(input.tracker, family);
  const census = rows.filter((r) => r.group === 'census');
  const lures = census.filter((r) => r.verdict === 'lure');
  const control = rows.filter((r) => r.group === 'control');
  const talking = census.filter((r) => r.signals.includes('talks_to_ai'));
  const entries = Object.values(tracker);
  return {
    generatedAt: stamp,
    run: input.run,
    family,
    signalSet: SIGNAL_SET,
    querySet: input.querySet ?? null,
    windowDays: WINDOW_DAYS,
    region: SEARCH_REGION as string | null,
    queries: input.queries,
    videosSeen: census.length,
    lures: lures.length,
    suspicious: census.filter((r) => r.verdict === 'suspicious').length,
    lureChannelsOldQuiet: new Set(lures.filter((r) => r.oldQuietChannel).map(channelOf)).size,
    lureChannels: new Set(lures.map(channelOf)).size,
    control: { videos: control.length, flaggedAsLure: control.filter((r) => r.verdict === 'lure').length },
    talksToAi: { videos: talking.length, channels: new Set(talking.map(channelOf)).size },
    viewsOnLures: viewsTotal(lures),
    ...(input.topics ? { topics: topicCounts(rows, input.topics.queries, input.topics.of), topicRule: TOPIC_RULE } : {}),
    trackingSince: input.trackingSince ?? null,
    tracked: entries.length,
    trackedRemoved: entries.filter((t) => t.removedAt).length,
    trackedCleaned: entries.filter((t) => t.cleanedAt).length,
    trackedReopened: entries.filter((t) => t.reopenedAt).length,
    trackerCheck: input.check ?? null,
    liveLureHashes: openLureIds(tracker).map(lureHash).sort(),
    sharedDestinations: sharedDestinations(rows),
    rounding: { 'sharedDestinations[].views': VIEWS_ROUNDING, ...(input.topics ? { 'topics[].viewsOnLures': VIEWS_ROUNDING } : {}) },
  };
}

export type Summary = ReturnType<typeof summarize>;

/** Brings a latest.json written by an older census to the current public form: live lures as hashes instead of plain ids
 *  (liveLureIds), signal set v1 when none is recorded, region null for a run that named no country, and shared links
 *  without their key, with generic hosts only and rounded views. Returns true if anything changed. */
export function upgradeLatest(latest: Record<string, any>): boolean {
  let changed = false;
  if (Array.isArray(latest.liveLureIds)) {
    const hashes = new Set<string>(Array.isArray(latest.liveLureHashes) ? latest.liveLureHashes : []);
    for (const id of latest.liveLureIds) if (typeof id === 'string') hashes.add(lureHash(id));
    delete latest.liveLureIds;
    latest.liveLureHashes = [...hashes].sort();
    changed = true;
  }
  if (typeof latest.signalSet !== 'string' && typeof latest.generatedAt === 'string') {
    latest.signalSet = LEGACY_SIGNAL_SET;
    changed = true;
  }
  if (latest.region === undefined && typeof latest.generatedAt === 'string') {
    latest.region = null;
    changed = true;
  }
  // Before the review of 20 Dec 2026, shared links carried their key, any host and exact views.
  if (Array.isArray(latest.sharedDestinations)) {
    const upgraded = latest.sharedDestinations.map((d: any) => ({ host: publicHost(String(d.host ?? '')), channels: d.channels, videos: d.videos, views: roundViews(Number(d.views ?? 0)) }));
    if (JSON.stringify(upgraded) !== JSON.stringify(latest.sharedDestinations)) {
      latest.sharedDestinations = upgraded;
      changed = true;
    }
    if (!latest.rounding) {
      latest.rounding = { 'sharedDestinations[].views': VIEWS_ROUNDING };
      changed = true;
    }
  }
  return changed;
}

/** File name of a run: 2026-12-20T15:30:12.345Z → 2026-12-20T1530. */
export const runName = (stamp: string): string => stamp.replace(/[:]/g, '').slice(0, 15);

/** <runs-private>/<name>.json: every video seen in this pass. Compact JSON (it is the largest file). The query set names
 *  the two lists (census/query-set.ts): a change of searches, like a change of signal set, changes what counts mean. The
 *  family says which latest file, history lines and network the run belongs to, and `topics` the topic of each search
 *  (downloads only). */
export function runFile(input: {
  stamp: string;
  queries: string[];
  controlQueries: string[];
  rows: VideoRow[];
  family?: Family;
  topics?: Readonly<Record<string, string>> | null;
}) {
  return {
    generatedAt: input.stamp,
    family: input.family ?? 'cheats',
    queries: input.queries,
    controlQueries: input.controlQueries,
    ...(input.topics ? { topics: input.topics } : {}),
    querySet: querySetOf(input.queries, input.controlQueries),
    windowDays: WINDOW_DAYS,
    region: SEARCH_REGION,
    signalSet: SIGNAL_SET,
    signalIds: SIGNAL_IDS,
    videos: input.rows,
  };
}

// --- network ------------------------------------------------------------------------------------------------------------

export interface NetworkRow {
  id: string;
  group?: string;
  verdict: string;
  views: number;
  channelKey?: string;
  channelId?: string;
  oldQuietChannel?: boolean;
  destinations?: Destination[];
  template?: string | null;
}

/** The lure network of one run, as network.json publishes it.
 *
 *  - Link clusters: channels tied by a download link that 2 or more of them hand out (same destination key).
 *  - Template clusters: lures whose descriptions share one template (census/templates.ts), used by 2 or more channels.
 *    They see the campaigns whose link lives in a pinned comment, which link clusters cannot.
 *  - Coordination: channels joined by either, so the size of the largest group is not limited to what one link shows.
 *
 *  Public ids are ordinals (d:1, c:1, t1) in an order that depends on no salt, so the file is the same every time it is
 *  rebuilt from the same run and says nothing about any link or channel. Hosts other than generic ones become "other
 *  site"; views are rounded to two significant figures; channel nodes carry no views or video counts. Rows of runs from
 *  before 20 Dec 2026 carry a channelId instead of a key: it is keyed here under `legacySalt` (random, never stored),
 *  only to group, never written. */
export function buildNetwork(rows: NetworkRow[], meta: { run: string | null; generatedAt: string | null; legacySalt: Uint8Array }) {
  const legacy = channelKeyer(meta.legacySalt);
  const keyOf = (r: NetworkRow) => r.channelKey ?? legacy(r.channelId ?? `video:${r.id}`);
  const videos = new Map<string, NetworkRow>();
  for (const r of rows) if (isCensusLure(r)) videos.set(r.id, r);

  // Per channel: its lure videos and views, and its smallest video id (a stable order that depends on no salt).
  const channelInfo = new Map<string, { videos: number; views: number; oldQuiet: boolean; first: string }>();
  const dest = new Map<string, { host: string; channels: Set<string>; videos: Set<string>; views: number }>();
  for (const v of videos.values()) {
    const ch = keyOf(v);
    const c = channelInfo.get(ch) ?? { videos: 0, views: 0, oldQuiet: false, first: v.id };
    c.videos++;
    c.views += v.views;
    c.oldQuiet ||= Boolean(v.oldQuietChannel);
    if (v.id < c.first) c.first = v.id;
    channelInfo.set(ch, c);
    for (const d of v.destinations ?? []) {
      const e = dest.get(d.key) ?? { host: d.host, channels: new Set<string>(), videos: new Set<string>(), views: 0 };
      e.channels.add(ch);
      e.videos.add(v.id);
      e.views += v.views;
      dest.set(d.key, e);
    }
  }
  const byFirst = (a: string, b: string) => channelInfo.get(a)!.first.localeCompare(channelInfo.get(b)!.first);

  // Link clusters: destinations shared by 2+ channels, most channels first.
  const shared = [...dest.entries()]
    .filter(([, e]) => e.channels.size >= 2)
    .sort(([ka, a], [kb, b]) => b.channels.size - a.channels.size || b.videos.size - a.videos.size || b.views - a.views || ka.localeCompare(kb));
  const channelId = new Map<string, string>();
  const nodes: any[] = [];
  const links: { source: string; target: string }[] = [];
  shared.forEach(([, e], i) => {
    const id = `d:${i + 1}`;
    nodes.push({ id, kind: 'destination', host: publicHost(e.host), channels: e.channels.size, videos: e.videos.size, views: roundViews(e.views) });
    for (const c of [...e.channels].sort(byFirst)) {
      if (!channelId.has(c)) channelId.set(c, `c:${channelId.size + 1}`);
      links.push({ source: channelId.get(c)!, target: id });
    }
  });
  for (const [c, id] of channelId) nodes.push({ id, kind: 'channel', oldQuiet: channelInfo.get(c)!.oldQuiet });

  // Connected clusters (union-find over the graph's nodes).
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    while (parent.get(x) !== x) {
      parent.set(x, parent.get(parent.get(x)!)!);
      x = parent.get(x)!;
    }
    return x;
  };
  for (const n of nodes) parent.set(n.id, n.id);
  for (const l of links) parent.set(find(l.source), find(l.target));
  const keyByNode = new Map([...channelId].map(([k, id]) => [id, k]));
  const linkClusters = new Map<string, { channels: number; destinations: number; views: number }>();
  for (const n of nodes) {
    const root = find(n.id);
    const c = linkClusters.get(root) ?? { channels: 0, destinations: 0, views: 0 };
    if (n.kind === 'channel') {
      c.channels++;
      c.views += channelInfo.get(keyByNode.get(n.id)!)!.views;
    } else c.destinations++;
    linkClusters.set(root, c);
  }
  const clusters = [...linkClusters.values()]
    .sort((a, b) => b.channels - a.channels || b.destinations - a.destinations || b.views - a.views)
    .map((c) => ({ ...c, views: roundViews(c.views) }));

  // Template clusters: lures that share a description template, kept when 2 or more channels use it.
  const lures = [...videos.values()];
  const templateClusters = templateGroups(lures.map((v) => ({ key: v.id, template: v.template })))
    .map((ids) => ({ channels: new Set(ids.map((id) => keyOf(videos.get(id)!))), videos: ids.length, views: ids.reduce((a, id) => a + videos.get(id)!.views, 0) }))
    .filter((t) => t.channels.size >= 2)
    .sort((a, b) => b.channels.size - a.channels.size || b.videos - a.videos || b.views - a.views);
  const templates = templateClusters.map((t, i) => ({ id: `t${i + 1}`, channels: t.channels.size, videos: t.videos, views: roundViews(t.views) }));

  // Coordination: channels joined by a shared link or a shared template.
  const group = new Map<string, string>();
  const root = (x: string): string => {
    while (group.get(x) !== x) {
      group.set(x, group.get(group.get(x)!)!);
      x = group.get(x)!;
    }
    return x;
  };
  const join = (members: Iterable<string>) => {
    let first: string | null = null;
    for (const m of members) {
      if (!group.has(m)) group.set(m, m);
      if (first === null) first = m;
      else group.set(root(m), root(first));
    }
  };
  for (const [, e] of shared) join(e.channels);
  for (const t of templateClusters) join(t.channels);
  const groups = new Map<string, string[]>();
  for (const m of group.keys()) groups.set(root(m), [...(groups.get(root(m)) ?? []), m]);
  const coordinated = [...groups.values()]
    .map((members) => ({
      channels: members.length,
      videos: members.reduce((a, m) => a + channelInfo.get(m)!.videos, 0),
      views: members.reduce((a, m) => a + channelInfo.get(m)!.views, 0),
    }))
    .sort((a, b) => b.channels - a.channels || b.videos - a.videos || b.views - a.views);

  return {
    run: meta.run,
    generatedAt: meta.generatedAt,
    lureVideos: videos.size,
    lureChannels: channelInfo.size,
    channelsInSharedClusters: channelId.size,
    sharedDestinations: shared.length,
    largestCluster: clusters[0] ?? null,
    clusters,
    nodes,
    links,
    templates: {
      method: TEMPLATE_METHOD,
      threshold: TEMPLATE_THRESHOLD,
      /** Census lures of the run with a fingerprint (runs before fingerprints were kept have none). */
      luresWithTemplate: lures.filter((v) => v.template).length,
      sharedTemplates: templates.length,
      channelsInSharedTemplates: new Set(templateClusters.flatMap((t) => [...t.channels])).size,
      largest: templates[0] ?? null,
      /** The template with the most views: often few channels, most of the views on lures. */
      mostViewed: templates.length ? templates[templateClusters.reduce((best, t, i) => (t.views > templateClusters[best].views ? i : best), 0)] : null,
      clusters: templates,
    },
    coordination: {
      rule: 'channels joined by a download link or a description template that 2 or more of them share',
      channels: group.size,
      groups: coordinated.length,
      largest: coordinated[0] ? { ...coordinated[0], views: roundViews(coordinated[0].views) } : null,
    },
    hostRule: `generic hosts are named (the file hosts, link shorteners and lockers of src/signals.ts); any other site is "${OTHER_SITE}"`,
    rounding: { views: VIEWS_ROUNDING },
  };
}

export type Network = ReturnType<typeof buildNetwork>;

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

// The removal cohort: a fixed sample of one census run's videos, followed for 28 days, to count how many YouTube removes
// by Baitline's verdict at the time: the lures it flagged, and videos it did not flag (one signal: "suspicious"; none:
// "clean"). If YouTube removes flagged videos much more often than the others, that is a label from outside Baitline and
// outside any AI model. A weak one: YouTube removes videos for many reasons (spam, copyright, the uploader deleting or
// hiding them) and leaves many lures up, so it measures agreement with YouTube, not accuracy.
//
// Pure logic, like census/lib.ts: census/pipeline.ts draws the cohort (the first census that finds none) and refreshes
// it on every census; analysis/removals-lib.ts turns it into counts. The cohort file names videos by id, so it stays in
// the private folder (data/runs-private/removal-cohort.json) like the tracker; nothing here visits any link.
//
// Cost: one videos.list call (1 quota unit) per 50 ids, with part=status only. Ids that this pass's search found, or
// that the tracker's refresh already settled, are not asked again. At most COHORT_MAX_IDS ids: 8 units a census.
//
// The author's report experiment (analysis/reports-lib.ts) reports lures to YouTube by hand, which makes YouTube remove
// them for a reason other than Baitline's flag. reports.json publishes the census keys of those lures (the same hash as
// latest.json's liveLureHashes); the draw marks the cohort videos with one of those keys (`reported`) and, inside the
// drawing run, the videos of the same channel (`sameChannelAsReported`: a report can close a whole channel), and keeps
// each video's channel as that run's salted key (`channel`, never an id) so the intervals can treat a channel's videos as
// one cluster. analysis/removals-lib.ts leaves the reported videos out of the comparison.

import { DAY, SIGNAL_SET, chunks, lureHash, trustedChunk, type VideoRow } from './lib.ts';

/** A deterministic stream of numbers in [0, 1) from a 32-bit seed (mulberry32, as analysis/stats.ts rng). */
function rng(seed: number): () => number {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type CohortGroup = 'lure' | 'suspicious' | 'clean';
export const COHORT_GROUPS: CohortGroup[] = ['lure', 'suspicious', 'clean'];

/** How many census videos of each verdict the cohort follows: every lure up to 250 (a random 250 if there are more), and
 *  a random 75 of each other verdict. */
export const COHORT_SIZES: Record<CohortGroup, number> = { lure: 250, suspicious: 75, clean: 75 };
export const COHORT_MAX_IDS = COHORT_SIZES.lure + COHORT_SIZES.suspicious + COHORT_SIZES.clean;
/** Quota units the cohort can cost one census at most (videos.list, 50 ids per call). */
export const COHORT_REFRESH_UNITS = Math.ceil(COHORT_MAX_IDS / 50);
/** Days the cohort is followed after it is drawn; after that it is no longer refreshed. */
export const COHORT_FOLLOW_DAYS = 28;
/** A run with fewer lures, or fewer videos it did not flag, draws no cohort (the next one will). */
export const COHORT_MIN_PER_SIDE = 10;

export interface CohortEntry {
  group: CohortGroup;
  /** Last census that found it public. */
  lastAlive: string;
  /** First census that found it gone (missing or not public); null while it is public. */
  removedAt: string | null;
  /** Last census that found a removed video public again. */
  reopenedAt?: string;
  /** Its channel, as the drawing run's salted key (HMAC under a salt that was never stored; never a channel id):
   *  comparable inside this cohort only. Absent when the row had none. */
  channel?: string;
  /** A lure of the author's report experiment (its census key is in reports.json's censusKeys at the draw). */
  reported?: true;
  /** Not reported itself, but of the same channel (in the drawing run) as a reported lure. */
  sameChannelAsReported?: true;
}

export interface Cohort {
  /** The census that drew it: the start of the follow-up. */
  drawnAt: string;
  /** Run file name of that census. */
  run: string;
  signalSet: string;
  querySet: string | null;
  followDays: number;
  /** Census videos of each verdict in the drawing run (the population each group was sampled from). */
  population: Record<CohortGroup, number>;
  /** How many of each were drawn. */
  sampled: Record<CohortGroup, number>;
  seed: number;
  /** The report experiment at the draw: how many census keys reports.json listed, how many of them are census videos
   *  of the drawing run, and of how many channels; null when there was no list. */
  reportExperiment?: { keys: number; inRun: number; channels: number } | null;
  /** Last census that refreshed it. */
  updatedAt: string;
  videos: Record<string, CohortEntry>;
}

export interface CohortStats {
  /** Ids asked with videos.list (not found by this pass's search, not settled by the tracker's refresh). */
  asked: number;
  /** Ids settled without a call: found by the search, or answered by the tracker's refresh. */
  settledFree: number;
  /** Public at this census. */
  up: number;
  /** Marked removed at this census. */
  removed: number;
  /** Removed earlier and public again. */
  reopened: number;
  /** Left as they were: their answer looked broken, or had no status. */
  unchecked: number;
}

/** A seeded sample of `n` items (all of them if there are fewer), in the input order. */
function sample<T>(items: T[], n: number, random: () => number): T[] {
  if (items.length <= n) return [...items];
  const idx = items.map((_, i) => i);
  for (let i = 0; i < n; i++) {
    const j = i + Math.floor(random() * (idx.length - i));
    [idx[i], idx[j]] = [idx[j], idx[i]];
  }
  return idx
    .slice(0, n)
    .sort((a, b) => a - b)
    .map((i) => items[i]);
}

const groupOf = (r: { verdict: string }): CohortGroup => (r.verdict === 'lure' ? 'lure' : r.verdict === 'suspicious' ? 'suspicious' : 'clean');

/** Whether this pass's rows can give a cohort: COHORT_MIN_PER_SIDE lures and as many census videos it did not flag. */
export function canDrawCohort(rows: { group?: string; verdict: string }[]): boolean {
  const census = rows.filter((r) => r.group === 'census');
  const lures = census.filter((r) => r.verdict === 'lure').length;
  return lures >= COHORT_MIN_PER_SIDE && census.length - lures >= COHORT_MIN_PER_SIDE;
}

/** Draws the cohort from one pass's census rows (control videos never): every lure up to COHORT_SIZES.lure, and a random
 *  COHORT_SIZES of the suspicious and the clean videos. Rows are taken in id order before sampling, so the draw depends
 *  only on the run and the seed. Every video starts public (the search just returned it). `reportedKeys` are the census
 *  keys of the report experiment (reports.json): those videos are marked `reported`, and the videos of their channels
 *  in this run `sameChannelAsReported`. */
export function drawCohort(
  rows: (Pick<VideoRow, 'id' | 'group' | 'verdict' | 'views'> & { channelKey?: string })[],
  ctx: { stamp: string; run: string; querySet: string | null; seed: number; sizes?: Record<CohortGroup, number>; reportedKeys?: Set<string> | null },
): Cohort {
  const sizes = ctx.sizes ?? COHORT_SIZES;
  const random = rng(ctx.seed);
  const census = rows.filter((r) => r.group === 'census').sort((a, b) => a.id.localeCompare(b.id));
  const population = { lure: 0, suspicious: 0, clean: 0 } as Record<CohortGroup, number>;
  const sampled = { lure: 0, suspicious: 0, clean: 0 } as Record<CohortGroup, number>;
  const videos: Record<string, CohortEntry> = {};
  const keys = ctx.reportedKeys ?? null;
  const reportedRows = keys ? census.filter((r) => keys.has(lureHash(r.id))) : [];
  const reportedIds = new Set(reportedRows.map((r) => r.id));
  const reportedChannels = new Set(reportedRows.map((r) => r.channelKey).filter((k): k is string => typeof k === 'string' && k !== ''));
  for (const g of COHORT_GROUPS) {
    const of = census.filter((r) => groupOf(r) === g);
    population[g] = of.length;
    const drawn = sample(of, sizes[g], random);
    sampled[g] = drawn.length;
    for (const r of drawn) {
      const entry: CohortEntry = { group: g, lastAlive: ctx.stamp, removedAt: null };
      if (typeof r.channelKey === 'string' && r.channelKey) entry.channel = r.channelKey;
      if (reportedIds.has(r.id)) entry.reported = true;
      else if (entry.channel && reportedChannels.has(entry.channel)) entry.sameChannelAsReported = true;
      videos[r.id] = entry;
    }
  }
  return {
    drawnAt: ctx.stamp,
    run: ctx.run,
    signalSet: SIGNAL_SET,
    querySet: ctx.querySet,
    followDays: COHORT_FOLLOW_DAYS,
    population,
    sampled,
    seed: ctx.seed,
    reportExperiment: keys ? { keys: keys.size, inRun: reportedRows.length, channels: reportedChannels.size } : null,
    updatedAt: ctx.stamp,
    videos,
  };
}

/** Whether the cohort is still followed at `now`. */
export const cohortFollowed = (cohort: Pick<Cohort, 'drawnAt' | 'followDays'>, now: number): boolean =>
  now - Date.parse(cohort.drawnAt) <= (cohort.followDays ?? COHORT_FOLLOW_DAYS) * DAY;

/** The cohort ids to ask YouTube about at this census: none once the follow-up is over; otherwise every id (removed
 *  ones too, so a video that came back is seen) that this pass's search did not find and the tracker's refresh did not
 *  settle. */
export function cohortAsk(cohort: Cohort, ctx: { now: number; seen: Set<string>; known: Map<string, 'up' | 'gone'> }): string[] {
  if (!cohortFollowed(cohort, ctx.now)) return [];
  return Object.keys(cohort.videos).filter((id) => !ctx.seen.has(id) && !ctx.known.has(id));
}

/** One videos.list answer (part=status) of the cohort refresh; items is null when the answer was not a list. */
export interface CohortChunk {
  ids: string[];
  items: { id: string; status?: { privacyStatus?: string } }[] | null;
}

/** Applies one census to the cohort: ids the search found are public; ids the tracker's refresh settled take its
 *  answer; asked ids are public, or gone when missing or not public. A chunk that looks broken (not a list, or empty for
 *  10 or more ids) and an item without a status mark nothing. A removal is recorded at the first census that finds the
 *  video gone; a removed video found public again is re-opened. Ids not settled this time keep their state. The input
 *  is not modified. */
export function applyCohortRefresh(
  cohort: Cohort,
  ctx: { stamp: string; seen: Set<string>; known: Map<string, 'up' | 'gone'>; answers: CohortChunk[] },
): { cohort: Cohort; stats: CohortStats } {
  const next: Cohort = structuredClone(cohort);
  const stats: CohortStats = { asked: 0, settledFree: 0, up: 0, removed: 0, reopened: 0, unchecked: 0 };
  const answer = new Map<string, 'up' | 'gone' | 'unknown'>();
  for (const chunk of ctx.answers) {
    stats.asked += chunk.ids.length;
    const trusted = trustedChunk(chunk);
    const byId = new Map((chunk.items ?? []).map((v) => [v.id, v]));
    for (const id of chunk.ids) {
      const item = byId.get(id);
      const privacy = item?.status?.privacyStatus;
      answer.set(id, !trusted || (item && privacy === undefined) ? 'unknown' : privacy === 'public' ? 'up' : 'gone');
    }
  }
  for (const [id, entry] of Object.entries(next.videos)) {
    let state: 'up' | 'gone' | 'unknown' | undefined;
    if (ctx.seen.has(id)) {
      state = 'up';
      stats.settledFree++;
    } else if (ctx.known.has(id)) {
      state = ctx.known.get(id);
      stats.settledFree++;
    } else state = answer.get(id);
    if (state === undefined) continue; // not asked this time
    if (state === 'unknown') {
      stats.unchecked++;
      continue;
    }
    if (state === 'up') {
      stats.up++;
      entry.lastAlive = ctx.stamp;
      if (entry.removedAt) {
        entry.removedAt = null;
        entry.reopenedAt = ctx.stamp;
        stats.reopened++;
      }
    } else if (!entry.removedAt) {
      entry.removedAt = ctx.stamp;
      stats.removed++;
    }
  }
  next.updatedAt = ctx.stamp;
  return { cohort: next, stats };
}

/** The ids to ask, in calls of 50 (what census/pipeline.ts sends). */
export const cohortChunks = (ids: string[]): string[][] => chunks(ids, 50);

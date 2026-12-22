// One census pass, with the API client and the output folders passed in (tests use a fake client and temp folders). A pass
// does one family of searches (census/families.ts; census/run.ts takes them in turns) and writes that family's summary:
// latest.json for cheats, latest-downloads.json for downloads. The other family's summary stays as its last run left it.
//
// All or nothing: every API call happens first, and the files are written only after the last call succeeded, all in
// one atomic step. A quota error, a network failure that outlasts the retries, or a suspicious answer leaves the run
// files, the tracker and latest.json exactly as they were.
//
// The tracker lives with the run files in the private folder (data/runs-private/tracker.json): its video ids say where
// the live lures are, so it is never published. Without one (first run, or the Action's cache was lost), this pass
// starts a new tracker and records when (startedAt). It follows the lures of both families, and every pass refreshes all
// of them, whichever family it searched: a lure is checked at every census, not only at its own family's.
//
// The removal cohort (census/cohort.ts, data/runs-private/removal-cohort.json) lives there too: the first cheats pass that
// finds none draws one from its own rows, and every pass of either family in the 28 days after refreshes it, last, with
// part=status only. A downloads pass never draws one: the cohort of 21 Dec 2026 is a sample of a cheats run, and so is any
// that replaces it after a lost cache.

import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import {
  DAY,
  SEARCH_REGION,
  WINDOW_DAYS,
  addLures,
  applyRefresh,
  buildRow,
  channelKeyer,
  chunks,
  compactTracker,
  mergeSearch,
  normalizeTracker,
  rawLine,
  refreshPlan,
  runFile,
  runName,
  statusFromRefresh,
  summarize,
  withGains,
  type CheckStats,
  type RefreshChunk,
  type SearchResult,
  type Summary,
  type Tracker,
  type YtChannel,
  type YtVideo,
} from './lib.ts';
import { applyCohortRefresh, canDrawCohort, cohortAsk, cohortChunks, cohortFollowed, drawCohort, type Cohort, type CohortChunk, type CohortStats } from './cohort.ts';
import { LATEST_FILE, type Family } from './families.ts';
import { writeFilesAtomic, type PendingFile } from './files.ts';
import { querySetOf } from './query-set.ts';
import { cohortPathIn, familySince, joinFamily, readCohort, readReportedKeys, readTracker, trackerPathIn, trackingSince } from './runs.ts';
import { QuotaExceededError } from './youtube.ts';

export interface ApiClient {
  call(endpoint: string, params: Record<string, string>): Promise<any>;
}

export interface CensusOptions {
  client: ApiClient;
  /** The family these searches are (census/families.ts); cheats when not given. */
  family?: Family;
  queries: string[];
  controlQueries: string[];
  /** Topic id of every search (downloads only: census/searches.ts). */
  topics?: Readonly<Record<string, string>> | null;
  /** data/public: latest.json, or latest-downloads.json for the downloads family. */
  outDir: string;
  /** data/runs-private: the run file with every video of this pass, and tracker.json (git-ignored, never published). */
  runsDir: string;
  /** data/raw, only when BAITLINE_RAW=1: descriptions and raw links for labelling, git-ignored, never published. */
  rawDir?: string | null;
  now?: Date;
  /** Seed of the removal cohort's draw (tests); a random one otherwise. */
  cohortSeed?: number;
}

export interface CohortResult {
  /** This pass drew the cohort. */
  drawn: boolean;
  /** The cohort is still in its follow-up (refreshed by this pass, or drawn by it). */
  followed: boolean;
  size: number;
  /** What this pass's refresh did (null when it drew the cohort or the follow-up is over). */
  check: CohortStats | null;
}

export interface CensusResult {
  run: string;
  family: Family;
  summary: Summary;
  /** What this pass's refresh did to the tracked lures of both families (the summary counts its own family's). */
  check: CheckStats;
  written: string[];
  /** The removal cohort after this pass, or null when there is none (this pass could not draw one). */
  cohort: CohortResult | null;
}

/** Thrown when YouTube's answer looks broken; writing it would corrupt the tracker. */
export class SuspiciousAnswerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SuspiciousAnswerError';
  }
}

/** Thrown when the files could not all be written (a disk or permission problem, not the API). */
export class CensusWriteError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CensusWriteError';
  }
}

/** Exit code of census/run.ts for an error thrown by a pass: 2 when the API quota ran out, 1 for anything else. */
export const exitCodeFor = (err: unknown): number => (err instanceof QuotaExceededError ? 2 : 1);

/** Below this many open lures, "none of them came back" can be real; above it, it is an API glitch. */
const MIN_OPEN_FOR_GLITCH = 10;

export async function runCensus(o: CensusOptions): Promise<CensusResult> {
  const now = o.now ?? new Date();
  const family = o.family ?? 'cheats';
  const stamp = now.toISOString();
  const since = new Date(now.getTime() - WINDOW_DAYS * DAY).toISOString();
  const items = (r: any): any[] => (Array.isArray(r?.items) ? r.items : []);

  // 1. Search: this family's census queries first, then its control group (honest videos on the same subjects), all asked
  //    as from the same country.
  const results: SearchResult[] = [];
  for (const [list, control] of [[o.queries, false], [o.controlQueries, true]] as const) {
    for (const q of list) {
      const r = await o.client.call('search', { part: 'id', type: 'video', maxResults: '50', q, publishedAfter: since, regionCode: SEARCH_REGION });
      results.push({ query: q, control, ids: items(r).map((it) => it?.id?.videoId).filter((id): id is string => typeof id === 'string') });
    }
  }
  const { found, controlOnly } = mergeSearch(results);
  if (o.queries.length > 0 && results.filter((r) => !r.control).every((r) => r.ids.length === 0)) {
    throw new SuspiciousAnswerError('every census search came back empty; refusing to publish an empty census');
  }

  // 2. Video and channel details. Channel ids are only used here, to fetch the channel and to key it: the run keeps an
  //    HMAC of each id under a salt made for this run and forgotten when it ends.
  const videos: YtVideo[] = [];
  for (const ids of chunks([...found.keys()], 50)) {
    videos.push(...items(await o.client.call('videos', { part: 'snippet,statistics', id: ids.join(',') })).filter((v) => v?.id && v?.snippet));
  }
  const channels = new Map<string, YtChannel>();
  for (const ids of chunks([...new Set(videos.map((v) => v.snippet.channelId))], 50)) {
    for (const c of items(await o.client.call('channels', { part: 'snippet,statistics', id: ids.join(',') }))) channels.set(c.id, c);
  }
  const keyOf = channelKeyer(randomBytes(32));
  const groupOf = (id: string) => (controlOnly.has(id) ? 'control' : 'census') as 'census' | 'control';
  const rows = videos.map((v) =>
    buildRow(v, channels.get(v.snippet.channelId), {
      now: now.getTime(),
      group: groupOf(v.id),
      queries: found.get(v.id) ?? [],
      channelKey: keyOf(v.snippet.channelId),
    }),
  );

  // 3. Tracker, from this pass's own rows: the videos the search found are public now (a removed lure found again is
  //    re-opened, one that is no longer a lure is closed as cleaned), and new census lures join with this family.
  const trackerPath = trackerPathIn(o.runsDir);
  const file = readTracker(o.runsDir);
  const startedAt = trackingSince(file) ?? stamp;
  // When this tracker began to follow this family: its first run (the downloads family's, or cheats after a downloads
  // run started a new tracker), so its survival never counts from before its searches existed.
  const families = joinFamily(file, family, stamp);
  const followedSince = familySince(file, family) ?? stamp;
  const previous: Tracker = normalizeTracker(file?.videos ?? {});
  let tracker = addLures(previous, rows, stamp, family);

  // 4. The tracked lures of both families that the search did not find: one videos.list call per 50 ids (1 quota unit)
  //    with snippet, status and statistics, so every one is re-scored with the current signals. Lures removed in the last
  //    30 days are asked again in their own chunks, so one that came back is re-opened.
  const plan = refreshPlan(tracker, new Set(rows.map((r) => r.id)), now.getTime());
  const answers: RefreshChunk[] = [];
  for (const [list, recheck] of [[plan.open, false], [plan.removed, true]] as const) {
    for (const ids of chunks(list, 50)) {
      const r = await o.client.call('videos', { part: 'snippet,status,statistics', id: ids.join(',') });
      answers.push({ ids, recheck, items: Array.isArray(r?.items) ? r.items.filter((v: any) => typeof v?.id === 'string') : null });
    }
  }
  // A video this pass's own search returned was public minutes ago: never mark it removed.
  const refreshed = applyRefresh(tracker, answers, { stamp, protect: new Set(found.keys()) });
  const openChunks = answers.filter((a) => !a.recheck).length;
  if (plan.open.length >= MIN_OPEN_FOR_GLITCH && openChunks > 0 && refreshed.untrustedChunks === openChunks) {
    throw new SuspiciousAnswerError(`YouTube answered none of the ${plan.open.length} tracked lures; refusing to mark them all removed`);
  }
  const compacted = compactTracker(refreshed.tracker, now.getTime());
  tracker = compacted.tracker;
  // Gains of lures whose first-flag snapshot just aged out join their family's archive (a sum, no video).
  const top = withGains(
    { startedAt, updatedAt: stamp, ...(file?.gainArchive ? { gainArchive: file.gainArchive } : {}), ...(Object.keys(families).length > 0 ? { families } : {}) },
    compacted.archived,
  );

  // 4b. The removal cohort. The first cheats pass that finds none (and has enough lures and unflagged videos) draws it
  //     from its own rows: all of them are public now. The lures of the author's report experiment (their census keys
  //     are in reports.json, next to latest.json) and the videos of their channels are marked at the draw. Later passes
  //     of either family, for 28 days, settle what they can for free (this pass's search, the tracker's refresh just
  //     above) and ask the rest, 50 ids per call, part=status only: the protocol of the cohort is a check every census.
  const run = runName(stamp);
  const querySet = querySetOf(o.queries, o.controlQueries);
  const seen = new Set(found.keys());
  let cohort: Cohort | null = readCohort(o.runsDir);
  let cohortResult: CohortResult | null = null;
  let cohortChanged = false;
  if (!cohort) {
    if (family === 'cheats' && canDrawCohort(rows)) {
      cohort = drawCohort(rows, { stamp, run, querySet, seed: o.cohortSeed ?? randomBytes(4).readUInt32BE(0), reportedKeys: readReportedKeys(o.outDir) });
      cohortChanged = true;
      cohortResult = { drawn: true, followed: true, size: Object.keys(cohort.videos).length, check: null };
    }
  } else {
    const known = statusFromRefresh(answers);
    const ask = cohortAsk(cohort, { now: now.getTime(), seen, known });
    const followed = cohortFollowed(cohort, now.getTime());
    let check: CohortStats | null = null;
    if (followed) {
      const cohortAnswers: CohortChunk[] = [];
      for (const ids of cohortChunks(ask)) {
        const r = await o.client.call('videos', { part: 'status', id: ids.join(',') });
        cohortAnswers.push({ ids, items: Array.isArray(r?.items) ? r.items.filter((v: any) => typeof v?.id === 'string') : null });
      }
      const applied = applyCohortRefresh(cohort, { stamp, seen, known, answers: cohortAnswers });
      cohort = applied.cohort;
      check = applied.stats;
      cohortChanged = true;
    }
    cohortResult = { drawn: false, followed, size: Object.keys(cohort.videos).length, check };
  }

  // 5. Summary of this family, then every file in one atomic step. Both name the query set of this pass's searches.
  const topics = o.topics ?? null;
  const summary = summarize({
    rows,
    tracker,
    stamp,
    run,
    family,
    queries: o.queries.length,
    topics: topics && { of: topics, queries: o.queries },
    querySet,
    check: refreshed.byFamily[family],
    trackingSince: followedSince,
  });
  const files: PendingFile[] = [
    { path: join(o.runsDir, `${run}.json`), data: JSON.stringify(runFile({ stamp, family, queries: o.queries, controlQueries: o.controlQueries, topics, rows })) },
    { path: trackerPath, data: JSON.stringify({ ...top, videos: tracker }, null, 1) },
    { path: join(o.outDir, LATEST_FILE[family]), data: JSON.stringify(summary, null, 1) },
  ];
  if (cohort && cohortChanged) files.push({ path: cohortPathIn(o.runsDir), data: JSON.stringify(cohort, null, 1) });
  if (o.rawDir) files.push({ path: join(o.rawDir, `${run}.jsonl`), data: videos.map((v) => rawLine(v, groupOf(v.id))).join('\n') });
  try {
    writeFilesAtomic(files);
  } catch (err: any) {
    throw new CensusWriteError(`could not write the census files (${err?.code ?? err?.message ?? err})`);
  }
  return { run, family, summary, check: refreshed.stats, written: files.map((f) => f.path), cohort: cohortResult };
}

// History and retention, the logic behind analysis/history.ts.
//
// YouTube API Services terms: API data must not be kept more than 30 days without being refreshed. A run file is a
// snapshot that is never refreshed, so it is deleted once it is 30 days old. Before that, its numbers are folded into
// history.json as one aggregate line (counts and sums, no video, channel or title), which is what lets the census
// show a trend over months. Each line records the signal set that scored the run, the query set of its searches
// (census/query-set.ts) and its family of searches (census/families.ts; a line without one is a cheats run, from before
// 22 Dec 2026). Counts are only comparable within one family, one signal set and one query set: the runs of the two
// families take turns, so a trend follows one family at a time, and history.json lists where the rules or the searches of
// each family changed, so a change is never drawn as a trend.
// The tracker (data/runs-private/tracker.json, private) is rewritten by every census; here it gets the publication dates
// it still lacks and, for lures flagged before the tracker kept it, their views at the first flag (firstViews); it loses
// the views of lures that could not be refreshed for 30 days, and the first-flag views of lures flagged more than 30
// days ago (their gain moves into their family's gainArchive, a sum). latest.json loses the plain list of live lure ids of
// older versions. The removal cohort (data/runs-private/removal-cohort.json) is deleted 30 days after its last refresh.

import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { writeFileAtomic } from '../census/files.ts';
import { FAMILIES, LATEST_FILE, familyOf, isFamily, type Family } from '../census/families.ts';
import { LEGACY_SIGNAL_SET, RETENTION_DAYS, channelOf, compactTracker, normalizeTracker, upgradeLatest, viewsTotal, withGains } from '../census/lib.ts';
import { querySetOfRun } from '../census/query-set.ts';
import { cohortPathIn, readCohort, readRun, runNames, trackerPathIn } from '../census/runs.ts';
import { CORRECTIONS, type Correction } from './corrections.ts';

export { RETENTION_DAYS };
const DAY = 864e5;

export interface RunAggregate {
  /** Run file name without .json, e.g. 2026-12-20T1147. */
  run: string;
  /** When the census ran (generatedAt of the run). */
  date: string;
  /** The family of its searches; absent for the runs from before 22 Dec 2026, all cheats (census/families.ts). */
  family?: Family;
  /** Signal set that scored the run (src/signals.ts); counts of different sets are not comparable. */
  signalSet: string;
  /** Query set of the run's searches (census/query-set.ts); counts of different query sets are not comparable either.
   *  "unknown" only for a line without one whose run file is gone (there is none: the lines of the two runs before
   *  2026-12-20T1529 were named from their run files). */
  querySet: string;
  /** The country the searches were asked as (census/lib.ts SEARCH_REGION); absent for a run that named none. */
  region?: string;
  queries: number;
  videosSeen: number;
  lures: number;
  suspicious: number;
  viewsOnLures: number;
  lureChannels: number;
  /** Download links shared by 2 or more lure channels in that run. */
  sharedDestinations: number;
  /** Legitimate tutorials searched as a control group, and how many were wrongly flagged; null before it existed. */
  control: { videos: number; flaggedAsLure: number } | null;
}

/** A point where the signal set of a family's runs changed: `run` is its first run scored with `to`. */
export interface SignalSetChange {
  run: string;
  date: string;
  /** Absent for the cheats family. */
  family?: Family;
  from: string;
  to: string;
}

/** A point where a family's query set changed: `run` is its first run searched with `to`. */
export type QuerySetChange = SignalSetChange;

export interface History {
  /** Date of the newest run in the history (not the clock), so a day without a census changes nothing. */
  updatedAt: string;
  retentionDays: number;
  note: string;
  signalSetChanges: SignalSetChange[];
  querySetChanges: QuerySetChange[];
  /** What was found wrong in a line after it was published (analysis/corrections.ts); absent while there is nothing. */
  corrections?: Pick<Correction, 'run' | 'foundOn' | 'readAgain' | 'wrong' | 'text'>[];
  runs: RunAggregate[];
}

interface RunRow {
  id?: string;
  group?: string;
  verdict: string;
  views: number;
  channelKey?: string;
  channelId?: string;
  published?: string;
  destinations?: { key: string }[];
}

interface RunContent {
  generatedAt: string;
  family?: unknown;
  queries?: string[];
  controlQueries?: string[];
  querySet?: unknown;
  region?: unknown;
  signalSet?: unknown;
  videos: RunRow[];
}

/** The signal set of a run file: its signalSet, or v1 for runs written before the set was recorded. */
export function signalSetOf(file: { signalSet?: unknown }): string {
  if (typeof file.signalSet === 'string') return file.signalSet;
  // An array of signal ids was written for a few hours on 20 Dec 2026 without a version: not comparable to anything.
  return Array.isArray(file.signalSet) ? 'unknown' : LEGACY_SIGNAL_SET;
}

/** A history line with its fields in a fixed order (lines written before signal sets were recorded get v1; a line
 *  without a query set gets "unknown", since only its run file could tell; one without a family stays without: it is a
 *  cheats run). */
function line(a: Partial<RunAggregate> & { run: string }): RunAggregate {
  return {
    run: a.run,
    date: a.date ?? '',
    ...(isFamily(a.family) ? { family: a.family } : {}),
    signalSet: a.signalSet ?? LEGACY_SIGNAL_SET,
    querySet: typeof a.querySet === 'string' ? a.querySet : 'unknown',
    ...(typeof a.region === 'string' ? { region: a.region } : {}),
    queries: a.queries ?? 0,
    videosSeen: a.videosSeen ?? 0,
    lures: a.lures ?? 0,
    suspicious: a.suspicious ?? 0,
    viewsOnLures: a.viewsOnLures ?? 0,
    lureChannels: a.lureChannels ?? 0,
    sharedDestinations: a.sharedDestinations ?? 0,
    control: a.control ?? null,
  };
}

/** One run file → one aggregate line. Rows of the first runs have no group: they were all census. Channels are
 *  counted by their run key (channelId in runs from before 20 Dec 2026), which is only compared within the run. */
export function aggregateRun(run: string, file: RunContent): RunAggregate {
  const videos = file.videos ?? [];
  const census = videos.filter((v) => v.group !== 'control');
  const lures = census.filter((v) => v.verdict === 'lure');
  const control = videos.filter((v) => v.group === 'control');
  const channelsByLink = new Map<string, Set<string>>();
  for (const v of lures) {
    for (const d of v.destinations ?? []) channelsByLink.set(d.key, (channelsByLink.get(d.key) ?? new Set()).add(channelOf(v)));
  }
  return line({
    run,
    date: file.generatedAt,
    family: isFamily(file.family) ? file.family : undefined,
    signalSet: signalSetOf(file),
    querySet: querySetOfRun(file),
    region: typeof file.region === 'string' ? file.region : undefined,
    queries: file.queries?.length ?? 0,
    videosSeen: census.length,
    lures: lures.length,
    suspicious: census.filter((v) => v.verdict === 'suspicious').length,
    viewsOnLures: viewsTotal(lures),
    lureChannels: new Set(lures.map(channelOf)).size,
    sharedDestinations: [...channelsByLink.values()].filter((s) => s.size >= 2).length,
    control: file.controlQueries ? { videos: control.length, flaggedAsLure: control.filter((v) => v.verdict === 'lure').length } : null,
  });
}

/** Lines of runs still on disk are recomputed; lines of runs already deleted are kept as they were. */
export function mergeHistory(existing: Partial<RunAggregate>[], fresh: RunAggregate[]): RunAggregate[] {
  const byRun = new Map(existing.filter((a) => typeof a?.run === 'string').map((a) => [a.run!, line(a as RunAggregate)]));
  for (const a of fresh) byRun.set(a.run, line(a));
  return [...byRun.values()].sort((a, b) => a.run.localeCompare(b.run));
}

/** Where a field changes from one line of a family to its next one, oldest first (runs in order). The families take turns
 *  with different searches, so the change from one line to the line right after it would only say that. */
function changesOf(runs: RunAggregate[], key: 'signalSet' | 'querySet'): SignalSetChange[] {
  const out: SignalSetChange[] = [];
  for (const family of FAMILIES) {
    const own = runs.filter((r) => familyOf(r) === family);
    for (let i = 1; i < own.length; i++) {
      if (own[i][key] === own[i - 1][key]) continue;
      out.push({ run: own[i].run, date: own[i].date, ...(family === 'cheats' ? {} : { family }), from: own[i - 1][key], to: own[i][key] });
    }
  }
  return out.sort((a, b) => a.run.localeCompare(b.run));
}

/** Where the signal set changes from one line of a family to its next one, oldest first. */
export const signalSetChanges = (runs: RunAggregate[]): SignalSetChange[] => changesOf(runs, 'signalSet');

/** Where the query set (the searches) changes from one line of a family to its next one, oldest first. */
export const querySetChanges = (runs: RunAggregate[]): QuerySetChange[] => changesOf(runs, 'querySet');

/** When a run happened: its generatedAt, or else the time in its name (2026-12-20T1147 → 11:47 UTC). */
export function runTime(run: string, generatedAt?: string): number {
  const t = generatedAt ? Date.parse(generatedAt) : NaN;
  if (Number.isFinite(t)) return t;
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2})(\d{2})/.exec(run);
  return m ? Date.parse(`${m[1]}T${m[2]}:${m[3]}:00Z`) : NaN;
}

/** Runs older than the retention period whose aggregate is already in the history. A run that is not in the history
 *  is never returned, whatever its age. */
export function expiredRuns(runs: { run: string; date?: string }[], history: RunAggregate[], now: number, days = RETENTION_DAYS): string[] {
  const kept = new Set(history.map((a) => a.run));
  return runs.filter((r) => kept.has(r.run) && now - runTime(r.run, r.date) > days * DAY).map((r) => r.run);
}

/** Valid JSON with one run per line, so a new census shows up in a diff as one added line. */
export function formatHistory(h: History): string {
  const head = JSON.stringify({
    updatedAt: h.updatedAt,
    retentionDays: h.retentionDays,
    note: h.note,
    signalSetChanges: h.signalSetChanges,
    querySetChanges: h.querySetChanges ?? [],
    ...(h.corrections?.length ? { corrections: h.corrections } : {}),
  });
  const lines = h.runs.map((a) => JSON.stringify(a));
  return `${head.slice(0, -1)},"runs":[\n${lines.join(',\n')}\n]}\n`;
}

/** Copies the publication date of tracked lures from run rows into the tracker where it is missing. survival.ts
 *  needs it, and once the run files are deleted only the tracker has it. Returns how many entries were filled. */
export function fillPublished(tracked: Record<string, { published?: string }>, rows: Iterable<{ id?: string; published?: string }>): number {
  let filled = 0;
  for (const r of rows) {
    const t = r.id ? tracked[r.id] : undefined;
    if (t && !t.published && r.published) {
      t.published = r.published;
      filled++;
    }
  }
  return filled;
}

/** Copies into the tracker the views each lure had when it was first flagged, for entries written before the tracker
 *  kept them (firstViews): from the first run at or after the entry's firstSeen that saw the video (a later run gives
 *  a smaller gain, never a larger one). Entries flagged more than `days` before `now` are left alone: that snapshot would
 *  already be past the retention. Returns how many entries were filled. */
export function fillFirstViews(
  tracked: Record<string, { firstSeen?: string; firstViews?: number }>,
  runs: { date: string; rows: { id?: string; views?: number }[] }[],
  now: number,
  days = RETENTION_DAYS,
): number {
  const ordered = runs.filter((r) => Number.isFinite(Date.parse(r.date))).sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  let filled = 0;
  for (const [id, t] of Object.entries(tracked)) {
    const first = Date.parse(t.firstSeen ?? '');
    if (typeof t.firstViews === 'number' || !Number.isFinite(first) || now - first > days * DAY) continue;
    for (const r of ordered) {
      if (Date.parse(r.date) < first) continue;
      const row = r.rows.find((x) => x.id === id && typeof x.views === 'number');
      if (row) {
        t.firstViews = row.views;
        filled++;
        break;
      }
    }
  }
  return filled;
}

export interface HistoryResult {
  history: History;
  /** Run files deleted (or, in a dry run, that would be). */
  deleted: string[];
  /** Tracker entries that got their publication date from a run file. */
  filledPublished: number;
  /** Tracker entries that got their first-flag views from a run file. */
  filledFirstViews: number;
  /** Tracker entries whose first-flag views aged out; their gains were added to the tracker's gainArchive. */
  archivedGains: number;
  /** The removal cohort was deleted (its last refresh was more than the retention period ago). */
  cohortDeleted: boolean;
  /** Tracker entries whose views were dropped because they could not be refreshed for the retention period. */
  droppedViews: number;
  /** A family's summary was in an older form (plain lure ids, link keys, vendor hosts, exact views or no region) and was
   *  brought up to date. */
  latestUpgraded: boolean;
  /** Days since tracker.json was last refreshed, when it is older than the retention period. */
  staleTrackerDays: number | null;
}

/** Updates <dir>/history.json from every run file in <runsDir>, brings <runsDir>/tracker.json and each family's summary
 *  (latest.json, latest-downloads.json) to their minimal form, then deletes the expired run files. A dry run writes only
 *  history.json and deletes nothing. */
export function updateHistory(opts: { dir: string; runsDir: string; now?: number; days?: number; dryRun?: boolean }): HistoryResult {
  const now = opts.now ?? Date.now();
  const days = opts.days ?? RETENTION_DAYS;
  const historyPath = join(opts.dir, 'history.json');
  const trackerPath = trackerPathIn(opts.runsDir);

  const files = runNames(opts.runsDir).map((run) => {
    const content: RunContent = readRun(opts.runsDir, run);
    return { run, date: content.generatedAt, aggregate: aggregateRun(run, content), rows: content.videos ?? [] };
  });
  const previous: Partial<RunAggregate>[] = existsSync(historyPath) ? JSON.parse(readFileSync(historyPath, 'utf8')).runs ?? [] : [];
  const runs = mergeHistory(previous, files.map((f) => f.aggregate));
  const corrections = CORRECTIONS.filter((c) => runs.some((a) => a.run === c.run)).map(({ takesBack: _claims, ...c }) => c);
  const history: History = {
    updatedAt: runs.at(-1)?.date || new Date(now).toISOString(),
    retentionDays: days,
    note:
      `One line per census run. Run files are deleted ${days} days after the run (YouTube API Services terms); their line stays here. ` +
      'Counts are comparable only between runs scored with the same signalSet and searched with the same querySet; ' +
      'signalSetChanges lists where the rules changed and querySetChanges where the searches changed (census/query-set.ts).' +
      // Only once a run has named its country: until then every line is alike.
      (runs.some((a) => a.region)
        ? ' YouTube also answers a search differently by country: region is the country the searches were asked as, and a line without one let YouTube go by the place of the machine that asked, so part of a jump between the two is the place.'
        : '') +
      // Only once there is a run of the second family, so a history of cheats runs alone reads as it always did.
      (runs.some((a) => familyOf(a) !== 'cheats')
        ? ' Two families of searches take turns (census/families.ts): a line whose family is "downloads" is not comparable with the others, which are the cheats family (also those that name none); each list of changes follows one family at a time.'
        : '') +
      (corrections.length ? ' corrections says what was found wrong in a line after it was published: the line keeps the counts that day\'s rules gave.' : ''),
    signalSetChanges: signalSetChanges(runs),
    querySetChanges: querySetChanges(runs),
    ...(corrections.length ? { corrections } : {}),
    runs,
  };
  writeFileAtomic(historyPath, formatHistory(history));

  // The tracker: publication dates and first-flag views still missing (before any run file goes), minimal entries, no
  // views for a lure that could not be refreshed for the retention period, and no first-flag views older than it (their
  // gains join the archive).
  let filledPublished = 0;
  let filledFirstViews = 0;
  let archivedGains = 0;
  let droppedViews = 0;
  let staleTrackerDays: number | null = null;
  if (existsSync(trackerPath)) {
    const raw = readFileSync(trackerPath, 'utf8');
    const tracker = JSON.parse(raw);
    const videos = normalizeTracker(tracker.videos ?? {});
    for (const f of files) filledPublished += fillPublished(videos, f.rows);
    filledFirstViews = fillFirstViews(videos, files, now, days);
    const compacted = compactTracker(videos, now, days);
    droppedViews = compacted.dropped;
    archivedGains = FAMILIES.reduce((a, f) => a + compacted.archived[f].lures, 0);
    const { videos: _old, ...top } = tracker;
    const next = JSON.stringify({ ...withGains(top, compacted.archived), videos: compacted.tracker }, null, 1);
    if (!opts.dryRun && next !== raw) writeFileAtomic(trackerPath, next);
    if (tracker.updatedAt) {
      const age = (now - Date.parse(tracker.updatedAt)) / DAY;
      if (age > days) staleTrackerDays = Math.round(age * 10) / 10;
    }
  }

  // The removal cohort: once it has not been refreshed for the retention period (its 28 days of follow-up are long
  // over), its video ids and states go; survival.ts keeps the counts it last published in removals.json.
  let cohortDeleted = false;
  const cohort = readCohort(opts.runsDir);
  if (cohort && now - Date.parse(cohort.updatedAt ?? '') > days * DAY) {
    cohortDeleted = true;
    if (!opts.dryRun) rmSync(cohortPathIn(opts.runsDir));
  }

  let latestUpgraded = false;
  for (const file of Object.values(LATEST_FILE)) {
    const path = join(opts.dir, file);
    if (!existsSync(path)) continue;
    const latest = JSON.parse(readFileSync(path, 'utf8'));
    if (!upgradeLatest(latest)) continue;
    latestUpgraded = true;
    if (!opts.dryRun) writeFileAtomic(path, JSON.stringify(latest, null, 1));
  }

  // Delete only what the history now on disk really contains.
  const onDisk: RunAggregate[] = JSON.parse(readFileSync(historyPath, 'utf8')).runs;
  const deleted = expiredRuns(files, onDisk, now, days);
  if (!opts.dryRun) for (const run of deleted) rmSync(join(opts.runsDir, `${run}.json`));

  return { history, deleted, filledPublished, filledFirstViews, archivedGains, cohortDeleted, droppedViews, latestUpgraded, staleTrackerDays };
}

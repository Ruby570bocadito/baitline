// History and retention, the logic behind analysis/history.ts.
//
// YouTube API Services terms: API data must not be kept more than 30 days without being refreshed. A run file is a
// snapshot that is never refreshed, so it is deleted once it is 30 days old. Before that, its numbers are folded into
// history.json as one aggregate line (counts and sums, no video, channel or title), which is what lets the census
// show a trend over months. tracker.json and latest.json are rewritten by every census, so they stay.

import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { writeFileAtomic } from '../census/files.ts';

export const RETENTION_DAYS = 30;
const DAY = 864e5;

export interface RunAggregate {
  /** Run file name without .json, e.g. 2026-12-20T1147. */
  run: string;
  /** When the census ran (generatedAt of the run). */
  date: string;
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

export interface History {
  /** Date of the newest run in the history (not the clock), so a day without a census changes nothing. */
  updatedAt: string;
  retentionDays: number;
  note: string;
  runs: RunAggregate[];
}

interface RunRow {
  group?: string;
  verdict: string;
  views: number;
  channelId: string;
  destinations?: { key: string }[];
}

/** One run file → one aggregate line. Rows of the first runs have no group: they were all census. */
export function aggregateRun(run: string, file: { generatedAt: string; queries?: string[]; controlQueries?: string[]; videos: RunRow[] }): RunAggregate {
  const census = file.videos.filter((v) => v.group !== 'control');
  const lures = census.filter((v) => v.verdict === 'lure');
  const control = file.videos.filter((v) => v.group === 'control');
  const channelsByLink = new Map<string, Set<string>>();
  for (const v of lures) {
    for (const d of v.destinations ?? []) channelsByLink.set(d.key, (channelsByLink.get(d.key) ?? new Set()).add(v.channelId));
  }
  return {
    run,
    date: file.generatedAt,
    queries: file.queries?.length ?? 0,
    videosSeen: census.length,
    lures: lures.length,
    suspicious: census.filter((v) => v.verdict === 'suspicious').length,
    viewsOnLures: lures.reduce((a, v) => a + (v.views ?? 0), 0),
    lureChannels: new Set(lures.map((v) => v.channelId)).size,
    sharedDestinations: [...channelsByLink.values()].filter((s) => s.size >= 2).length,
    control: file.controlQueries ? { videos: control.length, flaggedAsLure: control.filter((v) => v.verdict === 'lure').length } : null,
  };
}

/** Lines of runs still on disk are recomputed; lines of runs already deleted are kept as they were. */
export function mergeHistory(existing: RunAggregate[], fresh: RunAggregate[]): RunAggregate[] {
  const byRun = new Map(existing.map((a) => [a.run, a]));
  for (const a of fresh) byRun.set(a.run, a);
  return [...byRun.values()].sort((a, b) => a.run.localeCompare(b.run));
}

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
  const head = JSON.stringify({ updatedAt: h.updatedAt, retentionDays: h.retentionDays, note: h.note });
  const lines = h.runs.map((a) => JSON.stringify(a));
  return `${head.slice(0, -1)},"runs":[\n${lines.join(',\n')}\n]}\n`;
}

/** Copies the publication date of tracked lures from run rows into the tracker where it is missing. survival.ts
 *  needs it, and until now it could also read it from the run files; once those are deleted, only the tracker has it.
 *  Returns how many entries were filled. */
export function fillPublished(tracked: Record<string, { published?: string }>, rows: Iterable<{ id: string; published?: string }>): number {
  let filled = 0;
  for (const r of rows) {
    const t = tracked[r.id];
    if (t && !t.published && r.published) {
      t.published = r.published;
      filled++;
    }
  }
  return filled;
}

export interface HistoryResult {
  history: History;
  deleted: string[];
  /** Tracker entries that got their publication date from a run file. */
  filledPublished: number;
  /** Days since tracker.json was last refreshed, when it is older than the retention period. */
  staleTrackerDays: number | null;
}

/** Updates history.json from every run file in <dir>/runs and copies missing publication dates into tracker.json,
 *  then deletes the expired run files (unless dryRun). */
export function updateHistory(opts: { dir: string; now?: number; days?: number; dryRun?: boolean }): HistoryResult {
  const now = opts.now ?? Date.now();
  const days = opts.days ?? RETENTION_DAYS;
  const runsDir = join(opts.dir, 'runs');
  const historyPath = join(opts.dir, 'history.json');
  const trackerPath = join(opts.dir, 'tracker.json');
  const names = existsSync(runsDir) ? readdirSync(runsDir).filter((f) => /^[^.].*\.json$/.test(f)).sort() : [];

  const files = names.map((f) => {
    const run = f.replace(/\.json$/, '');
    const content = JSON.parse(readFileSync(join(runsDir, f), 'utf8'));
    return { run, date: content.generatedAt as string | undefined, aggregate: aggregateRun(run, content), rows: content.videos as { id: string; published?: string }[] };
  });
  const previous: RunAggregate[] = existsSync(historyPath) ? JSON.parse(readFileSync(historyPath, 'utf8')).runs ?? [] : [];
  const runs = mergeHistory(previous, files.map((f) => f.aggregate));
  const history: History = {
    updatedAt: runs.at(-1)?.date ?? new Date(now).toISOString(),
    retentionDays: days,
    note: `One line per census run. Run files are deleted ${days} days after the run (YouTube API Services terms); their line stays here.`,
    runs,
  };
  writeFileAtomic(historyPath, formatHistory(history));

  // What the tracker still needs from the run files, before any of them goes.
  const tracker = existsSync(trackerPath) ? JSON.parse(readFileSync(trackerPath, 'utf8')) : null;
  let filledPublished = 0;
  if (tracker?.videos) {
    for (const f of files) filledPublished += fillPublished(tracker.videos, f.rows);
    if (filledPublished > 0) writeFileAtomic(trackerPath, JSON.stringify(tracker, null, 1));
  }

  // Delete only what the history now on disk really contains.
  const onDisk: RunAggregate[] = JSON.parse(readFileSync(historyPath, 'utf8')).runs;
  const deleted = expiredRuns(files, onDisk, now, days);
  if (!opts.dryRun) for (const run of deleted) rmSync(join(runsDir, `${run}.json`));

  let staleTrackerDays: number | null = null;
  if (tracker?.updatedAt) {
    const age = (now - Date.parse(tracker.updatedAt)) / DAY;
    if (age > days) staleTrackerDays = Math.round(age * 10) / 10;
  }
  return { history, deleted, filledPublished, staleTrackerDays };
}

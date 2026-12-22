// The private census data, kept out of git and out of data/public: data/runs-private/ (git-ignored), which the GitHub
// Action carries from one run to the next in its cache.
//
//   <stamp>.json    one run file per census: every video that pass saw (defanged title, signals and score, a channel
//                   key salted for that run, hashed download links; never a description, a raw link or a channel id) and
//                   the family it searched (census/families.ts; none before 22 Dec 2026: cheats).
//                   analysis/history.ts deletes each file 30 days after its run (YouTube API Services terms).
//   tracker.json    every lure the census follows, of both families, by video id: when it was first seen, removed,
//                   re-opened or cleaned, and by which family. Its ids say where the live lures are, so it is never
//                   published; data/public has only aggregates.
//   removal-cohort.json
//                   a fixed sample of one run's census videos (flagged lures, and videos Baitline did not flag), by video
//                   id and group, with that run's salted channel key and the marks of the report experiment, followed
//                   for 28 days to count how many YouTube removes (census/cohort.ts). Private for the same reason as the
//                   tracker; analysis/survival.ts publishes counts only (removals.json).
//
// If the cache is lost, the next census starts a new tracker (startedAt): the survival analysis starts again from it,
// and a new removal cohort is drawn.

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { familyOf, type Family } from './families.ts';
import { gainArchiveOf, trackerOf, type FamilyTop, type TrackerTop } from './lib.ts';

/** Where the private data lives, relative to the repository root (the scripts run from there). */
export const RUNS_DIR = join('data', 'runs-private');

/** File name of the tracker inside RUNS_DIR. */
export const TRACKER_FILE = 'tracker.json';

export const trackerPathIn = (dir: string): string => join(dir, TRACKER_FILE);

/** A run file is named after the UTC minute of its run (2026-12-20T1147.json); nothing else in the folder is a run. */
export const RUN_FILE = /^\d{4}-\d{2}-\d{2}T\d{4}\.json$/;

/** Run names (file names without .json) in a folder, oldest first. A missing or empty folder gives none. */
export function runNames(dir: string): string[] {
  if (!existsSync(dir) || !statSync(dir).isDirectory()) return [];
  return readdirSync(dir)
    .filter((f) => RUN_FILE.test(f))
    .map((f) => f.replace(/\.json$/, ''))
    .sort();
}

export function readRun(dir: string, name: string): any {
  return JSON.parse(readFileSync(join(dir, `${name}.json`), 'utf8'));
}

/** The newest run of a family in a folder, read whole (its name and its content), or null when there is none. Runs of the
 *  two families take turns, so it looks at one or two files. */
export function newestRun(dir: string, family: Family): { name: string; file: any } | null {
  for (const name of runNames(dir).reverse()) {
    const file = readRun(dir, name);
    if (familyOf(file) === family) return { name, file };
  }
  return null;
}

/** The private tracker file (census/lib.ts TrackerTop): `startedAt` is the first census that wrote it (a lost cache starts
 *  a new one), `updatedAt` the last one that refreshed it, `gainArchive` the views gained after being flagged by the
 *  cheats lures whose own snapshot was dropped after 30 days (a sum, never per video), and `families` the same two
 *  numbers of the downloads family. */
export interface TrackerFile extends TrackerTop {
  videos: Record<string, any>;
}

/** File name of the removal cohort inside RUNS_DIR (census/cohort.ts). */
export const COHORT_FILE = 'removal-cohort.json';

export const cohortPathIn = (dir: string): string => join(dir, COHORT_FILE);

/** The removal cohort in `dir`, or null when there is none (no census drew one yet, the cache was lost, or the
 *  retention deleted it). */
export function readCohort(dir: string): any | null {
  const path = cohortPathIn(dir);
  if (!existsSync(path)) return null;
  const c = JSON.parse(readFileSync(path, 'utf8'));
  return c && typeof c === 'object' && c.videos && typeof c.videos === 'object' ? c : null;
}

/** The census keys of the report experiment's lures (data/public/reports.json → censusKeys.keys: the first 16 hex
 *  characters of the SHA-256 of each video id, published so the removal cohort can leave the reported videos out), or
 *  null when `publicDir` has no reports.json or it lists none. */
export function readReportedKeys(publicDir: string): Set<string> | null {
  const path = join(publicDir, 'reports.json');
  if (!existsSync(path)) return null;
  let keys: unknown;
  try {
    keys = JSON.parse(readFileSync(path, 'utf8'))?.censusKeys?.keys;
  } catch {
    return null;
  }
  if (!Array.isArray(keys)) return null;
  const valid = keys.filter((k): k is string => typeof k === 'string' && /^[0-9a-f]{16}$/.test(k));
  return valid.length ? new Set(valid) : null;
}

/** The tracker in `dir`, or null when there is none (first run, or the cache was lost). */
export function readTracker(dir: string): TrackerFile | null {
  const path = trackerPathIn(dir);
  if (!existsSync(path)) return null;
  const t = JSON.parse(readFileSync(path, 'utf8'));
  return { ...t, videos: t?.videos ?? {} };
}

/** When a tracker began to follow a family's lures: the first run of that family it saw. For cheats that is the tracker's
 *  own start, unless a downloads run started it (a cache lost just before one) and no cheats run came yet: then null, and
 *  the next cheats run records its own start. */
export function familySince(file: TrackerFile | null, family: Family): string | null {
  const own = file?.families?.[family]?.startedAt;
  if (own !== undefined || family !== 'cheats' || !file) return own ?? null;
  const start = trackingSince(file);
  return start !== null && file.families?.downloads?.startedAt === start ? null : start;
}

/** The tracker as one family sees it: its lures only, since when they are followed, and their archived gains. */
export function familyTracker(file: TrackerFile, family: Family): TrackerFile {
  const startedAt = familySince(file, family);
  const gainArchive = gainArchiveOf(file, family);
  return {
    ...(startedAt !== null ? { startedAt } : {}),
    ...(file.updatedAt !== undefined ? { updatedAt: file.updatedAt } : {}),
    ...(gainArchive ? { gainArchive } : {}),
    videos: trackerOf(file.videos, family),
  };
}

/** The top-level fields of a family that joins (or continues in) a tracker at `stamp`, to write back into the file. */
export function joinFamily(file: TrackerFile | null, family: Family, stamp: string): Partial<Record<Family, FamilyTop>> {
  const families: Partial<Record<Family, FamilyTop>> = { ...file?.families };
  const since = familySince(file, family) ?? stamp;
  if (family !== 'cheats' || (file && since !== trackingSince(file))) families[family] = { ...families[family], startedAt: since };
  return families;
}

/** When a tracker began: its startedAt, or else (files written before startedAt existed) its earliest first sight. */
export function trackingSince(t: { startedAt?: string; videos?: Record<string, { firstSeen?: string }> } | null): string | null {
  if (!t) return null;
  if (typeof t.startedAt === 'string') return t.startedAt;
  const first = Object.values(t.videos ?? {})
    .map((v) => v?.firstSeen)
    .filter((s): s is string => typeof s === 'string')
    .sort()[0];
  return first ?? null;
}

// The private census data, kept out of git and out of data/public: data/runs-private/ (git-ignored), which the GitHub
// Action carries from one run to the next in its cache.
//
//   <stamp>.json    one run file per census: every video that pass saw (defanged title, signals and score, a channel
//                   key salted for that run, hashed download links; never a description, a raw link or a channel id).
//                   analysis/history.ts deletes each file 30 days after its run (YouTube API Services terms).
//   tracker.json    every lure the census follows, by video id: when it was first seen, removed, re-opened or cleaned.
//                   Its ids say where the live lures are, so it is never published; data/public has only aggregates.
//
// If the cache is lost, the next census starts a new tracker (startedAt): the survival analysis starts again from it.

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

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

export interface TrackerFile {
  /** When this tracker began: the first census that wrote it (a lost cache starts a new one). */
  startedAt?: string;
  /** The last census that refreshed it. */
  updatedAt?: string;
  videos: Record<string, any>;
}

/** The tracker in `dir`, or null when there is none (first run, or the cache was lost). */
export function readTracker(dir: string): TrackerFile | null {
  const path = trackerPathIn(dir);
  if (!existsSync(path)) return null;
  const t = JSON.parse(readFileSync(path, 'utf8'));
  return { ...t, videos: t?.videos ?? {} };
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

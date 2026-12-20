// The run files: one per census, every video that pass saw (defanged title, signals and score, a channel key salted for
// that run, hashed download links; never a description, a raw link or a channel id). They are kept out of git and out
// of data/public: data/runs-private/ is git-ignored, and the GitHub Action carries it from one run to the next in its
// cache. analysis/history.ts deletes each file 30 days after its run (YouTube API Services terms).

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/** Where the run files live, relative to the repository root (the scripts run from there). */
export const RUNS_DIR = join('data', 'runs-private');

const RUN_FILE = /^[^.].*\.json$/;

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

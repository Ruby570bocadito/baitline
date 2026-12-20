// How long does a lure video stay up? Kaplan–Meier on the tracker, on the scale "days since the video was published",
// with delayed entry: a lure first seen when it was already 30 days old only counts from day 30 on.
// Writes data/public/survival.json.
//
// Only steps with at least MIN_AT_RISK lures at risk are published: the curve starts at the first removal with that
// many at risk (it is then the share still up among lures still up at that age) and stops where the risk set gets
// smaller again. Until then the file says how long the census has been following the lures, and nothing more.
//
// The tracker is private (data/runs-private/tracker.json): only these aggregates are published. If the Action's cache is
// lost, the next census starts a new tracker; trackingSince says when the tracker behind this file began.

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { writeFileAtomic } from '../census/files.ts';
import { RUNS_DIR, readRun, readTracker, runNames, trackingSince } from '../census/runs.ts';
import { kaplanMeier, type Subject } from './stats.ts';

export const MIN_AT_RISK = 10;
const DAY = 864e5;

interface TrackedLure {
  firstSeen: string;
  lastAlive: string;
  removedAt: string | null;
  /** The description stopped being a lure while the video stayed up: followed no further (censored), not removed. */
  cleanedAt?: string;
  published?: string;
}

/** Subjects for Kaplan–Meier: entry at the age the lure was first seen; exit at its removal (event), or when it
 *  stopped being a lure, or at its last sighting (censored). */
export function survivalSubjects(videos: Record<string, TrackedLure>, published: Map<string, string>) {
  const subjects: Subject[] = [];
  let missing = 0;
  for (const [id, t] of Object.entries(videos)) {
    const pub = t.published ?? published.get(id);
    if (!pub) {
      missing++;
      continue;
    }
    const p = Date.parse(pub);
    const entry = (Date.parse(t.firstSeen) - p) / DAY;
    const exit = (Date.parse(t.removedAt ?? t.cleanedAt ?? t.lastAlive) - p) / DAY;
    subjects.push({ entry: Math.max(0, entry), exit: Math.max(0, entry, exit), event: Boolean(t.removedAt) });
  }
  return { subjects, missing };
}

export function buildSurvival(
  tracker: { startedAt?: string; updatedAt?: string; videos: Record<string, TrackedLure> },
  published: Map<string, string>,
  minAtRisk = MIN_AT_RISK,
) {
  const { subjects, missing } = survivalSubjects(tracker.videos, published);
  const km = kaplanMeier(subjects, { minAtRisk });
  // How long the census has been following lures: from the first sighting of any tracked lure to the last census.
  const firstSeen = Object.values(tracker.videos).map((t) => t.firstSeen).sort()[0] ?? null;
  const to = tracker.updatedAt ?? null;
  const span = firstSeen && to ? Math.max(0, Date.parse(to) - Date.parse(firstSeen)) : 0;
  return {
    generatedAt: tracker.updatedAt,
    scale: 'days since publication',
    // When the tracker behind these numbers began. A lost Actions cache starts a new tracker, and everything here
    // starts again from that date.
    trackingSince: trackingSince(tracker),
    tracked: subjects.length,
    missingPublishDate: missing,
    removed: km.events,
    stillUp: subjects.length - km.events,
    cleaned: Object.values(tracker.videos).filter((t) => t.cleanedAt && !t.removedAt).length,
    medianDaysUp: km.median === null ? null : Math.round(km.median * 10) / 10,
    steps: km.steps.map((s) => ({ day: Math.round(s.t * 10) / 10, survival: Math.round(s.survival * 1000) / 1000, atRisk: s.atRisk, removed: s.events })),
    // Days between the first sighting of a tracked lure and the last census, to one decimal: 0 means less than
    // 0.05 days (see observedHours), never "one day".
    observedDays: Math.round((span / DAY) * 10) / 10,
    observedHours: Math.round((span / 36e5) * 10) / 10,
    followUp: { from: firstSeen, to },
    minAtRisk,
    // Removals before the curve starts (too few at risk) or after it stops: counted in `removed`, not in the steps.
    removedOffCurve: km.events - km.steps.reduce((a, s) => a + s.events, 0),
    curveFrom: km.from === null ? null : Math.round(km.from * 10) / 10,
    longestObservedDays: subjects.length ? Math.round(Math.max(...subjects.map((s) => s.exit - s.entry)) * 10) / 10 : 0,
  };
}

function main() {
  const PUB = join('data', 'public');
  const OUT = join(PUB, 'survival.json');
  // The tracker lives in data/runs-private (git-ignored) and is never read from data/public. Without it (no census
  // yet, or the cache was lost and no census has run since), the last survival.json stays as it is: there is nothing
  // newer to say.
  const tracker = readTracker(RUNS_DIR);
  if (!tracker && existsSync(OUT)) {
    console.warn(`note: no tracker in ${RUNS_DIR}; survival.json is kept as it is`);
    return;
  }
  // Publication dates: from the tracker, or from any run that saw the video. Run files live in data/runs-private
  // (git-ignored) or, in older checkouts, data/public/runs; either folder may be missing or empty.
  const published = new Map<string, string>();
  for (const dir of [RUNS_DIR, join(PUB, 'runs')]) {
    for (const run of runNames(dir)) for (const v of readRun(dir, run).videos ?? []) if (v.published) published.set(v.id, v.published);
  }

  const out = buildSurvival(tracker ?? { videos: {} }, published);
  writeFileAtomic(OUT, JSON.stringify(out, null, 1));
  console.log(
    `tracked ${out.tracked} · removed ${out.removed} · median days up: ${out.medianDaysUp ?? 'not reached'} · following lures for ${out.observedHours} hours (${out.observedDays} days)`,
  );
}

if (import.meta.main) main();

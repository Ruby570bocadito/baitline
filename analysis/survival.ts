// How long does a lure video stay up? Kaplan–Meier on the tracker, on the scale "days since the video was published",
// with delayed entry: a lure first seen when it was already 30 days old only counts from day 30 on.
// Writes data/public/survival.json.
//
// Only steps with at least MIN_AT_RISK lures at risk are published: the curve starts at the first removal with that
// many at risk (it is then the share still up among lures still up at that age) and stops where the risk set gets
// smaller again. Until then the file says how long the census has been following the lures, and nothing more.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { writeFileAtomic } from '../census/files.ts';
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

export function buildSurvival(tracker: { updatedAt?: string; videos: Record<string, TrackedLure> }, published: Map<string, string>, minAtRisk = MIN_AT_RISK) {
  const { subjects, missing } = survivalSubjects(tracker.videos, published);
  const km = kaplanMeier(subjects, { minAtRisk });
  // How long the census has been following lures: from the first sighting of any tracked lure to the last census.
  const firstSeen = Object.values(tracker.videos).map((t) => t.firstSeen).sort()[0] ?? null;
  const to = tracker.updatedAt ?? null;
  const span = firstSeen && to ? Math.max(0, Date.parse(to) - Date.parse(firstSeen)) : 0;
  return {
    generatedAt: tracker.updatedAt,
    scale: 'days since publication',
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
  const tracker = JSON.parse(readFileSync(join(PUB, 'tracker.json'), 'utf8'));
  // Publication dates: from the tracker, or from any run that saw the video. Run files live in data/runs-private
  // (git-ignored) or, in older checkouts, data/public/runs; either folder may be missing or empty.
  const published = new Map<string, string>();
  for (const runs of [join('data', 'runs-private'), join(PUB, 'runs')]) {
    const files = existsSync(runs) ? readdirSync(runs).filter((f) => /^[^.].*\.json$/.test(f)).sort() : [];
    for (const f of files) for (const v of JSON.parse(readFileSync(join(runs, f), 'utf8')).videos ?? []) if (v.published) published.set(v.id, v.published);
  }

  const out = buildSurvival(tracker, published);
  writeFileAtomic(join(PUB, 'survival.json'), JSON.stringify(out, null, 1));
  console.log(
    `tracked ${out.tracked} · removed ${out.removed} · median days up: ${out.medianDaysUp ?? 'not reached'} · following lures for ${out.observedHours} hours (${out.observedDays} days)`,
  );
}

if (import.meta.main) main();

// How long does a lure video stay up? Kaplan–Meier on the tracker, on the scale "days since the video was published",
// with delayed entry: a lure first seen when it was already 30 days old only counts from day 30 on. Also on the scale
// "days since the census first flagged it" (everyone enters at 0), and the views the tracked lures gained after they
// were flagged. Writes data/public/survival.json.
//
// The top level is the cheats family (census/families.ts), the lures it always counted. The lures that the downloads
// family flagged first are the same block of numbers under `downloads`, once there are any: other searches, so never added
// to the first. Every census refreshes the lures of both, so both blocks are as new as the last census.
//
// Only steps with at least MIN_AT_RISK lures at risk are published: the curve starts at the first removal with that
// many at risk (it is then the share still up among lures still up at that age) and stops where the risk set gets
// smaller again. Until then the file says how long the census has been following the lures, and nothing more. The views
// gained stay null until the census has followed lures for MIN_GAIN_DAYS days and MIN_AT_RISK lures have both views.
//
// The tracker is private (data/runs-private/tracker.json): only these aggregates are published. If the Action's cache is
// lost, the next census starts a new tracker; trackingSince says when the tracker behind this file began.
//
// It also writes data/public/removals.json from the private removal cohort (census/cohort.ts, analysis/removals-lib.ts):
// how many flagged and unflagged videos of one run YouTube removed. Without a cohort, removals.json stays as it is.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { writeFileAtomic } from '../census/files.ts';
import { addGains, unflaggedByRules } from '../census/lib.ts';
import { RUNS_DIR, familyTracker, readCohort, readReportedKeys, readRun, readTracker, runNames, trackingSince, type TrackerFile } from '../census/runs.ts';
import { buildRemovals, withEarlier } from './removals-lib.ts';
import { kaplanMeier, type Subject } from './stats.ts';

export const MIN_AT_RISK = 10;
/** The views gained after the first flag are published once the census has followed lures this many days. */
export const MIN_GAIN_DAYS = 7;
/** Days after the first flag at which the share still up is given. */
export const AFTER_FLAGGED_DAYS = [7, 14, 21, 28];
const DAY = 864e5;
const round1 = (x: number) => Math.round(x * 10) / 10;
const round3 = (x: number) => Math.round(x * 1000) / 1000;

interface TrackedLure {
  firstSeen: string;
  lastAlive: string;
  removedAt: string | null;
  /** The description stopped being a lure while the video stayed up: followed no further (censored), not removed. */
  cleanedAt?: string;
  /** The signal set that closed it, and the one that flagged it: when they differ it is left out (unflaggedByRules). */
  cleanedSet?: string;
  signalSet?: string;
  published?: string;
  /** Views at lastAlive, and at the first flag (census/lib.ts Tracked). */
  views?: number;
  firstViews?: number;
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

/** Subjects on the scale "days since the census first flagged the lure": everyone enters at 0 and leaves at its
 *  removal (event), when it stopped being a lure, or at its last sighting (censored). */
export function afterFlaggedSubjects(videos: Record<string, TrackedLure>): Subject[] {
  const out: Subject[] = [];
  for (const t of Object.values(videos)) {
    const exit = (Date.parse(t.removedAt ?? t.cleanedAt ?? t.lastAlive) - Date.parse(t.firstSeen)) / DAY;
    if (Number.isFinite(exit)) out.push({ entry: 0, exit: Math.max(0, exit), event: Boolean(t.removedAt) });
  }
  return out;
}

/** The Kaplan–Meier share still up `day` days after entry, or null when fewer than `minAtRisk` subjects were followed
 *  that long, or the published curve does not cover the days up to it (it started late or stopped early). */
export function shareStillUp(subjects: Subject[], km: ReturnType<typeof kaplanMeier>, day: number, minAtRisk = MIN_AT_RISK) {
  const atRisk = subjects.filter((s) => s.exit >= day).length;
  if (atRisk < minAtRisk || km.eventsBeforeStart > 0 || (km.stoppedAt !== null && km.stoppedAt <= day)) return null;
  const share = km.steps.filter((s) => s.t <= day).reduce((acc, s) => acc * (1 - s.events / s.atRisk), 1);
  return { days: day, share: round3(share), atRisk };
}

/** Views the tracked lures gained after the census first flagged them: for each lure that has both, views at its last
 *  sighting minus views at its first flag, plus the archive of lures whose first-flag views aged out after 30 days (so a
 *  lure counts for about its first 30 days after the flag). Can be negative for a lure whose count went down. */
export function viewsGained(tracker: { gainArchive?: { lures?: number; views?: number }; videos: Record<string, TrackedLure> }) {
  let lures = 0;
  let views = 0;
  for (const t of Object.values(tracker.videos)) {
    if (typeof t.views === 'number' && typeof t.firstViews === 'number') {
      lures++;
      views += t.views - t.firstViews;
    }
  }
  const archive = addGains(tracker.gainArchive, null);
  return { views: views + archive.views, lures: lures + archive.lures, following: lures, archived: archive.lures };
}

/** The numbers of the lures in `tracker` (one family's: familyTracker). */
export function buildSurvival(
  tracker: { startedAt?: string; updatedAt?: string; gainArchive?: { lures?: number; views?: number }; videos: Record<string, TrackedLure> },
  published: Map<string, string>,
  minAtRisk = MIN_AT_RISK,
) {
  // Without the videos that a newer signal set no longer flags: they are counted (unflagged) and nothing else.
  const videos = Object.fromEntries(Object.entries(tracker.videos).filter(([, t]) => !unflaggedByRules(t)));
  const { subjects, missing } = survivalSubjects(videos, published);
  const km = kaplanMeier(subjects, { minAtRisk });
  // How long the census has been following lures: from the first sighting of any tracked lure to the last census.
  const firstSeen = Object.values(videos).map((t) => t.firstSeen).sort()[0] ?? null;
  const to = tracker.updatedAt ?? null;
  const span = firstSeen && to ? Math.max(0, Date.parse(to) - Date.parse(firstSeen)) : 0;
  // The same lures on the scale of the census itself: days since each was first flagged.
  const flagged = afterFlaggedSubjects(videos);
  const kmFlagged = kaplanMeier(flagged, { minAtRisk });
  const gained = viewsGained({ ...tracker, videos });
  const gainReady = span / DAY >= MIN_GAIN_DAYS && gained.lures >= minAtRisk;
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
    cleaned: Object.values(videos).filter((t) => t.cleanedAt && !t.removedAt).length,
    unflagged: Object.keys(tracker.videos).length - Object.keys(videos).length,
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
    // Days since the census first flagged each lure (no delayed entry: every lure enters when it is flagged).
    afterFlagged: {
      scale: 'days since the census first flagged the lure',
      lures: flagged.length,
      medianDays: kmFlagged.median === null ? null : round1(kmFlagged.median),
      stillUp: AFTER_FLAGGED_DAYS.map((d) => shareStillUp(flagged, kmFlagged, d, minAtRisk)).filter((x) => x !== null),
      longestDays: flagged.length ? round1(Math.max(...flagged.map((s) => s.exit))) : 0,
    },
    // Views gained after the first flag: null until MIN_GAIN_DAYS of follow-up and minAtRisk lures with both views.
    viewsGainedAfterFlagged: {
      value: gainReady ? gained.views : null,
      lures: gained.lures,
      archived: gained.archived,
      minFollowUpDays: MIN_GAIN_DAYS,
      rule: `views at each lure's last sighting minus its views when the census first flagged it, summed over the tracked lures that have both (for at most about 30 days after its flag: then its own numbers are dropped and its gain is kept in a sum); null until the census has followed lures for ${MIN_GAIN_DAYS} days and ${minAtRisk} lures count`,
    },
  };
}

/** survival.json from the whole tracker: the cheats family at the top level, as before there were two, and the downloads
 *  family under `downloads` as soon as the tracker follows any lure of it. */
export function survivalFile(tracker: TrackerFile, published: Map<string, string>, minAtRisk = MIN_AT_RISK) {
  const downloads = familyTracker(tracker, 'downloads');
  return {
    ...buildSurvival(familyTracker(tracker, 'cheats'), published, minAtRisk),
    ...(Object.keys(downloads.videos).length > 0 ? { downloads: buildSurvival(downloads, published, minAtRisk) } : {}),
  };
}

function main() {
  const PUB = join('data', 'public');
  const OUT = join(PUB, 'survival.json');

  // The removal cohort first: it does not depend on the tracker. Without one (no census drew it yet, a lost cache, or
  // the retention deleted it), removals.json stays as it is. The report experiment's lures (their census keys, in
  // reports.json) are left out of its comparison.
  const cohort = readCohort(RUNS_DIR);
  if (cohort) {
    const path = join(PUB, 'removals.json');
    const old = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null;
    const removals = withEarlier(buildRemovals(cohort, { reportedKeys: readReportedKeys(PUB) }), old);
    writeFileAtomic(path, JSON.stringify(removals, null, 1));
    console.log(`removals: cohort of ${removals.run}, ${removals.daysFollowed} days of follow-up · ${removals.groups.map((g) => `${g.group} ${g.removed}/${g.followed} removed`).join(' · ')}`);
  }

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

  const out = survivalFile(tracker ?? { videos: {} }, published);
  writeFileAtomic(OUT, JSON.stringify(out, null, 1));
  const say = (s: ReturnType<typeof buildSurvival>) =>
    `tracked ${s.tracked} · removed ${s.removed} · median days up: ${s.medianDaysUp ?? 'not reached'} · following lures for ${s.observedHours} hours (${s.observedDays} days)` +
    ` · views gained after the flag: ${s.viewsGainedAfterFlagged.value ?? `not yet (${s.viewsGainedAfterFlagged.lures} lures with both views)`}`;
  console.log(say(out));
  if (out.downloads) console.log(`downloads: ${say(out.downloads)}`);
}

if (import.meta.main) main();

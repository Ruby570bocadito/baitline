// Removal as a weak external label: of the videos in the removal cohort (census/cohort.ts), how many YouTube removed, by
// Baitline's verdict when the cohort was drawn (flagged lures, and census videos it did not flag: one signal or none).
// Written by analysis/survival.ts as data/public/removals.json: counts, shares and exact intervals per group, never a
// video id, a title or a channel.
//
// Why "weak": YouTube removes videos for many reasons (spam, copyright, the uploader deleting or hiding them) and leaves
// many lures up. A higher removal share among flagged videos is agreement with YouTube, from outside Baitline and outside
// any AI model; it is not a measure of precision or recall.
//
// The author's report experiment (analysis/reports-lib.ts) reports lures by hand, so YouTube may remove them for that
// reason. The comparison leaves out exactly those videos: the ones whose census key (the hash reports.json lists) is in
// the experiment, marked at the draw or recognised here. The lures of the same channels are left out in a sensitivity
// line, as a report can close a whole channel. A channel's videos are not independent either, so every interval treats
// them as one cluster (stats.ts clusteredShare).

import { COHORT_GROUPS, COHORT_SIZES, type Cohort, type CohortEntry, type CohortGroup } from '../census/cohort.ts';
import { lureHash } from '../census/lib.ts';
import { clusteredShare } from './stats.ts';

/** Days after the draw at which the shares are given. */
export const REMOVAL_DAYS = [7, 14, 21, 28];
/** The comparison quoted first ("after three weeks"). */
export const PRIMARY_DAY = 21;
/** A census within this many hours of a horizon counts as the census at that horizon: the schedule drifts by minutes and
 *  sometimes more, and censuses are 12 hours apart. */
export const HORIZON_SLACK_HOURS = 3;

const DAY = 864e5;
const SLACK = HORIZON_SLACK_HOURS * 36e5;
const r1 = (x: number) => Math.round(x * 10) / 10;
const r3 = (x: number) => Math.round(x * 1000) / 1000;

export interface Horizon {
  day: number;
  /** Removed by then: the first census that found it gone was at most `day` days after the draw. */
  removed: number;
  /** Known up then: removed later, or seen public at or after that day. */
  up: number;
  /** Neither: no census settled it around that day (broken answers). */
  unknown: number;
  of: number;
  share: number | null;
  /** Exact interval with the channel as the cluster (clusteredShare): it widens when one channel's videos go together. */
  ci95: [number, number] | null;
  /** Distinct channels among the `of` videos (a video without a channel key counts as its own). */
  channels: number;
  /** The effective sample size the interval used: between `channels` and `of`. */
  effectiveN: number | null;
}

/** What the counts read of a cohort video: its dates and its channel. */
type Followed = Pick<CohortEntry, 'lastAlive' | 'removedAt'> & { channel?: string };

/** Counts at `day` days after `start` (see Horizon). A video found public again after a removal counts as up. */
export function atHorizon(entries: Followed[], start: number, day: number): Horizon {
  const h = start + day * DAY;
  let removed = 0;
  let up = 0;
  let unknown = 0;
  const events: { cluster: string | null; event: boolean }[] = [];
  for (const e of entries) {
    const gone = e.removedAt ? Date.parse(e.removedAt) : null;
    const isRemoved = gone !== null && gone <= h + SLACK;
    if (isRemoved) removed++;
    else if (gone !== null || Date.parse(e.lastAlive) >= h - SLACK) up++;
    else unknown++;
    events.push({ cluster: e.channel ?? null, event: isRemoved });
  }
  const of = entries.length;
  const c = clusteredShare(events);
  return {
    day,
    removed,
    up,
    unknown,
    of,
    share: of ? r3(removed / of) : null,
    ci95: of ? [r3(c.ci[0]), r3(c.ci[1])] : null,
    channels: c.clusters,
    effectiveN: of ? r1(c.effectiveN) : null,
  };
}

function groupCounts(entries: Followed[], start: number, reached: (d: number) => boolean) {
  return {
    followed: entries.length,
    channels: new Set(entries.map((e, i) => e.channel ?? `#${i}`)).size,
    removed: entries.filter((e) => e.removedAt).length,
    stillUp: entries.filter((e) => !e.removedAt).length,
    byDay: REMOVAL_DAYS.map((d) => (reached(d) ? atHorizon(entries, start, d) : null)),
  };
}

const GROUP_WORDS: Record<CohortGroup, string> = { lure: 'flagged lures (2 or more signals)', suspicious: 'suspicious (1 signal)', clean: 'clean (no signal)' };

/** The cohort's entries with the report experiment marked: `reported` when the draw marked it or its census key is in
 *  `reportedKeys` now; `sameChannel` when the draw marked it, or it shares its channel with a reported entry. */
export function markReported(cohort: Pick<Cohort, 'videos'>, reportedKeys: Set<string> | null) {
  const marked = Object.entries(cohort.videos).map(([id, e]) => ({ ...e, reported: Boolean(e.reported) || Boolean(reportedKeys?.has(lureHash(id))) }));
  const channels = new Set(marked.filter((e) => e.reported && e.channel).map((e) => e.channel!));
  return marked.map((e) => ({ ...e, sameChannel: !e.reported && (Boolean(e.sameChannelAsReported) || (e.channel !== undefined && channels.has(e.channel))) }));
}

/** removals.json from the private cohort. `reportedKeys`: the census keys of the report experiment (reports.json). */
export function buildRemovals(cohort: Cohort, opts: { reportedKeys?: Set<string> | null } = {}) {
  const start = Date.parse(cohort.drawnAt);
  const last = Date.parse(cohort.updatedAt);
  const reached = (d: number) => last >= start + d * DAY - SLACK;
  const all = markReported(cohort, opts.reportedKeys ?? null);
  // The comparison never includes a reported video.
  const entries = all.filter((e) => !e.reported);
  const groups = COHORT_GROUPS.map((g) => ({
    group: g,
    population: cohort.population?.[g] ?? null,
    ...groupCounts(
      entries.filter((e) => e.group === g),
      start,
      reached,
    ),
  }));
  const sameChannelLures = entries.filter((e) => e.group === 'lure' && e.sameChannel);
  const primary = (g: CohortGroup) => groups.find((x) => x.group === g)!.byDay[REMOVAL_DAYS.indexOf(PRIMARY_DAY)];
  const daysFollowed = r1(Math.max(0, Math.min(last, start + (cohort.followDays ?? 28) * DAY) - start) / DAY);
  const status = reached(PRIMARY_DAY)
    ? `${PRIMARY_DAY} days after the draw, these were no longer public: ${COHORT_GROUPS.map((g) => `${primary(g)!.removed} of ${primary(g)!.of} ${GROUP_WORDS[g]}`).join('; ')}`
    : `too early: ${daysFollowed} days of follow-up of the ${PRIMARY_DAY} the comparison needs`;
  const clustered = all.some((e) => e.channel !== undefined);
  return {
    about:
      'Removal as a weak external label: how many videos of one census run YouTube removed in the weeks after it, by Baitline\'s verdict at that run, without the lures the author reported by hand. Written by analysis/survival.ts from the private removal cohort (census/cohort.ts); counts only, never a video.',
    run: cohort.run,
    drawnOn: cohort.drawnAt.slice(0, 10),
    lastCheck: cohort.updatedAt.slice(0, 10),
    signalSet: cohort.signalSet,
    querySet: cohort.querySet ?? null,
    followDays: cohort.followDays,
    daysFollowed,
    primaryDay: PRIMARY_DAY,
    sampling: `every census lure of the run (a random ${COHORT_SIZES.lure} if there were more), a random ${COHORT_SIZES.suspicious} of its suspicious census videos (1 signal) and a random ${COHORT_SIZES.clean} of its clean ones (no signal); the group is Baitline's verdict at that run (signal set ${cohort.signalSet}) and never changes; videos found only by the control searches are not in it`,
    outcome: `a video counts as removed at the first census that found it no longer public (deleted by YouTube or by its uploader, made private or unlisted, or its channel removed), whoever removed it; one found public again counts as up. byDay counts each group ${REMOVAL_DAYS.join(', ')} days after the draw (a census within ${HORIZON_SLACK_HOURS} hours counts as that day), null until the follow-up gets there. ci95 is exact with the channel as the cluster: Clopper–Pearson at an effective sample size (effectiveN) between the number of channels and of videos, from the variance of the share between channels (Korn and Graubard); with no removal, or all removed, it is the number of channels${clustered ? '' : '. This cohort was drawn without channel keys, so each video is its own cluster'}`,
    reported: {
      excluded: all.length - entries.length,
      keysAtDraw: cohort.reportExperiment?.keys ?? null,
      sameChannelLures: sameChannelLures.length,
      scope:
        "videos of the cohort that are lures of the author's report experiment (their census key is in reports.json's censusKeys): left out of every group, so reports by hand cannot inflate the comparison. sameChannelLures: flagged lures of the same channel as a reported one, inside the drawing run, left out of the sensitivity line only",
    },
    groups,
    sensitivity: {
      lureWithoutReportedChannels: {
        excluded: sameChannelLures.length,
        ...groupCounts(
          entries.filter((e) => e.group === 'lure' && !e.sameChannel),
          start,
          reached,
        ),
      },
      scope:
        'the flagged lures without those that share a channel with a lure of the report experiment (inside the drawing run): YouTube often acts on a scam by closing the whole channel, so a report can remove videos nobody reported',
    },
    status,
    scope:
      'removal is a weak signal: YouTube removes videos for many reasons (spam, scams, copyright, the uploader deleting or hiding them) and leaves many lures up. A higher removal share among flagged videos than among the others is agreement with YouTube, from outside Baitline and outside any AI model; it is not a measure of precision or recall, and the groups differ in more than the verdict (age, views, channels)',
  };
}

export type Removals = ReturnType<typeof buildRemovals>;

/** The file to write: `fresh`, carrying over the summaries of earlier cohorts. A cohort drawn after a lost cache, or
 *  after the retention deleted the last one, replaces the file's numbers; the old cohort's are kept under `earlier`
 *  (newest first, at most 3) instead of disappearing. */
export function withEarlier(fresh: Removals, old: any): Removals & { earlier: any[] } {
  const kept: any[] = Array.isArray(old?.earlier) ? old.earlier : [];
  if (!old || typeof old.run !== 'string' || old.run === fresh.run) return { ...fresh, earlier: kept };
  const { earlier: _e, about: _a, ...summary } = old;
  return { ...fresh, earlier: [summary, ...kept].slice(0, 3) };
}

// One aggregate line per census run in data/public/history.json, then the 30-day retention of the run files. Each line
// names the signal set, the query set (the searches) and the family of its run (none: cheats, before 22 Dec 2026);
// history.json lists where the first two changed, one family at a time.
//
//   node analysis/history.ts [--dry-run]
//
// Run files live in data/runs-private/ (git-ignored, never published). One is deleted only when the run is more than
// 30 days old (YouTube API Services terms: API data is not kept more than 30 days unless refreshed), and only after its
// line is safely written to history.json and the publication dates (and first-flag views) the tracker still lacks are
// copied from it into the tracker (data/runs-private/tracker.json; survival.ts needs them). The tracker also loses the
// views of lures it could not refresh for 30 days and the first-flag views of lures flagged more than 30 days ago (their
// gain moves into a sum, gainArchive), and an older latest.json its plain list of live lure ids. The removal cohort
// (data/runs-private/removal-cohort.json) is deleted 30 days after its last refresh. A missing or empty private folder is
// fine. The logic is in analysis/history-lib.ts; docs/DATA.md describes the files.

import { join } from 'node:path';
import { familyOf } from '../census/families.ts';
import { RUNS_DIR } from '../census/runs.ts';
import { updateHistory } from './history-lib.ts';

const PUB = join('data', 'public');
const dryRun = process.argv.includes('--dry-run');

const { history, deleted, filledPublished, filledFirstViews, archivedGains, cohortDeleted, droppedViews, latestUpgraded, staleTrackerDays } = updateHistory({
  dir: PUB,
  runsDir: RUNS_DIR,
  dryRun,
});

const last = history.runs.at(-1);
const change = (c: { run: string; family?: string; from: string; to: string }) => `${c.family ? `${c.family} ` : ''}${c.from}→${c.to} at ${c.run}`;
console.log(
  `history: ${history.runs.length} runs` +
    (last ? ` · last ${last.run} (${familyOf(last)}, signals ${last.signalSet}, searches ${last.querySet}): ${last.lures} lures of ${last.videosSeen} videos, ${last.viewsOnLures} views` : '') +
    (history.signalSetChanges.length ? ` · signal set changed ${history.signalSetChanges.map(change).join(', ')}` : '') +
    (history.querySetChanges.length ? ` · query set changed ${history.querySetChanges.map(change).join(', ')}` : '') +
    ` · ${dryRun ? 'would delete' : 'deleted'} ${deleted.length} run file(s) older than ${history.retentionDays} days` +
    (deleted.length ? ` (${deleted.join(', ')})` : '') +
    (filledPublished ? ` · publication date copied into the tracker for ${filledPublished} lure(s)` : '') +
    (filledFirstViews ? ` · views at the first flag copied into the tracker for ${filledFirstViews} lure(s)` : '') +
    (archivedGains ? ` · first-flag views of ${archivedGains} lure(s) flagged ${history.retentionDays}+ days ago folded into the gain archive` : '') +
    (cohortDeleted ? ` · ${dryRun ? 'would delete' : 'deleted'} the removal cohort (not refreshed for ${history.retentionDays} days)` : '') +
    (droppedViews ? ` · views dropped for ${droppedViews} lure(s) not refreshed for ${history.retentionDays} days` : '') +
    (latestUpgraded ? ' · the summaries (latest.json, latest-downloads.json) brought to their current public form' : ''),
);
if (staleTrackerDays !== null) {
  console.warn(
    `warning: the tracker was last refreshed ${staleTrackerDays} days ago. The census has not run for more than ` +
      `${history.retentionDays} days; refresh it (run the census) or remove the API data it holds.`,
  );
}

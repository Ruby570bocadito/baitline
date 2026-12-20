// One aggregate line per census run in data/public/history.json, then the 30-day retention of the run files. Each line
// names the signal set and the query set (the searches) of its run; history.json lists where either changed.
//
//   node analysis/history.ts [--dry-run]
//
// Run files live in data/runs-private/ (git-ignored, never published). One is deleted only when the run is more than
// 30 days old (YouTube API Services terms: API data is not kept more than 30 days unless refreshed), and only after its
// line is safely written to history.json and the publication dates the tracker still lacks are copied from it into
// the tracker (data/runs-private/tracker.json; survival.ts needs them). The tracker also loses the views of lures it
// could not refresh for 30 days, and an older latest.json its plain list of live lure ids. A missing or empty private
// folder is fine. The logic is in analysis/history-lib.ts; docs/DATA.md describes the files.

import { join } from 'node:path';
import { RUNS_DIR } from '../census/runs.ts';
import { updateHistory } from './history-lib.ts';

const PUB = join('data', 'public');
const dryRun = process.argv.includes('--dry-run');

const { history, deleted, filledPublished, droppedViews, latestUpgraded, staleTrackerDays } = updateHistory({ dir: PUB, runsDir: RUNS_DIR, dryRun });

const last = history.runs.at(-1);
console.log(
  `history: ${history.runs.length} runs` +
    (last ? ` · last ${last.run} (signals ${last.signalSet}, searches ${last.querySet}): ${last.lures} lures of ${last.videosSeen} videos, ${last.viewsOnLures} views` : '') +
    (history.signalSetChanges.length ? ` · signal set changed ${history.signalSetChanges.map((c) => `${c.from}→${c.to} at ${c.run}`).join(', ')}` : '') +
    (history.querySetChanges.length ? ` · query set changed ${history.querySetChanges.map((c) => `${c.from}→${c.to} at ${c.run}`).join(', ')}` : '') +
    ` · ${dryRun ? 'would delete' : 'deleted'} ${deleted.length} run file(s) older than ${history.retentionDays} days` +
    (deleted.length ? ` (${deleted.join(', ')})` : '') +
    (filledPublished ? ` · publication date copied into the tracker for ${filledPublished} lure(s)` : '') +
    (droppedViews ? ` · views dropped for ${droppedViews} lure(s) not refreshed for ${history.retentionDays} days` : '') +
    (latestUpgraded ? ' · latest.json: plain live lure ids replaced by hashes' : ''),
);
if (staleTrackerDays !== null) {
  console.warn(
    `warning: the tracker was last refreshed ${staleTrackerDays} days ago. The census has not run for more than ` +
      `${history.retentionDays} days; refresh it (run the census) or remove the API data it holds.`,
  );
}

// One aggregate line per census run in data/public/history.json, then the 30-day retention of run files.
//
//   node analysis/history.ts [--dry-run]
//
// A run file is deleted only when the run is more than 30 days old (YouTube API Services terms: API data is not kept
// more than 30 days unless refreshed), and only after its line is safely written to history.json and the publication
// dates the tracker still lacks are copied from it into tracker.json (survival.ts needs them). The logic is in
// analysis/history-lib.ts; docs/DATA.md describes the files.

import { join } from 'node:path';
import { updateHistory } from './history-lib.ts';

const dryRun = process.argv.includes('--dry-run');
const { history, deleted, filledPublished, staleTrackerDays } = updateHistory({ dir: join('data', 'public'), dryRun });

const last = history.runs.at(-1);
console.log(
  `history: ${history.runs.length} runs` +
    (last ? ` · last ${last.run}: ${last.lures} lures of ${last.videosSeen} videos, ${last.viewsOnLures} views` : '') +
    ` · ${dryRun ? 'would delete' : 'deleted'} ${deleted.length} run file(s) older than ${history.retentionDays} days` +
    (deleted.length ? ` (${deleted.join(', ')})` : '') +
    (filledPublished ? ` · publication date copied into the tracker for ${filledPublished} lure(s)` : ''),
);
if (staleTrackerDays !== null) {
  console.warn(
    `warning: tracker.json was last refreshed ${staleTrackerDays} days ago. The census has not run for more than ` +
      `${history.retentionDays} days; refresh it (run the census) or remove the API data it holds.`,
  );
}

// Lure of the week: writes data/public/week.json from the cheats lures of the tracker and the cheats run files in
// data/runs-private (logic and the full rule in analysis/week-lib.ts).
//
//   node analysis/week.ts
//
// The lure is the most viewed census lure first seen in the 7 days before the last census among those published in
// the 14 days before it, with fallbacks that week.json names. It is described by a category line built from fixed word
// lists ("Roblox executor · free · 2026"), its signals, its views as an order of magnitude, the week (or month, or year)
// it was published, whichever at least 10 census videos share with the rest of the card, and whether other channels
// hand out the same download link (generic hosts by name, any other site as "other site"). Never a word of the title in
// its order, the id or a hash of it, a day of publication, views, a description or a link. The log prints the same.

import { join } from 'node:path';
import { RUNS_DIR, newestRun } from '../census/runs.ts';
import { writeWeek } from './week-lib.ts';

if (!newestRun(RUNS_DIR, 'cheats')) console.warn(`note: no cheats run file in ${RUNS_DIR}; week.json is kept if it is less than 30 days old`);
const week = writeWeek({ dir: join('data', 'public'), runsDir: RUNS_DIR });
const l = week.lure;
const when = l?.publishedIn ? `${l.publishedIn.unit} of ${l.publishedIn.from}` : 'unknown';
console.log(
  l
    ? `lure of the week (${week.basis}${week.fallback ? `, fallback: ${week.fallbackReason}` : ''}): "${l.redactedTitle ?? '?'}" · ` +
        `${l.viewsBand ?? 'views not given'} views · published in the ${when} · ${l.game ?? 'game unknown'} / ${l.promise ?? 'promise unknown'}` +
        ` · signals ${l.signals.join(', ')} · link shared with ${l.downloadLink.otherChannels} other channel(s)` +
        ` · ${week.candidates} candidate(s), ${week.firstSeenThisWeek} first seen this week` +
        ` · the card matches ${week.traceability?.matchingCensusVideos ?? 0} census videos (at least ${week.traceability?.minimum ?? '?'} required${week.traceability?.met ? '' : ': NOT MET'})`
    : 'lure of the week: none (no lure in the tracker or the runs)',
);

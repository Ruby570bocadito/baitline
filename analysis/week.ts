// Lure of the week: writes data/public/week.json from the tracker and the run files in data/runs-private (logic and
// the full rule in analysis/week-lib.ts).
//
//   node analysis/week.ts
//
// The lure is the most viewed census lure first seen in the 7 days before the last census among those published in
// the 14 days before it, with fallbacks that week.json names. It is described by a redacted title (its shape, not its
// searchable words), its signals, the game it targets, what it promises, its views rounded to two significant figures,
// its publication day, and whether other channels hand out the same download link (generic hosts by name, any other
// site as "other site"). Never the exact title, the id or a hash of it, a description or a link.

import { join } from 'node:path';
import { RUNS_DIR, runNames } from '../census/runs.ts';
import { writeWeek } from './week-lib.ts';

if (runNames(RUNS_DIR).length === 0) console.warn(`note: no run file in ${RUNS_DIR}; week.json is kept if it is less than 30 days old`);
const week = writeWeek({ dir: join('data', 'public'), runsDir: RUNS_DIR });
const l = week.lure;
console.log(
  l
    ? `lure of the week (${week.basis}${week.fallback ? `, fallback: ${week.fallbackReason}` : ''}): "${l.redactedTitle ?? '?'}" · ` +
        `~${l.views} views · published ${l.published ?? '?'} · ${l.game ?? 'game unknown'} / ${l.promise ?? 'promise unknown'}` +
        ` · signals ${l.signals.join(', ')} · link shared with ${l.downloadLink.otherChannels} other channel(s)` +
        ` · ${week.candidates} candidate(s), ${week.firstSeenThisWeek} first seen this week`
    : 'lure of the week: none (no lure in the tracker or the runs)',
);

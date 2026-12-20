// Lure of the week: writes data/public/week.json from the tracker and the run files (logic in analysis/week-lib.ts).
//
//   node analysis/week.ts
//
// The lure is the census lure first seen in the 7 days before the last census with the most views (if there is none,
// the most viewed lure of the last census), with its defanged title, signals, the game it targets, what it promises
// and whether other channels hand out the same download link. No description and no link is ever written.

import { join } from 'node:path';
import { writeWeek } from './week-lib.ts';

const week = writeWeek({ dir: join('data', 'public') });
const l = week.lure;
console.log(
  l
    ? `lure of the week${week.fallback ? ' (fallback: most viewed lure of the last census)' : ''}: ${l.id} · ${l.views} views · ` +
        `${l.game ?? 'game unknown'} / ${l.promise ?? 'promise unknown'} · signals ${l.signals.join(', ')}` +
        ` · link shared with ${l.downloadLink.otherChannels} other channel(s) · from ${week.candidates} candidate(s)`
    : 'lure of the week: none (no lure in the tracker or the runs)',
);

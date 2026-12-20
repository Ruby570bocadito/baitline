// How long does a lure video stay up? Kaplan–Meier on the tracker, on the scale "days since the video was published",
// with delayed entry: a lure first seen when it was already 30 days old only counts from day 30 on.
// Writes data/public/survival.json.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { writeFileAtomic } from '../census/files.ts';
import { kaplanMeier } from './stats.ts';

const PUB = join('data', 'public');
const DAY = 864e5;

const tracker = JSON.parse(readFileSync(join(PUB, 'tracker.json'), 'utf8'));
// Publication dates: from the tracker, or from any run that saw the video.
const published = new Map<string, string>();
for (const f of readdirSync(join(PUB, 'runs')).filter((f) => /^[^.].*\.json$/.test(f)).sort()) {
  for (const v of JSON.parse(readFileSync(join(PUB, 'runs', f), 'utf8')).videos) published.set(v.id, v.published);
}

const subjects: { entry: number; exit: number; event: boolean }[] = [];
let missing = 0;
for (const [id, t] of Object.entries<any>(tracker.videos)) {
  const pub = t.published ?? published.get(id);
  if (!pub) {
    missing++;
    continue;
  }
  const p = Date.parse(pub);
  const entry = (Date.parse(t.firstSeen) - p) / DAY;
  const exit = (Date.parse(t.removedAt ?? t.lastAlive) - p) / DAY;
  subjects.push({ entry: Math.max(0, entry), exit: Math.max(entry, exit), event: Boolean(t.removedAt) });
}

const km = kaplanMeier(subjects);
const out = {
  generatedAt: tracker.updatedAt,
  scale: 'days since publication',
  tracked: subjects.length,
  missingPublishDate: missing,
  removed: km.events,
  stillUp: subjects.length - km.events,
  medianDaysUp: km.median,
  steps: km.steps.map((s) => ({ day: Math.round(s.t * 10) / 10, survival: Math.round(s.survival * 1000) / 1000, atRisk: s.atRisk, removed: s.events })),
  observedDays: subjects.length ? Math.round(Math.max(...subjects.map((s) => s.exit - s.entry)) * 10) / 10 : 0,
};
writeFileAtomic(join(PUB, 'survival.json'), JSON.stringify(out, null, 1));
console.log(
  `tracked ${out.tracked} · removed ${out.removed} · median days up: ${out.medianDaysUp ?? 'not reached'} · longest observation ${out.observedDays} days`,
);

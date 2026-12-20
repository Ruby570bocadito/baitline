// Builds the test fixture from the census run of 20 Dec 2026 (data/runs-private/2026-12-20T1147.json, git-ignored; in
// checkouts from before that day it was data/public/runs/2026-12-20T1147.json, read only if present).
//
//   node test/fixtures/build.ts
//
// The fixture keeps what the tests count (groups, verdicts, signals, scores, which videos share a channel or a link,
// old and quiet channels) and nothing that points back to a video, a channel or a site:
//   - videos, channels and links are numbered in order of first appearance (fx000000001, ch0001, k0001): nothing to
//     hash, guess or match against a search;
//   - views are rounded to two significant figures and publication dates cut to the day; channel age and video count,
//     titles, descriptions and per-video searches are left out;
//   - a download host is kept only when it is a generic file host or shortener (src/signals.ts); any other is "other
//     site" (census/lib.ts publicHost).
// The exact total of views on the run's lures is kept at the top (viewsOnLures): it is already public (history.json,
// claims.json) and is what the rounded rows add up to, within rounding. So the repository keeps no YouTube API data
// about any single video.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { publicHost, roundViews } from '../../census/lib.ts';

const ROOT = join(import.meta.dirname, '..', '..');
const CANDIDATES = [join(ROOT, 'data', 'runs-private', '2026-12-20T1147.json'), join(ROOT, 'data', 'public', 'runs', '2026-12-20T1147.json')];
const SOURCE = CANDIDATES.find((p) => existsSync(p));
if (!SOURCE) throw new Error(`the run of 20 Dec 2026 is not on this machine (looked in ${CANDIDATES.join(' and ')})`);

/** Numbers things in order of first appearance: the same input always gets the same name. */
function numbering(prefix: string, width: number) {
  const names = new Map<string, string>();
  return (value: string) => {
    if (!names.has(value)) names.set(value, `${prefix}${String(names.size + 1).padStart(width, '0')}`);
    return names.get(value)!;
  };
}
const videoName = numbering('fx', 9);
const channelName = numbering('ch', 4);
const linkName = numbering('k', 4);

const run = JSON.parse(readFileSync(SOURCE, 'utf8'));
const isLure = (v: any) => v.group !== 'control' && v.verdict === 'lure';
const videos = run.videos.map((v: any) => {
  const row: Record<string, unknown> = {
    id: videoName(v.id),
    group: v.group,
    views: roundViews(v.views),
    channelKey: channelName(v.channelKey ?? v.channelId),
    oldQuietChannel: v.oldQuietChannel,
    signals: v.signals,
    score: v.score,
    verdict: v.verdict,
    destinations: [],
  };
  if (v.verdict !== 'lure') return row;
  return {
    ...row,
    published: typeof v.published === 'string' ? v.published.slice(0, 10) : null,
    destinations: (v.destinations ?? []).map((d: { host: string; key: string }) => ({ host: publicHost(d.host), key: linkName(d.key) })),
  };
});

const out = {
  generatedAt: run.generatedAt,
  queries: run.queries,
  controlQueries: run.controlQueries,
  viewsOnLures: run.videos.filter(isLure).reduce((a: number, v: any) => a + v.views, 0),
  videos,
};
writeFileSync(join(import.meta.dirname, 'run-2026-12-20T1147.pseudo.json'), JSON.stringify(out));
console.log(`fixture: ${videos.length} rows from ${SOURCE.split(/[\\/]/).pop()} · views on lures ${out.viewsOnLures} (exact, kept as the documented total)`);

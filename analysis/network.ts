// The lure network of the last census: channels tied by the same hidden download link, and lures that share one
// description template (logic in census/lib.ts buildNetwork, fingerprints in census/templates.ts).
//
//   node analysis/network.ts
//
// Reads only the newest run file in data/runs-private: channel keys are salted per run, so runs cannot and must not be
// joined. Keeps the census lures and writes data/public/network.json: link clusters (the graph of channels and shared
// destinations), template clusters (templates used by 2 or more channels, which see campaigns whose link sits in a
// pinned comment), and the coordination groups that join both. Every public id is an ordinal (c:1, d:1, t1); hosts that
// are not generic file hosts or shorteners appear as "other site"; views are rounded to two significant figures; channel
// nodes carry no views. Rows of runs from before 20 Dec 2026 that still carry a channelId are keyed under a random salt
// that is never stored, only to group them. With no run file on disk (fresh checkout, evicted cache), a network.json in
// the current form and less than 30 days old is kept.

import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { writeFileAtomic } from '../census/files.ts';
import { DAY, RETENTION_DAYS, buildNetwork } from '../census/lib.ts';
import { RUNS_DIR, readRun, runNames } from '../census/runs.ts';

const OUT = join('data', 'public', 'network.json');
const newest = runNames(RUNS_DIR).at(-1);

let out: ReturnType<typeof buildNetwork> | null = null;
if (newest) {
  const file = readRun(RUNS_DIR, newest);
  out = buildNetwork(file.videos ?? [], { run: newest, generatedAt: file.generatedAt ?? null, legacySalt: randomBytes(32) });
} else {
  const existing = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : null;
  // Kept only in the current form (rounded views, generalised hosts), and while it is less than 30 days old.
  const current = existing && typeof existing.run === 'string' && existing.rounding && existing.templates;
  const fresh = current && Date.now() - Date.parse(existing.generatedAt ?? '') <= RETENTION_DAYS * DAY;
  if (fresh) console.warn(`note: no run file in ${RUNS_DIR}; network.json of ${existing.run} is kept`);
  else out = buildNetwork([], { run: null, generatedAt: null, legacySalt: randomBytes(32) });
}

if (out) {
  writeFileAtomic(OUT, JSON.stringify(out, null, 1));
  const t = out.templates;
  console.log(
    `network of ${out.run ?? 'no run'}: lure channels ${out.lureChannels} · links: ${out.sharedDestinations} shared, ` +
      `${out.channelsInSharedClusters} channels, largest ${out.largestCluster ? `${out.largestCluster.channels} channels / ${out.largestCluster.destinations} links` : '-'}` +
      ` · templates: ${t.sharedTemplates} shared by ${t.channelsInSharedTemplates} channels (${t.luresWithTemplate} lures fingerprinted), largest ` +
      `${t.largest ? `${t.largest.channels} channels / ${t.largest.videos} videos / ~${t.largest.views} views` : '-'}` +
      ` · coordinated groups: ${out.coordination.groups}, largest ${out.coordination.largest ? `${out.coordination.largest.channels} channels` : '-'}`,
  );
}

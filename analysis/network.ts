// The lure network of the last census: channels linked by the same hidden download link (same destination key).
//
//   node analysis/network.ts
//
// Reads only the newest run file in data/runs-private: channel keys are salted per run (census/lib.ts), so runs cannot
// and must not be joined. Keeps the census lures and writes data/public/network.json: the graph (channels and
// destinations as nodes) and its connected clusters. A channel is a node `c:<key>` with no channel id or plain hash of
// one; rows of runs from before 20 Dec 2026 that still carry a channelId are keyed under a random salt that is never
// stored. With no run file on disk (fresh checkout, evicted cache), a network.json less than 30 days old is kept.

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
  const fresh = existing && typeof existing.run === 'string' && Date.now() - Date.parse(existing.generatedAt ?? '') <= RETENTION_DAYS * DAY;
  if (fresh) console.warn(`note: no run file in ${RUNS_DIR}; network.json of ${existing.run} is kept`);
  else out = buildNetwork([], { run: null, generatedAt: null, legacySalt: randomBytes(32) });
}

if (out) {
  writeFileAtomic(OUT, JSON.stringify(out, null, 1));
  console.log(
    `network of ${out.run ?? 'no run'}: lure channels ${out.lureChannels} · in shared clusters ${out.channelsInSharedClusters}` +
      ` · shared destinations ${out.sharedDestinations}` +
      ` · largest cluster ${out.largestCluster ? `${out.largestCluster.channels} channels / ${out.largestCluster.destinations} links` : '-'}`,
  );
}

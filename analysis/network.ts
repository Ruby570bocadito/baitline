// The lure network of each family's last census: channels tied by the same hidden download link, and lures that share one
// description template (logic in census/lib.ts buildNetwork, fingerprints in census/templates.ts).
//
//   node analysis/network.ts
//
// Reads only the newest run file of each family in data/runs-private: channel keys are salted per run, so runs cannot and
// must not be joined. Keeps the census lures and writes data/public/network.json for the cheats family, and
// network-downloads.json, the same file for the downloads family, once it has a run: link clusters (the graph of channels and shared
// destinations), template clusters (templates used by 2 or more channels, which see campaigns whose link sits in a
// pinned comment), and the coordination groups that join both. Every public id is an ordinal (c:1, d:1, t1); hosts that
// are not generic file hosts or shorteners appear as "other site"; views are rounded to two significant figures; channel
// nodes carry no views. Rows of runs from before 20 Dec 2026 that still carry a channelId are keyed under a random salt
// that is never stored, only to group them. With no run file of a family on disk (fresh checkout, evicted cache), its
// network in the current form and less than 30 days old is kept, and a downloads network is not made.

import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FAMILIES, NETWORK_FILE, type Family } from '../census/families.ts';
import { writeFileAtomic } from '../census/files.ts';
import { DAY, RETENTION_DAYS, buildNetwork } from '../census/lib.ts';
import { RUNS_DIR, newestRun } from '../census/runs.ts';

function write(family: Family) {
  const OUT = join('data', 'public', NETWORK_FILE[family]);
  const newest = newestRun(RUNS_DIR, family);

  let out: ReturnType<typeof buildNetwork> | null = null;
  if (newest) {
    out = buildNetwork(newest.file.videos ?? [], { run: newest.name, generatedAt: newest.file.generatedAt ?? null, legacySalt: randomBytes(32) });
  } else {
    const existing = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : null;
    // Kept only in the current form (rounded views, generalised hosts), and while it is less than 30 days old.
    const current = existing && typeof existing.run === 'string' && existing.rounding && existing.templates;
    const fresh = current && Date.now() - Date.parse(existing.generatedAt ?? '') <= RETENTION_DAYS * DAY;
    if (fresh) console.warn(`note: no ${family} run file in ${RUNS_DIR}; ${NETWORK_FILE[family]} of ${existing.run} is kept`);
    // The site draws the cheats network, so there is always one, if only an empty one; a downloads network appears with its
    // first run, and an expired one is emptied like the cheats one.
    else if (family === 'cheats' || existing) out = buildNetwork([], { run: null, generatedAt: null, legacySalt: randomBytes(32) });
  }
  if (!out) return;
  writeFileAtomic(OUT, JSON.stringify(out, null, 1));
  const t = out.templates;
  console.log(
    `${family} network of ${out.run ?? 'no run'}: lure channels ${out.lureChannels} · links: ${out.sharedDestinations} shared, ` +
      `${out.channelsInSharedClusters} channels, largest ${out.largestCluster ? `${out.largestCluster.channels} channels / ${out.largestCluster.destinations} links` : '-'}` +
      ` · templates: ${t.sharedTemplates} shared by ${t.channelsInSharedTemplates} channels (${t.luresWithTemplate} lures fingerprinted), largest ` +
      `${t.largest ? `${t.largest.channels} channels / ${t.largest.videos} videos / ~${t.largest.views} views` : '-'}` +
      ` · coordinated groups: ${out.coordination.groups}, largest ${out.coordination.largest ? `${out.coordination.largest.channels} channels` : '-'}`,
  );
}

for (const family of FAMILIES) write(family);

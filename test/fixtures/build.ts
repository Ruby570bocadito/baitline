// Builds the test fixtures from the census run of 20 Dec 2026 (data/runs-private/2026-12-20T1147.json, git-ignored; in
// checkouts from before that day it was data/public/runs/2026-12-20T1147.json, read only if present).
//
//   node test/fixtures/build.ts
//
// The fixture keeps the shape and the numbers of the real run (groups, verdicts, signals, scores, views, defanged
// destination hosts and hashed keys of lures) but replaces every video and channel by a stable pseudonym, and keeps no
// title, no description and no per-video query list. So the tests do not store YouTube API data beyond the 30 days
// the YouTube API Services terms allow, and nothing in them points to a real video or channel.

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..', '..');
const CANDIDATES = [join(ROOT, 'data', 'runs-private', '2026-12-20T1147.json'), join(ROOT, 'data', 'public', 'runs', '2026-12-20T1147.json')];
const SOURCE = CANDIDATES.find((p) => existsSync(p));
if (!SOURCE) throw new Error(`the run of 20 Dec 2026 is not on this machine (looked in ${CANDIDATES.join(' and ')})`);

const hash = (s: string) => createHash('sha256').update(`baitline-fixture:${s}`).digest('base64url');
const videoId = (id: string) => `fx${hash(id).slice(0, 9)}`;
const channelId = (id: string) => `UCfx${hash(id).slice(0, 20)}`;

const run = JSON.parse(readFileSync(SOURCE, 'utf8'));
// Lures keep every field; the other rows keep what the counts need, which keeps the fixture small.
const videos = run.videos.map((v: any) => {
  const row = {
    id: videoId(v.id),
    group: v.group,
    views: v.views,
    // A pseudonym of the run's channel key (or of the channelId of run files from before 20 Dec 2026).
    channelId: channelId(v.channelKey ?? v.channelId),
    oldQuietChannel: v.oldQuietChannel,
    signals: v.signals,
    score: v.score,
    verdict: v.verdict,
    destinations: [],
  };
  if (v.verdict !== 'lure') return row;
  return { ...row, published: v.published, channelAgeDays: v.channelAgeDays, channelVideos: v.channelVideos, queries: [], destinations: v.destinations };
});

const out = { generatedAt: run.generatedAt, queries: run.queries, controlQueries: run.controlQueries, videos };
writeFileSync(join(import.meta.dirname, 'run-2026-12-20T1147.pseudo.json'), JSON.stringify(out));
console.log(`fixture: ${videos.length} rows from ${SOURCE.split(/[\\/]/).pop()}`);

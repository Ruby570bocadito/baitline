// Builds the test fixtures from the census run of 20 Dec 2026 (data/public/runs/2026-12-20T1147.json).
//
//   node test/fixtures/build.ts
//
// The fixture keeps the shape and the numbers of the real run (groups, verdicts, signals, scores, views, defanged
// destination hosts and hashed keys of lures) but replaces every video and channel id by a stable pseudonym, and keeps no
// title, no description and no per-video query list. So the tests do not store YouTube API data beyond the 30 days
// the YouTube API Services terms allow, and nothing in them points to a real video.

import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..', '..');
const SOURCE = join(ROOT, 'data', 'public', 'runs', '2026-12-20T1147.json');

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
    channelId: channelId(v.channelId),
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

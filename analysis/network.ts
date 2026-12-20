// The lure network: channels linked by the same hidden download link (same destination hash).
// Reads every run, keeps lure videos from the census group, and writes data/public/network.json with the graph
// (channels and destinations as nodes) and its connected clusters.

import { readdirSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { writeFileAtomic } from '../census/files.ts';

const PUB = join('data', 'public');
// Channel ids are public, but the published graph does not need them: a short hash is enough to draw it.
const short = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 10);

const videos = new Map<string, any>();
for (const f of readdirSync(join(PUB, 'runs')).filter((f) => /^[^.].*\.json$/.test(f)).sort()) {
  for (const v of JSON.parse(readFileSync(join(PUB, 'runs', f), 'utf8')).videos) {
    if (v.group !== 'control' && v.verdict === 'lure') videos.set(v.id, v); // latest run wins
  }
}

// destination key -> channels, videos, views
const dest = new Map<string, { host: string; channels: Set<string>; videos: Set<string>; views: number }>();
const channelInfo = new Map<string, { videos: number; views: number; oldQuiet: boolean }>();
for (const v of videos.values()) {
  const c = channelInfo.get(v.channelId) ?? { videos: 0, views: 0, oldQuiet: false };
  c.videos++;
  c.views += v.views;
  c.oldQuiet ||= Boolean(v.oldQuietChannel);
  channelInfo.set(v.channelId, c);
  for (const d of v.destinations) {
    const e = dest.get(d.key) ?? { host: d.host, channels: new Set(), videos: new Set(), views: 0 };
    e.channels.add(v.channelId);
    e.videos.add(v.id);
    e.views += v.views;
    dest.set(d.key, e);
  }
}

// Keep destinations shared by 2+ channels; those are the links that tie channels together.
const shared = [...dest.entries()].filter(([, e]) => e.channels.size >= 2);
const nodes: any[] = [];
const links: any[] = [];
const usedChannels = new Set<string>();
for (const [key, e] of shared) {
  nodes.push({ id: `d:${key}`, kind: 'destination', host: e.host, channels: e.channels.size, videos: e.videos.size, views: e.views });
  for (const c of e.channels) {
    usedChannels.add(c);
    links.push({ source: `c:${short(c)}`, target: `d:${key}` });
  }
}
for (const c of usedChannels) {
  const i = channelInfo.get(c)!;
  nodes.push({ id: `c:${short(c)}`, kind: 'channel', videos: i.videos, views: i.views, oldQuiet: i.oldQuiet });
}

// Connected clusters (union-find).
const parent = new Map<string, string>();
const find = (x: string): string => (parent.get(x) === x ? x : (parent.set(x, find(parent.get(x)!)), parent.get(x)!));
for (const n of nodes) parent.set(n.id, n.id);
for (const l of links) parent.set(find(l.source), find(l.target));
const clusters = new Map<string, { channels: number; destinations: number; views: number }>();
for (const n of nodes) {
  const r = find(n.id);
  const c = clusters.get(r) ?? { channels: 0, destinations: 0, views: 0 };
  if (n.kind === 'channel') {
    c.channels++;
    c.views += n.views;
  } else c.destinations++;
  clusters.set(r, c);
}
const sorted = [...clusters.values()].sort((a, b) => b.channels - a.channels);

const out = {
  lureVideos: videos.size,
  lureChannels: channelInfo.size,
  channelsInSharedClusters: usedChannels.size,
  sharedDestinations: shared.length,
  largestCluster: sorted[0] ?? null,
  clusters: sorted,
  nodes,
  links,
};
writeFileAtomic(join(PUB, 'network.json'), JSON.stringify(out, null, 1));
console.log(
  `lure channels ${out.lureChannels} · in shared clusters ${out.channelsInSharedClusters} · shared destinations ${out.sharedDestinations}` +
    ` · largest cluster ${out.largestCluster ? `${out.largestCluster.channels} channels / ${out.largestCluster.destinations} links` : '-'}`,
);

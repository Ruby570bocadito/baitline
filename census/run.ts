// Baitline census: one pass over YouTube search results for free-cheat videos.
//
// Safety: reads public metadata through the YouTube Data API only. It never visits, resolves or downloads any link
// found in a description. Links are reduced to a defanged host and a short hash before anything is written.
//
// Writes, under data/public/:
//   runs/<stamp>.json   every video seen in this pass, with its signals and score
//   tracker.json        every lure ever seen, when it was first seen and when YouTube stopped serving it
//   latest.json         a small summary for the web page and the browser extension

import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scoreVideo, type SignalId, type Verdict } from '../src/signals.ts';
import { defang, defangText, extractUrls, hostOf } from '../src/defang.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'data', 'public');
const KEY = process.env.YOUTUBE_API_KEY;
if (!KEY) {
  console.error('YOUTUBE_API_KEY is not set');
  process.exit(1);
}

const QUERIES: string[] = JSON.parse(readFileSync(join(ROOT, 'census', 'queries.json'), 'utf8'));
// Control group: legitimate modding and creation tutorials that share words and file hosts with lures. They are
// scored like everything else but never counted as part of the census; they exist to measure false alarms.
const CONTROL: string[] = JSON.parse(readFileSync(join(ROOT, 'census', 'control-queries.json'), 'utf8'));
// BAITLINE_RAW=1 also writes descriptions (defanged) and raw links to data/raw/, which is git-ignored: needed for
// hand labelling and reputation lookups, never published.
const RAW = process.env.BAITLINE_RAW === '1';
const WINDOW_DAYS = 60;
const DAY = 864e5;
const SOCIAL = /(^|\.)(youtube\.com|youtu\.be|discord\.gg|discord\.com|twitter\.com|x\.com|instagram\.com|tiktok\.com|fortnite\.com|roblox\.com|t\.me|whatsapp\.com|facebook\.com|twitch\.tv|patreon\.com|paypal\.me|linktr\.ee)$/;

async function api(path: string, params: Record<string, string>): Promise<any> {
  const url = new URL(`https://www.googleapis.com/youtube/v3/${path}`);
  for (const [k, v] of Object.entries({ ...params, key: KEY! })) url.searchParams.set(k, v);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${path} ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return res.json();
}

const chunks = <T>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

/** Destinations become a defanged host plus a hash of the full link: enough to see that 14 channels share one
 *  folder, without ever publishing the folder. */
function destination(url: string) {
  const host = hostOf(url);
  if (!host || SOCIAL.test(host)) return null;
  const normalized = url.replace(/[?#].*$/, '').replace(/\/+$/, '').toLowerCase();
  return { host: defang(host), key: createHash('sha256').update(normalized).digest('hex').slice(0, 16) };
}

interface VideoRow {
  id: string;
  group: 'census' | 'control';
  published: string;
  views: number;
  channelId: string;
  channelAgeDays: number | null;
  channelVideos: number | null;
  /** Channel older than 5 years with 20 videos or fewer: a pattern of bought or hijacked channels. Context only. */
  oldQuietChannel: boolean;
  signals: SignalId[];
  score: number;
  verdict: Verdict;
  queries: string[];
  destinations: { host: string; key: string }[];
}

interface Tracked {
  published?: string;
  firstSeen: string;
  lastAlive: string;
  removedAt: string | null;
  views: number;
  channelId: string;
  signals: SignalId[];
}

const now = new Date();
const stamp = now.toISOString();
const since = new Date(now.getTime() - WINDOW_DAYS * DAY).toISOString();

// 1. Search.
const found = new Map<string, string[]>();
const controlOnly = new Set<string>();
for (const [list, isControl] of [[QUERIES, false], [CONTROL, true]] as const) {
  for (const q of list) {
    const r = await api('search', { part: 'id', type: 'video', maxResults: '50', q, publishedAfter: since });
    for (const it of r.items) {
      const id = it.id.videoId as string;
      if (isControl && !found.has(id)) controlOnly.add(id);
      if (!isControl) controlOnly.delete(id);
      found.set(id, [...(found.get(id) ?? []), q]);
    }
  }
}

// 2. Video and channel details.
const videos: any[] = [];
for (const ids of chunks([...found.keys()], 50)) {
  videos.push(...(await api('videos', { part: 'snippet,statistics', id: ids.join(',') })).items);
}
const channels = new Map<string, any>();
for (const ids of chunks([...new Set(videos.map((v) => v.snippet.channelId as string))], 50)) {
  for (const c of (await api('channels', { part: 'snippet,statistics', id: ids.join(',') })).items) channels.set(c.id, c);
}

const rows: VideoRow[] = videos.map((v) => {
  const ch = channels.get(v.snippet.channelId);
  const s = scoreVideo(v.snippet.title, v.snippet.description);
  const dests = new Map<string, { host: string; key: string }>();
  for (const u of extractUrls(v.snippet.description)) {
    const d = destination(u);
    if (d) dests.set(d.key, d);
  }
  const channelAgeDays = ch ? Math.floor((now.getTime() - Date.parse(ch.snippet.publishedAt)) / DAY) : null;
  const channelVideos = ch ? Number(ch.statistics.videoCount ?? 0) : null;
  return {
    id: v.id,
    group: controlOnly.has(v.id) ? 'control' : 'census',
    published: v.snippet.publishedAt,
    views: Number(v.statistics.viewCount ?? 0),
    channelId: v.snippet.channelId,
    channelAgeDays,
    channelVideos,
    oldQuietChannel: channelAgeDays !== null && channelVideos !== null && channelAgeDays > 5 * 365 && channelVideos <= 20,
    signals: s.signals,
    score: s.score,
    verdict: s.verdict,
    queries: found.get(v.id) ?? [],
    destinations: [...dests.values()],
  };
});

// 3. Tracker: add new lures, then ask YouTube which tracked lures it still serves.
mkdirSync(join(OUT, 'runs'), { recursive: true });
const trackerPath = join(OUT, 'tracker.json');
const tracker: Record<string, Tracked> = existsSync(trackerPath) ? JSON.parse(readFileSync(trackerPath, 'utf8')).videos : {};
const census = rows.filter((r) => r.group === 'census');
for (const r of census.filter((r) => r.verdict === 'lure')) {
  tracker[r.id] ??= { firstSeen: stamp, lastAlive: stamp, removedAt: null, views: r.views, channelId: r.channelId, signals: r.signals };
  tracker[r.id].views = r.views;
  tracker[r.id].published ??= r.published;
}
const open = Object.keys(tracker).filter((id) => !tracker[id].removedAt);
const alive = new Set<string>();
for (const ids of chunks(open, 50)) {
  for (const v of (await api('videos', { part: 'status,statistics', id: ids.join(',') })).items) {
    if (v.status.privacyStatus === 'public') {
      alive.add(v.id);
      tracker[v.id].views = Number(v.statistics.viewCount ?? tracker[v.id].views);
    }
  }
}
for (const id of open) {
  if (alive.has(id)) tracker[id].lastAlive = stamp;
  else tracker[id].removedAt = stamp; // deleted, made private, or the channel was taken down
}

// 4. Shared destinations: the same hidden link used by several channels.
const shared = new Map<string, { host: string; channels: Set<string>; videos: Set<string>; views: number }>();
for (const r of census.filter((r) => r.verdict === 'lure')) {
  for (const d of r.destinations) {
    const e = shared.get(d.key) ?? { host: d.host, channels: new Set(), videos: new Set(), views: 0 };
    e.channels.add(r.channelId);
    e.videos.add(r.id);
    e.views += r.views;
    shared.set(d.key, e);
  }
}

const lures = census.filter((r) => r.verdict === 'lure');
const control = rows.filter((r) => r.group === 'control');
const summary = {
  generatedAt: stamp,
  windowDays: WINDOW_DAYS,
  queries: QUERIES.length,
  videosSeen: census.length,
  lures: lures.length,
  suspicious: census.filter((r) => r.verdict === 'suspicious').length,
  lureChannelsOldQuiet: new Set(lures.filter((r) => r.oldQuietChannel).map((r) => r.channelId)).size,
  lureChannels: new Set(lures.map((r) => r.channelId)).size,
  control: { videos: control.length, flaggedAsLure: control.filter((r) => r.verdict === 'lure').length },
  talksToAi: {
    videos: census.filter((r) => r.signals.includes('talks_to_ai')).length,
    channels: new Set(census.filter((r) => r.signals.includes('talks_to_ai')).map((r) => r.channelId)).size,
  },
  viewsOnLures: lures.reduce((a, r) => a + r.views, 0),
  tracked: Object.keys(tracker).length,
  trackedRemoved: Object.values(tracker).filter((t) => t.removedAt).length,
  liveLureIds: Object.keys(tracker).filter((id) => !tracker[id].removedAt),
  sharedDestinations: [...shared.entries()]
    .filter(([, e]) => e.channels.size >= 2)
    .sort((a, b) => b[1].channels.size - a[1].channels.size)
    .map(([key, e]) => ({ key, host: e.host, channels: e.channels.size, videos: e.videos.size, views: e.views })),
};

const runName = stamp.replace(/[:]/g, '').slice(0, 15); // 2026-12-20T1530
writeFileSync(join(OUT, 'runs', `${runName}.json`), JSON.stringify({ generatedAt: stamp, queries: QUERIES, controlQueries: CONTROL, videos: rows }));
if (RAW) {
  const rawDir = join(ROOT, 'data', 'raw');
  mkdirSync(rawDir, { recursive: true });
  const lines = videos.map((v) =>
    JSON.stringify({
      id: v.id,
      group: controlOnly.has(v.id) ? 'control' : 'census',
      title: defangText(v.snippet.title),
      description: defangText(v.snippet.description),
      links: extractUrls(v.snippet.description).filter((u) => !SOCIAL.test(hostOf(u) ?? '')),
    }),
  );
  writeFileSync(join(rawDir, `${runName}.jsonl`), lines.join('\n'));
}
writeFileSync(trackerPath, JSON.stringify({ updatedAt: stamp, videos: tracker }, null, 1));
writeFileSync(join(OUT, 'latest.json'), JSON.stringify(summary, null, 1));

console.log(
  `seen ${summary.videosSeen} (+${control.length} control, ${summary.control.flaggedAsLure} flagged) · lures ${summary.lures} (${summary.viewsOnLures} views) · suspicious ${summary.suspicious}` +
    ` · tracked ${summary.tracked}, removed ${summary.trackedRemoved} · shared destinations ${summary.sharedDestinations.length}`,
);

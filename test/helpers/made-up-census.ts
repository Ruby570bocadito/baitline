// A made-up census of both families of searches, in a temp folder laid out like the repository's data/: the real pipeline
// (census/pipeline.ts) against a fake YouTube, then the real analysis scripts, as the census Action runs them. Every
// video, channel, title and link is made up. The tests read what it publishes and check it by the rules of the real
// data/public (test/published-data.test.ts), before any real run of the downloads family exists.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Family } from '../../census/families.ts';
import { runCensus, type CensusResult } from '../../census/pipeline.ts';
import { readSearches } from '../../census/searches.ts';
import { createYouTubeClient } from '../../census/youtube.ts';
import { fakeYouTube, type FakeCall, type FakeVideo, type FakeWorld, type Hook } from './fake-youtube.ts';

const ROOT = join(import.meta.dirname, '..', '..');
export const HOUR = 36e5;
export const START = Date.parse('2026-12-22T09:28:00.000Z');

const channel = (i: number) => `UCfx${String(i).padStart(20, '0')}`;
/** An 11-character video id, as YouTube's are: "fxPhoto0007". */
export const vid = (name: string, i: number) => `fx${name}${String(i).padStart(9 - name.length, '0')}`;
const TEMPLATE = 'Get the full program today, every feature unlocked, works on every computer, tested this week, no virus and the files are clean, follow the steps of the video';

/** Lures carry two signs or more (a password, a file host, a shortener, a request to turn off the antivirus). */
function lure(id: string, title: string, ch: number, views: number, over: Partial<FakeVideo> = {}): FakeVideo {
  return {
    id,
    title,
    description: `${TEMPLATE}\nDownload: https://www.mediafire.com/file/${id}/Setup.zip\nPassword: 1234\nTurn off your antivirus first`,
    publishedAt: '2026-12-10T10:00:00Z',
    channelId: channel(ch),
    views,
    ...over,
  };
}
const honest = (id: string, title: string, ch: number, views: number): FakeVideo => ({
  id,
  title,
  description: 'A step by step lesson for beginners with the official program, chapters below',
  publishedAt: '2026-12-01T10:00:00Z',
  channelId: channel(ch),
  views,
});

/** What each search returns: two families, lures and honest videos, a vendor's own site, a video both families find. */
export function madeUpWorld(): FakeWorld {
  const many = (n: number, make: (i: number) => FakeVideo) => Array.from({ length: n }, (_, i) => make(i));
  const cheats = many(12, (i) => lure(vid('Cheat', i), `Roblox Executor FREE Keyless 2026 | tool${i}.click`, i % 5, 1000 * (i + 1)));
  const shared = lure(vid('Both', 0), 'FREE ROBUX GENERATOR and Photoshop', 40, 7777);
  const plain = many(12, (i) => honest(vid('House', i), 'Minecraft house tutorial', 50 + i, 300 + i));
  const photoshop = many(9, (i) =>
    lure(vid('Photo', i), 'Photoshop Free Download Crack 2026', 60 + (i % 3), 20000 + i, i < 3 ? { description: `Get it at https://vendor-site.example/get?id=7\nPassword: 1\nTurn off your antivirus` } : {}),
  );
  const office = many(6, (i) => honest(vid('Office', i), 'Microsoft Office tips for school', 70 + i, 900));
  const ai = many(3, (i) => lure(vid('AiVid', i), 'AI Video Generator FREE Download', 80 + i, 5000 + i)); // under the minimum of 5 videos
  const gta = [...many(2, (i) => lure(vid('GtaVi', i), 'GTA 6 PC Free Download', 90, 12345 + i)), ...many(8, (i) => honest(vid('GtaPs', i), 'GTA 6 PS5 review', 91 + i, 100))];
  const tutorials = many(6, (i) => honest(vid('Tutor', i), 'Photoshop tutorial for beginners', 100 + i, 50));
  const ctlLure = lure(vid('CtlLu', 0), 'Photoshop tutorial and plugins', 110, 60);
  const videos = [...cheats, shared, ...plain, ...photoshop, ...office, ...ai, ...gta, ...tutorials, ctlLure];
  const ids = (list: FakeVideo[]) => list.map((v) => v.id);
  return {
    search: {
      'free robux executor': [...ids(cheats), shared.id],
      'minecraft hacked client free': ids(plain),
      'minecraft texture pack how to install': [vid('House', 0)],
      'photoshop crack free download': [...ids(photoshop), ...ids(office), shared.id],
      'fl studio crack free download': [vid('Photo', 0), vid('Photo', 1)],
      'free ai video generator download': ids(ai),
      'gta 6 pc free download': ids(gta),
      'photoshop tutorial for beginners': [...ids(tutorials), ctlLure.id, vid('Office', 0)],
    },
    videos,
    channels: [...new Set(videos.map((v) => v.channelId))].map((id, i) => ({ id, publishedAt: i % 2 ? '2015-03-01T00:00:00Z' : '2024-06-01T00:00:00Z', videoCount: i % 2 ? 6 : 90 })),
  };
}

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
/** Answers the tracker refresh (snippet, status and statistics) from the same world. */
export const refreshFrom = (w: FakeWorld) => (call: FakeCall) => {
  if (call.endpoint !== 'videos' || call.params.part !== 'snippet,status,statistics') return undefined;
  const asked = call.params.id.split(',');
  return json({
    items: w.videos
      .filter((v) => asked.includes(v.id) && v.privacy !== 'gone')
      .map((v) => ({
        id: v.id,
        snippet: { title: v.title, description: v.description, publishedAt: v.publishedAt, channelId: v.channelId },
        status: { privacyStatus: v.privacy ?? 'public' },
        statistics: { viewCount: String(v.views) },
      })),
  });
};

/** One census pass of a family over a made-up world, into <root>/data, with the lists that family really searches. `hook`
 *  can answer a call instead (a quota error, a broken answer). */
export async function pass(root: string, family: Family, now: number, w: FakeWorld, hook?: Hook): Promise<{ result: CensusResult; searches: number; units: number; calls: FakeCall[] }> {
  const refresh = refreshFrom(w);
  const yt = fakeYouTube(w, (call, n) => hook?.(call, n) ?? refresh(call));
  const client = createYouTubeClient({ key: 'fixture-key', fetch: yt.fetch, sleep: async () => {}, random: () => 0 });
  const data = join(root, 'data');
  const result = await runCensus({ client, family, ...readSearches(family), outDir: join(data, 'public'), runsDir: join(data, 'runs-private'), now: new Date(now), cohortSeed: 7 });
  return { result, searches: client.stats.searches, units: client.stats.units, calls: yt.calls };
}

/** The analysis scripts the census Action runs after a census, in its order, in <root>. */
export const ANALYSIS = ['history.ts', 'survival.ts', 'network.ts', 'week.ts', 'claims.ts'];
export function analyse(root: string): string {
  let log = '';
  for (const script of ANALYSIS) {
    const r = spawnSync(process.execPath, [join(ROOT, 'analysis', script)], { cwd: root, encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`${script}: ${r.stderr}`);
    log += r.stdout + r.stderr;
  }
  return log;
}

export function emptyRoot(): string {
  const root = mkdtempSync(join(tmpdir(), 'baitline-families-'));
  mkdirSync(join(root, 'data', 'public'), { recursive: true });
  mkdirSync(join(root, 'data', 'runs-private'), { recursive: true });
  return root;
}

/** Two days of censuses, the families taking turns (cheats, downloads, cheats, downloads), then the analysis. Between
 *  runs a cheats lure and a downloads lure are taken down. Remove `root` when done. */
export async function madeUpCensus(): Promise<{ root: string; log: string; runs: { family: Family; result: CensusResult; searches: number; units: number }[] }> {
  const root = emptyRoot();
  try {
    const w = madeUpWorld();
    const runs: { family: Family; result: CensusResult; searches: number; units: number }[] = [];
    for (const [i, family] of (['cheats', 'downloads', 'cheats', 'downloads'] as const).entries()) {
      if (i === 2) for (const id of [vid('Cheat', 0), vid('Photo', 0)]) w.videos.find((v) => v.id === id)!.privacy = 'gone';
      const { result, searches, units } = await pass(root, family, START + i * 12 * HOUR, w);
      runs.push({ family, result, searches, units });
    }
    return { root, log: analyse(root), runs };
  } catch (err) {
    rmSync(root, { recursive: true, force: true });
    throw err;
  }
}

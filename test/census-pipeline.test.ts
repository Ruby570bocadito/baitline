// A whole census pass against a fake YouTube (no network), written into a temp folder.
// Checks the files it writes, and that a quota error or a broken answer leaves every file as it was.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createYouTubeClient, QuotaExceededError } from '../census/youtube.ts';
import { exitCodeFor, runCensus, SuspiciousAnswerError } from '../census/pipeline.ts';
import { fakeYouTube, googleError, type FakeWorld, type Hook } from './helpers/fake-youtube.ts';

const ROOT = join(import.meta.dirname, '..');
const NOW = new Date('2026-12-20T18:17:00.000Z');
const QUERIES = ['free robux executor', 'fortnite hack aimbot free'];
const CONTROL = ['roblox studio scripting tutorial'];

// Made-up ids, channels and folders. Two lure channels share one download folder.
const world = (): FakeWorld => ({
  search: {
    'free robux executor': ['fxLureA0001', 'fxLureB0001', 'fxSusp00001', 'fxBoth00001'],
    'fortnite hack aimbot free': ['fxLureB0001'],
    'roblox studio scripting tutorial': ['fxClean0001', 'fxCtlLure01', 'fxBoth00001'],
  },
  videos: [
    {
      id: 'fxLureA0001',
      title: 'Roblox Executor FREE Keyless 2026 | krnl.gg',
      description: 'Download: https://www.mediafire.com/file/fixture000/Executor.zip\nPassword: 1234\nDisable your antivirus first',
      publishedAt: '2026-12-15T10:00:00Z',
      channelId: 'UCfxChannelA000000000000',
      views: 5000,
    },
    {
      id: 'fxLureB0001',
      title: 'Fortnite Hack Aimbot Undetected',
      description: 'Undetected!\nhttps://www.mediafire.com/file/fixture000/Executor.zip',
      publishedAt: '2026-12-16T10:00:00Z',
      channelId: 'UCfxChannelB000000000000',
      views: 700,
    },
    {
      id: 'fxSusp00001',
      title: 'Valorant cheat free',
      description: 'Undetected and safe, more soon',
      publishedAt: '2026-12-10T10:00:00Z',
      channelId: 'UCfxChannelB000000000000',
      views: 90,
    },
    {
      id: 'fxBoth00001',
      title: 'Roblox scripting for beginners',
      description: 'Learn Lua https://create.roblox.com/docs',
      publishedAt: '2026-12-01T10:00:00Z',
      channelId: 'UCfxChannelC000000000000',
      views: 300,
    },
    {
      id: 'fxClean0001',
      title: 'Roblox Studio scripting tutorial part 1',
      description: 'Official docs https://create.roblox.com/docs',
      publishedAt: '2026-11-20T10:00:00Z',
      channelId: 'UCfxChannelC000000000000',
      views: 1200,
    },
    {
      id: 'fxCtlLure01',
      title: 'Roblox script hub keyless',
      description: 'https://cutt.ly/fixture111 Password: 0000',
      publishedAt: '2026-11-25T10:00:00Z',
      channelId: 'UCfxChannelC000000000000',
      views: 10,
    },
    // Tracked from an earlier run: one still up, one gone.
    { id: 'fxOldUp0001', title: 'x', description: '', publishedAt: '2026-11-01T00:00:00Z', channelId: 'UCfxChannelA000000000000', views: 999 },
    { id: 'fxOldGone01', title: 'x', description: '', publishedAt: '2026-11-01T00:00:00Z', channelId: 'UCfxChannelA000000000000', views: 1, privacy: 'gone' },
  ],
  channels: [
    { id: 'UCfxChannelA000000000000', publishedAt: '2015-03-01T00:00:00Z', videoCount: 6 },
    { id: 'UCfxChannelB000000000000', publishedAt: '2026-10-01T00:00:00Z', videoCount: 40 },
    { id: 'UCfxChannelC000000000000', publishedAt: '2019-01-01T00:00:00Z', videoCount: 300 },
  ],
});

const earlierTracker = {
  updatedAt: '2026-12-20T06:17:00.000Z',
  videos: {
    fxOldUp0001: { firstSeen: '2026-12-19T06:17:00.000Z', lastAlive: '2026-12-20T06:17:00.000Z', removedAt: null, views: 900, channelId: 'UCfxChannelA000000000000', signals: ['file_host', 'archive_password'] },
    fxOldGone01: { firstSeen: '2026-12-19T06:17:00.000Z', lastAlive: '2026-12-20T06:17:00.000Z', removedAt: null, views: 1, channelId: 'UCfxChannelA000000000000', signals: ['file_host', 'archive_password'] },
    fxOldDead01: { firstSeen: '2026-12-01T06:17:00.000Z', lastAlive: '2026-12-02T06:17:00.000Z', removedAt: '2026-12-02T18:17:00.000Z', views: 3, channelId: 'UCfxChannelA000000000000', signals: ['file_host', 'archive_password'] },
  },
};

function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'baitline-census-'));
  const out = join(dir, 'public');
  mkdirSync(join(out, 'runs'), { recursive: true });
  writeFileSync(join(out, 'tracker.json'), JSON.stringify(earlierTracker, null, 1));
  writeFileSync(join(out, 'latest.json'), JSON.stringify({ generatedAt: earlierTracker.updatedAt, lures: 2 }, null, 1));
  writeFileSync(join(out, 'runs', '2026-12-20T0617.json'), '{"generatedAt":"2026-12-20T06:17:00.000Z","videos":[]}');
  return { dir, out, raw: join(dir, 'raw') };
}

const snapshot = (dir: string) => {
  const files: Record<string, string> = {};
  const walk = (d: string, prefix = '') => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (e.isDirectory()) walk(join(d, e.name), `${prefix}${e.name}/`);
      else files[`${prefix}${e.name}`] = readFileSync(join(d, e.name), 'utf8');
    }
  };
  walk(dir);
  return files;
};

function pass(out: string, rawDir: string | null, hook?: Hook, w: FakeWorld = world()) {
  const yt = fakeYouTube(w, hook);
  const client = createYouTubeClient({ key: 'fixture-key', fetch: yt.fetch, sleep: async () => {}, random: () => 0 });
  return { yt, client, result: runCensus({ client, queries: QUERIES, controlQueries: CONTROL, outDir: out, rawDir, now: NOW }) };
}

test('a full pass writes the run, the tracker and the summary, with defanged titles and no descriptions', async () => {
  const { dir, out, raw } = setup();
  try {
    const { result, client } = pass(out, raw);
    const { run, summary } = await result;
    assert.equal(run, '2026-12-20T1817');

    const runFile = JSON.parse(readFileSync(join(out, 'runs', `${run}.json`), 'utf8'));
    const byId = new Map(runFile.videos.map((v: any) => [v.id, v]));
    assert.equal(runFile.videos.length, 6);
    assert.equal((byId.get('fxLureA0001') as any).title, 'Roblox Executor FREE Keyless 2026 | krnl[.]gg');
    assert.equal((byId.get('fxBoth00001') as any).group, 'census');
    assert.equal((byId.get('fxCtlLure01') as any).group, 'control');
    assert.ok(runFile.signalSet.length >= 6);

    assert.equal(summary.videosSeen, 4);
    assert.equal(summary.lures, 2);
    assert.equal(summary.suspicious, 1);
    assert.deepEqual(summary.control, { videos: 2, flaggedAsLure: 1 });
    assert.equal(summary.lureChannelsOldQuiet, 1);
    assert.equal(summary.sharedDestinations.length, 1);
    assert.equal(summary.sharedDestinations[0].channels, 2);
    assert.deepEqual(summary.liveLureIds.sort(), ['fxLureA0001', 'fxLureB0001', 'fxOldUp0001']);
    assert.equal(summary.trackedRemoved, 2);

    const tracker = JSON.parse(readFileSync(join(out, 'tracker.json'), 'utf8'));
    assert.equal(tracker.updatedAt, NOW.toISOString());
    assert.equal(tracker.videos.fxOldUp0001.lastAlive, NOW.toISOString());
    assert.equal(tracker.videos.fxOldUp0001.views, 999);
    assert.equal(tracker.videos.fxOldGone01.removedAt, NOW.toISOString());
    assert.equal(tracker.videos.fxOldDead01.removedAt, '2026-12-02T18:17:00.000Z');
    assert.equal(tracker.videos.fxLureA0001.firstSeen, NOW.toISOString());
    assert.ok(!('fxCtlLure01' in tracker.videos), 'control videos are never tracked');

    const latest = JSON.parse(readFileSync(join(out, 'latest.json'), 'utf8'));
    assert.equal(latest.run, run);

    // Published files: no live link, no description, no temp file left behind.
    for (const [name, text] of Object.entries(snapshot(out))) {
      assert.doesNotMatch(text, /\bhttps?:\/\//i, `${name} has a live link`);
      assert.doesNotMatch(text, /"description"/, `${name} has a description`);
      assert.doesNotMatch(name, /\.tmp$/);
    }
    // The raw export (git-ignored in the real repo) has the defanged descriptions for labelling.
    const rawLines = readFileSync(join(raw, `${run}.jsonl`), 'utf8').split('\n').map((l) => JSON.parse(l));
    assert.equal(rawLines.length, 6);
    assert.match(rawLines.find((l) => l.id === 'fxLureA0001').description, /hxxps:\/\/www\[\.\]mediafire\[\.\]com/);

    // 3 searches (100 units each) + 1 videos + 1 channels + 1 alive check.
    assert.equal(client.stats.units, 3 * 100 + 3);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('quota exhausted during the search: nothing is written', async () => {
  const { dir, out } = setup();
  try {
    const before = snapshot(out);
    const { result, yt } = pass(out, null, (c) => (c.endpoint === 'search' && c.params.q === 'fortnite hack aimbot free' ? googleError(403, 'quotaExceeded') : undefined));
    await assert.rejects(result, (e) => e instanceof QuotaExceededError && exitCodeFor(e) === 2);
    assert.deepEqual(snapshot(out), before);
    assert.equal(yt.calls.filter((c) => c.params.q === 'fortnite hack aimbot free').length, 1, 'a quota error is not retried');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('quota exhausted during the alive check, after the search succeeded: still nothing is written', async () => {
  const { dir, out } = setup();
  try {
    const before = snapshot(out);
    const { result } = pass(out, null, (c) => (c.endpoint === 'videos' && c.params.part === 'status,statistics' ? googleError(403, 'dailyLimitExceeded') : undefined));
    await assert.rejects(result, QuotaExceededError);
    assert.deepEqual(snapshot(out), before);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a 503 and a dropped connection are retried and the pass completes', async () => {
  const { dir, out } = setup();
  try {
    const { result, client } = pass(out, null, (c, n) => {
      if (c.endpoint === 'videos' && c.params.part === 'snippet,statistics' && n === 4) return new Response('backend error', { status: 503 });
      if (c.endpoint === 'channels' && n === 6) throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } });
      return undefined;
    });
    const { summary } = await result;
    assert.equal(summary.lures, 2);
    assert.equal(client.stats.retries, 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('an alive check that returns none of many tracked lures is refused, not written as mass removal', async () => {
  const { dir, out } = setup();
  try {
    const many = structuredClone(earlierTracker) as any;
    for (let i = 0; i < 12; i++) many.videos[`fxMany${String(i).padStart(5, '0')}`] = { ...many.videos.fxOldUp0001 };
    writeFileSync(join(out, 'tracker.json'), JSON.stringify(many, null, 1));
    const before = snapshot(out);
    const { result } = pass(out, null, (c) =>
      c.endpoint === 'videos' && c.params.part === 'status,statistics' ? new Response(JSON.stringify({ items: [] }), { status: 200 }) : undefined,
    );
    await assert.rejects(result, SuspiciousAnswerError);
    assert.deepEqual(snapshot(out), before);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a census where every search comes back empty is refused', async () => {
  const { dir, out } = setup();
  try {
    const w = world();
    w.search = {};
    const before = snapshot(out);
    await assert.rejects(pass(out, null, undefined, w).result, SuspiciousAnswerError);
    assert.deepEqual(snapshot(out), before);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('census/run.ts without a key exits 1 with a clear message and makes no request', () => {
  const r = spawnSync(process.execPath, [join(ROOT, 'census', 'run.ts')], { env: { ...process.env, YOUTUBE_API_KEY: '' }, encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /YOUTUBE_API_KEY is not set/);
  assert.equal(exitCodeFor(new Error('x')), 1);
});

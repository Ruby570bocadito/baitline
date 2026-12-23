// A whole census pass against a fake YouTube (no network), written into temp folders.
// Checks the files it writes, the tracker's refresh (re-opened, cleaned, glitches), and that a quota error or a broken
// answer leaves every file as it was.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createYouTubeClient, QuotaExceededError } from '../census/youtube.ts';
import { exitCodeFor, runCensus, SuspiciousAnswerError } from '../census/pipeline.ts';
import { SIGNAL_SET, lureHash } from '../census/lib.ts';
import { querySetOf } from '../census/query-set.ts';
import { fakeYouTube, googleError, type FakeCall, type FakeWorld, type Hook } from './helpers/fake-youtube.ts';

const ROOT = join(import.meta.dirname, '..');
const NOW = new Date('2026-12-20T18:17:00.000Z');
const QUERIES = ['free robux executor', 'fortnite hack aimbot free'];
const CONTROL = ['roblox studio scripting tutorial'];
const REFRESH = 'snippet,status,statistics';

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
      title: 'Valorant settings 2026',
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
    // Tracked from earlier runs: one still up, one gone, one removed earlier that is back, one whose description was
    // cleaned.
    { id: 'fxOldUp0001', title: 'Roblox Executor', description: 'Password: 1 https://www.mediafire.com/file/fxold', publishedAt: '2026-11-01T00:00:00Z', channelId: 'UCfxChannelA000000000000', views: 999 },
    { id: 'fxOldGone01', title: 'x', description: '', publishedAt: '2026-11-01T00:00:00Z', channelId: 'UCfxChannelA000000000000', views: 1, privacy: 'gone' },
    { id: 'fxBack00001', title: 'Roblox Executor', description: 'Password: 1 https://www.mediafire.com/file/fxback', publishedAt: '2026-11-02T00:00:00Z', channelId: 'UCfxChannelA000000000000', views: 77 },
    { id: 'fxCleaned01', title: 'Roblox Executor', description: 'Thanks for watching!', publishedAt: '2026-11-03T00:00:00Z', channelId: 'UCfxChannelA000000000000', views: 55 },
  ],
  channels: [
    { id: 'UCfxChannelA000000000000', publishedAt: '2015-03-01T00:00:00Z', videoCount: 6 },
    { id: 'UCfxChannelB000000000000', publishedAt: '2026-10-01T00:00:00Z', videoCount: 40 },
    { id: 'UCfxChannelC000000000000', publishedAt: '2019-01-01T00:00:00Z', videoCount: 300 },
  ],
});

// An older tracker: with channelId and no signal set, as written before 20 Dec 2026.
const lure = (over: Record<string, unknown> = {}) => ({
  firstSeen: '2026-12-19T06:17:00.000Z',
  lastAlive: '2026-12-20T06:17:00.000Z',
  removedAt: null,
  views: 900,
  channelId: 'UCfxChannelA000000000000',
  signals: ['file_host', 'archive_password'],
  ...over,
});
const earlierTracker = {
  updatedAt: '2026-12-20T06:17:00.000Z',
  videos: {
    fxOldUp0001: lure(),
    fxOldGone01: lure({ views: 1 }),
    fxOldDead01: lure({ firstSeen: '2026-12-01T06:17:00.000Z', lastAlive: '2026-12-02T06:17:00.000Z', removedAt: '2026-12-02T18:17:00.000Z', views: 3 }),
    fxBack00001: lure({ removedAt: '2026-12-20T06:17:00.000Z', views: 70 }),
    fxCleaned01: lure({ views: 50 }),
  },
};

function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'baitline-census-'));
  const out = join(dir, 'public');
  const runs = join(dir, 'runs-private');
  mkdirSync(out, { recursive: true });
  mkdirSync(runs, { recursive: true });
  writeFileSync(join(runs, 'tracker.json'), JSON.stringify(earlierTracker, null, 1));
  writeFileSync(join(out, 'latest.json'), JSON.stringify({ generatedAt: earlierTracker.updatedAt, lures: 2 }, null, 1));
  writeFileSync(join(runs, '2026-12-20T0617.json'), '{"generatedAt":"2026-12-20T06:17:00.000Z","videos":[]}');
  return { dir, out, runs, raw: join(dir, 'raw') };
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

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** Answers the tracker refresh (videos.list with snippet, status and statistics) from the fake world. */
const refreshFrom = (w: FakeWorld) => (call: FakeCall) => {
  if (call.endpoint !== 'videos' || call.params.part !== REFRESH) return undefined;
  const ids = call.params.id.split(',');
  return json({
    items: w.videos
      .filter((v) => ids.includes(v.id) && v.privacy !== 'gone')
      .map((v) => ({
        id: v.id,
        snippet: { title: v.title, description: v.description, publishedAt: v.publishedAt, channelId: v.channelId },
        status: { privacyStatus: v.privacy ?? 'public' },
        statistics: { viewCount: String(v.views) },
      })),
  });
};

function pass(dirs: { out: string; runs: string }, rawDir: string | null, hook?: Hook, w: FakeWorld = world()) {
  const refresh = refreshFrom(w);
  const yt = fakeYouTube(w, (call, n) => hook?.(call, n) ?? refresh(call));
  const client = createYouTubeClient({ key: 'fixture-key', fetch: yt.fetch, sleep: async () => {}, random: () => 0 });
  return {
    yt,
    client,
    result: runCensus({ client, queries: QUERIES, controlQueries: CONTROL, outDir: dirs.out, runsDir: dirs.runs, rawDir, now: NOW }),
  };
}

test('a full pass writes the private run, the minimal tracker and the summary: defanged titles, no description, no channel id', async () => {
  const { dir, out, runs, raw } = setup();
  try {
    const { result, client } = pass({ out, runs }, raw);
    const { run, summary } = await result;
    assert.equal(run, '2026-12-20T1817');

    // The run file and the tracker go to the private folder; the public one gets only the summary.
    assert.deepEqual(readdirSync(out).sort(), ['latest.json']);
    assert.deepEqual(readdirSync(runs).sort(), ['2026-12-20T0617.json', `${run}.json`, 'tracker.json']);
    const runFile = JSON.parse(readFileSync(join(runs, `${run}.json`), 'utf8'));
    const byId = new Map<string, any>(runFile.videos.map((v: any) => [v.id, v]));
    assert.equal(runFile.videos.length, 6);
    assert.equal(byId.get('fxLureA0001').title, 'Roblox Executor FREE Keyless 2026 | krnl[.]gg');
    assert.equal(byId.get('fxBoth00001').group, 'census');
    assert.equal(byId.get('fxCtlLure01').group, 'control');
    assert.equal(runFile.signalSet, SIGNAL_SET);
    // The run and its summary name the searches they came from; these made-up lists are no named query set.
    assert.equal(runFile.querySet, querySetOf(QUERIES, CONTROL));
    assert.match(runFile.querySet, /^x-[0-9a-f]{8}$/);
    // Channel keys group one channel inside the run; the ids themselves are gone.
    assert.equal(byId.get('fxSusp00001').channelKey, byId.get('fxLureB0001').channelKey);
    assert.notEqual(byId.get('fxLureA0001').channelKey, byId.get('fxLureB0001').channelKey);
    assert.doesNotMatch(JSON.stringify(runFile), /UCfx|channelId/);
    // Every row carries its template fingerprint (null under 10 words); the summary's shared links carry no key.
    for (const v of runFile.videos) assert.ok(v.template === null || typeof v.template === 'string', v.id);
    assert.deepEqual(Object.keys(summary.sharedDestinations[0]).sort(), ['channels', 'host', 'videos', 'views']);

    assert.equal(summary.signalSet, SIGNAL_SET);
    assert.equal(summary.querySet, runFile.querySet);
    assert.equal(summary.videosSeen, 4);
    assert.equal(summary.lures, 2);
    assert.equal(summary.suspicious, 1);
    assert.deepEqual(summary.control, { videos: 2, flaggedAsLure: 1 });
    assert.equal(summary.lureChannelsOldQuiet, 1);
    assert.equal(summary.sharedDestinations.length, 1);
    assert.equal(summary.sharedDestinations[0].channels, 2);
    assert.deepEqual(summary.liveLureHashes, ['fxLureA0001', 'fxLureB0001', 'fxOldUp0001', 'fxBack00001'].map(lureHash).sort());
    assert.ok(!('liveLureIds' in summary));
    assert.equal(summary.trackedRemoved, 2);
    assert.equal(summary.trackedCleaned, 1);
    assert.deepEqual(summary.trackerCheck, { asked: 3, alive: 2, removed: 1, cleaned: 1, reopened: 1, unchecked: 0, rechecked: 2 });

    const tracker = JSON.parse(readFileSync(join(runs, 'tracker.json'), 'utf8'));
    const t = tracker.videos;
    assert.equal(tracker.updatedAt, NOW.toISOString());
    // An older tracker without startedAt began with its earliest first sight; latest.json says so.
    assert.equal(tracker.startedAt, '2026-12-01T06:17:00.000Z');
    assert.equal(summary.trackingSince, '2026-12-01T06:17:00.000Z');
    assert.equal(t.fxOldUp0001.lastAlive, NOW.toISOString());
    assert.equal(t.fxOldUp0001.views, 999);
    assert.equal(t.fxOldUp0001.published, '2026-11-01T00:00:00Z', 'a missing publication date comes from the refresh');
    assert.equal(t.fxOldGone01.removedAt, NOW.toISOString());
    assert.equal(t.fxOldDead01.removedAt, '2026-12-02T18:17:00.000Z');
    assert.equal(t.fxBack00001.removedAt, null, 'a removed lure that is public again is re-opened');
    assert.equal(t.fxBack00001.reopenedAt, NOW.toISOString());
    assert.equal(t.fxCleaned01.cleanedAt, NOW.toISOString(), 'a lure whose description was cleaned is closed');
    assert.equal(t.fxCleaned01.cleanedSet, SIGNAL_SET);
    assert.equal(t.fxLureA0001.firstSeen, NOW.toISOString());
    assert.equal(t.fxLureA0001.signalSet, SIGNAL_SET);
    assert.equal(t.fxOldUp0001.signalSet, 'v1', 'entries from before the set was recorded were flagged by v1');
    assert.ok(!('fxCtlLure01' in t), 'control videos are never tracked');

    const latest = JSON.parse(readFileSync(join(out, 'latest.json'), 'utf8'));
    assert.equal(latest.run, run);

    // Published files: no live link, no description, no channel id, no temp file left behind.
    for (const [name, text] of Object.entries(snapshot(out))) {
      assert.doesNotMatch(text, /\bhttps?:\/\//i, `${name} has a live link`);
      assert.doesNotMatch(text, /"description"/, `${name} has a description`);
      assert.doesNotMatch(text, /channelId|UCfx/, `${name} names a channel`);
      assert.doesNotMatch(name, /\.tmp$/);
    }
    // The raw export (git-ignored in the real repo) has the defanged descriptions for labelling.
    const rawLines = readFileSync(join(raw, `${run}.jsonl`), 'utf8').split('\n').map((l) => JSON.parse(l));
    assert.equal(rawLines.length, 6);
    assert.match(rawLines.find((l) => l.id === 'fxLureA0001').description, /hxxps:\/\/www\[\.\]mediafire\[\.\]com/);

    // 3 searches; then 1 videos + 1 channels + 1 refresh of open lures + 1 re-check of removed ones, a unit each.
    assert.deepEqual([client.stats.searches, client.stats.units], [3, 4]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('after the cache is lost (no tracker, no run file) the census starts a new tracker and says since when', async () => {
  const { dir, out, runs } = setup();
  try {
    rmSync(runs, { recursive: true, force: true });
    const { summary, run } = await pass({ out, runs }, null).result;
    const tracker = JSON.parse(readFileSync(join(runs, 'tracker.json'), 'utf8'));
    assert.equal(tracker.startedAt, NOW.toISOString());
    assert.equal(summary.trackingSince, NOW.toISOString());
    assert.deepEqual(Object.keys(tracker.videos).sort(), ['fxLureA0001', 'fxLureB0001']);
    for (const t of Object.values<any>(tracker.videos)) assert.equal(t.firstSeen, NOW.toISOString());
    assert.equal(summary.tracked, 2);
    assert.deepEqual(summary.trackerCheck, { asked: 0, alive: 0, removed: 0, cleaned: 0, reopened: 0, unchecked: 0, rechecked: 0 });
    assert.deepEqual(readdirSync(runs).sort(), [`${run}.json`, 'tracker.json']);

    // The next census keeps the start of this tracker.
    const later = new Date(NOW.getTime() + 12 * 36e5);
    const w = world();
    const yt = fakeYouTube(w, refreshFrom(w));
    const client = createYouTubeClient({ key: 'fixture-key', fetch: yt.fetch, sleep: async () => {}, random: () => 0 });
    const next = await runCensus({ client, queries: QUERIES, controlQueries: CONTROL, outDir: out, runsDir: runs, now: later });
    assert.equal(next.summary.trackingSince, NOW.toISOString());
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a lure marked removed that the search finds again is re-opened from its row', async () => {
  const { dir, out, runs } = setup();
  try {
    const tracker = structuredClone(earlierTracker) as any;
    tracker.videos.fxLureA0001 = lure({ removedAt: '2026-12-20T06:17:00.000Z' });
    writeFileSync(join(runs, 'tracker.json'), JSON.stringify(tracker, null, 1));
    const { summary } = await pass({ out, runs }, null).result;
    const t = JSON.parse(readFileSync(join(runs, 'tracker.json'), 'utf8')).videos.fxLureA0001;
    assert.equal(t.removedAt, null);
    assert.equal(t.reopenedAt, NOW.toISOString());
    assert.equal(t.firstSeen, '2026-12-19T06:17:00.000Z', 'first sight is kept');
    assert.ok(summary.liveLureHashes.includes(lureHash('fxLureA0001')));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a broken refresh chunk does not mark its lures removed, and the rest of the pass is written', async () => {
  const { dir, out, runs } = setup();
  try {
    // 60 more open lures, so the open lures take two chunks (50 + 13). The first chunk is answered with an empty list
    // (a glitch); the second one and the re-check of removed lures are answered normally.
    const w = world();
    const tracker = structuredClone(earlierTracker) as any;
    for (let i = 0; i < 60; i++) {
      const id = `fxMany${String(i).padStart(5, '0')}`;
      tracker.videos[id] = lure();
      w.videos.push({ id, title: 'Roblox Executor', description: 'Password: 1 https://www.mediafire.com/file/fxmany', publishedAt: '2026-11-05T00:00:00Z', channelId: 'UCfxChannelA000000000000', views: 5 });
    }
    writeFileSync(join(runs, 'tracker.json'), JSON.stringify(tracker, null, 1));
    let first = true;
    const hook: Hook = (c) => {
      if (c.endpoint === 'videos' && c.params.part === REFRESH && first) {
        first = false;
        return json({ items: [] });
      }
      return undefined;
    };
    const { summary } = await pass({ out, runs }, null, hook, w).result;
    const t = JSON.parse(readFileSync(join(runs, 'tracker.json'), 'utf8')).videos;
    // The broken chunk: nothing removed, nothing seen alive either.
    for (const id of ['fxOldUp0001', 'fxOldGone01', 'fxCleaned01', 'fxMany00000', 'fxMany00046']) {
      assert.equal(t[id].removedAt, null, id);
      assert.equal(t[id].lastAlive, '2026-12-20T06:17:00.000Z', `${id} was not seen alive either`);
    }
    // The good chunk and the re-check were applied.
    assert.equal(t.fxMany00047.lastAlive, NOW.toISOString());
    assert.equal(t.fxBack00001.removedAt, null);
    assert.deepEqual(summary.trackerCheck, { asked: 63, alive: 13, removed: 0, cleaned: 0, reopened: 1, unchecked: 50, rechecked: 2 });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a lure that this pass\'s own search returned is never marked removed, even if the refresh misses it', async () => {
  const { dir, out, runs } = setup();
  try {
    // The search returns fxOldUp0001 but the details call drops it, and the refresh does not return it either.
    const w = world();
    w.search['free robux executor'].push('fxOldUp0001');
    const { summary } = await pass({ out, runs }, null, (c) => {
      const ids = c.params.id?.split(',') ?? [];
      if (c.endpoint === 'videos' && ids.includes('fxOldUp0001')) {
        const rest = ids.filter((id) => id !== 'fxOldUp0001');
        return refreshFrom({ ...w, videos: w.videos.filter((v) => rest.includes(v.id)) })({ ...c, params: { ...c.params, part: REFRESH } });
      }
      return undefined;
    }, w).result;
    const t = JSON.parse(readFileSync(join(runs, 'tracker.json'), 'utf8')).videos;
    assert.equal(t.fxOldUp0001.removedAt, null);
    assert.equal(summary.trackerCheck!.unchecked, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('quota exhausted during the search: nothing is written', async () => {
  const { dir, out, runs } = setup();
  try {
    const before = snapshot(dir);
    const { result, yt } = pass({ out, runs }, null, (c) => (c.endpoint === 'search' && c.params.q === 'fortnite hack aimbot free' ? googleError(403, 'quotaExceeded') : undefined));
    await assert.rejects(result, (e) => e instanceof QuotaExceededError && exitCodeFor(e) === 2);
    assert.deepEqual(snapshot(dir), before);
    assert.equal(yt.calls.filter((c) => c.params.q === 'fortnite hack aimbot free').length, 1, 'a quota error is not retried');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('quota exhausted during the refresh, after the search succeeded: still nothing is written', async () => {
  const { dir, out, runs } = setup();
  try {
    const before = snapshot(dir);
    const { result } = pass({ out, runs }, null, (c) => (c.endpoint === 'videos' && c.params.part === REFRESH ? googleError(403, 'dailyLimitExceeded') : undefined));
    await assert.rejects(result, QuotaExceededError);
    assert.deepEqual(snapshot(dir), before);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a 503 and a dropped connection are retried and the pass completes', async () => {
  const { dir, out, runs } = setup();
  try {
    const { result, client } = pass({ out, runs }, null, (c, n) => {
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

test('a refresh that answers none of many tracked lures is refused, not written as mass removal', async () => {
  const { dir, out, runs } = setup();
  try {
    const many = structuredClone(earlierTracker) as any;
    for (let i = 0; i < 12; i++) many.videos[`fxMany${String(i).padStart(5, '0')}`] = lure();
    writeFileSync(join(runs, 'tracker.json'), JSON.stringify(many, null, 1));
    const before = snapshot(dir);
    const { result } = pass({ out, runs }, null, (c) => (c.endpoint === 'videos' && c.params.part === REFRESH ? json({ items: [] }) : undefined));
    await assert.rejects(result, SuspiciousAnswerError);
    assert.deepEqual(snapshot(dir), before);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a census where every search comes back empty is refused', async () => {
  const { dir, out, runs } = setup();
  try {
    const w = world();
    w.search = {};
    const before = snapshot(dir);
    await assert.rejects(pass({ out, runs }, null, undefined, w).result, SuspiciousAnswerError);
    assert.deepEqual(snapshot(dir), before);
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

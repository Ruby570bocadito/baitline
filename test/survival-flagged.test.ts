// The survival sentence for January (plan I5): how long the tracked lures stay up after the census first flags them,
// and the views they gain meanwhile, from the tracker's two view snapshots (firstViews at the first flag, views at the
// last sighting). Null until there is enough follow-up. Synthetic trackers only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addGains, compactTracker, normalizeTracker } from '../census/lib.ts';
import { runCensus } from '../census/pipeline.ts';
import { createYouTubeClient } from '../census/youtube.ts';
import { fillFirstViews, updateHistory } from '../analysis/history-lib.ts';
import { MIN_GAIN_DAYS, buildSurvival, viewsGained } from '../analysis/survival.ts';
import { buildClaims, survivalSentence } from '../analysis/claims.ts';
import { fakeYouTube, type FakeCall, type FakeWorld } from './helpers/fake-youtube.ts';

const DAY = 864e5;
const T0 = Date.parse('2026-12-21T06:17:00.000Z');
const at = (d: number) => new Date(T0 + d * DAY).toISOString();

/** A tracker after `days` of censuses twice a day: 40 lures flagged at day 0 with 1,000 views each; `removals` maps a
 *  removal day to how many lures went then; every lure gains 100 views a day while it is up. */
function tracker(days: number, removals: Record<number, number>, extra: Record<string, unknown> = {}) {
  const videos: Record<string, any> = {};
  let i = 0;
  const add = (removedDay: number | null) => {
    const lastDay = removedDay === null ? days : removedDay - 0.5;
    videos[`fxLure${String(i++).padStart(5, '0')}`] = {
      firstSeen: at(0),
      lastAlive: at(lastDay),
      removedAt: removedDay === null ? null : at(removedDay),
      published: at(-10),
      views: 1000 + Math.round(100 * lastDay),
      firstViews: 1000,
      signals: ['file_host', 'archive_password'],
      signalSet: 'v2.3',
    };
  };
  for (const [d, n] of Object.entries(removals)) for (let k = 0; k < n; k++) add(Number(d));
  while (i < 40) add(null);
  return { startedAt: at(0), updatedAt: at(days), ...extra, videos };
}

test('after the flag: Kaplan–Meier from the first flag, the share still up at 7, 14 and 21 days, and the median once half are gone', () => {
  const s = buildSurvival(tracker(25, { 2: 4, 5: 6, 9: 10, 16: 4 }), new Map());
  // 4 of 40 at day 2 (0.9), 6 of 36 at day 5 (0.75), 10 of 30 at day 9 (0.5), 4 of 20 at day 16 (0.4).
  assert.equal(s.afterFlagged.medianDays, 9);
  assert.deepEqual(s.afterFlagged.stillUp, [
    { days: 7, share: 0.75, atRisk: 30 },
    { days: 14, share: 0.5, atRisk: 20 },
    { days: 21, share: 0.4, atRisk: 16 },
  ]);
  assert.equal(s.afterFlagged.lures, 40);
  assert.equal(s.afterFlagged.longestDays, 25);
  // Views gained: 4×150 + 6×450 + 10×850 + 4×1,550 + 16×2,500.
  assert.equal(s.viewsGainedAfterFlagged.value, 58000);
  assert.equal(s.viewsGainedAfterFlagged.lures, 40);
  assert.equal(
    survivalSentence(s),
    'The census followed 40 lures for 25 days: half of them were removed within 9 days of being flagged, and they gained 58,000 views after Baitline flagged them.',
  );
});

test('when fewer than half are removed, the sentence gives the share still up at the longest day that is ready', () => {
  const s = buildSurvival(tracker(24, { 3: 4 }), new Map());
  assert.equal(s.afterFlagged.medianDays, null);
  assert.deepEqual(s.afterFlagged.stillUp.map((x) => [x.days, x.share]), [[7, 0.9], [14, 0.9], [21, 0.9]]);
  assert.match(survivalSentence(s)!, /: 90% were still up 21 days after Baitline first flagged them, and they gained /);
});

test('nothing is quoted before there is enough follow-up: views gained null for the first 7 days, no share without 10 lures followed', () => {
  const early = buildSurvival(tracker(6, { 2: 1 }), new Map());
  assert.equal(MIN_GAIN_DAYS, 7);
  assert.equal(early.viewsGainedAfterFlagged.value, null);
  assert.equal(early.viewsGainedAfterFlagged.lures, 40, 'how many lures will count is still said');
  assert.deepEqual(early.afterFlagged.stillUp, [], 'no lure was followed 7 days yet');
  assert.equal(early.afterFlagged.medianDays, null);
  assert.equal(survivalSentence(early), null);
  // Enough days, too few lures with both views.
  const few = tracker(10, {});
  for (const [k, v] of Object.entries(few.videos)) if (k > 'fxLure00008') delete (v as any).firstViews;
  assert.equal(buildSurvival(few, new Map()).viewsGainedAfterFlagged.value, null);
  // The census followed 40 lures for 10 days, but none 14 days: only the 7-day share.
  assert.deepEqual(buildSurvival(tracker(10, {}), new Map()).afterFlagged.stillUp.map((x) => x.days), [7]);
});

test('a lure counts its gain for its first 30 days: then its snapshot goes and the gain joins the archive, once', () => {
  const now = T0 + 31 * DAY;
  const videos = normalizeTracker({
    old: { firstSeen: at(0), lastAlive: at(31), removedAt: null, views: 500, firstViews: 100, signals: [] },
    gone: { firstSeen: at(0), lastAlive: at(5), removedAt: at(5.5), views: 30, firstViews: 10, signals: [] },
    recent: { firstSeen: at(20), lastAlive: at(31), removedAt: null, views: 50, firstViews: 40, signals: [] },
  });
  const c = compactTracker(videos, now);
  assert.deepEqual(c.archived, { cheats: { lures: 2, views: 420 }, downloads: { lures: 0, views: 0 } }, 'entries without a family are cheats');
  assert.ok(!('firstViews' in c.tracker.old) && !('firstViews' in c.tracker.gone));
  assert.equal(c.tracker.old.views, 500, 'views refreshed in the last 30 days stay');
  assert.equal(c.tracker.recent.firstViews, 40);
  assert.deepEqual(compactTracker(c.tracker, now).archived.cheats, { lures: 0, views: 0 }, 'never counted twice');
  // The published sum: the archive plus the lures that still have both views.
  assert.deepEqual(viewsGained({ gainArchive: c.archived.cheats, videos: c.tracker }), { views: 430, lures: 3, following: 1, archived: 2 });
  assert.deepEqual(addGains({ lures: 1, views: 5 }, undefined), { lures: 1, views: 5 });
  assert.deepEqual(addGains({ lures: 'x' } as any, { lures: 2, views: -3 }), { lures: 2, views: -3 });
});

test('lures flagged before the tracker kept firstViews get them from the first run at or after their flag', () => {
  const now = Date.parse('2027-01-25T12:00:00Z');
  const tracked: Record<string, { firstSeen?: string; firstViews?: number }> = {
    a: { firstSeen: '2027-01-20T06:17:00.000Z' },
    b: { firstSeen: '2027-01-20T06:17:00.000Z', firstViews: 5 },
    old: { firstSeen: '2026-12-01T06:17:00.000Z' },
    unseen: { firstSeen: '2027-01-24T06:17:00.000Z' },
  };
  const runs = [
    { date: '2027-01-20T18:17:00.000Z', rows: [{ id: 'a', views: 20 }, { id: 'old', views: 3 }] },
    { date: '2027-01-19T18:17:00.000Z', rows: [{ id: 'a', views: 1 }] },
    { date: '2027-01-20T06:17:00.000Z', rows: [{ id: 'a', views: 10 }] },
  ];
  assert.equal(fillFirstViews(tracked, runs, now), 1);
  assert.equal(tracked.a.firstViews, 10, 'the run of the first flag, not the one before it');
  assert.equal(tracked.b.firstViews, 5, 'a value already there is kept');
  assert.ok(!('firstViews' in tracked.old), 'flagged more than 30 days ago: past the retention');
  assert.ok(!('firstViews' in tracked.unseen));
});

test('history.ts fills firstViews, folds aged snapshots into gainArchive in the tracker file, and running it again changes nothing', () => {
  const dir = mkdtempSync(join(tmpdir(), 'baitline-gains-'));
  try {
    const pub = join(dir, 'public');
    const priv = join(dir, 'runs-private');
    mkdirSync(pub, { recursive: true });
    mkdirSync(priv, { recursive: true });
    const now = T0 + 31 * DAY;
    writeFileSync(join(priv, '2027-01-20T0617.json'), JSON.stringify({ generatedAt: at(30), queries: ['q'], videos: [{ id: 'fxNew000001', group: 'census', verdict: 'lure', views: 70, channelKey: 'k' }] }));
    const file = {
      startedAt: at(0),
      updatedAt: at(31),
      gainArchive: { lures: 3, views: 100 },
      videos: {
        fxOld000001: { firstSeen: at(0), lastAlive: at(31), removedAt: null, views: 900, firstViews: 400, signals: [], signalSet: 'v2.3' },
        fxNew000001: { firstSeen: at(30), lastAlive: at(31), removedAt: null, views: 90, signals: [], signalSet: 'v2.3' },
      },
    };
    writeFileSync(join(priv, 'tracker.json'), JSON.stringify(file, null, 1));
    const r = updateHistory({ dir: pub, runsDir: priv, now });
    assert.deepEqual([r.filledFirstViews, r.archivedGains], [1, 1]);
    const t = JSON.parse(readFileSync(join(priv, 'tracker.json'), 'utf8'));
    assert.deepEqual(t.gainArchive, { lures: 4, views: 600 });
    assert.equal(t.startedAt, at(0));
    assert.ok(!('firstViews' in t.videos.fxOld000001));
    assert.equal(t.videos.fxNew000001.firstViews, 70);
    const again = readFileSync(join(priv, 'tracker.json'), 'utf8');
    updateHistory({ dir: pub, runsDir: priv, now });
    assert.equal(readFileSync(join(priv, 'tracker.json'), 'utf8'), again);
    // The published sum counts the archive and the lure that still has both views.
    assert.equal(buildSurvival({ ...t, updatedAt: at(31) }, new Map()).viewsGainedAfterFlagged.lures, 5);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the census itself folds a lure into gainArchive once its first flag is 30 days old', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'baitline-gains-census-'));
  try {
    const runs = join(dir, 'runs-private');
    mkdirSync(runs, { recursive: true });
    const now = new Date(T0 + 31 * DAY);
    const lure = { firstSeen: at(0), lastAlive: at(30.5), removedAt: null, views: 150, firstViews: 100, signals: ['file_host'], signalSet: 'v2.3' };
    writeFileSync(join(runs, 'tracker.json'), JSON.stringify({ startedAt: at(0), updatedAt: at(30.5), videos: { fxAged000001: lure } }));
    const w: FakeWorld = {
      search: { 'free robux executor': ['fxOther00001'] },
      videos: [
        { id: 'fxAged000001', title: 'Roblox Executor', description: 'Password: 1 https://www.mediafire.com/file/fxaged', publishedAt: at(-3), channelId: 'UCfxChannelA000000000000', views: 999 },
        { id: 'fxOther00001', title: 'Minecraft house tutorial', description: 'We build a house', publishedAt: at(-3), channelId: 'UCfxChannelA000000000000', views: 5 },
      ],
      channels: [{ id: 'UCfxChannelA000000000000', publishedAt: '2015-03-01T00:00:00Z', videoCount: 6 }],
    };
    const refresh = (call: FakeCall) =>
      call.endpoint === 'videos' && call.params.part === 'snippet,status,statistics'
        ? new Response(
            JSON.stringify({ items: [{ id: 'fxAged000001', snippet: { title: w.videos[0].title, description: w.videos[0].description }, status: { privacyStatus: 'public' }, statistics: { viewCount: '999' } }] }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          )
        : undefined;
    const yt = fakeYouTube(w, refresh);
    const client = createYouTubeClient({ key: 'fixture-key', fetch: yt.fetch, sleep: async () => {}, random: () => 0 });
    await runCensus({ client, queries: ['free robux executor'], controlQueries: [], outDir: join(dir, 'public'), runsDir: runs, now });
    const t = JSON.parse(readFileSync(join(runs, 'tracker.json'), 'utf8'));
    assert.deepEqual(t.gainArchive, { lures: 1, views: 899 }, 'refreshed to 999 views first, then folded');
    assert.ok(!('firstViews' in t.videos.fxAged000001));
    assert.equal(t.videos.fxAged000001.views, 999);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('claims.json carries the sentence, the shares after the flag and the views gained, each with its scope', () => {
  const dir = mkdtempSync(join(tmpdir(), 'baitline-claims-survival-'));
  try {
    const pub = join(dir, 'public');
    mkdirSync(pub, { recursive: true });
    writeFileSync(join(pub, 'survival.json'), JSON.stringify(buildSurvival(tracker(25, { 2: 4, 5: 6, 9: 10, 16: 4 }), new Map())));
    const c = buildClaims(pub).survival!;
    assert.equal(c.afterFlagged!.medianDays, 9);
    assert.equal(c.viewsGainedAfterFlagged!.value, 58000);
    assert.match(c.viewsGainedAfterFlagged!.scope, /views, not people/);
    assert.match(c.sentence!, /^The census followed 40 lures for 25 days: half of them were removed within 9 days/);
    writeFileSync(join(pub, 'survival.json'), JSON.stringify(buildSurvival(tracker(3, {}), new Map())));
    const early = buildClaims(pub).survival!;
    assert.equal(early.sentence, null);
    assert.equal(early.viewsGainedAfterFlagged!.value, null);
    assert.match(early.status, /too early/);
    // A survival.json from before these fields: the new claims are null, nothing breaks.
    writeFileSync(join(pub, 'survival.json'), JSON.stringify({ tracked: 5, removed: 0, steps: [], medianDaysUp: null, observedDays: 0.2, observedHours: 4.5 }));
    const older = buildClaims(pub).survival!;
    assert.deepEqual([older.afterFlagged, older.viewsGainedAfterFlagged, older.sentence], [null, null, null]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

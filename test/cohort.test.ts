// The removal cohort (census/cohort.ts): a fixed sample of one run's census videos, flagged or not, that the census
// follows for 28 days, and removals.json (analysis/removals-lib.ts), which publishes only counts and shares by group,
// without the lures of the author's report experiment and with intervals clustered by channel. Everything here runs on
// made-up ids and channel keys against a fake YouTube.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  COHORT_FOLLOW_DAYS,
  COHORT_MAX_IDS,
  COHORT_REFRESH_UNITS,
  COHORT_SIZES,
  applyCohortRefresh,
  canDrawCohort,
  cohortAsk,
  cohortFollowed,
  drawCohort,
  type Cohort,
} from '../census/cohort.ts';
import { lureHash, statusFromRefresh } from '../census/lib.ts';
import { runCensus } from '../census/pipeline.ts';
import { createYouTubeClient } from '../census/youtube.ts';
import { REMOVAL_DAYS, atHorizon, buildRemovals, withEarlier } from '../analysis/removals-lib.ts';
import { clopperPearson } from '../analysis/stats.ts';
import { buildClaims } from '../analysis/claims.ts';
import { fakeYouTube, type FakeCall, type FakeWorld } from './helpers/fake-youtube.ts';

const ROOT = join(import.meta.dirname, '..');
const DAY = 864e5;
const T0 = Date.parse('2026-12-21T06:17:00.000Z');
const at = (days: number) => new Date(T0 + days * DAY).toISOString();
const id = (prefix: string, i: number) => `${prefix}${String(i).padStart(11 - prefix.length, '0')}`;

const rows = (lures: number, suspicious: number, clean: number) => [
  ...Array.from({ length: lures }, (_, i) => ({ id: id('fxL', i), group: 'census' as const, verdict: 'lure' as const, views: 1000 + i })),
  ...Array.from({ length: suspicious }, (_, i) => ({ id: id('fxS', i), group: 'census' as const, verdict: 'suspicious' as const, views: 10 })),
  ...Array.from({ length: clean }, (_, i) => ({ id: id('fxC', i), group: 'census' as const, verdict: 'clean' as const, views: 10 })),
  { id: id('fxK', 0), group: 'control' as const, verdict: 'lure' as const, views: 5 },
];

test('the cohort follows every lure and a fixed random sample of the videos Baitline did not flag, never control videos', () => {
  const r = rows(40, 120, 300);
  const c = drawCohort(r, { stamp: at(0), run: '2026-12-21T0617', querySet: 'q2', seed: 7 });
  const groups = (cohort: Cohort) => Object.values(cohort.videos).reduce<Record<string, number>>((a, v) => ((a[v.group] = (a[v.group] ?? 0) + 1), a), {});
  assert.deepEqual(groups(c), { lure: 40, suspicious: COHORT_SIZES.suspicious, clean: COHORT_SIZES.clean });
  assert.deepEqual(c.population, { lure: 40, suspicious: 120, clean: 300 });
  assert.deepEqual(c.sampled, { lure: 40, suspicious: 75, clean: 75 });
  assert.ok(!(id('fxK', 0) in c.videos), 'control videos are never in the cohort');
  for (const v of Object.values(c.videos)) assert.deepEqual([v.lastAlive, v.removedAt], [at(0), null]);
  // The same run and seed give the same sample; the row order does not matter; another seed gives another sample.
  assert.deepEqual(Object.keys(drawCohort([...r].reverse(), { stamp: at(0), run: 'r', querySet: 'q2', seed: 7 }).videos).sort(), Object.keys(c.videos).sort());
  assert.notDeepEqual(Object.keys(drawCohort(r, { stamp: at(0), run: 'r', querySet: 'q2', seed: 8 }).videos).sort(), Object.keys(c.videos).sort());
  // Without a list of reported lures nothing is marked, and the rows here carry no channel key.
  assert.ok(Object.values(c.videos).every((v) => !v.reported && !v.sameChannelAsReported && !('channel' in v)));
  assert.equal(c.reportExperiment, null);
  // Bounds: at most COHORT_MAX_IDS ids, 8 calls of 50.
  assert.equal(COHORT_MAX_IDS, 400);
  assert.equal(COHORT_REFRESH_UNITS, 8);
  const huge = drawCohort(rows(600, 600, 600), { stamp: at(0), run: 'r', querySet: null, seed: 1 });
  assert.equal(Object.keys(huge.videos).length, COHORT_MAX_IDS);
  // A run with too few lures, or too few videos it did not flag, draws nothing.
  assert.equal(canDrawCohort(rows(9, 50, 50)), false);
  assert.equal(canDrawCohort(rows(10, 4, 5)), false);
  assert.equal(canDrawCohort(rows(10, 5, 5)), true);
});

test('a refresh settles what the search and the tracker already know, asks the rest, and keeps glitches out', () => {
  const c = drawCohort(rows(12, 3, 12), { stamp: at(0), run: 'r', querySet: 'q2', seed: 3 });
  const ids = Object.keys(c.videos);
  const seen = new Set(ids.slice(0, 10));
  // The tracker's refresh answered two lures: one public, one gone.
  const known = statusFromRefresh([{ ids: [id('fxL', 10), id('fxL', 11)], items: [{ id: id('fxL', 10), status: { privacyStatus: 'public' } }] }]);
  assert.deepEqual([...known], [[id('fxL', 10), 'up'], [id('fxL', 11), 'gone']]);
  const ask = cohortAsk(c, { now: T0 + DAY, seen, known });
  assert.equal(ask.length, ids.length - 12, 'neither the search results nor the tracker answers are asked again');
  // One answer: the clean videos, two of them gone, one unlisted, and one without a status (not settled).
  const answer = ask.filter((x) => ![id('fxC', 0), id('fxC', 1), id('fxC', 2), id('fxC', 3)].includes(x)).map((x) => ({ id: x, status: { privacyStatus: 'public' } }));
  answer.push({ id: id('fxC', 2), status: { privacyStatus: 'unlisted' } }, { id: id('fxC', 3) } as any);
  const { cohort: next, stats } = applyCohortRefresh(c, { stamp: at(1), seen, known, answers: [{ ids: ask, items: answer }] });
  // Not up: the lure the tracker found gone, three clean videos gone (two missing, one unlisted), one without a status.
  assert.deepEqual(stats, { asked: ask.length, settledFree: 12, up: ids.length - 5, removed: 4, reopened: 0, unchecked: 1 });
  assert.equal(next.videos[id('fxL', 11)].removedAt, at(1));
  assert.equal(next.videos[id('fxC', 0)].removedAt, at(1));
  assert.equal(next.videos[id('fxC', 2)].removedAt, at(1), 'unlisted is not public');
  assert.equal(next.videos[id('fxC', 3)].removedAt, null, 'no status: nothing marked');
  assert.equal(next.videos[id('fxC', 3)].lastAlive, at(0));
  assert.equal(next.updatedAt, at(1));
  assert.equal(c.videos[id('fxC', 0)].removedAt, null, 'the input is not modified');

  // A later census: a removed video that is public again is re-opened; an empty answer for 10 or more ids marks nothing.
  const again = applyCohortRefresh(next, { stamp: at(2), seen: new Set([id('fxC', 0)]), known: new Map(), answers: [{ ids: ask.slice(0, 12), items: [] }] });
  assert.equal(again.cohort.videos[id('fxC', 0)].removedAt, null);
  assert.equal(again.cohort.videos[id('fxC', 0)].reopenedAt, at(2));
  assert.equal(again.stats.unchecked, 11, 'the search settles its own video before the broken answer is read');
  assert.equal(again.stats.removed, 0);
  // The first removal time is kept.
  const later = applyCohortRefresh(next, { stamp: at(3), seen: new Set(), known: new Map([[id('fxL', 11), 'gone']]), answers: [] });
  assert.equal(later.cohort.videos[id('fxL', 11)].removedAt, at(1));
  // After the follow-up nothing is asked.
  assert.equal(cohortFollowed(c, T0 + COHORT_FOLLOW_DAYS * DAY), true);
  assert.deepEqual(cohortAsk(c, { now: T0 + (COHORT_FOLLOW_DAYS + 0.5) * DAY, seen: new Set(), known: new Map() }), []);
});

test('removals.json counts each group at 7, 14, 21 and 28 days, with exact intervals, and nothing that names a video', () => {
  const c = drawCohort(rows(20, 10, 10), { stamp: at(0), run: '2026-12-21T0617', querySet: 'q2', seed: 5 });
  // Lures: 4 removed at day 3, 2 more at day 10 (one of them among the most viewed); suspicious: 1 at day 12; clean: none.
  const set = (k: string, removedAt: string | null, lastAlive: string) => Object.assign(c.videos[k], { removedAt, lastAlive });
  for (let i = 0; i < 20; i++) set(id('fxL', i), null, at(14));
  for (let i = 0; i < 4; i++) set(id('fxL', i), at(3), at(2.5));
  set(id('fxL', 4), at(10), at(9.5));
  set(id('fxL', 19), at(10), at(9.5));
  for (let i = 0; i < 10; i++) set(id('fxS', i), null, at(14));
  set(id('fxS', 0), at(12), at(11.5));
  for (let i = 0; i < 10; i++) set(id('fxC', i), null, at(14));
  set(id('fxC', 9), null, at(5)); // its answers broke after day 5: unknown from day 7 on
  c.updatedAt = at(14);
  const r = buildRemovals(c);
  const lure = r.groups.find((g) => g.group === 'lure')!;
  const clean = r.groups.find((g) => g.group === 'clean')!;
  assert.equal(r.daysFollowed, 14);
  assert.deepEqual([lure.followed, lure.removed, lure.stillUp, lure.population], [20, 6, 14, 20]);
  assert.deepEqual(lure.byDay[0], { day: 7, removed: 4, up: 16, unknown: 0, of: 20, share: 0.2, ci95: lure.byDay[0]!.ci95, channels: 20, effectiveN: 20 });
  assert.deepEqual([lure.byDay[1]!.removed, lure.byDay[1]!.up], [6, 14]);
  assert.equal(lure.byDay[2], null, 'day 21 is not reached yet');
  assert.equal(lure.byDay[3], null);
  assert.deepEqual([clean.byDay[0]!.removed, clean.byDay[0]!.unknown, clean.byDay[0]!.up], [0, 1, 9]);
  const [lo, hi] = lure.byDay[0]!.ci95!;
  assert.ok(lo > 0.05 && lo < 0.1 && hi > 0.4 && hi < 0.45, `exact interval for 4 of 20, each video its own channel: ${lo}–${hi}`);
  assert.deepEqual([r.reported.excluded, r.sensitivity.lureWithoutReportedChannels.excluded], [0, 0], 'no report experiment: nothing left out');
  assert.match(r.outcome, /each video is its own cluster/);
  assert.match(r.status, /too early: 14 days/);
  assert.match(r.scope, /weak signal/);
  assert.deepEqual(lure.byDay.map((d, i) => d?.day ?? REMOVAL_DAYS[i]), REMOVAL_DAYS);
  const text = JSON.stringify(r);
  assert.doesNotMatch(text, /fx[LSCK]0/, 'no video id');
  assert.doesNotMatch(text, /"videos"|"id"|"seed"/);

  // Day 21 reached: the status gives the comparison.
  for (const v of Object.values(c.videos)) if (!v.removedAt && v.lastAlive === at(14)) v.lastAlive = at(21);
  c.updatedAt = at(21);
  const later = buildRemovals(c);
  assert.match(later.status, /^21 days after the draw, these were no longer public: 6 of 20 flagged lures/);
  assert.equal(later.groups[0].byDay[2]!.removed, 6);
});

test('a census within 3 hours of a horizon counts as that day', () => {
  const start = T0;
  const late = { lastAlive: new Date(start + 7 * DAY - 2 * 36e5).toISOString(), removedAt: null };
  assert.equal(atHorizon([late], start, 7).up, 1);
  const tooEarly = { lastAlive: new Date(start + 7 * DAY - 4 * 36e5).toISOString(), removedAt: null };
  assert.equal(atHorizon([tooEarly], start, 7).unknown, 1);
  const goneJustAfter = { lastAlive: at(6.5), removedAt: new Date(start + 7 * DAY + 2 * 36e5).toISOString() };
  assert.equal(atHorizon([goneJustAfter], start, 7).removed, 1);
  const goneLater = { lastAlive: at(6.5), removedAt: at(7.5) };
  assert.equal(atHorizon([goneLater], start, 7).up, 1, 'found gone at the next census: still up on day 7 by the rule');
});

test('claims.json quotes the removal label at day 21 with its scope, or nothing before there is a removals.json', () => {
  const dir = mkdtempSync(join(tmpdir(), 'baitline-cohort-claims-'));
  try {
    assert.equal(buildClaims(dir).removalLabel, null);
    const c = drawCohort(rows(20, 10, 10), { stamp: at(0), run: '2026-12-21T0617', querySet: 'q2', seed: 5 });
    for (let i = 0; i < 5; i++) c.videos[id('fxL', i)].removedAt = at(4);
    for (const v of Object.values(c.videos)) v.lastAlive = at(22);
    c.updatedAt = at(22);
    writeFileSync(join(dir, 'removals.json'), JSON.stringify(buildRemovals(c)));
    const claim = buildClaims(dir).removalLabel!;
    assert.deepEqual(claim.groups.lure.atPrimaryDay!.removed, 5);
    assert.deepEqual([claim.groups.lure.atPrimaryDay!.of, claim.groups.clean.atPrimaryDay!.removed], [20, 0]);
    assert.equal(claim.lureWithoutReportedChannels!.excluded, 0);
    assert.equal(claim.reportedExcluded, 0);
    assert.match(claim.scope, /weak signal/);
    assert.equal(buildClaims(dir).sources.removals, 'removals.json');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a new cohort keeps the summary of the one before it under "earlier"', () => {
  const a = buildRemovals(drawCohort(rows(12, 6, 6), { stamp: at(0), run: '2026-12-21T0617', querySet: 'q2', seed: 1 }));
  const b = buildRemovals(drawCohort(rows(12, 6, 6), { stamp: at(60), run: '2027-02-19T0617', querySet: 'q2', seed: 2 }));
  const first = withEarlier(a, null);
  assert.deepEqual(first.earlier, []);
  assert.deepEqual(withEarlier(a, first).earlier, [], 'the same cohort is not its own earlier one');
  const second = withEarlier(b, first);
  assert.equal(second.earlier.length, 1);
  assert.equal(second.earlier[0].run, '2026-12-21T0617');
  assert.ok(!('about' in second.earlier[0]) && !('earlier' in second.earlier[0]));
});

// --- the census pass -----------------------------------------------------------------------------------------------

const REFRESH = 'snippet,status,statistics';
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });

function cohortWorld(): FakeWorld {
  const lure = (i: number) => ({
    id: id('fxLu', i),
    title: 'Roblox Executor FREE Keyless',
    description: `Download: https://www.mediafire.com/file/fixture${i}/Executor.zip\nPassword: 1234\nDisable your antivirus first`,
    publishedAt: '2026-12-15T10:00:00Z',
    channelId: 'UCfxChannelA000000000000',
    views: 1000 + i,
  });
  const clean = (i: number) => ({
    id: id('fxCl', i),
    title: 'Minecraft house building tutorial',
    description: 'Today we build a small wooden house with my friends',
    publishedAt: '2026-12-10T10:00:00Z',
    channelId: 'UCfxChannelC000000000000',
    views: 50 + i,
  });
  const videos = [...Array.from({ length: 12 }, (_, i) => lure(i)), ...Array.from({ length: 12 }, (_, i) => clean(i))];
  return {
    search: { 'free robux executor': videos.map((v) => v.id) },
    videos,
    channels: [
      { id: 'UCfxChannelA000000000000', publishedAt: '2015-03-01T00:00:00Z', videoCount: 6 },
      { id: 'UCfxChannelC000000000000', publishedAt: '2019-01-01T00:00:00Z', videoCount: 300 },
    ],
  };
}

const refreshFrom = (w: FakeWorld) => (call: FakeCall) => {
  if (call.endpoint !== 'videos' || call.params.part !== REFRESH) return undefined;
  const ids = call.params.id.split(',');
  return json({
    items: w.videos
      .filter((v) => ids.includes(v.id) && v.privacy !== 'gone')
      .map((v) => ({ id: v.id, snippet: { title: v.title, description: v.description, publishedAt: v.publishedAt }, status: { privacyStatus: v.privacy ?? 'public' }, statistics: { viewCount: String(v.views) } })),
  });
};

async function pass(dir: string, w: FakeWorld, now: Date) {
  const yt = fakeYouTube(w, refreshFrom(w));
  const client = createYouTubeClient({ key: 'fixture-key', fetch: yt.fetch, sleep: async () => {}, random: () => 0 });
  const result = await runCensus({ client, queries: ['free robux executor'], controlQueries: [], outDir: join(dir, 'public'), runsDir: join(dir, 'runs-private'), now, cohortSeed: 11 });
  return { result, client, yt };
}

test('the census draws the cohort once, then refreshes it with part=status only, asking nothing twice', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'baitline-cohort-'));
  try {
    const w = cohortWorld();
    const first = await pass(dir, w, new Date(T0));
    assert.deepEqual([first.result.cohort?.drawn, first.result.cohort?.size], [true, 24]);
    assert.deepEqual([first.client.stats.searches, first.client.stats.units], [1, 1 + 1], 'drawing costs nothing: the search just saw every video');
    const path = join(dir, 'runs-private', 'removal-cohort.json');
    const c0 = JSON.parse(readFileSync(path, 'utf8'));
    assert.deepEqual(c0.population, { lure: 12, suspicious: 0, clean: 12 });
    assert.equal(c0.drawnAt, at(0));
    assert.ok(!existsSync(join(dir, 'public', 'removal-cohort.json')), 'the cohort is private');
    // New lures carry their views at the first flag.
    const tracker = JSON.parse(readFileSync(join(dir, 'runs-private', 'tracker.json'), 'utf8'));
    assert.equal(tracker.videos[id('fxLu', 3)].firstViews, 1003);

    // 12 hours later: the search returns 16 videos; of the rest, one lure and two clean videos are gone.
    w.search['free robux executor'] = w.videos.slice(4, 20).map((v) => v.id);
    for (const k of [id('fxLu', 0), id('fxCl', 10), id('fxCl', 11)]) w.videos.find((v) => v.id === k)!.privacy = 'gone';
    const second = await pass(dir, w, new Date(T0 + DAY / 2));
    const k = second.result.cohort!.check!;
    assert.deepEqual(k, { asked: 4, settledFree: 20, up: 21, removed: 3, reopened: 0, unchecked: 0 });
    const statusCalls = second.yt.calls.filter((call) => call.endpoint === 'videos' && call.params.part === 'status');
    assert.equal(statusCalls.length, 1, 'one call for the ids nobody had settled');
    assert.deepEqual(statusCalls[0].params.id.split(',').sort(), [id('fxCl', 8), id('fxCl', 9), id('fxCl', 10), id('fxCl', 11)].sort());
    assert.deepEqual([second.client.stats.searches, second.client.stats.units], [1, 1 + 1 + 1 + 1], 'details, channels, tracker refresh, cohort refresh');
    const c1 = JSON.parse(readFileSync(path, 'utf8'));
    assert.equal(c1.videos[id('fxLu', 0)].removedAt, at(0.5));
    assert.equal(c1.videos[id('fxCl', 11)].removedAt, at(0.5));
    assert.equal(c1.videos[id('fxCl', 5)].lastAlive, at(0.5));
    assert.equal(c1.drawnAt, at(0), 'the cohort is never drawn again');

    // After 28 days the cohort is no longer refreshed or rewritten.
    const before = readFileSync(path, 'utf8');
    const late = await pass(dir, w, new Date(T0 + (COHORT_FOLLOW_DAYS + 1) * DAY));
    assert.deepEqual([late.result.cohort?.followed, late.result.cohort?.check], [false, null]);
    assert.equal(late.yt.calls.filter((call) => call.params.part === 'status').length, 0);
    assert.equal(readFileSync(path, 'utf8'), before);

    // survival.ts publishes the counts (removals.json), never the cohort.
    const root = join(dir, 'root');
    mkdirSync(join(root, 'data', 'public'), { recursive: true });
    mkdirSync(join(root, 'data', 'runs-private'), { recursive: true });
    writeFileSync(join(root, 'data', 'runs-private', 'removal-cohort.json'), before);
    const r = spawnSync(process.execPath, [join(ROOT, 'analysis', 'survival.ts')], { cwd: root, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    const text = readFileSync(join(root, 'data', 'public', 'removals.json'), 'utf8');
    assert.doesNotMatch(text + r.stdout, /fxLu|fxCl/, 'no video id in removals.json or in the log');
    assert.equal(JSON.parse(text).groups[0].removed, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('without a cohort, survival.ts leaves removals.json as it is (a fresh clone, a lost cache)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'baitline-cohort-none-'));
  try {
    mkdirSync(join(dir, 'data', 'public'), { recursive: true });
    const kept = JSON.stringify({ run: '2026-12-21T0617', groups: [] }, null, 1);
    writeFileSync(join(dir, 'data', 'public', 'removals.json'), kept);
    const r = spawnSync(process.execPath, [join(ROOT, 'analysis', 'survival.ts')], { cwd: dir, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(readFileSync(join(dir, 'data', 'public', 'removals.json'), 'utf8'), kept);
    rmSync(join(dir, 'data', 'public', 'removals.json'));
    assert.equal(spawnSync(process.execPath, [join(ROOT, 'analysis', 'survival.ts')], { cwd: dir, encoding: 'utf8' }).status, 0);
    assert.ok(!existsSync(join(dir, 'data', 'public', 'removals.json')), 'no cohort, no file');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// --- the report experiment and the channels ------------------------------------------------------------------------

/** 20 lures of 5 channels (fxL0–3 on channel k0, fxL4–7 on k1...), 10 suspicious and 10 clean videos on channels of
 *  their own. */
const channelRows = () =>
  rows(20, 10, 10).map((r) => ({ ...r, channelKey: r.id.startsWith('fxL') ? `k${Math.floor(Number(r.id.slice(3)) / 4)}` : `own-${r.id}` }));

test('the draw marks the lures of the report experiment by census key, and the other videos of their channels', () => {
  const reportedKeys = new Set([lureHash(id('fxL', 0)), lureHash(id('fxL', 9)), lureHash('fxNotInRun0'), 'ffffffffffffffff']);
  const c = drawCohort(channelRows(), { stamp: at(0), run: 'r', querySet: 'q2', seed: 5, reportedKeys });
  const v = (k: string) => c.videos[k];
  assert.equal(v(id('fxL', 0)).reported, true);
  assert.equal(v(id('fxL', 9)).reported, true);
  assert.deepEqual([1, 2, 3].map((i) => v(id('fxL', i)).sameChannelAsReported), [true, true, true], 'the rest of channel k0');
  assert.deepEqual([8, 10, 11].map((i) => v(id('fxL', i)).sameChannelAsReported), [true, true, true], 'the rest of channel k2');
  assert.ok(!v(id('fxL', 4)).reported && !v(id('fxL', 4)).sameChannelAsReported, 'channel k1 has no reported lure');
  assert.equal(v(id('fxL', 4)).channel, 'k1', 'the drawing run\'s channel key is kept, for the clustered intervals');
  assert.deepEqual(c.reportExperiment, { keys: 4, inRun: 2, channels: 2 });
  // The sample itself does not depend on the list.
  assert.deepEqual(Object.keys(c.videos).sort(), Object.keys(drawCohort(channelRows(), { stamp: at(0), run: 'r', querySet: 'q2', seed: 5 }).videos).sort());
});

test('removals.json leaves out exactly the reported lures, the channels of reported lures in its sensitivity line, and clusters by channel', () => {
  const c = drawCohort(channelRows(), { stamp: at(0), run: '2026-12-21T0617', querySet: 'q2', seed: 5, reportedKeys: new Set([lureHash(id('fxL', 0))]) });
  // Channel k0 (fxL0–3) is closed on day 3: the reported lure and the three others with it. k4 (fxL16–19) loses all
  // four on day 5. Nothing else goes.
  for (const v of Object.values(c.videos)) v.lastAlive = at(8);
  for (const i of [0, 1, 2, 3]) Object.assign(c.videos[id('fxL', i)], { removedAt: at(3), lastAlive: at(2.5) });
  for (const i of [16, 17, 18, 19]) Object.assign(c.videos[id('fxL', i)], { removedAt: at(5), lastAlive: at(4.5) });
  c.updatedAt = at(8);
  const r = buildRemovals(c);
  const lure = r.groups.find((g) => g.group === 'lure')!;
  assert.equal(r.reported.excluded, 1, 'the reported lure is never counted');
  assert.deepEqual([lure.followed, lure.channels, lure.removed], [19, 5, 7]);
  const d7 = lure.byDay[0]!;
  assert.deepEqual([d7.removed, d7.of, d7.channels], [7, 19, 5]);
  // Removals come in whole channels, so the interval is far wider than for 7 independent videos of 19.
  const naive = clopperPearson(7, 19);
  assert.ok(d7.ci95![1] - d7.ci95![0] > naive[1] - naive[0] + 0.1, `${d7.ci95} against ${naive}`);
  assert.ok(d7.effectiveN! >= 5 && d7.effectiveN! < 19);
  // The sensitivity line also leaves out the three other lures of the reported lure's channel.
  const s = r.sensitivity.lureWithoutReportedChannels;
  assert.deepEqual([s.excluded, s.followed, s.removed], [3, 16, 4]);
  assert.equal(r.reported.sameChannelLures, 3);
  // A list published after the draw is applied too: lureHash of fxL16 makes it reported, and k4 the same channel.
  const later = buildRemovals(drawCohort(channelRows(), { stamp: at(0), run: 'r', querySet: 'q2', seed: 5 }), { reportedKeys: new Set([lureHash(id('fxL', 16))]) });
  assert.deepEqual([later.reported.excluded, later.sensitivity.lureWithoutReportedChannels.excluded], [1, 3]);
  const text = JSON.stringify(r);
  assert.doesNotMatch(text, /fxL|"k\d"|own-/, 'no video id and no channel key');
});

test('the census draws the cohort with the census keys that reports.json publishes next to latest.json', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'baitline-cohort-reported-'));
  try {
    mkdirSync(join(dir, 'public'), { recursive: true });
    writeFileSync(join(dir, 'public', 'reports.json'), JSON.stringify({ censusKeys: { keys: [lureHash(id('fxLu', 2)), 'not-a-key'] } }));
    await pass(dir, cohortWorld(), new Date(T0));
    const c = JSON.parse(readFileSync(join(dir, 'runs-private', 'removal-cohort.json'), 'utf8'));
    assert.equal(c.videos[id('fxLu', 2)].reported, true);
    // Every lure of the fixture is on one channel: all the others share it.
    assert.equal(Object.entries<any>(c.videos).filter(([k, v]) => k.startsWith('fxLu') && v.sameChannelAsReported).length, 11);
    assert.ok(Object.values<any>(c.videos).every((v) => /^[0-9a-f]{16}$/.test(v.channel)), 'a salted key, never a channel id');
    assert.deepEqual(c.reportExperiment, { keys: 1, inRun: 1, channels: 1 });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

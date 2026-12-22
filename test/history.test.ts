// History lines, signal sets and the 30-day retention of the private run files (analysis/history-lib.ts), in temp
// folders.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  aggregateRun,
  expiredRuns,
  fillPublished,
  formatHistory,
  mergeHistory,
  querySetChanges,
  runTime,
  signalSetChanges,
  updateHistory,
  type RunAggregate,
} from '../analysis/history-lib.ts';
import { lureHash } from '../census/lib.ts';

const ROOT = join(import.meta.dirname, '..');
const FIXTURE = join(import.meta.dirname, 'fixtures', 'run-2026-12-20T1147.pseudo.json');
const DAY = 864e5;
const NOW = Date.parse('2027-01-25T12:00:00Z');

test('the aggregate of the 20 Dec 2026 run matches its published summary, and that run was scored with set v1 and searched with q1.1', () => {
  const fixture = JSON.parse(readFileSync(FIXTURE, 'utf8'));
  const a = aggregateRun('2026-12-20T1147', fixture);
  // The fixture rounds each video's views (two significant figures) and documents the exact total of the run.
  assert.ok(Math.abs(a.viewsOnLures - fixture.viewsOnLures) / fixture.viewsOnLures < 0.005, `${a.viewsOnLures}`);
  assert.deepEqual({ ...a, viewsOnLures: fixture.viewsOnLures }, {
    run: '2026-12-20T1147',
    date: '2026-12-20T11:47:33.015Z',
    signalSet: 'v1',
    querySet: 'q1.1',
    queries: 15,
    videosSeen: 651,
    lures: 139,
    suspicious: 174,
    viewsOnLures: 1104419,
    lureChannels: 82,
    sharedDestinations: 6,
    control: { videos: 247, flaggedAsLure: 2 },
  });
});

test('runs from before the control group count every row as census and have no control line', () => {
  const a = aggregateRun('2026-12-20T1135', {
    generatedAt: '2026-12-20T11:35:10.651Z',
    queries: ['q'],
    videos: [
      { verdict: 'lure', views: 10, channelId: 'a' },
      { verdict: 'suspicious', views: 5, channelId: 'b' },
      { verdict: 'clean', views: 1, channelId: 'c' },
    ],
  });
  assert.equal(a.videosSeen, 3);
  assert.equal(a.lures, 1);
  assert.equal(a.control, null);
});

test('a run counts channels by their run key, and records the signal set it was scored with', () => {
  const a = aggregateRun('r', {
    generatedAt: 'g',
    signalSet: 'v2.1',
    videos: [
      { group: 'census', verdict: 'lure', views: 1, channelKey: 'k1', destinations: [{ key: 'd' }] },
      { group: 'census', verdict: 'lure', views: 1, channelKey: 'k1', destinations: [{ key: 'd' }] },
      { group: 'census', verdict: 'lure', views: 1, channelKey: 'k2', destinations: [{ key: 'd' }] },
    ],
  });
  assert.equal(a.signalSet, 'v2.1');
  assert.equal(a.lureChannels, 2);
  assert.equal(a.sharedDestinations, 1);
});

const line = (run: string, lures = 1, signalSet = 'v1', querySet = 'q1.1'): RunAggregate => ({
  run,
  date: `${run.slice(0, 10)}T${run.slice(11, 13)}:${run.slice(13, 15)}:00.000Z`,
  signalSet,
  querySet,
  queries: 1,
  videosSeen: 10,
  lures,
  suspicious: 0,
  viewsOnLures: 0,
  lureChannels: 1,
  sharedDestinations: 0,
  control: null,
});

test('merging keeps lines of deleted runs and recomputes the others, in run order; old lines without a set are v1', () => {
  const old = { ...line('2026-11-01T0617', 5) } as Partial<RunAggregate>;
  delete old.signalSet;
  delete old.querySet;
  const merged = mergeHistory([old, line('2026-12-01T0617', 1)], [line('2026-12-01T0617', 2), line('2026-11-20T0617')]);
  assert.deepEqual(merged.map((a) => [a.run, a.lures, a.signalSet]), [['2026-11-01T0617', 5, 'v1'], ['2026-11-20T0617', 1, 'v1'], ['2026-12-01T0617', 2, 'v1']]);
  assert.deepEqual(Object.keys(merged[0]), Object.keys(line('x')), 'fields in a fixed order');
  // Only its run file could tell which searches a line came from: without it, the query set is unknown, not guessed.
  assert.equal(merged[0].querySet, 'unknown');
  assert.equal(merged[1].querySet, 'q1.1');
});

test('every run records its query set; runs from before the field get it from their own lists', () => {
  const fixture = JSON.parse(readFileSync(FIXTURE, 'utf8'));
  // Run 2026-12-20T1135 had the 15 English searches and no control group; run 2026-12-20T1147 added it.
  assert.equal(aggregateRun('2026-12-20T1135', { generatedAt: 'g', queries: fixture.queries, videos: [] }).querySet, 'q1');
  assert.equal(aggregateRun('2026-12-20T1147', { generatedAt: 'g', queries: fixture.queries, controlQueries: fixture.controlQueries, videos: [] }).querySet, 'q1.1');
  // A run that recorded its query set keeps it; a run without its lists is unknown.
  assert.equal(aggregateRun('r', { generatedAt: 'g', querySet: 'q2', queries: ['other'], videos: [] }).querySet, 'q2');
  assert.equal(aggregateRun('r', { generatedAt: 'g', videos: [] }).querySet, 'unknown');
});

test('a line says the country its searches were asked as only when the run named one, and then the note explains it', () => {
  const file = { generatedAt: '2026-12-23T10:23:00.000Z', querySet: 'q2', signalSet: 'v3.0', videos: [] };
  assert.equal(aggregateRun('2026-12-23T1023', { ...file, region: 'US' }).region, 'US');
  assert.ok(!('region' in aggregateRun('2026-12-22T0650', file)), 'older lines stay as they were');
  // A kept line of a run already deleted keeps its country too.
  assert.equal(mergeHistory([aggregateRun('2026-12-23T1023', { ...file, region: 'US' })], [])[0].region, 'US');
  const { dir, pub, priv } = folder([]);
  try {
    writeFileSync(join(priv, '2026-12-22T0650.json'), JSON.stringify({ ...file, generatedAt: '2026-12-22T06:50:00.000Z' }));
    assert.doesNotMatch(updateHistory({ dir: pub, runsDir: priv, now: NOW, dryRun: true }).history.note, /country/);
    writeFileSync(join(priv, '2026-12-23T1023.json'), JSON.stringify({ ...file, region: 'US' }));
    assert.match(updateHistory({ dir: pub, runsDir: priv, now: NOW, dryRun: true }).history.note, /region is the country the searches were asked as/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a change of searches is marked where it happens, like a change of rules, and is written into history.json', () => {
  const runs = [line('2026-12-20T1135', 141, 'v1', 'q1'), line('2026-12-20T1147', 139, 'v1', 'q1.1'), line('2026-12-20T1600', 180, 'v2.2', 'q2'), line('2026-12-21T0617', 181, 'v2.2', 'q2')];
  assert.deepEqual(querySetChanges(runs), [
    { run: '2026-12-20T1147', date: runs[1].date, from: 'q1', to: 'q1.1' },
    { run: '2026-12-20T1600', date: runs[2].date, from: 'q1.1', to: 'q2' },
  ]);
  assert.deepEqual(signalSetChanges(runs), [{ run: '2026-12-20T1600', date: runs[2].date, from: 'v1', to: 'v2.2' }]);
  const parsed = JSON.parse(formatHistory({ updatedAt: 'u', retentionDays: 30, note: 'n', signalSetChanges: signalSetChanges(runs), querySetChanges: querySetChanges(runs), runs }));
  assert.deepEqual(Object.keys(parsed), ['updatedAt', 'retentionDays', 'note', 'signalSetChanges', 'querySetChanges', 'runs']);
  assert.equal(parsed.querySetChanges.length, 2);
  assert.deepEqual(parsed.runs.map((r: RunAggregate) => r.querySet), ['q1', 'q1.1', 'q2', 'q2']);
});

test('updateHistory writes the query set of every line and the list of its changes', () => {
  const dir = mkdtempSync(join(tmpdir(), 'baitline-history-'));
  try {
    const pub = join(dir, 'public');
    const priv = join(dir, 'runs-private');
    mkdirSync(pub);
    mkdirSync(priv);
    const fixture = JSON.parse(readFileSync(FIXTURE, 'utf8'));
    const videos = [{ group: 'census', verdict: 'lure', views: 1, channelKey: 'c', destinations: [] }];
    const at = (d: number) => new Date(NOW - d * DAY).toISOString();
    writeFileSync(join(priv, '2027-01-20T0617.json'), JSON.stringify({ generatedAt: at(5), queries: fixture.queries, controlQueries: fixture.controlQueries, videos }));
    writeFileSync(join(priv, '2027-01-24T0617.json'), JSON.stringify({ generatedAt: at(1), queries: ['x'], controlQueries: [], querySet: 'q2', signalSet: 'v2.2', videos }));
    const r = updateHistory({ dir: pub, runsDir: priv, now: NOW });
    assert.deepEqual(r.history.querySetChanges, [{ run: '2027-01-24T0617', date: at(1), from: 'q1.1', to: 'q2' }]);
    const written = JSON.parse(readFileSync(join(pub, 'history.json'), 'utf8'));
    assert.deepEqual(written.querySetChanges, r.history.querySetChanges);
    assert.match(written.note, /querySet/);
    for (const l of written.runs) assert.equal(typeof l.querySet, 'string');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a change of signal set is marked where it happens, so it is never drawn as a trend', () => {
  const runs = [line('2026-12-20T1147', 139, 'v1'), line('2026-12-20T1817', 180, 'v2.1'), line('2026-12-21T0617', 181, 'v2.1')];
  assert.deepEqual(signalSetChanges(runs), [{ run: '2026-12-20T1817', date: runs[1].date, from: 'v1', to: 'v2.1' }]);
  assert.deepEqual(signalSetChanges(runs.slice(1)), []);
});

test('a run expires after 30 days, and never while its line is missing from the history', () => {
  const runs = [{ run: '2026-12-20T1135' }, { run: '2026-12-27T0617' }, { run: '2027-01-20T0617' }];
  assert.equal(runTime('2026-12-20T1135'), Date.parse('2026-12-20T11:35:00Z'));
  assert.deepEqual(expiredRuns(runs, runs.map((r) => line(r.run)), NOW), ['2026-12-20T1135']);
  assert.deepEqual(expiredRuns(runs, [], NOW), []);
  // Exactly 30 days is not older than 30 days.
  assert.deepEqual(expiredRuns([{ run: 'x', date: new Date(NOW - 30 * DAY).toISOString() }], [line('x')], NOW), []);
});

test('the history file is valid JSON with one run per line and the list of signal set changes', () => {
  const runs = [line('2026-12-20T1135'), line('2026-12-20T1147', 1, 'v2.1')];
  const text = formatHistory({ updatedAt: 'u', retentionDays: 30, note: 'n', signalSetChanges: signalSetChanges(runs), querySetChanges: [], runs });
  const parsed = JSON.parse(text);
  assert.equal(parsed.runs.length, 2);
  assert.equal(parsed.signalSetChanges[0].to, 'v2.1');
  assert.equal(text.trim().split('\n').length, 4);
});

function folder(runs: { name: string; ageDays: number }[]) {
  const dir = mkdtempSync(join(tmpdir(), 'baitline-history-'));
  const pub = join(dir, 'public');
  const priv = join(dir, 'runs-private');
  mkdirSync(pub);
  mkdirSync(priv);
  for (const r of runs) {
    const generatedAt = new Date(NOW - r.ageDays * DAY).toISOString();
    const videos = [{ group: 'census', verdict: 'lure', views: r.ageDays, channelKey: 'c', destinations: [] }];
    writeFileSync(join(priv, `${r.name}.json`), JSON.stringify({ generatedAt, queries: ['q'], controlQueries: [], signalSet: 'v2.1', videos }));
  }
  writeFileSync(join(priv, 'tracker.json'), JSON.stringify({ updatedAt: new Date(NOW - DAY).toISOString(), videos: {} }));
  return { dir, pub, priv };
}

test('retention deletes old private run files only after their line is in history.json, and running it again changes nothing', () => {
  const { dir, pub, priv } = folder([
    { name: '2026-12-10T0617', ageDays: 46 },
    { name: '2026-12-24T0617', ageDays: 32 },
    { name: '2027-01-24T0617', ageDays: 1 },
  ]);
  try {
    const first = updateHistory({ dir: pub, runsDir: priv, now: NOW });
    assert.deepEqual(first.deleted, ['2026-12-10T0617', '2026-12-24T0617']);
    assert.deepEqual(readdirSync(priv).sort(), ['2027-01-24T0617.json', 'tracker.json'], 'the tracker beside the runs is never taken for one');
    const h1 = readFileSync(join(pub, 'history.json'), 'utf8');
    assert.deepEqual(JSON.parse(h1).runs.map((a: RunAggregate) => [a.run, a.viewsOnLures, a.signalSet]), [
      ['2026-12-10T0617', 46, 'v2.1'],
      ['2026-12-24T0617', 32, 'v2.1'],
      ['2027-01-24T0617', 1, 'v2.1'],
    ]);
    assert.equal(first.staleTrackerDays, null);

    const second = updateHistory({ dir: pub, runsDir: priv, now: NOW });
    assert.deepEqual(second.deleted, []);
    assert.equal(readFileSync(join(pub, 'history.json'), 'utf8'), h1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a missing or empty run folder is fine: the history keeps its lines', () => {
  const { dir, pub } = folder([]);
  try {
    writeFileSync(join(pub, 'history.json'), formatHistory({ updatedAt: 'u', retentionDays: 30, note: 'n', signalSetChanges: [], querySetChanges: [], runs: [line('2026-12-20T1147', 139)] }));
    const r = updateHistory({ dir: pub, runsDir: join(dir, 'does-not-exist'), now: NOW });
    assert.deepEqual(r.history.runs.map((a) => a.run), ['2026-12-20T1147']);
    assert.deepEqual(r.deleted, []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a dry run writes the history but deletes nothing; a stale tracker is reported', () => {
  const { dir, pub, priv } = folder([{ name: '2026-12-10T0617', ageDays: 46 }]);
  try {
    writeFileSync(join(priv, 'tracker.json'), JSON.stringify({ updatedAt: new Date(NOW - 40 * DAY).toISOString(), videos: {} }));
    const r = updateHistory({ dir: pub, runsDir: priv, now: NOW, dryRun: true });
    assert.deepEqual(r.deleted, ['2026-12-10T0617']);
    assert.deepEqual(readdirSync(priv).sort(), ['2026-12-10T0617.json', 'tracker.json']);
    assert.equal(r.staleTrackerDays, 40);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the tracker loses channel ids, and the views of lures not seen public for 30 days; latest.json loses its plain ids', () => {
  const { dir, pub, priv } = folder([]);
  try {
    const old = { firstSeen: 'f', lastAlive: new Date(NOW - 31 * DAY).toISOString(), removedAt: new Date(NOW - 30.5 * DAY).toISOString(), views: 9, channelId: 'UCfixture', signals: ['file_host'] };
    const up = { firstSeen: 'f', lastAlive: new Date(NOW - DAY).toISOString(), removedAt: null, views: 7, channelId: 'UCfixture', signals: ['file_host'] };
    writeFileSync(join(priv, 'tracker.json'), JSON.stringify({ updatedAt: new Date(NOW - DAY).toISOString(), videos: { old, up } }, null, 1));
    writeFileSync(join(pub, 'latest.json'), JSON.stringify({ generatedAt: 'g', liveLureIds: ['up'] }, null, 1));
    const r = updateHistory({ dir: pub, runsDir: priv, now: NOW });
    assert.equal(r.droppedViews, 1);
    assert.equal(r.latestUpgraded, true);
    const t = JSON.parse(readFileSync(join(priv, 'tracker.json'), 'utf8')).videos;
    assert.deepEqual(t.old, { firstSeen: 'f', lastAlive: old.lastAlive, removedAt: old.removedAt, signals: ['file_host'], signalSet: 'v1', family: 'cheats' });
    assert.equal(t.up.views, 7);
    assert.ok(!('channelId' in t.up));
    assert.deepEqual(JSON.parse(readFileSync(join(pub, 'latest.json'), 'utf8')), { generatedAt: 'g', liveLureHashes: [lureHash('up')], signalSet: 'v1', region: null });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the summaries of both families are brought to the same form, so a new field in one never leaves the other behind', () => {
  const { dir, pub, priv } = folder([]);
  try {
    const now = { generatedAt: 'g', signalSet: 'v3.0', region: 'US' };
    writeFileSync(join(pub, 'latest.json'), JSON.stringify(now));
    writeFileSync(join(pub, 'latest-downloads.json'), JSON.stringify({ generatedAt: 'f', signalSet: 'v3.0', family: 'downloads' }));
    const dry = updateHistory({ dir: pub, runsDir: priv, now: NOW, dryRun: true });
    assert.deepEqual([dry.latestUpgraded, JSON.parse(readFileSync(join(pub, 'latest-downloads.json'), 'utf8')).region], [true, undefined], 'a dry run writes no summary');
    assert.equal(updateHistory({ dir: pub, runsDir: priv, now: NOW }).latestUpgraded, true);
    assert.equal(JSON.parse(readFileSync(join(pub, 'latest-downloads.json'), 'utf8')).region, null);
    assert.deepEqual(JSON.parse(readFileSync(join(pub, 'latest.json'), 'utf8')), now, 'one already in its form is left alone');
    assert.equal(updateHistory({ dir: pub, runsDir: priv, now: NOW }).latestUpgraded, false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('publication dates move into the tracker before the run files that held them are deleted', () => {
  const tracked = { a: { firstSeen: 'x' }, b: { firstSeen: 'x', published: '2026-11-02T00:00:00Z' } } as Record<string, { published?: string; firstSeen: string }>;
  assert.equal(fillPublished(tracked, [{ id: 'a', published: '2026-11-01T00:00:00Z' }, { id: 'b', published: 'other' }, { id: 'zz', published: 'y' }]), 1);
  assert.equal(tracked.a.published, '2026-11-01T00:00:00Z');
  assert.equal(tracked.b.published, '2026-11-02T00:00:00Z', 'a date already there is kept');

  // End to end: after the retention deleted the only run, survival.ts still knows when the lure was published.
  const dir = mkdtempSync(join(tmpdir(), 'baitline-history-'));
  try {
    const pub = join(dir, 'data', 'public');
    const priv = join(dir, 'data', 'runs-private');
    mkdirSync(pub, { recursive: true });
    mkdirSync(priv, { recursive: true });
    const seen = new Date(NOW - 40 * DAY).toISOString();
    const row = { id: 'fxLure00001', group: 'census', verdict: 'lure', views: 9, channelKey: 'c', published: new Date(NOW - 50 * DAY).toISOString(), destinations: [] };
    writeFileSync(join(priv, '2026-12-16T1200.json'), JSON.stringify({ generatedAt: seen, queries: ['q'], videos: [row] }));
    const lure = { firstSeen: seen, lastAlive: seen, removedAt: new Date(NOW - 2 * DAY).toISOString(), views: 9, signals: [] };
    writeFileSync(join(priv, 'tracker.json'), JSON.stringify({ updatedAt: new Date(NOW - DAY).toISOString(), videos: { fxLure00001: lure } }));

    const r = updateHistory({ dir: pub, runsDir: priv, now: NOW });
    assert.equal(r.filledPublished, 1);
    assert.deepEqual(r.deleted, ['2026-12-16T1200']);
    const survival = spawnSync(process.execPath, [join(ROOT, 'analysis', 'survival.ts')], { cwd: dir, encoding: 'utf8' });
    assert.equal(survival.status, 0, survival.stderr);
    const out = JSON.parse(readFileSync(join(pub, 'survival.json'), 'utf8'));
    assert.equal(out.missingPublishDate, 0);
    assert.equal(out.removed, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the analysis scripts run on a fresh checkout with no run file at all', () => {
  const dir = mkdtempSync(join(tmpdir(), 'baitline-fresh-'));
  try {
    const pub = join(dir, 'data', 'public');
    mkdirSync(pub, { recursive: true });
    // No tracker and no run file: both are private, so a fresh checkout (or a lost cache) has neither.
    for (const script of ['history.ts', 'survival.ts', 'network.ts', 'week.ts', 'claims.ts']) {
      const r = spawnSync(process.execPath, [join(ROOT, 'analysis', script)], { cwd: dir, encoding: 'utf8' });
      assert.equal(r.status, 0, `${script}: ${r.stderr}`);
    }
    assert.ok(existsSync(join(pub, 'history.json')));
    assert.equal(JSON.parse(readFileSync(join(pub, 'network.json'), 'utf8')).lureVideos, 0);
    assert.equal(JSON.parse(readFileSync(join(pub, 'week.json'), 'utf8')).lure, null);
    const survival = JSON.parse(readFileSync(join(pub, 'survival.json'), 'utf8'));
    assert.deepEqual([survival.tracked, survival.trackingSince], [0, null]);
    assert.ok(existsSync(join(pub, 'claims.json')));
    assert.ok(!existsSync(join(pub, 'tracker.json')), 'nothing writes a tracker into data/public');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

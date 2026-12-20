// History lines and the 30-day retention of run files (analysis/history-lib.ts), in temp folders.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { aggregateRun, expiredRuns, fillPublished, formatHistory, mergeHistory, runTime, updateHistory, type RunAggregate } from '../analysis/history-lib.ts';

const FIXTURE = join(import.meta.dirname, 'fixtures', 'run-2026-12-20T1147.pseudo.json');
const DAY = 864e5;
const NOW = Date.parse('2027-01-25T12:00:00Z');

test('the aggregate of the 20 Dec 2026 run matches its published summary', () => {
  const a = aggregateRun('2026-12-20T1147', JSON.parse(readFileSync(FIXTURE, 'utf8')));
  assert.deepEqual(a, {
    run: '2026-12-20T1147',
    date: '2026-12-20T11:47:33.015Z',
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

const line = (run: string, lures = 1): RunAggregate => ({
  run,
  date: `${run.slice(0, 10)}T${run.slice(11, 13)}:${run.slice(13, 15)}:00.000Z`,
  queries: 1,
  videosSeen: 10,
  lures,
  suspicious: 0,
  viewsOnLures: 0,
  lureChannels: 1,
  sharedDestinations: 0,
  control: null,
});

test('merging keeps lines of deleted runs and recomputes the others, in run order', () => {
  const merged = mergeHistory([line('2026-11-01T0617', 5), line('2026-12-01T0617', 1)], [line('2026-12-01T0617', 2), line('2026-11-20T0617')]);
  assert.deepEqual(merged.map((a) => [a.run, a.lures]), [['2026-11-01T0617', 5], ['2026-11-20T0617', 1], ['2026-12-01T0617', 2]]);
});

test('a run expires after 30 days, and never while its line is missing from the history', () => {
  const runs = [{ run: '2026-12-20T1135' }, { run: '2026-12-27T0617' }, { run: '2027-01-20T0617' }];
  assert.equal(runTime('2026-12-20T1135'), Date.parse('2026-12-20T11:35:00Z'));
  assert.deepEqual(expiredRuns(runs, runs.map((r) => line(r.run)), NOW), ['2026-12-20T1135']);
  assert.deepEqual(expiredRuns(runs, [], NOW), []);
  // Exactly 30 days is not older than 30 days.
  assert.deepEqual(expiredRuns([{ run: 'x', date: new Date(NOW - 30 * DAY).toISOString() }], [line('x')], NOW), []);
});

test('the history file is valid JSON with one run per line', () => {
  const text = formatHistory({ updatedAt: 'u', retentionDays: 30, note: 'n', runs: [line('2026-12-20T1135'), line('2026-12-20T1147')] });
  const parsed = JSON.parse(text);
  assert.equal(parsed.runs.length, 2);
  assert.equal(text.trim().split('\n').length, 4);
});

function folder(runs: { name: string; ageDays: number }[]) {
  const dir = mkdtempSync(join(tmpdir(), 'baitline-history-'));
  mkdirSync(join(dir, 'runs'));
  for (const r of runs) {
    const generatedAt = new Date(NOW - r.ageDays * DAY).toISOString();
    const videos = [{ group: 'census', verdict: 'lure', views: r.ageDays, channelId: 'c', destinations: [] }];
    writeFileSync(join(dir, 'runs', `${r.name}.json`), JSON.stringify({ generatedAt, queries: ['q'], controlQueries: [], videos }));
  }
  writeFileSync(join(dir, 'tracker.json'), JSON.stringify({ updatedAt: new Date(NOW - DAY).toISOString(), videos: {} }));
  return dir;
}

test('retention deletes old run files only after their line is in history.json, and running it again changes nothing', () => {
  const dir = folder([
    { name: '2026-12-10T0617', ageDays: 46 },
    { name: '2026-12-24T0617', ageDays: 32 },
    { name: '2027-01-24T0617', ageDays: 1 },
  ]);
  try {
    const first = updateHistory({ dir, now: NOW });
    assert.deepEqual(first.deleted, ['2026-12-10T0617', '2026-12-24T0617']);
    assert.deepEqual(readdirSync(join(dir, 'runs')), ['2027-01-24T0617.json']);
    const h1 = readFileSync(join(dir, 'history.json'), 'utf8');
    assert.deepEqual(JSON.parse(h1).runs.map((a: RunAggregate) => [a.run, a.viewsOnLures]), [
      ['2026-12-10T0617', 46],
      ['2026-12-24T0617', 32],
      ['2027-01-24T0617', 1],
    ]);
    assert.equal(first.staleTrackerDays, null);

    const second = updateHistory({ dir, now: NOW });
    assert.deepEqual(second.deleted, []);
    assert.equal(readFileSync(join(dir, 'history.json'), 'utf8'), h1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a dry run writes the history but deletes nothing; a stale tracker is reported', () => {
  const dir = folder([{ name: '2026-12-10T0617', ageDays: 46 }]);
  try {
    writeFileSync(join(dir, 'tracker.json'), JSON.stringify({ updatedAt: new Date(NOW - 40 * DAY).toISOString(), videos: {} }));
    const r = updateHistory({ dir, now: NOW, dryRun: true });
    assert.deepEqual(r.deleted, ['2026-12-10T0617']);
    assert.deepEqual(readdirSync(join(dir, 'runs')), ['2026-12-10T0617.json']);
    assert.equal(r.staleTrackerDays, 40);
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
    mkdirSync(join(pub, 'runs'), { recursive: true });
    const seen = new Date(NOW - 40 * DAY).toISOString();
    const row = { id: 'fxLure00001', group: 'census', verdict: 'lure', views: 9, channelId: 'c', published: new Date(NOW - 50 * DAY).toISOString(), destinations: [] };
    writeFileSync(join(pub, 'runs', '2026-12-16T1200.json'), JSON.stringify({ generatedAt: seen, queries: ['q'], videos: [row] }));
    const lure = { firstSeen: seen, lastAlive: seen, removedAt: new Date(NOW - 2 * DAY).toISOString(), views: 9, channelId: 'c', signals: [] };
    writeFileSync(join(pub, 'tracker.json'), JSON.stringify({ updatedAt: new Date(NOW - DAY).toISOString(), videos: { fxLure00001: lure } }));

    const r = updateHistory({ dir: pub, now: NOW });
    assert.equal(r.filledPublished, 1);
    assert.deepEqual(r.deleted, ['2026-12-16T1200']);
    const survival = spawnSync(process.execPath, [join(import.meta.dirname, '..', 'analysis', 'survival.ts')], { cwd: dir, encoding: 'utf8' });
    assert.equal(survival.status, 0, survival.stderr);
    const out = JSON.parse(readFileSync(join(pub, 'survival.json'), 'utf8'));
    assert.equal(out.missingPublishDate, 0);
    assert.equal(out.removed, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

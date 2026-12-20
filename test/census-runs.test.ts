// The private folder (census/runs.ts): run files and the tracker side by side in data/runs-private, and what the
// analysis does when the Action's cache that carries them is lost.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RUN_FILE, readTracker, runNames, trackingSince } from '../census/runs.ts';

const ROOT = join(import.meta.dirname, '..');
const DAY = 864e5;
const at = (d: number) => new Date(Date.UTC(2026, 11, 1) + d * DAY).toISOString();

function folder() {
  const dir = mkdtempSync(join(tmpdir(), 'baitline-private-'));
  const pub = join(dir, 'data', 'public');
  const priv = join(dir, 'data', 'runs-private');
  mkdirSync(pub, { recursive: true });
  mkdirSync(priv, { recursive: true });
  return { dir, pub, priv };
}

const run = (script: string, cwd: string) => spawnSync(process.execPath, [join(ROOT, 'analysis', script)], { cwd, encoding: 'utf8' });

test('only files named after a run are runs: the tracker next to them is not', () => {
  const { dir, priv } = folder();
  try {
    for (const f of ['2026-12-20T1147.json', '2026-12-20T1817.json', 'tracker.json', 'notes.json', '.2026-12-20T1147.json.1.tmp']) writeFileSync(join(priv, f), '{"videos":[]}');
    assert.deepEqual(runNames(priv), ['2026-12-20T1147', '2026-12-20T1817']);
    assert.ok(RUN_FILE.test('2027-01-02T0617.json') && !RUN_FILE.test('tracker.json'));
    assert.deepEqual(runNames(join(dir, 'missing')), []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a tracker says since when it tracks: its startedAt, or its earliest first sight', () => {
  const { dir, priv } = folder();
  try {
    assert.equal(readTracker(priv), null, 'no tracker yet');
    writeFileSync(join(priv, 'tracker.json'), JSON.stringify({ updatedAt: at(3), videos: { b: { firstSeen: at(2) }, a: { firstSeen: at(1) } } }));
    const t = readTracker(priv)!;
    assert.equal(trackingSince(t), at(1));
    assert.equal(trackingSince({ ...t, startedAt: at(0) }), at(0));
    assert.equal(trackingSince({ videos: {} }), null);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('survival.ts reads the private tracker and publishes when its tracking began, never the tracker itself', () => {
  const { dir, pub, priv } = folder();
  try {
    const videos = { fxLure00001: { firstSeen: at(1), lastAlive: at(3), removedAt: null, published: at(-5), views: 9, signals: [], signalSet: 'v2.1' } };
    writeFileSync(join(priv, 'tracker.json'), JSON.stringify({ startedAt: at(0.5), updatedAt: at(3), videos }));
    writeFileSync(join(priv, '2026-12-03T0617.json'), JSON.stringify({ generatedAt: at(2), videos: [{ id: 'fxLure00001', published: at(-5) }] }));
    const r = run('survival.ts', dir);
    assert.equal(r.status, 0, r.stderr);
    const text = readFileSync(join(pub, 'survival.json'), 'utf8');
    const out = JSON.parse(text);
    assert.equal(out.trackingSince, at(0.5));
    assert.equal(out.tracked, 1);
    assert.doesNotMatch(text, /fxLure00001/, 'no video id in the published survival');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('after a lost cache (no tracker, no run file) survival.json and network.json stay as they were', () => {
  const { dir, pub, priv } = folder();
  try {
    rmSync(priv, { recursive: true, force: true });
    const survival = JSON.stringify({ generatedAt: at(3), trackingSince: at(0), tracked: 5 }, null, 1);
    const network = JSON.stringify(
      { run: '2026-12-03T0617', generatedAt: new Date().toISOString(), lureVideos: 3, nodes: [], links: [], templates: { clusters: [] }, rounding: { views: 'two significant figures' } },
      null,
      1,
    );
    writeFileSync(join(pub, 'survival.json'), survival);
    writeFileSync(join(pub, 'network.json'), network);
    for (const script of ['survival.ts', 'network.ts']) assert.equal(run(script, dir).status, 0, script);
    assert.equal(readFileSync(join(pub, 'survival.json'), 'utf8'), survival);
    assert.equal(readFileSync(join(pub, 'network.json'), 'utf8'), network);

    // A network.json in the older form (exact views, vendor hosts) is not kept: it is rebuilt empty.
    writeFileSync(join(pub, 'network.json'), JSON.stringify({ run: '2026-12-03T0617', generatedAt: new Date().toISOString(), nodes: [{ host: 'vendor[.]example', views: 12345 }] }));
    assert.equal(run('network.ts', dir).status, 0);
    const rebuilt = JSON.parse(readFileSync(join(pub, 'network.json'), 'utf8'));
    assert.equal(rebuilt.run, null);
    assert.deepEqual(rebuilt.nodes, []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('network.ts takes the newest run file, never the tracker beside it', () => {
  const { dir, pub, priv } = folder();
  try {
    const lure = (id: string, channelKey: string) => ({ id, group: 'census', verdict: 'lure', views: 1, channelKey, destinations: [{ host: 'mediafire[.]com', key: 'k1' }] });
    writeFileSync(join(priv, '2026-12-03T0617.json'), JSON.stringify({ generatedAt: at(2), videos: [lure('fxA00000001', 'a'), lure('fxB00000001', 'b')] }));
    writeFileSync(join(priv, 'tracker.json'), JSON.stringify({ updatedAt: at(2), videos: { fxA00000001: { firstSeen: at(2) } } }));
    const r = run('network.ts', dir);
    assert.equal(r.status, 0, r.stderr);
    const n = JSON.parse(readFileSync(join(pub, 'network.json'), 'utf8'));
    assert.equal(n.run, '2026-12-03T0617');
    assert.equal(n.channelsInSharedClusters, 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

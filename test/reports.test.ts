// The report experiment (analysis/reports-lib.ts and analysis/reports.ts): the 30 most-viewed followed lures, two
// batches drawn in pairs, a private plan, a checklist outside the repository, and public counts that name nothing.
// Made-up ids only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  PLANNED,
  SCHEDULE,
  addDays,
  applyCheck,
  assignBatches,
  checklistMarkdown,
  makePlan,
  pickLures,
  recordBatch,
  reportSummary,
  type ReportPlan,
} from '../analysis/reports-lib.ts';

const ROOT = join(import.meta.dirname, '..');
const id = (i: number) => `fxRep${String(i).padStart(6, '0')}`;
const PLAN_AT = '2026-12-20T18:55:00.000Z';

/** 40 open lures with 100…4,000 views (id i has (i + 1) × 100), one removed and one cleaned with more views. */
function trackerFile() {
  const videos: Record<string, any> = {};
  for (let i = 0; i < 40; i++) videos[id(i)] = { firstSeen: '2026-12-20T11:35:00.000Z', lastAlive: '2026-12-20T15:29:00.000Z', removedAt: null, views: (i + 1) * 100, signals: [], signalSet: 'v2.2' };
  videos[id(90)] = { ...videos[id(0)], removedAt: '2026-12-20T15:29:00.000Z', views: 999999 };
  videos[id(91)] = { ...videos[id(0)], cleanedAt: '2026-12-20T15:29:00.000Z', views: 999998 };
  return { startedAt: '2026-12-20T10:57:00.000Z', updatedAt: '2026-12-20T15:29:00.000Z', videos };
}

const plan = (seed = 42) => makePlan({ tracker: trackerFile(), run: '2026-12-20T1529', runViews: new Map(), seed, now: PLAN_AT, checklist: null });

test('the 30 most-viewed lures the census still follows, never a removed or cleaned one; the run fills missing views', () => {
  const t = trackerFile().videos;
  const picked = pickLures(t, new Map());
  assert.equal(picked.length, PLANNED);
  assert.deepEqual(picked.slice(0, 2).map((p) => p.id), [id(39), id(38)]);
  assert.ok(!picked.some((p) => p.id === id(90) || p.id === id(91)));
  delete t[id(5)].views;
  assert.ok(!pickLures(t, new Map()).some((p) => p.id === id(5)), 'no views anywhere: left out');
  assert.equal(pickLures(t, new Map([[id(5), 1e6]]))[0].id, id(5), 'the run gives the views the tracker lacks');
  // Ties go by id, so the pick depends on nothing else.
  const tie = { b: { views: 5 }, a: { views: 5 }, c: { views: 9 } };
  assert.deepEqual(pickLures(tie, new Map(), 3).map((p) => p.id), ['c', 'a', 'b']);
});

test('batches: each pair of similar views is split by a seeded coin flip, 15 and 15, the same for the same seed', () => {
  const ranked = Array.from({ length: 30 }, (_, i) => ({ id: id(i) }));
  const a = assignBatches(ranked, 42);
  for (let i = 0; i < 30; i += 2) assert.notEqual(a.get(id(i)), a.get(id(i + 1)), `pair ${i / 2 + 1} is split`);
  assert.equal([...a.values()].filter((b) => b === 'A').length, 15);
  assert.deepEqual([...assignBatches(ranked, 42)], [...a]);
  const others = [1, 2, 3, 4, 5].map((s) => JSON.stringify([...assignBatches(ranked, s)]));
  assert.ok(new Set([JSON.stringify([...a]), ...others]).size > 1, 'other seeds give other batches');
  assert.equal(assignBatches(ranked.slice(0, 3), 1).size, 3, 'an odd one out gets its own coin flip');
});

test('a plan numbers each batch by views, keeps the census sighting as the first observation, and rounds views', () => {
  const p = plan();
  assert.equal(p.items.length, 30);
  assert.deepEqual(p.batches.A, { scheduledFor: SCHEDULE.A, reportedOn: null, recordedAt: null });
  assert.deepEqual(p.items.filter((i) => i.batch === 'A').map((i) => i.n), Array.from({ length: 15 }, (_, i) => `A${i + 1}`));
  assert.deepEqual(p.items[0].observations, [{ at: '2026-12-20T15:29:00.000Z', up: true, via: 'census' }]);
  assert.ok(p.items.every((i) => i.reported === null));
  const big = makePlan({ tracker: { videos: { x: { views: 123456, lastAlive: 'l' }, y: { views: 99 } } }, run: null, runViews: new Map(), seed: 1, now: PLAN_AT, checklist: null });
  assert.deepEqual(big.items.map((i) => i.views).sort(), [120000, 99].sort());
});

test('record: a batch on a day, the numbers not reported, and refusals for anything that does not fit', () => {
  const p = plan();
  const now = '2026-12-23T19:00:00.000Z';
  const r = recordBatch(p, 'A', '2026-12-23', ['A2'], { now });
  assert.equal(r.batches.A.reportedOn, '2026-12-23');
  assert.equal(r.items.filter((i) => i.batch === 'A' && i.reported).length, 14);
  assert.equal(r.items.find((i) => i.n === 'A2')!.reported, false);
  assert.ok(r.items.filter((i) => i.batch === 'B').every((i) => i.reported === null));
  assert.equal(p.batches.A.reportedOn, null, 'the input is not modified');
  assert.throws(() => recordBatch(r, 'A', '2026-12-23', [], { now }), /already recorded/);
  assert.doesNotThrow(() => recordBatch(r, 'A', '2026-12-24', [], { now: '2026-12-24T10:00:00.000Z', force: true }));
  assert.throws(() => recordBatch(p, 'C' as any, '2026-12-23', [], { now }), /no batch C/);
  assert.throws(() => recordBatch(p, 'A', '23/12/2026', [], { now }), /--date must be a day/);
  assert.throws(() => recordBatch(p, 'A', '2026-12-28', [], { now }), /in the future/);
  assert.throws(() => recordBatch(p, 'A', '2026-12-19', [], { now }), /before the plan/);
  assert.throws(() => recordBatch(p, 'A', '2026-12-23', ['B1'], { now }), /not in batch A: B1/);
});

test('a check marks public videos up and missing or hidden ones gone; a broken answer marks nothing', () => {
  const p = plan();
  const ids = p.items.map((i) => i.id);
  const items = ids.filter((x) => x !== ids[0] && x !== ids[1]).map((x) => ({ id: x, status: { privacyStatus: 'public' } }));
  items.push({ id: ids[1], status: { privacyStatus: 'private' } });
  const { plan: next, settled, unchecked } = applyCheck(p, [{ ids, items }], '2026-12-23T09:00:00.000Z');
  assert.deepEqual([settled, unchecked], [30, 0]);
  assert.equal(next.items[0].observations.at(-1)!.up, false, 'missing');
  assert.equal(next.items[1].observations.at(-1)!.up, false, 'private');
  assert.equal(next.items[2].observations.at(-1)!.up, true);
  assert.deepEqual(next.checks, [{ at: '2026-12-23T09:00:00.000Z', asked: 30, settled: 30 }]);
  const broken = applyCheck(p, [{ ids, items: [] }], '2026-12-23T09:00:00.000Z');
  assert.deepEqual([broken.settled, broken.unchecked], [0, 30]);
  assert.ok(broken.plan.items.every((i) => i.observations.length === 1));
});

/** A whole experiment: checks on 23 Dec (before A), 26 Dec, 30 Dec (before B), 6 and 13 Jan. */
function experiment(): ReportPlan {
  let p = plan();
  const ids = (b: 'A' | 'B') => p.items.filter((i) => i.batch === b).map((i) => i.id);
  const n = (label: string) => p.items.find((i) => i.n === label)!.id;
  const check = (at: string, gone: string[]) => {
    const all = p.items.map((i) => i.id);
    p = applyCheck(p, [{ ids: all, items: all.filter((x) => !gone.includes(x)).map((x) => ({ id: x, status: { privacyStatus: 'public' } })) }], at).plan;
  };
  let gone = [n('A2'), n('B3')]; // gone before anything was reported
  check('2026-12-23T08:00:00.000Z', gone);
  p = recordBatch(p, 'A', '2026-12-23', ['A2'], { now: '2026-12-23T20:00:00.000Z' });
  gone = [...gone, n('A1')];
  check('2026-12-26T08:00:00.000Z', gone);
  gone = [...gone, n('A4'), n('B5')];
  check('2026-12-30T08:00:00.000Z', gone);
  p = recordBatch(p, 'B', '2026-12-30', ['B3', 'B5'], { now: '2026-12-30T20:00:00.000Z' });
  gone = [...gone, n('B6'), n('A7')];
  check('2027-01-06T08:00:00.000Z', gone);
  gone = [...gone, n('B8')];
  check('2027-01-13T08:00:00.000Z', gone);
  assert.equal(ids('A').length + ids('B').length, 30);
  return p;
}

test('the counts: each batch 7 and 14 days after its report, and the week when only batch A was reported', () => {
  const s = reportSummary(experiment());
  const [a, b] = s.batches;
  assert.deepEqual(
    { reported: a.reported, notReported: a.notReported, goneBeforeReport: a.goneBeforeReport },
    { reported: 14, notReported: 1, goneBeforeReport: 1 },
  );
  assert.deepEqual(a.within7Days, { of: 14, removed: 2, up: 12, unknown: 0 }, 'A1 on 26 Dec, A4 on 30 Dec');
  assert.deepEqual(a.within14Days, { of: 14, removed: 3, up: 11, unknown: 0 }, 'and A7 on 6 Jan');
  assert.deepEqual({ reported: b.reported, notReported: b.notReported, goneBeforeReport: b.goneBeforeReport }, { reported: 13, notReported: 2, goneBeforeReport: 2 });
  assert.deepEqual(b.within7Days, { of: 13, removed: 1, up: 12, unknown: 0 }, 'B6 on 6 Jan');
  assert.deepEqual(b.within14Days, { of: 13, removed: 2, up: 11, unknown: 0 }, 'and B8 on 13 Jan');
  assert.deepEqual([a.stillUp, b.stillUp], [11, 11]);
  // The comparison: 23 to 30 Dec, batch A reported, batch B not yet (B3 was gone before it began, B5 went during it).
  assert.deepEqual(s.concurrentWindow, {
    from: '2026-12-23',
    to: '2026-12-30',
    days: 7,
    reported: { batch: 'A', of: 14, removed: 2, up: 12, unknown: 0 },
    notYetReported: { batch: 'B', of: 14, removed: 1, up: 13, unknown: 0 },
  });
  assert.match(s.status, /^in the 7 days after batch A was reported, 2 of its 14 reported lures were removed, against 1 of the 14 lures of batch B, not reported yet$/);
  assert.equal(s.checks, 5);
  assert.equal(s.lastCheck, '2027-01-13');
});

test('a horizon stays null until a check reaches it, and a missing check leaves videos unknown, never up', () => {
  let p = plan();
  const all = p.items.map((i) => i.id);
  const up = (at: string) => (p = applyCheck(p, [{ ids: all, items: all.map((x) => ({ id: x, status: { privacyStatus: 'public' } })) }], at).plan);
  up('2026-12-23T08:00:00.000Z');
  p = recordBatch(p, 'A', '2026-12-23', [], { now: '2026-12-23T20:00:00.000Z' });
  let s = reportSummary(p);
  assert.equal(s.batches[0].within7Days, null);
  assert.equal(s.concurrentWindow, null);
  assert.match(s.status, /15 lures reported so far \(batch A on 2026-12-23\)/);
  up('2026-12-29T08:00:00.000Z');
  assert.equal(reportSummary(p).batches[0].within7Days, null, 'a check on day 6 does not reach day 7');
  up('2026-12-30T08:00:00.000Z');
  s = reportSummary(p);
  assert.deepEqual(s.batches[0].within7Days, { of: 15, removed: 0, up: 15, unknown: 0 });
  // A batch whose videos were not in the last check: unknown, never assumed up.
  const partial = applyCheck(plan(), [{ ids: all.slice(0, 20), items: all.slice(0, 20).map((x) => ({ id: x, status: { privacyStatus: 'public' } })) }], '2026-12-23T08:00:00.000Z').plan;
  const rec = recordBatch(partial, 'A', '2026-12-23', [], { now: '2026-12-23T20:00:00.000Z' });
  const later = applyCheck(rec, [{ ids: all.slice(0, 1), items: [{ id: all[0], status: { privacyStatus: 'public' } }] }], '2026-12-30T08:00:00.000Z').plan;
  const w = reportSummary(later).batches[0].within7Days!;
  assert.equal(w.up + w.unknown, 15);
  assert.ok(w.unknown >= 14);
  assert.match(reportSummary(plan()).status, /^planned on 2026-12-20: batch A to be reported on 2026-12-23 and batch B on 2026-12-30; nothing reported yet$/);
});

test('the public counts name nothing; only the private checklist has the links', () => {
  const p = experiment();
  const text = JSON.stringify(reportSummary(p));
  assert.doesNotMatch(text, /fxRep/, 'no id');
  assert.doesNotMatch(text, /https?:|youtube\.com|youtu\.be|watch\?v=/i, 'no link');
  assert.doesNotMatch(text, /"(id|ids|items|seed|views|title|channel\w*)"/, 'no per-video field');
  const md = checklistMarkdown(p, { generatedAt: '2026-12-20T19:00:00.000Z' });
  assert.equal((md.match(/https:\/\/www\.youtube\.com\/watch\?v=fxRep\d{6}/g) ?? []).length, 30);
  assert.match(md, /PRIVADA/);
  assert.match(md, /No abras nada de la descripción/);
  assert.match(md, /miércoles, 23 de diciembre de 2026/);
  assert.match(md, /\[x\] denunciado/);
  assert.match(md, /— no denunciado/);
  assert.equal(addDays('2026-12-30', 7), '2027-01-06');
});

test('reports.ts: plan writes the private plan, the public counts and the checklist outside, and prints no id', () => {
  const dir = mkdtempSync(join(tmpdir(), 'baitline-reports-'));
  const outside = mkdtempSync(join(tmpdir(), 'baitline-reports-private-'));
  try {
    const priv = join(dir, 'data', 'runs-private');
    mkdirSync(priv, { recursive: true });
    mkdirSync(join(dir, 'data', 'public'), { recursive: true });
    writeFileSync(join(priv, 'tracker.json'), JSON.stringify(trackerFile()));
    writeFileSync(join(priv, '2026-12-20T1529.json'), JSON.stringify({ generatedAt: '2026-12-20T15:29:00.000Z', videos: [] }));
    const run = (...args: string[]) => spawnSync(process.execPath, [join(ROOT, 'analysis', 'reports.ts'), ...args], { cwd: dir, encoding: 'utf8', env: { ...process.env, YOUTUBE_API_KEY: '' } });
    const checklist = join(outside, 'denuncias.md');

    // The checklist may never land inside the repository or the working folder.
    const inside = run('plan', '--checklist', join(dir, 'denuncias.md'));
    assert.equal(inside.status, 1);
    assert.match(inside.stderr, /outside the repository/);
    assert.equal(run('plan', '--checklist', join(ROOT, 'docs', 'x.md')).status, 1);
    assert.ok(!existsSync(join(dir, 'denuncias.md')) && !existsSync(join(ROOT, 'docs', 'x.md')));

    const r = run('plan', '--seed', '42', '--checklist', checklist);
    assert.equal(r.status, 0, r.stderr);
    assert.doesNotMatch(r.stdout + r.stderr, /fxRep|youtube\.com/, 'nothing printed names a video');
    const planPath = join(dir, 'data', 'raw', 'reports', 'plan.json');
    const saved = JSON.parse(readFileSync(planPath, 'utf8'));
    assert.equal(saved.items.length, 30);
    assert.equal(saved.seed, 42);
    const pub = readFileSync(join(dir, 'data', 'public', 'reports.json'), 'utf8');
    assert.doesNotMatch(pub, /fxRep|https?:/);
    assert.equal(JSON.parse(pub).batches[0].planned, 15);
    const claims = JSON.parse(readFileSync(join(dir, 'data', 'public', 'claims.json'), 'utf8'));
    assert.equal(claims.reportExperiment.batches.length, 2);
    assert.equal(claims.sources.reports, 'reports.json');
    assert.equal((readFileSync(checklist, 'utf8').match(/watch\?v=fxRep/g) ?? []).length, 30);

    // The batches are drawn once.
    const again = run('plan', '--checklist', checklist);
    assert.equal(again.status, 1);
    assert.match(again.stderr, /drawn once/);

    const today = new Date().toISOString().slice(0, 10);
    const rec = run('record', 'A', '--date', today, '--skip', 'a3');
    assert.equal(rec.status, 0, rec.stderr);
    assert.match(rec.stdout, /batch A: 15 planned .* reported on .*: 14 \(1 not/);
    assert.doesNotMatch(rec.stdout + rec.stderr, /fxRep/);
    assert.match(readFileSync(checklist, 'utf8'), /\[x\] denunciado/);
    assert.equal(run('status').status, 0);
    // A check needs the key and spends nothing without it.
    const check = run('check');
    assert.equal(check.status, 1);
    assert.match(check.stderr, /YOUTUBE_API_KEY is not set/);
    assert.equal(run('nonsense').status, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(outside, { recursive: true, force: true });
  }
});

test('reports.ts check asks the status of the 30 in one call and records it', async () => {
  // The client and the check logic as reports.ts wires them, against the fake YouTube (no network).
  const { fakeYouTube } = await import('./helpers/fake-youtube.ts');
  const { createYouTubeClient } = await import('../census/youtube.ts');
  const p = plan();
  const world = {
    search: {},
    videos: p.items.map((i, k) => ({ id: i.id, title: 't', description: '', publishedAt: '2026-12-01T00:00:00Z', channelId: 'UCfx', views: 1, privacy: k === 0 ? ('gone' as const) : k === 1 ? ('unlisted' as const) : undefined })),
    channels: [],
  };
  const yt = fakeYouTube(world);
  const client = createYouTubeClient({ key: 'fixture-key', fetch: yt.fetch, sleep: async () => {}, random: () => 0 });
  const ids = p.items.map((i) => i.id);
  const r = await client.call('videos', { part: 'status', id: ids.join(',') });
  const { plan: next, settled } = applyCheck(p, [{ ids, items: r.items }], '2026-12-23T08:00:00.000Z');
  assert.equal(settled, 30);
  assert.equal(client.stats.units, 1);
  assert.deepEqual(next.items.slice(0, 3).map((i) => i.observations.at(-1)!.up), [false, false, true]);
});

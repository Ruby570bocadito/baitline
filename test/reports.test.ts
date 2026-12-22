// The report experiment (analysis/reports-lib.ts and analysis/reports.ts), design 2: one lure per channel for up to 30
// channels, two batches drawn by channel in pairs, a published commitment, a private plan, a checklist outside the
// repository, and public counts that name nothing. Made-up ids and channel keys only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { lureHash } from '../census/lib.ts';
import { templateFingerprint } from '../census/templates.ts';
import {
  PLANNED,
  SCHEDULE,
  addDays,
  applyCheck,
  assignBatches,
  candidates,
  checklistMarkdown,
  commitmentDocument,
  coordinationGroups,
  makePlan,
  pickChannels,
  recordBatch,
  reportSummary,
  sha256,
  smallestShown,
  verifyReveal,
  type ReportPlan,
  type RunRow,
} from '../analysis/reports-lib.ts';

const ROOT = join(import.meta.dirname, '..');
const id = (i: number) => `fxRep${String(i).padStart(6, '0')}`;
const PLAN_AT = '2026-12-20T18:55:00.000Z';
const NONCE = '00112233445566778899aabbccddeeff';
const CAMPAIGN = 'Get the best free executor for every game today, features include auto farm, fly, speed and more, link in the pinned comment below';

/** The channel of lure i: 40–49 are one channel (the ten most viewed lures), 30–39 another, 0–29 one channel each. */
const channelOf = (i: number) => (i >= 40 ? 'chA' : i >= 30 ? 'chB' : `ch${i}`);

/** 50 open lures with 100…5,000 views (id i has (i + 1) × 100); one removed and one cleaned with more views; one open
 *  lure the run did not see and one it saw without a channel key. */
function trackerFile() {
  const videos: Record<string, any> = {};
  for (let i = 0; i < 50; i++) videos[id(i)] = { firstSeen: '2026-12-20T11:35:00.000Z', lastAlive: '2026-12-20T15:29:00.000Z', removedAt: null, views: (i + 1) * 100, signals: [], signalSet: 'v2.2' };
  videos[id(90)] = { ...videos[id(0)], removedAt: '2026-12-20T15:29:00.000Z', views: 999999 };
  videos[id(91)] = { ...videos[id(0)], cleanedAt: '2026-12-20T15:29:00.000Z', views: 999998 };
  videos[id(92)] = { ...videos[id(0)], views: 999997 };
  videos[id(93)] = { ...videos[id(0)], views: 999996 };
  return { startedAt: '2026-12-20T10:57:00.000Z', updatedAt: '2026-12-20T15:29:00.000Z', videos };
}

/** The run's rows: chA and ch29 hand out one download link; ch28 and ch27 share a description template. */
function runRows(): RunRow[] {
  const rows: RunRow[] = Array.from({ length: 50 }, (_, i) => ({ id: id(i), group: 'census', verdict: 'lure', views: (i + 1) * 100, channelKey: channelOf(i), destinations: [], template: null }));
  rows[49].destinations = [{ key: 'k-shared' }];
  rows[29].destinations = [{ key: 'k-shared' }];
  rows[28].template = templateFingerprint(CAMPAIGN);
  rows[27].template = templateFingerprint(CAMPAIGN);
  rows.push({ id: id(90), group: 'census', verdict: 'lure', views: 999999, channelKey: 'chZ' });
  rows.push({ id: id(93), group: 'census', verdict: 'lure', views: 999996 }); // no channel key
  rows.push({ id: 'fxRepCtl001', group: 'control', verdict: 'clean', views: 5, channelKey: 'chK' });
  return rows;
}

const plan = (seed = 42) => makePlan({ tracker: trackerFile(), run: '2026-12-20T1529', rows: runRows(), seed, nonce: NONCE, now: PLAN_AT, checklist: null });

test('one lure per channel, the most viewed of each, for the 30 channels whose lure has the most views', () => {
  const pool = candidates(trackerFile().videos, runRows());
  assert.equal(pool.leftOut, 2, 'a lure the run did not see and one without a channel key: their channel is unknown');
  assert.ok(!pool.lures.some((l) => [id(90), id(91), id(92), id(93)].includes(l.id)), 'never a removed, cleaned or channel-less lure');
  const picked = pickChannels(pool.lures);
  assert.equal(picked.length, PLANNED);
  assert.equal(new Set(picked.map((p) => p.channelKey)).size, PLANNED, 'every channel once');
  // chA's best (49), chB's best (39), then the one-lure channels from 29 down to 2: channels 1 and 0 are left out.
  assert.deepEqual(picked.slice(0, 4).map((p) => p.id), [id(49), id(39), id(29), id(28)]);
  assert.equal(picked.at(-1)!.id, id(2));
  // Fewer channels than 30: all of them. Ties go by id.
  assert.equal(pickChannels(pool.lures.filter((l) => l.channelKey === 'chA' || l.channelKey === 'chB')).length, 2);
  const tie = [
    { id: 'b', views: 5, lastAlive: null, channelKey: 'x' },
    { id: 'a', views: 5, lastAlive: null, channelKey: 'x' },
    { id: 'c', views: 5, lastAlive: null, channelKey: 'y' },
  ];
  assert.deepEqual(pickChannels(tie).map((p) => p.id), ['a', 'c']);
});

test('coordination groups: channels joined by a shared download link or a shared description template', () => {
  const g = coordinationGroups(runRows());
  assert.equal(g.get('chA'), g.get('ch29'));
  assert.equal(g.get('ch28'), g.get('ch27'));
  assert.notEqual(g.get('chA'), g.get('ch28'));
  assert.equal(g.get('ch5'), undefined, 'a channel linked to no other has no group');
  assert.equal(g.get('chK'), undefined, 'control videos never join a group');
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

test('a plan: channels in rank order, numbered by views within each batch, census keys, private channel keys and groups', () => {
  const p = plan();
  assert.equal(p.design, 2);
  assert.equal(p.items.length, 30);
  assert.deepEqual(p.pool, { lures: 50, channels: 32, leftOut: 2 });
  assert.deepEqual(p.batches.A, { scheduledFor: SCHEDULE.A, reportedOn: null, recordedAt: null });
  assert.deepEqual(p.items.filter((i) => i.batch === 'A').map((i) => i.n), Array.from({ length: 15 }, (_, i) => `A${i + 1}`));
  assert.deepEqual(p.items.map((i) => i.rank), Array.from({ length: 30 }, (_, i) => i + 1));
  for (const i of p.items) {
    assert.equal(i.key, lureHash(i.id));
    assert.equal(i.pair, Math.ceil(i.rank / 2));
  }
  for (let k = 0; k < 30; k += 2) assert.notEqual(p.items[k].batch, p.items[k + 1].batch, 'a pair is split');
  const net = (n: number) => p.items.find((i) => i.id === id(n))!.network;
  assert.ok(net(49) !== null && net(49) === net(29));
  assert.ok(net(28) !== null && net(28) === net(27));
  assert.equal(net(10), null);
  assert.deepEqual(p.items[0].observations, [{ at: '2026-12-20T15:29:00.000Z', up: true, via: 'census' }]);
  assert.ok(p.items.every((i) => i.reported === null));
  assert.equal(p.items[0].views, 5000);
});

test('the commitment fixes the draw, names no video, and can be checked against the seed once revealed', () => {
  const p = plan();
  assert.equal(p.commitment.sha256, sha256(p.commitment.document));
  assert.match(p.commitment.sha256, /^[0-9a-f]{64}$/);
  assert.doesNotMatch(p.commitment.document, /fxRep|chA|ch\d/, 'census keys only: no id, no channel');
  const doc = JSON.parse(p.commitment.document);
  assert.deepEqual(Object.keys(doc), ['about', 'run', 'seed', 'nonce', 'units']);
  assert.deepEqual(doc.units, p.items.map((i) => [i.key, i.batch]));
  assert.deepEqual([doc.seed, doc.nonce, doc.run], [42, NONCE, '2026-12-20T1529']);
  assert.deepEqual(verifyReveal(p.commitment.document, p.commitment.sha256), { hashMatches: true, drawMatches: true, units: 30 });
  // A changed batch no longer matches the hash or the seed; another nonce gives another hash.
  const swapped = commitmentDocument({ run: doc.run, seed: 42, nonce: NONCE, units: p.items.map((i, k) => ({ key: i.key, batch: k === 0 ? (i.batch === 'A' ? 'B' : 'A') : i.batch })) });
  assert.deepEqual(verifyReveal(swapped, p.commitment.sha256), { hashMatches: false, drawMatches: false, units: 30 });
  assert.notEqual(makePlan({ tracker: trackerFile(), run: '2026-12-20T1529', rows: runRows(), seed: 42, nonce: 'ff'.repeat(16), now: PLAN_AT, checklist: null }).commitment.sha256, p.commitment.sha256);
  assert.deepEqual(verifyReveal('not json', p.commitment.sha256).drawMatches, false);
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

/** A check at `at` that finds the listed numbers gone and every other lure public. */
function checkWith(p: ReportPlan, at: string, gone: string[]): ReportPlan {
  const all = p.items.map((i) => i.id);
  const goneIds = gone.map((label) => p.items.find((i) => i.n === label)!.id);
  return applyCheck(p, [{ ids: all, items: all.filter((x) => !goneIds.includes(x)).map((x) => ({ id: x, status: { privacyStatus: 'public' } })) }], at).plan;
}

/** A whole experiment: checks on 23 Dec (before A), 26 Dec, 30 Dec (before B), 6 and 13 Jan. A2 is gone before the
 *  report; A9 is public but the author does not report it. */
function experiment(): ReportPlan {
  let p = plan();
  let gone = ['A2', 'B3']; // gone before anything was reported
  p = checkWith(p, '2026-12-23T08:00:00.000Z', gone);
  p = recordBatch(p, 'A', '2026-12-23', ['A2', 'A9'], { now: '2026-12-23T20:00:00.000Z' });
  gone = [...gone, 'A1'];
  p = checkWith(p, '2026-12-26T08:00:00.000Z', gone);
  gone = [...gone, 'A4', 'B5'];
  p = checkWith(p, '2026-12-30T08:00:00.000Z', gone);
  p = recordBatch(p, 'B', '2026-12-30', ['B3', 'B5'], { now: '2026-12-30T20:00:00.000Z' });
  gone = [...gone, 'B6', 'A7'];
  p = checkWith(p, '2027-01-06T08:00:00.000Z', gone);
  gone = [...gone, 'B8'];
  p = checkWith(p, '2027-01-13T08:00:00.000Z', gone);
  return p;
}

test('the counts: each batch 7 and 14 days after its report, and the week when only batch A was reported, by channel', () => {
  const p = experiment();
  const s = reportSummary(p);
  const [a, b] = s.batches;
  assert.deepEqual({ reported: a.reported, notReported: a.notReported, goneBeforeReport: a.goneBeforeReport }, { reported: 13, notReported: 2, goneBeforeReport: 1 });
  assert.deepEqual(a.within7Days, { of: 13, removed: 2, up: 11, unknown: 0 }, 'A1 on 26 Dec, A4 on 30 Dec');
  assert.deepEqual(a.within14Days, { of: 13, removed: 3, up: 10, unknown: 0 }, 'and A7 on 6 Jan');
  assert.deepEqual({ reported: b.reported, notReported: b.notReported, goneBeforeReport: b.goneBeforeReport }, { reported: 13, notReported: 2, goneBeforeReport: 2 });
  assert.deepEqual(b.within7Days, { of: 13, removed: 1, up: 12, unknown: 0 }, 'B6 on 6 Jan');
  assert.deepEqual(b.within14Days, { of: 13, removed: 2, up: 11, unknown: 0 }, 'and B8 on 13 Jan');
  assert.deepEqual([a.stillUp, b.stillUp], [11, 11]);
  // The comparison, 23 to 30 Dec, intention to treat: every channel of A public on 23 Dec (A9 too, never reported)
  // against every channel of B public then (B3 was gone before it began; B5 went during it).
  const w = s.concurrentWindow!;
  assert.deepEqual([w.from, w.to, w.days], ['2026-12-23', '2026-12-30', 7]);
  assert.deepEqual(w.reported, { batch: 'A', of: 14, removed: 2, up: 12, unknown: 0 });
  assert.deepEqual(w.notYetReported, { batch: 'B', of: 14, removed: 1, up: 13, unknown: 0 });
  assert.deepEqual(w.test, { p: 1, shown: false, settled: [14, 14] });
  assert.deepEqual(w.perProtocol.reported, { batch: 'A', of: 13, removed: 2, up: 11, unknown: 0 }, 'without A9, which was not reported');
  // Spill-over check: the not-yet-reported channels linked to a reported channel are left out of withoutLinked.
  const start = (i: (typeof p.items)[number]) => !i.observations.some((o) => !o.up && o.at.slice(0, 10) <= '2026-12-23');
  const linkedToA = new Set(p.items.filter((i) => i.batch === 'A' && start(i) && i.network).map((i) => i.network));
  const linked = p.items.filter((i) => i.batch === 'B' && start(i) && i.network && linkedToA.has(i.network)).length;
  assert.equal(w.withoutLinked.excluded, linked);
  assert.equal(w.withoutLinked.notYetReported.of, 14 - linked);
  // With one link between the batches (A3 and B1 in one group, no other group), exactly B1 leaves withoutLinked.
  const q = structuredClone(p);
  for (const i of q.items) i.network = i.n === 'A3' || i.n === 'B1' ? 'gX' : null;
  const wq = reportSummary(q).concurrentWindow!;
  assert.deepEqual([wq.withoutLinked.excluded, wq.withoutLinked.notYetReported.of], [1, 13]);
  assert.deepEqual(wq.notYetReported, w.notYetReported, 'the primary comparison keeps every channel');
  assert.match(s.status, /^in the 7 days after batch A was reported, 2 of its 14 channels' lures were no longer public, against 1 of the 14 of batch B, not reported yet; Fisher's exact test, channels as the unit: p = 1, no difference shown at 0\.05$/);
  assert.equal(s.checks, 5);
  assert.equal(s.lastCheck, '2027-01-13');
});

test('the same rule for both batches: a removal found on the report day counts in neither, and B is cut at its own report', () => {
  let p = plan();
  p = checkWith(p, '2026-12-23T08:00:00.000Z', []);
  p = recordBatch(p, 'A', '2026-12-23', [], { now: '2026-12-23T12:00:00.000Z' });
  // A check later that day finds one lure of each batch gone: both leave the comparison (gone on its first day).
  p = checkWith(p, '2026-12-23T21:00:00.000Z', ['A3', 'B4']);
  p = checkWith(p, '2026-12-30T08:00:00.000Z', ['A3', 'B4']);
  // B is reported on 30 Dec; a check after that, the same day, finds B6 gone: not counted in the window.
  p = recordBatch(p, 'B', '2026-12-30', [], { now: '2026-12-30T12:00:00.000Z' });
  p = checkWith(p, '2026-12-30T22:00:00.000Z', ['A3', 'B4', 'B6']);
  const w = reportSummary(p).concurrentWindow!;
  assert.deepEqual(w.reported, { batch: 'A', of: 14, removed: 0, up: 14, unknown: 0 });
  assert.deepEqual(w.notYetReported, { batch: 'B', of: 14, removed: 0, up: 14, unknown: 0 });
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

test('the test needs a large effect with 15 channels per batch, and the summary says so before any report', () => {
  // Two-sided Fisher: 5/15 vs 0/15 gives p = 0.042, 4/15 vs 0/15 p = 0.10; 8/15 vs 2/15 is just out (p = 0.0502).
  assert.deepEqual(smallestShown(15, 15), [
    { notYetReported: 0, reported: 5 },
    { notYetReported: 1, reported: 7 },
    { notYetReported: 2, reported: 9 },
    { notYetReported: 3, reported: 10 },
  ]);
  const s = reportSummary(plan());
  assert.deepEqual(s.preregistration.smallestShown, smallestShown(15, 15));
  assert.match(s.preregistration.power, /5 of 15 against 0 of 15, 7 of 15 against 1 of 15/);
  assert.match(s.preregistration.test, /Fisher's exact test, two-sided, on channels/);
  assert.equal(s.preregistration.commitment, plan().commitment.sha256);
  assert.throws(() => reportSummary({ ...plan(), design: 1 } as ReportPlan), /design 1/);
});

test('the public counts name nothing: census keys and the commitment only; only the private checklist has the links', () => {
  const p = experiment();
  const s = reportSummary(p);
  const text = JSON.stringify(s);
  assert.doesNotMatch(text, /fxRep/, 'no id');
  assert.doesNotMatch(text, /"ch[A-Z\d]|chA|chB/, 'no channel key');
  assert.doesNotMatch(text, /https?:|youtube\.com|youtu\.be|watch\?v=/i, 'no link');
  assert.doesNotMatch(text, /"(id|ids|items|seed|nonce|views|title|channel|channelKey|network|document)"/, 'no per-video field, no seed, no nonce');
  assert.ok(!text.includes(NONCE), 'the nonce stays private');
  assert.deepEqual(s.censusKeys.keys, p.items.map((i) => i.key).sort());
  for (const k of s.censusKeys.keys) assert.match(k, /^[0-9a-f]{16}$/);
  const md = checklistMarkdown(p, { generatedAt: '2026-12-20T19:00:00.000Z' });
  assert.equal((md.match(/https:\/\/www\.youtube\.com\/watch\?v=fxRep\d{6}/g) ?? []).length, 30);
  assert.match(md, /PRIVADA/);
  assert.match(md, /un vídeo por canal/);
  assert.match(md, /no denuncies el canal ni otros vídeos del mismo canal/);
  assert.match(md, /No abras nada de la descripción/);
  assert.ok(md.includes(p.commitment.sha256));
  assert.match(md, /miércoles, 23 de diciembre de 2026/);
  assert.match(md, /\[x\] denunciado/);
  assert.match(md, /— no denunciado/);
  assert.doesNotMatch(md, /chA|chB/, 'the checklist names no channel key either');
  assert.equal(addDays('2026-12-30', 7), '2027-01-06');
});

test('reports.ts: plan writes the private plan, reports.json and the checklist outside, never claims.json, and prints no id', () => {
  const dir = mkdtempSync(join(tmpdir(), 'baitline-reports-'));
  const outside = mkdtempSync(join(tmpdir(), 'baitline-reports-private-'));
  try {
    const priv = join(dir, 'data', 'runs-private');
    mkdirSync(priv, { recursive: true });
    mkdirSync(join(dir, 'data', 'public'), { recursive: true });
    writeFileSync(join(priv, 'tracker.json'), JSON.stringify(trackerFile()));
    writeFileSync(join(priv, '2026-12-20T1529.json'), JSON.stringify({ generatedAt: '2026-12-20T15:29:00.000Z', videos: runRows() }));
    const run = (...args: string[]) => spawnSync(process.execPath, [join(ROOT, 'analysis', 'reports.ts'), ...args], { cwd: dir, encoding: 'utf8', env: { ...process.env, YOUTUBE_API_KEY: '' } });
    const checklist = join(outside, 'denuncias.md');
    const ownClaims = () => statSync(join(ROOT, 'data', 'public', 'claims.json')).mtimeMs;
    const untouched = ownClaims();

    // The checklist may never land inside the repository or the working folder.
    const inside = run('plan', '--checklist', join(dir, 'denuncias.md'));
    assert.equal(inside.status, 1);
    assert.match(inside.stderr, /outside the repository/);
    assert.equal(run('plan', '--checklist', join(ROOT, 'docs', 'x.md')).status, 1);
    assert.ok(!existsSync(join(dir, 'denuncias.md')) && !existsSync(join(ROOT, 'docs', 'x.md')));
    // A seed must be a whole number: never a silent 0.
    const bad = run('plan', '--seed', 'abc', '--checklist', checklist);
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /--seed must be a whole number/);

    const r = run('plan', '--seed', '42', '--checklist', checklist);
    assert.equal(r.status, 0, r.stderr);
    assert.doesNotMatch(r.stdout + r.stderr, /fxRep|youtube\.com|chA/, 'nothing printed names a video or a channel');
    const planPath = join(dir, 'data', 'raw', 'reports', 'plan.json');
    const saved = JSON.parse(readFileSync(planPath, 'utf8'));
    assert.equal(saved.items.length, 30);
    assert.equal(saved.seed, 42);
    assert.equal(new Set(saved.items.map((i: any) => i.channelKey)).size, 30);
    assert.match(r.stdout, new RegExp(`commitment .*: ${saved.commitment.sha256}`));
    const pub = readFileSync(join(dir, 'data', 'public', 'reports.json'), 'utf8');
    assert.doesNotMatch(pub, /fxRep|https?:|chA/);
    assert.equal(JSON.parse(pub).batches[0].planned, 15);
    assert.equal(JSON.parse(pub).preregistration.commitment, saved.commitment.sha256);
    assert.ok(!existsSync(join(dir, 'data', 'public', 'claims.json')), 'claims.json is the census Action\'s to write');
    assert.equal(ownClaims(), untouched, 'from another folder, the repository\'s own claims.json is not rebuilt');
    assert.equal((readFileSync(checklist, 'utf8').match(/watch\?v=fxRep/g) ?? []).length, 30);

    // The batches are drawn once; a committed plan is not drawn again by --force alone.
    const again = run('plan', '--checklist', checklist);
    assert.equal(again.status, 1);
    assert.match(again.stderr, /drawn once/);
    const forced = run('plan', '--force', '--checklist', checklist);
    assert.equal(forced.status, 1);
    assert.match(forced.stderr, /may already be published/);
    assert.equal(JSON.parse(readFileSync(planPath, 'utf8')).commitment.sha256, saved.commitment.sha256, 'the plan is untouched');

    const today = new Date().toISOString().slice(0, 10);
    const rec = run('record', 'A', '--date', today, '--skip', 'a3');
    assert.equal(rec.status, 0, rec.stderr);
    assert.match(rec.stdout, /batch A: 15 channels planned .* reported on .*: 14 \(1 not/);
    assert.doesNotMatch(rec.stdout + rec.stderr, /fxRep/);
    assert.match(readFileSync(checklist, 'utf8'), /\[x\] denunciado/);
    assert.ok(!existsSync(join(dir, 'data', 'public', 'claims.json')));
    assert.equal(run('status').status, 0);
    // A batch recorded: no new draw, whatever the flags.
    assert.match(run('plan', '--force', '--withdraw-commitment', '--checklist', checklist).stderr, /already recorded/);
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

test('reports.ts check asks the status of the lures in one call and records it', async () => {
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

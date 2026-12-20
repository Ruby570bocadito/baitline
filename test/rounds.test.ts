// Labelling rounds: drawing a new blind sample without re-using labelled videos, evaluating a round against the
// verdicts of the run it sampled, and the per-round report. Synthetic data, plus a check of round 1 that runs only
// where the git-ignored labels exist (the author's machine).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { channelSnapshot, drawSample, earlierRounds, idsInRound, itemFiles, roundDir, roundOf, verdictSnapshot } from '../analysis/sample-lib.ts';
import {
  coveringReputation,
  evaluateRound,
  evaluationFile,
  readRound,
  renderEvaluationDoc,
  renderRound,
  reputationFile,
  type RoundInput,
  type RunVerdict,
} from '../analysis/evaluate-lib.ts';
import { SIGNALS } from '../src/signals.ts';

const ROOT = join(import.meta.dirname, '..');
const near = (a: number, b: number, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} is not ${b}`);

test('round folders: round 1 is the labelling folder, round N its round-N subfolder', () => {
  assert.equal(roundDir(1, 'lab'), 'lab');
  assert.equal(roundDir(2, 'lab'), join('lab', 'round-2'));
  assert.equal(roundOf(join('data', 'raw', 'labeling')), 1);
  assert.equal(roundOf(join('data', 'raw', 'labeling', 'round-3')), 3);
  assert.equal(roundOf('data/raw/labeling/round-2/'), 2);
  assert.equal(evaluationFile(1), 'evaluation.json');
  assert.equal(evaluationFile(2), 'evaluation-round-2.json');
  assert.equal(reputationFile(1), 'reputation.json');
  assert.equal(reputationFile(2), 'reputation-round-2.json');
});

test('ids used by a round are read from its key, items and labels', () => {
  const lab = mkdtempSync(join(tmpdir(), 'baitline-rounds-'));
  try {
    writeFileSync(join(lab, 'key.json'), JSON.stringify({ key: { a: {}, b: {} } }));
    writeFileSync(join(lab, 'labels-A-1.jsonl'), '{"id":"c","label":"lure"}\n');
    writeFileSync(join(lab, 'items-1.jsonl'), '{"id":"d","title":"t","description":""}');
    writeFileSync(join(lab, 'human-1.jsonl'), '{"id":"f","label":"legit","why":"","annotator":"human-1"}');
    mkdirSync(join(lab, 'round-2'));
    writeFileSync(join(lab, 'round-2', 'key.json'), JSON.stringify({ key: { e: {} } }));
    assert.deepEqual([...idsInRound(lab)].sort(), ['a', 'b', 'c', 'd', 'f']);
    assert.deepEqual(earlierRounds(3, lab), [lab, join(lab, 'round-2')]);
    assert.deepEqual(earlierRounds(1, lab), []);
  } finally {
    rmSync(lab, { recursive: true, force: true });
  }
});

const rows = Array.from({ length: 120 }, (_, i) => ({
  id: `v${String(i).padStart(3, '0')}`,
  group: i < 20 ? 'control' : 'census',
  verdict: i < 20 ? 'clean' : i < 50 ? 'lure' : i < 80 ? 'suspicious' : 'clean',
}));
const per = { lure: 10, suspicious: 10, clean: 10, control: 5 };

test('a draw is deterministic, stratified, and capped per stratum', () => {
  const available = new Set(rows.map((r) => r.id).filter((id) => id !== 'v119'));
  const a = drawSample({ rows, available, seed: 42, perStratum: per });
  const b = drawSample({ rows, available, seed: 42, perStratum: per });
  assert.deepEqual(a, b);
  assert.equal(a.order.length, 35);
  assert.deepEqual(a.eligible, { lure: 30, suspicious: 30, clean: 39, control: 20 });
  assert.equal(a.key[a.order[0]].sampled, per[a.key[a.order[0]].stratum]);
  assert.ok(!('v119' in a.key), 'videos without a raw line are not drawn');
  assert.notDeepEqual(drawSample({ rows, available, seed: 43, perStratum: per }).order, a.order);
});

test('a new round leaves out every video of earlier rounds and weights by what was left', () => {
  const available = new Set(rows.map((r) => r.id));
  const first = drawSample({ rows, available, seed: 1, perStratum: per });
  const second = drawSample({ rows, available, seed: 2, perStratum: per, exclude: new Set(first.order) });
  assert.equal(second.order.filter((id) => id in first.key).length, 0);
  assert.deepEqual(second.excluded, { lure: 10, suspicious: 10, clean: 10, control: 5 });
  assert.equal(second.key[second.order.find((id) => second.key[id].stratum === 'lure')!].stratumSize, 20);
});

test('items carry no score or stratum, and the verdict snapshot keeps what the evaluation needs', () => {
  const raw = new Map([
    ['x', { title: 't1', description: 'd'.repeat(3000) }],
    ['y', { title: 't2', description: 'short' }],
  ]);
  const [one, two] = itemFiles(['x', 'y'], raw);
  assert.deepEqual(JSON.parse(one), { id: 'x', title: 't1', description: 'd'.repeat(2500) });
  assert.deepEqual(JSON.parse(two), { id: 'y', title: 't2', description: 'short' });
  const snap = verdictSnapshot(
    { generatedAt: 'g', videos: [{ id: 'x', group: 'census', signals: ['file_host'], score: 1, verdict: 'suspicious', views: 9 }, { id: 'z', score: 0 }] },
    'runs/r.json',
    ['x'],
  );
  assert.deepEqual(snap, { run: 'runs/r.json', generatedAt: 'g', signalSet: null, rows: { x: { group: 'census', signals: ['file_host'], score: 1, verdict: 'suspicious' } } });
});

test('the channel snapshot keeps which videos share a channel, never a channel id', () => {
  const run = {
    videos: [
      { id: 'a', channelId: 'UCsecret1' },
      { id: 'b', channelId: 'UCsecret1' },
      { id: 'c', channelId: 'UCsecret2' },
      { id: 'd', channelKey: 'k1' },
      { id: 'z', channelId: 'UCsecret3' },
    ],
  };
  const snap = channelSnapshot(run, 'runs/r.json', ['a', 'b', 'c', 'd'], new Uint8Array(16));
  assert.deepEqual(Object.keys(snap.rows), ['a', 'b', 'c', 'd']);
  assert.equal(snap.rows.a, snap.rows.b);
  assert.notEqual(snap.rows.a, snap.rows.c);
  assert.equal(snap.rows.d, 'k1', "a run's own salted channel key is kept as it is");
  assert.doesNotMatch(JSON.stringify(snap), /UCsecret/);
  // A new salt gives other keys but the same grouping, so the bootstrap does not change.
  const again = channelSnapshot(run, 'runs/r.json', ['a', 'b', 'c'], new Uint8Array(16).fill(7));
  assert.notEqual(again.rows.a, snap.rows.a);
  assert.equal(again.rows.a, again.rows.b);
});

// A tiny round with numbers worked out by hand.
// lure stratum: 4 sampled of 8 (weight 2), all labelled lure. suspicious: 2 of 2 (weight 1), both lure. clean
// stratum: 4 of 40, one labelled lure, two legit and one disagreement (C4): the 3 settled ones stand for 40 / 3 each.
// control: 3 legit tutorials, one of them with 1 signal.
function tinyRound(over: Partial<RoundInput> = {}): RoundInput {
  const key: RoundInput['key'] = {};
  const verdicts = new Map<string, RunVerdict>();
  const A = new Map<string, string>();
  const B = new Map<string, string>();
  const add = (id: string, stratum: string, size: number, sampled: number, score: number, label: string, labelB = label, signals: string[] = []) => {
    key[id] = { stratum, stratumSize: size, sampled };
    verdicts.set(id, { group: stratum === 'control' ? 'control' : 'census', score, verdict: score >= 2 ? 'lure' : score === 1 ? 'suspicious' : 'clean', signals });
    A.set(id, label);
    B.set(id, labelB);
  };
  for (const id of ['L1', 'L2', 'L3', 'L4']) add(id, 'lure', 8, 4, 2, 'lure', 'lure', ['archive_password', 'file_host']);
  add('S1', 'suspicious', 2, 2, 1, 'lure', 'lure', ['undetected_claim']);
  add('S2', 'suspicious', 2, 2, 1, 'lure', 'lure', ['undetected_claim']);
  add('C1', 'clean', 40, 4, 0, 'lure');
  add('C2', 'clean', 40, 4, 0, 'legit');
  add('C3', 'clean', 40, 4, 0, 'legit');
  add('C4', 'clean', 40, 4, 0, 'legit', 'lure'); // disputed
  add('K1', 'control', 3, 3, 0, 'legit');
  add('K2', 'control', 3, 3, 1, 'legit', 'legit', ['file_host']);
  add('K3', 'control', 3, 3, 0, 'legit');
  return {
    round: 2,
    runPath: 'data/public/runs/2026-12-27T0617.json',
    key,
    verdicts,
    A,
    B,
    adjudicated: {},
    reputation: null,
    annotators: { A: 'Annotator One (blind)', B: 'Annotator Two (blind)' },
    thresholds: [2, 1],
    exploratoryThresholds: [],
    excludedEarlierIds: 280,
    signals: SIGNALS.map((s) => ({ id: s.id, label: s.label })),
    generatedAt: '2026-12-28T10:00:00.000Z',
    ...over,
  };
}

test('evaluating a round: weighted precision and recall at each pre-registered operating point', () => {
  const { result, disputed } = evaluateRound(tinyRound());
  assert.equal(result.sample, 13);
  assert.deepEqual(disputed, [{ id: 'C4', A: 'legit', B: 'lure', baitline: 'clean', stratum: 'clean' }]);
  const [two, one] = result.methods;
  assert.equal(two.name, 'Baitline signals (2 or more)');
  // 2+: TP = 4 lure × 2 = 8; FN = 2 suspicious × 1 + 1 clean × 40/3.
  assert.equal(two.precision, 1);
  near(two.recall, 8 / (8 + 2 + 40 / 3));
  // Bounds: the disputed clean video a lure (FN = 2 + 2 × 10) or not (FN = 2 + 10), each sampled video now weighing
  // stratum size / sampled.
  near(two.bounds.recall[0], 8 / 30);
  near(two.bounds.recall[1], 8 / 20);
  // Precision is a plain proportion of one stratum (4 of 4): exact interval, not a bootstrap artefact of [1, 1].
  assert.equal(two.ciMethod.precision, 'exact (Clopper–Pearson)');
  near(two.ci.precision[0], Math.pow(0.025, 1 / 4));
  assert.deepEqual(two.counts, { flagged: 4, flaggedLure: 4, flaggedUndecided: 0, lures: 7, luresFlagged: 4 });
  // 1+: TP = 8 + 2 = 10; FN = 40/3. Precision now spans two strata: bootstrap.
  assert.equal(one.name, 'Baitline signals (1 or more)');
  near(one.recall, 10 / (10 + 40 / 3));
  assert.equal(one.ciMethod.precision, 'cluster bootstrap');
  // Flagging everything: precision = share of lures among the census videos = (8 + 2 + 40/3) / 50.
  assert.equal(result.baseline.name, 'Flag every video (baseline)');
  near(result.baseline.precision, (8 + 2 + 40 / 3) / 50);
  assert.equal(result.baseline.recall, 1);
  near(result.prevalence.value, result.baseline.precision);
  assert.equal(result.exploratory.length, 0);
  assert.equal(result.control.legitLabelled, 3);
  assert.equal(result.control.flaggedByBaitline, 0);
  assert.equal(result.control.flaggedAtOneSignal, 1);
  assert.equal(result.control.falseAlarms.value, 0);
  near(result.control.falseAlarms.ci[1], 1 - Math.pow(0.025, 1 / 3)); // 0 of 3: exact upper bound
  assert.deepEqual(
    { thresholds: result.design.thresholds, exploratoryThresholds: result.design.exploratoryThresholds, blocklists: result.design.blocklists, excludedEarlierIds: result.design.excludedEarlierIds },
    { thresholds: [2, 1], exploratoryThresholds: [], blocklists: false, excludedEarlierIds: 280 },
  );
  assert.equal(result.design.bootstrap.unit, 'video within stratum', 'no channels given: videos are resampled');
  // Agreement per stratum: the lure stratum has one label only, so its kappa is undefined.
  const perStratum = Object.fromEntries(result.agreement.perStratum.map((x) => [x.stratum, x]));
  assert.ok(Number.isNaN(perStratum.lure.kappa3));
  assert.equal(perStratum.clean.percent, 0.75);
  assert.equal(result.human, null);
  assert.equal(result.annotators.adjudicated, 0);
  assert.deepEqual(result.perSignal.map((s) => [s.signal, s.sampledWithSignal]), [
    ['archive_password', 4],
    ['file_host', 4],
    ['undetected_claim', 2],
  ]);
  const clean = result.strata.find((s) => s.stratum === 'clean')!;
  assert.deepEqual(clean, { stratum: 'clean', populationSize: 40, sampled: 4, goldLure: 1, goldLegit: 2, unclearOrDisputed: 1, channels: null, maxPerChannel: null });
});

test('channels make the bootstrap resample channels within strata', () => {
  const channels = new Map(Object.keys(tinyRound().key).map((id) => [id, id.startsWith('L') ? 'one-channel' : id]));
  const { result } = evaluateRound(tinyRound({ channels }));
  assert.equal(result.design.bootstrap.unit, 'channel within stratum');
  const lure = result.strata.find((s) => s.stratum === 'lure')!;
  assert.equal(lure.channels, 1);
  assert.equal(lure.maxPerChannel, 4);
});

test("a person's labels settle disagreements, replace the models' label where they differ, and are compared with both", () => {
  // C4 was disputed (A legit, B lure): the person says lure. C2 was agreed legit: the person says lure.
  const { result, disputed } = evaluateRound(tinyRound({ human: new Map([['C4', 'lure'], ['C2', 'lure'], ['L1', 'lure']]) }));
  assert.deepEqual(disputed, []);
  assert.equal(result.annotators.adjudicated, 1);
  assert.equal(result.annotators.human, 3);
  assert.equal(result.human!.labelled, 3);
  assert.equal(result.human!.changedConsensus, 1);
  assert.deepEqual(result.human!.onDisagreements, { n: 1, sidedWithA: 0, sidedWithB: 1, neither: 0 });
  assert.equal(result.human!.withModelConsensus.n, 2);
  assert.equal(result.human!.withModelConsensus.percent, 0.5);
  assert.equal(result.labelSource.changedByHuman, 1);
  // Clean stratum: C1, C2, C4 lure and C3 legit, all settled: weight 10 each. FN = 2 + 3 × 10.
  near(result.methods[0].recall, 8 / 40);
});

test('a human adjudication settles a disagreement; blocklists count only when every video was looked up', () => {
  const settled = evaluateRound(tinyRound({ adjudicated: { C4: 'lure' } })).result;
  assert.equal(settled.agreement.disputed, 0);
  assert.equal(settled.annotators.adjudicated, 1);
  near(settled.methods[0].recall, 8 / 30);

  const ids = Object.keys(tinyRound().key);
  const full = Object.fromEntries(ids.map((i) => [i, { flagged: i === 'C1' }]));
  assert.equal(coveringReputation(full, ids), full);
  assert.equal(coveringReputation({ L1: { flagged: true } }, ids), null);
  const withLists = evaluateRound(tinyRound({ reputation: full })).result;
  assert.deepEqual(withLists.methods.map((m) => m.name), [
    'Baitline signals (2 or more)',
    'Baitline signals (1 or more)',
    'Blocklists only (URLhaus or 2+ VirusTotal engines)',
    'Either',
  ]);
  near(withLists.methods[2].recall, (40 / 3) / (8 + 2 + 40 / 3));
  assert.equal(withLists.design.blocklists, true);
});

test('Baitline and blocklists are compared on all lures and on the lures with a looked-up link', () => {
  const ids = Object.keys(tinyRound().key);
  // L1 and C1 had a looked-up link; C1's domain was listed. S1 sends viewers to a pinned comment, S2 to a Discord.
  const reputation = Object.fromEntries(
    ids.map((i) => [
      i,
      {
        flagged: i === 'C1',
        links: i === 'L1' || i === 'C1' ? 1 : 0,
        flaggedBy: { ownDomain: i === 'C1', exactUrl: false },
        notLookedUp: { chatLinks: i === 'S2' ? 1 : 0, pointsToComment: i === 'S1' },
      },
    ]),
  );
  const c = evaluateRound(tinyRound({ reputation })).result.blocklistComparison!;
  const lures = 8 + 2 + 40 / 3;
  near(c.allLures.baitline.value, 8 / lures);
  near(c.allLures.blocklists.value, 40 / 3 / lures);
  near(c.luresWithLookedUpLink.share.value, (2 + 40 / 3) / lures);
  near(c.luresWithLookedUpLink.baitline.value, 2 / (2 + 40 / 3));
  near(c.luresWithLookedUpLink.blocklists.value, 40 / 3 / (2 + 40 / 3));
  near(c.luresWithLookedUpLink.either.value, 1);
  assert.equal(c.luresWithLookedUpLink.sampledLures, 2);
  // Without a looked-up link: L2–L4 (weight 2 each), S1 (pinned), S2 (chat).
  near(c.luresWithoutLookedUpLink.pinnedComment, 1 / 8);
  near(c.luresWithoutLookedUpLink.chatLink, 1 / 8);
  near(c.luresWithoutLookedUpLink.neither, 6 / 8);
  assert.deepEqual(c.hitsByGranularity, { ownDomain: { lures: 1, legit: 0, undecided: 0 }, exactUrl: { lures: 0, legit: 0, undecided: 0 } });
});

test('the report has one section per round, and adding a round leaves the earlier section as it was', () => {
  const r1 = JSON.parse(JSON.stringify(evaluateRound(tinyRound({ round: 1, thresholds: [2], exploratoryThresholds: [1], excludedEarlierIds: null })).result));
  const r2 = JSON.parse(JSON.stringify(evaluateRound(tinyRound()).result));
  const one = renderEvaluationDoc([r1]);
  const both = renderEvaluationDoc([r2, r1]);
  const section = (doc: string, n: number) => doc.slice(doc.indexOf(`## Round ${n}\n`), doc.indexOf(n === 1 && doc.includes('## Round 2') ? '## Round 2' : '## Limits'));
  assert.equal(section(both, 1), section(one, 1));
  assert.ok(both.indexOf('## Round 1') < both.indexOf('## Round 2'));
  assert.match(section(one, 1), /### Exploratory, not a result/);
  assert.match(section(one, 1), /At one signal, 1 of 3 legitimate tutorials/);
  assert.doesNotMatch(section(both, 2), /Exploratory/);
  assert.match(section(both, 2), /Fixed when the sample was drawn, before any label existed: 2 or more signals and 1 or more signals/);
  assert.match(section(both, 2), /The 280 videos already used by an earlier round were left out/);
  assert.match(section(both, 2), /annotator A was Annotator One, annotator B was Annotator Two/);
  assert.match(section(both, 2), /Not looked up for every video of this round/);
  assert.match(section(one, 1), /### In short/);
  assert.match(section(one, 1), /95 % interval 39\.8–100\.0 %, exact/);
  assert.match(section(one, 1), /\| Flag every video \(baseline\) \|/);
  assert.match(section(one, 1), /No person has labelled or adjudicated any video of this round yet/);
  assert.match(section(one, 1), /human-<name>\.jsonl/);
  assert.match(both, /no person has labelled or adjudicated any video of rounds 1, 2 yet/);
  assert.doesNotMatch(both, /tie-breaker|twice as many/);
  const withHuman = JSON.parse(JSON.stringify(evaluateRound(tinyRound({ human: new Map([['C4', 'lure']]) })).result));
  assert.match(renderRound(withHuman), /A person labelled 1 video of this round/);
  assert.match(renderRound(withHuman), /Disagreements left after adjudication \| 0/);
  // Values that were NaN are null in the published JSON; both print as a dash.
  const empty = { ...r2, methods: [{ ...r2.methods[0], precision: null, ci: { precision: [null, null], recall: [null, null], f1: [null, null] } }] };
  assert.match(renderRound(empty), /\| Baitline signals \(2 or more\) \| – \|/);
});

// Round 1 as published: re-evaluated from the git-ignored labels it must give the same numbers. Runs only where the
// labels exist; on GitHub (no data/raw) it is skipped. readRound is what analysis/evaluate.ts reads, so both see the same
// input.
const LAB = join(ROOT, 'data', 'raw', 'labeling');
test('round 1 re-evaluates to the published results', { skip: !existsSync(join(LAB, 'labels-A-1.jsonl')) && 'labels are git-ignored' }, () => {
  const published = JSON.parse(readFileSync(join(ROOT, 'data', 'public', 'evaluation.json'), 'utf8'));
  const { input } = readRound(join('data', 'raw', 'labeling'), { root: ROOT, generatedAt: published.generatedAt });
  const { result } = evaluateRound(input);
  assert.deepEqual(JSON.parse(JSON.stringify(result)), published);
  // The headline numbers the reviewers recomputed by hand.
  assert.equal(result.sample, 280);
  assert.equal(result.methods[0].counts.flaggedLure, 80);
  near(result.methods[0].ci.precision[0], Math.pow(0.025, 1 / 80));
  assert.equal(result.methods[0].recall.toFixed(3), '0.256');
  assert.deepEqual(result.methods[0].bounds.recall.map((x: number) => x.toFixed(3)), ['0.238', '0.327']);
  assert.equal(result.exploratory[0].recall.toFixed(3), '0.542');
  assert.equal(result.prevalence.value.toFixed(2), '0.83');
  assert.equal(result.control.falseAlarms.ci[1].toFixed(3), '0.066');
  assert.equal(result.annotators.adjudicated, 0);
  const clean = result.agreement.perStratum.find((x) => x.stratum === 'clean')!;
  assert.equal(clean.kappa3.toFixed(2), '0.54');
  assert.equal(result.design.bootstrap.unit, 'channel within stratum');
  const lure = result.strata.find((x) => x.stratum === 'lure')!;
  assert.deepEqual([lure.channels, lure.maxPerChannel], [55, 10]);
});

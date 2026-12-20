// Labelling rounds: drawing a new blind sample without re-using labelled videos, evaluating a round against the
// verdicts of the run it sampled, and the per-round report. Synthetic data, plus a check of round 1 that runs only
// where the git-ignored labels exist (the author's machine).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { drawSample, earlierRounds, idsInRound, itemFiles, roundDir, roundOf, verdictSnapshot } from '../analysis/sample-lib.ts';
import {
  coveringReputation,
  evaluateRound,
  evaluationFile,
  renderEvaluationDoc,
  renderRound,
  reputationFile,
  type RoundInput,
  type RunVerdict,
} from '../analysis/evaluate-lib.ts';
import { SIGNALS } from '../src/signals.ts';

const ROOT = join(import.meta.dirname, '..');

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
    mkdirSync(join(lab, 'round-2'));
    writeFileSync(join(lab, 'round-2', 'key.json'), JSON.stringify({ key: { e: {} } }));
    assert.deepEqual([...idsInRound(lab)].sort(), ['a', 'b', 'c', 'd']);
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

// A tiny round with numbers worked out by hand.
// lure stratum: 4 sampled of 8 (weight 2), all labelled lure. clean stratum: 4 of 40 (weight 10), one labelled lure.
// suspicious: 2 of 2 (weight 1), both lure. control: 3 legit tutorials, one of them with 1 signal. One disagreement.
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
  // 2+: TP = 4 lure × 2 = 8; FN = 2 suspicious × 1 + 1 clean × 10 = 12.
  assert.equal(two.precision, 1);
  assert.equal(two.recall, 8 / 20);
  // 1+: TP = 8 + 2 = 10; FN = 10.
  assert.equal(one.name, 'Baitline signals (1 or more)');
  assert.equal(one.recall, 10 / 20);
  assert.equal(result.exploratory.length, 0);
  assert.deepEqual(result.control, { legitLabelled: 3, flaggedByBaitline: 0, flaggedAtOneSignal: 1 });
  assert.deepEqual(result.design, { thresholds: [2, 1], exploratoryThresholds: [], blocklists: false, excludedEarlierIds: 280 });
  assert.deepEqual(result.perSignal.map((s) => [s.signal, s.sampledWithSignal]), [
    ['archive_password', 4],
    ['file_host', 4],
    ['undetected_claim', 2],
  ]);
  const clean = result.strata.find((s) => s.stratum === 'clean')!;
  assert.deepEqual(clean, { stratum: 'clean', populationSize: 40, sampled: 4, goldLure: 1, goldLegit: 2, unclearOrDisputed: 1 });
});

test('a human adjudication settles a disagreement; blocklists count only when every video was looked up', () => {
  const settled = evaluateRound(tinyRound({ adjudicated: { C4: 'lure' } })).result;
  assert.equal(settled.agreement.disputed, 0);
  assert.equal(settled.methods[0].recall, 8 / 30);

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
  assert.equal(withLists.methods[2].recall, 10 / 20);
  assert.equal(withLists.design.blocklists, true);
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
  // Values that were NaN are null in the published JSON; both print as a dash.
  const empty = { ...r2, methods: [{ ...r2.methods[0], precision: null, ci: { precision: [null, null], recall: [null, null], f1: [null, null] } }] };
  assert.match(renderRound(empty), /\| Baitline signals \(2 or more\) \| – \|/);
});

// Round 1 as published: re-evaluated from the git-ignored labels it must give the same numbers. Runs only where the
// labels exist; on GitHub (no data/raw) it is skipped.
const LAB = join(ROOT, 'data', 'raw', 'labeling');
test('round 1 re-evaluates to the published results', { skip: !existsSync(join(LAB, 'labels-A-1.jsonl')) && 'labels are git-ignored' }, () => {
  const readJson = (f: string) => JSON.parse(readFileSync(f, 'utf8'));
  const labels = (who: string) => {
    const m = new Map<string, string>();
    for (const f of readdirSync(LAB).filter((f) => f.startsWith(`labels-${who}-`))) {
      for (const l of readFileSync(join(LAB, f), 'utf8').split('\n').filter(Boolean)) m.set(JSON.parse(l).id, JSON.parse(l).label);
    }
    return m;
  };
  const keyFile = readJson(join(LAB, 'key.json'));
  const snapshot = existsSync(join(LAB, 'verdicts.json'))
    ? readJson(join(LAB, 'verdicts.json'))
    : verdictSnapshot(readJson(join(ROOT, keyFile.run)), keyFile.run, Object.keys(keyFile.key));
  const published = readJson(join(ROOT, 'data', 'public', 'evaluation.json'));
  const { result } = evaluateRound({
    round: 1,
    runPath: keyFile.run,
    key: keyFile.key,
    verdicts: new Map(Object.entries(snapshot.rows)),
    A: labels('A'),
    B: labels('B'),
    adjudicated: existsSync(join(LAB, 'adjudicated.json')) ? readJson(join(LAB, 'adjudicated.json')) : {},
    reputation: coveringReputation(readJson(join(ROOT, 'data', 'public', 'reputation.json')).perVideo, Object.keys(keyFile.key)),
    annotators: { A: published.annotators.A, B: published.annotators.B },
    thresholds: [2],
    exploratoryThresholds: [1],
    excludedEarlierIds: null,
    signals: SIGNALS.map((s) => ({ id: s.id, label: s.label })),
    generatedAt: published.generatedAt,
  });
  assert.deepEqual(JSON.parse(JSON.stringify(result)), published);
});

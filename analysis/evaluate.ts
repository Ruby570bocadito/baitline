// Evaluation: how well do Baitline's signals and today's blocklists find lure videos, against labels made blind?
//
//   node analysis/evaluate.ts                                  round 1 (data/raw/labeling/)
//   node analysis/evaluate.ts data/raw/labeling/round-2        a later round
//
// Inputs, in the round folder (git-ignored): key.json (sample and strata), labels-A-*.jsonl and labels-B-*.jsonl (two
// independent annotators), adjudicated.json (optional: a human's call on every disagreement), annotators.json
// (optional: {"A": "...", "B": "..."}). Baitline's verdicts come from verdicts.json in the round folder, or else from
// the run file named in key.json (and are then copied to verdicts.json, so the round survives the 30-day retention of
// run files). Blocklist lookups come from data/public/reputation.json (round 1) or reputation-round-<n>.json.
//
// Writes data/public/evaluation.json (round 1) or data/public/evaluation-round-<n>.json, the round's disputed.jsonl,
// and docs/EVALUATION.md with one section per published round. Logic in analysis/evaluate-lib.ts.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SIGNALS } from '../src/signals.ts';
import { writeFileAtomic } from '../census/files.ts';
import { LABELLING, roundOf, verdictSnapshot } from './sample-lib.ts';
import {
  PUBLIC,
  coveringReputation,
  evaluateRound,
  evaluationFile,
  renderEvaluationDoc,
  reputationFile,
  type RunVerdict,
} from './evaluate-lib.ts';

const dir = process.argv[2] ?? LABELLING;
const readJson = (f: string) => JSON.parse(readFileSync(f, 'utf8'));
const readJsonl = (f: string) => readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const labelsOf = (who: string) => {
  const m = new Map<string, string>();
  for (const f of readdirSync(dir).filter((f) => f.startsWith(`labels-${who}-`))) for (const x of readJsonl(join(dir, f))) m.set(x.id, x.label);
  return m;
};

const keyFile = readJson(join(dir, 'key.json'));
const round: number = keyFile.round ?? roundOf(dir);
const runPath: string = keyFile.run;

// Baitline's verdicts as they were in the sampled run.
const snapshotPath = join(dir, 'verdicts.json');
let snapshot = existsSync(snapshotPath) ? readJson(snapshotPath) : null;
if (!snapshot) {
  if (!existsSync(runPath)) throw new Error(`${runPath} is gone (30-day retention) and ${snapshotPath} does not exist: the verdicts of this round are lost`);
  snapshot = verdictSnapshot(readJson(runPath), runPath, Object.keys(keyFile.key));
  writeFileAtomic(snapshotPath, JSON.stringify(snapshot));
}
const verdicts = new Map<string, RunVerdict>(Object.entries(snapshot.rows));

const adjudicated: Record<string, string> = existsSync(join(dir, 'adjudicated.json')) ? readJson(join(dir, 'adjudicated.json')) : {};
const annotators = existsSync(join(dir, 'annotators.json'))
  ? readJson(join(dir, 'annotators.json'))
  : round === 1
    ? { A: 'Claude Opus (blind, codebook)', B: 'Claude Sonnet (blind, codebook)' }
    : { A: 'annotator A (not described)', B: 'annotator B (not described)' };
if (round > 1 && !existsSync(join(dir, 'annotators.json'))) console.warn(`warning: write ${join(dir, 'annotators.json')} to name the annotators`);

const repPath = join(PUBLIC, reputationFile(round));
const ids = Object.keys(keyFile.key);
const reputation = coveringReputation(existsSync(repPath) ? readJson(repPath).perVideo : null, ids);
if (!reputation) console.warn(`note: ${repPath} does not cover every sampled video; the blocklist baseline is left out of round ${round}`);

const { result, disputed, warnings } = evaluateRound({
  round,
  runPath,
  key: keyFile.key,
  verdicts,
  A: labelsOf('A'),
  B: labelsOf('B'),
  adjudicated,
  reputation,
  annotators,
  // Rounds drawn by the current sample.ts record their operating points before labelling; round 1 predates that.
  thresholds: keyFile.thresholds ?? [2],
  exploratoryThresholds: keyFile.thresholds ? [] : [1],
  // Videos of this run left out because an earlier round used them (not every id ever labelled).
  excludedEarlierIds: keyFile.excluded ? Object.values<number>(keyFile.excluded.perStratum ?? {}).reduce((a, b) => a + b, 0) : null,
  signals: SIGNALS.map((s) => ({ id: s.id, label: s.label })),
  generatedAt: new Date().toISOString(),
});
for (const w of warnings) console.warn(`warning: ${w}`);

writeFileAtomic(join(PUBLIC, evaluationFile(round)), JSON.stringify(result, null, 1));
writeFileAtomic(join(dir, 'disputed.jsonl'), disputed.map((d) => JSON.stringify(d)).join('\n'));

// The report: every published round, each from its own file.
const published = readdirSync(PUBLIC)
  .filter((f) => f === 'evaluation.json' || /^evaluation-round-\d+\.json$/.test(f))
  .map((f) => readJson(join(PUBLIC, f)));
writeFileAtomic(join('docs', 'EVALUATION.md'), renderEvaluationDoc(published));

const pct = (x: number) => (Number.isNaN(x) ? '–' : `${(100 * x).toFixed(1)} %`);
console.log(`round ${round} · sample ${result.sample} · kappa ${result.agreement.kappa3.toFixed(2)} · disputed ${disputed.length}`);
for (const m of result.methods) console.log(`${m.name}: P ${pct(m.precision)} R ${pct(m.recall)} F1 ${pct(m.f1)}`);
console.log(`control: ${result.control.flaggedByBaitline}/${result.control.legitLabelled} legit tutorials flagged`);

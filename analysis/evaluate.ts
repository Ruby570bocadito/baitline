// Evaluation: how well do Baitline's signals and today's blocklists find lure videos, against labels made blind?
//
//   node analysis/evaluate.ts                                  round 1 (data/raw/labeling/)
//   node analysis/evaluate.ts data/raw/labeling/round-2        a later round
//
// Inputs, in the round folder (git-ignored): key.json (sample and strata), labels-A-*.jsonl and labels-B-*.jsonl (two
// independent annotators), human-*.jsonl (optional: a person's labels in the same format; they settle disagreements,
// replace the models' label where they differ, and are compared with each model), adjudicated.json (optional: a
// person's call on disagreements), annotators.json (optional: {"A": "...", "B": "...", "blinding": "..."}).
// Baitline's verdicts come from verdicts.json and the channels from channels.json in the round folder, or else from
// the run file named in key.json (and are then copied there, so the round survives the 30-day retention of run
// files). Blocklist lookups come from data/public/reputation.json (round 1) or reputation-round-<n>.json.
//
// Writes data/public/evaluation.json (round 1) or data/public/evaluation-round-<n>.json, the round's disputed.jsonl,
// docs/EVALUATION.md with one section per published round, and refreshes data/public/claims.json. Logic in
// analysis/evaluate-lib.ts.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { writeFileAtomic } from '../census/files.ts';
import { LABELLING } from './sample-lib.ts';
import { PUBLIC, evaluateRound, evaluationFile, readRound, renderEvaluationDoc } from './evaluate-lib.ts';
import { writeClaims } from './claims.ts';

const dir = process.argv[2] ?? LABELLING;
const readJson = (f: string) => JSON.parse(readFileSync(f, 'utf8'));

// The labels are private (data/raw is git-ignored): a fresh clone has none. Say so in one line and change nothing.
if (!existsSync(join(dir, 'key.json'))) {
  console.log(`no private labels on this machine: ${dir.replaceAll('\\', '/')} is git-ignored; nothing to evaluate (published results: docs/EVALUATION.md, data/public/evaluation.json)`);
  process.exit(0);
}

const { input, writes, notes } = readRound(dir);
for (const w of writes) writeFileAtomic(w.path, w.data);
for (const n of notes) console.warn(n);

const { result, disputed, warnings } = evaluateRound(input);
for (const w of warnings) console.warn(`warning: ${w}`);

writeFileAtomic(join(PUBLIC, evaluationFile(input.round)), JSON.stringify(result, null, 1));
writeFileAtomic(join(dir, 'disputed.jsonl'), disputed.map((d) => JSON.stringify(d)).join('\n'));

// The report: every published round, each from its own file.
const published = readdirSync(PUBLIC)
  .filter((f) => f === 'evaluation.json' || /^evaluation-round-\d+\.json$/.test(f))
  .map((f) => readJson(join(PUBLIC, f)));
writeFileAtomic(join('docs', 'EVALUATION.md'), renderEvaluationDoc(published));
writeClaims();

const pct = (x: number) => (Number.isNaN(x) ? '–' : `${(100 * x).toFixed(1)} %`);
const range = (c: number[]) => `${pct(c[0])}–${pct(c[1])}`;
console.log(
  `round ${input.round} · sample ${result.sample} · kappa ${result.agreement.kappa3.toFixed(2)} · disputed ${disputed.length}` +
    ` · human labels ${result.human?.labelled ?? 0} · bootstrap unit: ${result.design.bootstrap.unit}`,
);
for (const m of [result.baseline, ...result.methods]) {
  console.log(`${m.name}: P ${pct(m.precision)} (${range(m.ci.precision)}) R ${pct(m.recall)} (${range(m.ci.recall)}; bounds ${range(m.bounds.recall)})`);
}
console.log(`control: ${result.control.flaggedByBaitline}/${result.control.legitLabelled} legit tutorials flagged (up to ${pct(result.control.falseAlarms.ci[1])})`);

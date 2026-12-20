// Evaluation: how well do Baitline's signals and today's blocklists find lure videos, against labels made blind?
//
//   node analysis/evaluate.ts
//
// Inputs (data/raw/labeling/, git-ignored): key.json (sample and strata), labels-A-*.jsonl and labels-B-*.jsonl (two
// independent annotators), adjudicated.json (optional: a human's call on every disagreement).
// Also data/public/runs/<run>.json (Baitline's verdicts) and data/public/reputation.json (blocklist lookups).
// Writes data/public/evaluation.json, docs/EVALUATION.md and data/raw/labeling/disputed.jsonl.

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { bootstrap, cohenKappa, confusion, type Weighted } from './stats.ts';
import { SIGNALS } from '../src/signals.ts';

const LAB = join('data', 'raw', 'labeling');
const readJsonl = (f: string) => readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const labelsOf = (who: string) => {
  const m = new Map<string, string>();
  for (const f of readdirSync(LAB).filter((f) => f.startsWith(`labels-${who}-`))) for (const x of readJsonl(join(LAB, f))) m.set(x.id, x.label);
  return m;
};

const { run: runPath, key } = JSON.parse(readFileSync(join(LAB, 'key.json'), 'utf8')) as {
  run: string;
  key: Record<string, { stratum: string; stratumSize: number; sampled: number }>;
};
const run = new Map<string, any>(JSON.parse(readFileSync(runPath, 'utf8')).videos.map((v: any) => [v.id, v]));
const A = labelsOf('A');
const B = labelsOf('B');
const adjudicated: Record<string, string> = existsSync(join(LAB, 'adjudicated.json')) ? JSON.parse(readFileSync(join(LAB, 'adjudicated.json'), 'utf8')) : {};
const reputation = existsSync(join('data', 'public', 'reputation.json'))
  ? (JSON.parse(readFileSync(join('data', 'public', 'reputation.json'), 'utf8')).perVideo as Record<string, { links: number; flagged: boolean }>)
  : null;

const ids = Object.keys(key).filter((id) => A.has(id) && B.has(id) && run.has(id));
if (ids.length < Object.keys(key).length) console.warn(`warning: ${Object.keys(key).length - ids.length} sampled videos lack a label or a run row`);

// 1. Agreement between the two annotators.
const kappa3 = cohenKappa(ids.map((i) => A.get(i)!), ids.map((i) => B.get(i)!));
const kappa2 = cohenKappa(ids.map((i) => String(A.get(i) === 'lure')), ids.map((i) => String(B.get(i) === 'lure')));
const agree = ids.filter((i) => A.get(i) === B.get(i));

// 2. Gold label: agreement, else the human adjudication, else disputed.
const gold = new Map<string, string>();
const disputed: string[] = [];
for (const i of ids) {
  if (A.get(i) === B.get(i)) gold.set(i, A.get(i)!);
  else if (adjudicated[i]) gold.set(i, adjudicated[i]);
  else disputed.push(i);
}
const usable = ids.filter((i) => gold.get(i) === 'lure' || gold.get(i) === 'legit');

// 3. Metrics on the census population (strata lure / suspicious / clean), weighted back to stratum sizes.
const census = usable.filter((i) => key[i].stratum !== 'control');
const weight = (i: string) => key[i].stratumSize / key[i].sampled;
const as = (pred: (i: string) => boolean): Weighted[] =>
  census.map((i) => ({ predicted: pred(i), actual: gold.get(i) === 'lure', weight: weight(i), stratum: key[i].stratum }));
const baitline = (i: string) => run.get(i).verdict === 'lure';
const blocklist = (i: string) => Boolean(reputation?.[i]?.flagged);
const either = (i: string) => baitline(i) || blocklist(i);
const report = (name: string, pred: (i: string) => boolean) => {
  const items = as(pred);
  return { name, ...confusion(items), ci: bootstrap(items) };
};
const methods = [report('Baitline signals (2 or more)', baitline)];
if (reputation) methods.push(report('Blocklists only (URLhaus or 2+ VirusTotal engines)', blocklist), report('Either', either));
// Exploratory: an operating point chosen AFTER seeing these labels. Reported apart; to be confirmed on a new sample.
const exploratory = [report('1 or more signals (exploratory)', (i) => run.get(i).score >= 1)];
const controlLoose = usable.filter((i) => key[i].stratum === 'control' && gold.get(i) === 'legit' && run.get(i).score >= 1).length;

// 4. Control group: legit tutorials, how many does Baitline wrongly flag?
const controlLegit = usable.filter((i) => key[i].stratum === 'control' && gold.get(i) === 'legit');
const controlFlagged = controlLegit.filter(baitline);

// 5. Each signal on its own (weighted precision among census videos that show it).
const perSignal = SIGNALS.map((s) => {
  const withSig = census.filter((i) => run.get(i).signals.includes(s.id));
  const w = withSig.reduce((a, i) => a + weight(i), 0);
  const wl = withSig.filter((i) => gold.get(i) === 'lure').reduce((a, i) => a + weight(i), 0);
  return { signal: s.id, label: s.label, sampledWithSignal: withSig.length, precision: w ? wl / w : null };
}).filter((s) => s.sampledWithSignal > 0); // signals added after this run are evaluated on a later sample

// 6. Strata table.
const strata = ['lure', 'suspicious', 'clean', 'control'].map((s) => {
  const inS = ids.filter((i) => key[i].stratum === s);
  return {
    stratum: s,
    populationSize: inS[0] ? key[inS[0]].stratumSize : 0,
    sampled: inS.length,
    goldLure: inS.filter((i) => gold.get(i) === 'lure').length,
    goldLegit: inS.filter((i) => gold.get(i) === 'legit').length,
    unclearOrDisputed: inS.filter((i) => !['lure', 'legit'].includes(gold.get(i) ?? '')).length,
  };
});

const out = {
  generatedAt: new Date().toISOString(),
  run: runPath,
  annotators: { A: 'Claude Opus (blind, codebook)', B: 'Claude Sonnet (blind, codebook)', adjudicated: Object.keys(adjudicated).length },
  sample: ids.length,
  agreement: { percent: agree.length / ids.length, kappa3: kappa3, kappaLure: kappa2, disputed: disputed.length },
  strata,
  methods,
  control: { legitLabelled: controlLegit.length, flaggedByBaitline: controlFlagged.length, flaggedAtOneSignal: controlLoose },
  exploratory,
  perSignal,
};
writeFileSync(join('data', 'public', 'evaluation.json'), JSON.stringify(out, null, 1));
writeFileSync(
  join(LAB, 'disputed.jsonl'),
  disputed.map((i) => JSON.stringify({ id: i, A: A.get(i), B: B.get(i), baitline: run.get(i).verdict, stratum: key[i].stratum })).join('\n'),
);

// 7. Markdown report.
const pct = (x: number) => (Number.isNaN(x) ? '–' : `${(100 * x).toFixed(1)} %`);
const ci = (c: number[]) => (Number.isNaN(c[0]) ? '' : ` (${pct(c[0])}–${pct(c[1])})`);
const md = `# Evaluation

Generated by \`analysis/evaluate.ts\` on ${out.generatedAt.slice(0, 10)} from census run \`${runPath.split(/[\\/]/).pop()}\`.
Do not edit by hand: re-run the script.

## Method

- **Sample.** ${ids.length} videos drawn at random from one census run, stratified by Baitline's own verdict (lure,
  suspicious, clean) plus a **control group** of legitimate modding and creation tutorials found with separate
  searches. Strata are sampled at different rates, so census metrics are weighted back to each stratum's size.
- **Labels.** Two annotators labelled every video **blind** (shuffled order; no score, signal or stratum shown),
  following [the codebook](CODEBOOK.md): annotator A was Claude Opus, annotator B was Claude Sonnet. Where they
  disagreed, ${Object.keys(adjudicated).length ? `a human (the author) decided (${Object.keys(adjudicated).length} videos)` : 'the video is left out until a human decides'}.
  "Unclear" videos are left out of the metrics.
- **Blocklist baseline.** Every link in the sampled descriptions was looked up (lookups only, nothing visited) in
  URLhaus and VirusTotal. A video counts as caught by blocklists if any of its links, or its own domain, is listed in
  URLhaus or flagged by 2 or more VirusTotal engines.
- **Intervals** are 95 % stratified bootstrap intervals (2,000 resamples).

## Agreement between annotators

| | Value |
|---|---|
| Raw agreement | ${pct(out.agreement.percent)} |
| Cohen's kappa (lure / legit / unclear) | ${kappa3.toFixed(2)} |
| Cohen's kappa (lure vs. not) | ${kappa2.toFixed(2)} |
| Disagreements ${Object.keys(adjudicated).length ? 'left after adjudication' : 'waiting for a human'} | ${disputed.length} |

## Results on the census

| Method | Precision | Recall | F1 |
|---|---|---|---|
${methods.map((m) => `| ${m.name} | ${pct(m.precision)}${ci(m.ci.precision)} | ${pct(m.recall)}${ci(m.ci.recall)} | ${pct(m.f1)}${ci(m.ci.f1)} |`).join('\n')}

## Exploratory, not a result

Chosen after looking at the labels above, so it is not an evaluation. It shows where the next version should go and
will be measured on a new, blind sample from a later census.

| Operating point | Precision | Recall | F1 |
|---|---|---|---|
${exploratory.map((m) => `| ${m.name} | ${pct(m.precision)}${ci(m.ci.precision)} | ${pct(m.recall)}${ci(m.ci.recall)} | ${pct(m.f1)}${ci(m.ci.f1)} |`).join('\n')}

At one signal, ${controlLoose} of ${controlLegit.length} legitimate tutorials in the control group would be flagged.

## Control group

Of ${controlLegit.length} legitimate tutorials in the control sample, Baitline flagged **${controlFlagged.length}** as lures.

## Each signal on its own

| Signal | Sampled census videos with it | Precision |
|---|---|---|
${perSignal.map((s) => `| ${s.label} | ${s.sampledWithSignal} | ${s.precision === null ? '–' : pct(s.precision)} |`).join('\n')}

## Strata

| Stratum | In the run | Sampled | Labelled lure | Labelled legit | Unclear or disputed |
|---|---|---|---|---|---|
${strata.map((s) => `| ${s.stratum} | ${s.populationSize} | ${s.sampled} | ${s.goldLure} | ${s.goldLegit} | ${s.unclearOrDisputed} |`).join('\n')}

## Limits

- The labels come from two AI models and one human tie-breaker, not from a panel of experts.
- "Lure" is judged from the text: nothing was downloaded, so a lure is a video that sends viewers to run an
  unofficial program, not a confirmed malware sample.
- One census run, one moment: blocklists improve over time, so their recall here is a snapshot.
`;
writeFileSync(join('docs', 'EVALUATION.md'), md);
console.log(`sample ${ids.length} · kappa ${kappa3.toFixed(2)} · disputed ${disputed.length}`);
for (const m of methods) console.log(`${m.name}: P ${pct(m.precision)} R ${pct(m.recall)} F1 ${pct(m.f1)}`);
console.log(`control: ${controlFlagged.length}/${controlLegit.length} legit tutorials flagged`);

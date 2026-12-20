// Evaluation of one labelling round against the signals of the run it sampled, and the Markdown report of every
// round. The logic behind analysis/evaluate.ts.
//
// A round is evaluated from its own folder only (key.json, the two annotators' labels, an optional human
// adjudication) and Baitline's verdicts as they were in the sampled run. Results of each round are published in their
// own file, and docs/EVALUATION.md is rebuilt from those files, so adding round 2 never changes round 1.

import { join } from 'node:path';
import { bootstrap, cohenKappa, confusion, type Weighted } from './stats.ts';

export const PUBLIC = join('data', 'public');

/** Published results of a round: round 1 keeps the original file name, which the web page reads. */
export const evaluationFile = (round: number): string => (round === 1 ? 'evaluation.json' : `evaluation-round-${round}.json`);
/** Blocklist lookups of a round (analysis/reputation.ts): round 1 keeps reputation.json. */
export const reputationFile = (round: number): string => (round === 1 ? 'reputation.json' : `reputation-round-${round}.json`);

export interface RunVerdict {
  group?: string;
  signals: string[];
  score: number;
  verdict: string;
}

export interface RoundKeyEntry {
  stratum: string;
  stratumSize: number;
  sampled: number;
}

export interface RoundInput {
  round: number;
  runPath: string;
  key: Record<string, RoundKeyEntry>;
  verdicts: Map<string, RunVerdict>;
  A: Map<string, string>;
  B: Map<string, string>;
  adjudicated: Record<string, string>;
  /** Blocklist lookups per video, or null when they were not made for every sampled video of this round. */
  reputation: Record<string, { flagged: boolean }> | null;
  annotators: { A: string; B: string };
  /** Operating points fixed before labelling: reported as results. Round 1: [2]. */
  thresholds: number[];
  /** Operating points chosen after seeing the labels: reported apart. Round 1: [1]. */
  exploratoryThresholds: number[];
  /** Ids left out because an earlier round used them (null for round 1). */
  excludedEarlierIds: number | null;
  signals: { id: string; label: string }[];
  generatedAt: string;
}

export interface Disputed {
  id: string;
  A: string;
  B: string;
  baitline: string;
  stratum: string;
}

const STRATA = ['lure', 'suspicious', 'clean', 'control'];
const BLOCKLISTS = 'Blocklists only (URLhaus or 2+ VirusTotal engines)';
export const methodName = (t: number): string => `Baitline signals (${t} or more)`;
export const exploratoryName = (t: number): string => `${t} or more signals (exploratory)`;

export function evaluateRound(input: RoundInput) {
  const { key, verdicts: run, A, B, adjudicated, reputation } = input;
  const warnings: string[] = [];
  const ids = Object.keys(key).filter((id) => A.has(id) && B.has(id) && run.has(id));
  if (ids.length < Object.keys(key).length) warnings.push(`${Object.keys(key).length - ids.length} sampled videos lack a label or a run row`);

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
  const atLeast = (t: number) => (i: string) => run.get(i)!.score >= t;
  const main = atLeast(input.thresholds[0]);
  const blocklist = (i: string) => Boolean(reputation?.[i]?.flagged);
  const report = (name: string, pred: (i: string) => boolean) => {
    const items = as(pred);
    return { name, ...confusion(items), ci: bootstrap(items) };
  };
  const methods = input.thresholds.map((t) => report(methodName(t), atLeast(t)));
  if (reputation) methods.push(report(BLOCKLISTS, blocklist), report('Either', (i) => main(i) || blocklist(i)));
  const exploratory = input.exploratoryThresholds.map((t) => report(exploratoryName(t), atLeast(t)));

  // 4. Control group: legit tutorials, how many does Baitline wrongly flag?
  const controlLegit = usable.filter((i) => key[i].stratum === 'control' && gold.get(i) === 'legit');
  const controlFlagged = controlLegit.filter(main);
  const controlLoose = usable.filter((i) => key[i].stratum === 'control' && gold.get(i) === 'legit' && run.get(i)!.score >= 1).length;

  // 5. Each signal on its own (weighted precision among census videos that show it).
  const perSignal = input.signals
    .map((s) => {
      const withSig = census.filter((i) => run.get(i)!.signals.includes(s.id));
      const w = withSig.reduce((a, i) => a + weight(i), 0);
      const wl = withSig.filter((i) => gold.get(i) === 'lure').reduce((a, i) => a + weight(i), 0);
      return { signal: s.id, label: s.label, sampledWithSignal: withSig.length, precision: w ? wl / w : null };
    })
    .filter((s) => s.sampledWithSignal > 0); // signals added after the sampled run are evaluated on a later sample

  // 6. Strata table.
  const strata = STRATA.map((s) => {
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

  const result = {
    generatedAt: input.generatedAt,
    run: input.runPath,
    annotators: { A: input.annotators.A, B: input.annotators.B, adjudicated: Object.keys(adjudicated).length },
    sample: ids.length,
    agreement: { percent: agree.length / ids.length, kappa3, kappaLure: kappa2, disputed: disputed.length },
    strata,
    methods,
    control: { legitLabelled: controlLegit.length, flaggedByBaitline: controlFlagged.length, flaggedAtOneSignal: controlLoose },
    exploratory,
    perSignal,
    round: input.round,
    design: {
      thresholds: input.thresholds,
      exploratoryThresholds: input.exploratoryThresholds,
      blocklists: Boolean(reputation),
      excludedEarlierIds: input.excludedEarlierIds,
    },
  };
  const disputedRows: Disputed[] = disputed.map((i) => ({ id: i, A: A.get(i)!, B: B.get(i)!, baitline: run.get(i)!.verdict, stratum: key[i].stratum }));
  return { result, disputed: disputedRows, warnings };
}

export type EvaluationResult = ReturnType<typeof evaluateRound>['result'];

/** Blocklist lookups count for a round only if every sampled video was looked up: a missing lookup is not "clean". */
export function coveringReputation(perVideo: Record<string, { flagged: boolean }> | null, ids: string[]) {
  if (!perVideo || ids.length === 0) return null;
  return ids.every((i) => i in perVideo) ? perVideo : null;
}

// ---------------------------------------------------------------------------------------------------------------
// Markdown. Rendered from the published JSON of each round, so a round's section only changes when that round is
// evaluated again. NaN values were written to JSON as null; both print as "–".

const isNum = (x: unknown): x is number => typeof x === 'number' && !Number.isNaN(x);
const pct = (x: unknown) => (isNum(x) ? `${(100 * x).toFixed(1)} %` : '–');
const ci = (c: unknown[] | undefined) => (c && isNum(c[0]) ? ` (${pct(c[0])}–${pct(c[1])})` : '');
const short = (annotator: string) => annotator.replace(/\s*\(.*\)\s*$/, '');
const fixed = (x: unknown) => (isNum(x) ? x.toFixed(2) : '–');

type Published = Omit<EvaluationResult, 'round' | 'design'> & { round?: number; design?: Partial<EvaluationResult['design']> };

export function renderRound(r: Published): string {
  const round = r.round ?? 1;
  const design = {
    thresholds: r.design?.thresholds ?? [2],
    exploratoryThresholds: r.design?.exploratoryThresholds ?? [1],
    blocklists: r.design?.blocklists ?? r.methods.some((m) => m.name === BLOCKLISTS),
    excludedEarlierIds: r.design?.excludedEarlierIds ?? null,
  };
  const adjudicated = r.annotators.adjudicated;
  const table = (ms: Published['methods']) =>
    ms.map((m) => `| ${m.name} | ${pct(m.precision)}${ci(m.ci.precision)} | ${pct(m.recall)}${ci(m.ci.recall)} | ${pct(m.f1)}${ci(m.ci.f1)} |`).join('\n');

  const method = [
    `- **Sample.** ${r.sample} videos drawn at random from one census run, stratified by Baitline's own verdict (lure,
  suspicious, clean) plus a **control group** of legitimate modding and creation tutorials found with separate
  searches. Strata are sampled at different rates, so census metrics are weighted back to each stratum's size.` +
      (design.excludedEarlierIds !== null
        ? `\n  The ${design.excludedEarlierIds} videos already used by an earlier round were left out before drawing, so every video was new
  to the annotators.`
        : ''),
    `- **Labels.** Two annotators labelled every video **blind** (shuffled order; no score, signal or stratum shown),
  following [the codebook](CODEBOOK.md): annotator A was ${short(r.annotators.A)}, annotator B was ${short(r.annotators.B)}. Where they
  disagreed, ${adjudicated ? `a human (the author) decided (${adjudicated} videos)` : 'the video is left out until a human decides'}.
  "Unclear" videos are left out of the metrics.`,
    ...(round > 1
      ? [`- **Operating points.** Fixed when the sample was drawn, before any label existed: ${design.thresholds.map((t) => `${t} or more signals`).join(' and ')}.`]
      : []),
    design.blocklists
      ? `- **Blocklist baseline.** Every link in the sampled descriptions was looked up (lookups only, nothing visited) in
  URLhaus and VirusTotal. A video counts as caught by blocklists if any of its links, or its own domain, is listed in
  URLhaus or flagged by 2 or more VirusTotal engines.`
      : '- **Blocklist baseline.** Not looked up for every video of this round, so it is not reported.',
    '- **Intervals** are 95 % stratified bootstrap intervals (2,000 resamples).',
  ].join('\n');

  const exploratory = r.exploratory.length
    ? `
### Exploratory, not a result

Chosen after looking at the labels above, so it is not an evaluation. It shows where the next version should go and
will be measured on a new, blind sample from a later census.

| Operating point | Precision | Recall | F1 |
|---|---|---|---|
${table(r.exploratory)}
${design.exploratoryThresholds.includes(1) ? `\nAt one signal, ${r.control.flaggedAtOneSignal} of ${r.control.legitLabelled} legitimate tutorials in the control group would be flagged.\n` : ''}`
    : '';

  const controlLine =
    `Of ${r.control.legitLabelled} legitimate tutorials in the control sample, Baitline flagged **${r.control.flaggedByBaitline}** as lures.` +
    (design.thresholds.includes(1) ? ` At 1 or more signals it flagged **${r.control.flaggedAtOneSignal}**.` : '');

  return `## Round ${round}

Census run \`${r.run.split(/[\\/]/).pop()}\`, evaluated on ${r.generatedAt.slice(0, 10)}.

### Method

${method}

### Agreement between annotators

| | Value |
|---|---|
| Raw agreement | ${pct(r.agreement.percent)} |
| Cohen's kappa (lure / legit / unclear) | ${fixed(r.agreement.kappa3)} |
| Cohen's kappa (lure vs. not) | ${fixed(r.agreement.kappaLure)} |
| Disagreements ${adjudicated ? 'left after adjudication' : 'waiting for a human'} | ${r.agreement.disputed} |

### Results on the census

| Method | Precision | Recall | F1 |
|---|---|---|---|
${table(r.methods)}
${exploratory}
### Control group

${controlLine}

### Each signal on its own

| Signal | Sampled census videos with it | Precision |
|---|---|---|
${r.perSignal.map((s) => `| ${s.label} | ${s.sampledWithSignal} | ${s.precision === null ? '–' : pct(s.precision)} |`).join('\n')}

### Strata

| Stratum | In the run | Sampled | Labelled lure | Labelled legit | Unclear or disputed |
|---|---|---|---|---|---|
${r.strata.map((s) => `| ${s.stratum} | ${s.populationSize} | ${s.sampled} | ${s.goldLure} | ${s.goldLegit} | ${s.unclearOrDisputed} |`).join('\n')}
`;
}

/** docs/EVALUATION.md: every published round, oldest first, then the limits. */
export function renderEvaluationDoc(results: Published[]): string {
  const rounds = [...results].sort((a, b) => (a.round ?? 1) - (b.round ?? 1));
  return `# Evaluation

Generated by \`analysis/evaluate.ts\` from the published results of each round (\`data/public/evaluation.json\` for
round 1, \`data/public/evaluation-round-<n>.json\` for later rounds). Do not edit by hand: re-run the script.

Each round is a new blind sample from one census run, labelled once and never merged with another round, so adding a
round never changes the numbers of an earlier one.

${rounds.map(renderRound).join('\n')}
## Limits

- The labels come from two AI models and one human tie-breaker, not from a panel of experts.
- "Lure" is judged from the text: nothing was downloaded, so a lure is a video that sends viewers to run an
  unofficial program, not a confirmed malware sample.
- One census run, one moment: blocklists improve over time, so their recall here is a snapshot.
`;
}

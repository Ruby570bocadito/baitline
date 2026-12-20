// Small, dependency-free statistics used by the analysis scripts. Each function is tested in test/stats.test.ts.

/** Kaplan–Meier survival with delayed entry (left truncation).
 *  Each subject is observed from `entry` to `exit` (same time scale, e.g. days since the video was published);
 *  `event` is true if the video was removed at `exit`, false if it was still up when last checked (censored).
 *  A subject is only in the risk set at time t if entry < t <= exit: a video first seen at age 30 days cannot have
 *  been removed at age 10, so it must not count as "at risk" before it was seen. */
export function kaplanMeier(subjects: { entry: number; exit: number; event: boolean }[]) {
  const times = [...new Set(subjects.filter((s) => s.event).map((s) => s.exit))].sort((a, b) => a - b);
  let s = 1;
  const steps: { t: number; survival: number; atRisk: number; events: number }[] = [];
  for (const t of times) {
    const atRisk = subjects.filter((x) => x.entry < t && x.exit >= t).length;
    const events = subjects.filter((x) => x.event && x.exit === t).length;
    if (atRisk === 0) continue;
    s *= 1 - events / atRisk;
    steps.push({ t, survival: s, atRisk, events });
  }
  const median = steps.find((x) => x.survival <= 0.5)?.t ?? null;
  return { steps, median, n: subjects.length, events: subjects.filter((x) => x.event).length };
}

/** Cohen's kappa for two annotators over the same items. */
export function cohenKappa(a: string[], b: string[]): number {
  if (a.length !== b.length || a.length === 0) throw new Error('kappa needs two equal, non-empty lists');
  const n = a.length;
  const cats = [...new Set([...a, ...b])];
  const po = a.filter((x, i) => x === b[i]).length / n;
  const pe = cats.reduce((acc, c) => acc + (a.filter((x) => x === c).length / n) * (b.filter((x) => x === c).length / n), 0);
  return pe === 1 ? 1 : (po - pe) / (1 - pe);
}

export interface Weighted {
  /** true = predicted lure */
  predicted: boolean;
  /** true = labelled lure */
  actual: boolean;
  /** inverse sampling weight: how many videos of the population this sampled video stands for */
  weight: number;
  stratum: string;
}

export function confusion(items: Weighted[]) {
  let tp = 0, fp = 0, fn = 0, tn = 0;
  for (const x of items) {
    if (x.predicted && x.actual) tp += x.weight;
    else if (x.predicted) fp += x.weight;
    else if (x.actual) fn += x.weight;
    else tn += x.weight;
  }
  const precision = tp + fp ? tp / (tp + fp) : NaN;
  const recall = tp + fn ? tp / (tp + fn) : NaN;
  const f1 = precision + recall ? (2 * precision * recall) / (precision + recall) : NaN;
  return { tp, fp, fn, tn, precision, recall, f1 };
}

/** Deterministic PRNG (mulberry32). */
export function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 95 % percentile bootstrap for precision, recall and F1, resampling within each stratum. */
export function bootstrap(items: Weighted[], reps = 2000, seed = 7) {
  const r = rng(seed);
  const byStratum = new Map<string, Weighted[]>();
  for (const x of items) byStratum.set(x.stratum, [...(byStratum.get(x.stratum) ?? []), x]);
  const acc = { precision: [] as number[], recall: [] as number[], f1: [] as number[] };
  for (let i = 0; i < reps; i++) {
    const sample: Weighted[] = [];
    for (const group of byStratum.values()) for (let j = 0; j < group.length; j++) sample.push(group[Math.floor(r() * group.length)]);
    const c = confusion(sample);
    for (const k of ['precision', 'recall', 'f1'] as const) if (!Number.isNaN(c[k])) acc[k].push(c[k]);
  }
  const ci = (v: number[]) => {
    const s = [...v].sort((a, b) => a - b);
    return s.length ? [s[Math.floor(0.025 * (s.length - 1))], s[Math.ceil(0.975 * (s.length - 1))]] : [NaN, NaN];
  };
  return { precision: ci(acc.precision), recall: ci(acc.recall), f1: ci(acc.f1) };
}

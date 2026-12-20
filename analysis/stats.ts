// Small, dependency-free statistics used by the analysis scripts. Each function is tested in test/stats.test.ts.

export interface Subject {
  /** Time the subject was first observed (e.g. the video's age in days when a census first saw it). */
  entry: number;
  /** Time of the event, or of the last observation if there was no event. */
  exit: number;
  /** true if the event (removal) happened at `exit`; false if the subject was still up when last checked (censored). */
  event: boolean;
}

/** Kaplan–Meier survival with delayed entry (left truncation).
 *  A subject is in the risk set at time t only if entry < t <= exit, and its event counts only inside that same
 *  interval: a video first seen at age 30 days cannot have been removed at age 10, and a zero-length interval never
 *  adds an event (two of them used to drive the estimate below zero).
 *  With minAtRisk, the curve starts at the first event time with at least that many subjects at risk (it is then the
 *  share still up among those still up just before that time: with delayed entry the earliest risk sets are tiny and
 *  one event there would scale the whole curve) and stops before the first later event time with fewer. */
export function kaplanMeier(subjects: Subject[], opts: { minAtRisk?: number } = {}) {
  const min = Math.max(1, opts.minAtRisk ?? 1);
  const inRiskSet = (x: Subject, t: number) => x.entry < t && t <= x.exit;
  const countable = subjects.filter((x) => x.event && x.entry < x.exit);
  const times = [...new Set(countable.map((x) => x.exit))].sort((a, b) => a - b);
  let s = 1;
  const steps: { t: number; survival: number; atRisk: number; events: number }[] = [];
  let eventsBeforeStart = 0;
  let stoppedAt: number | null = null;
  for (const t of times) {
    const atRisk = subjects.filter((x) => inRiskSet(x, t)).length;
    const events = countable.filter((x) => x.exit === t).length;
    if (atRisk < min) {
      if (steps.length) {
        stoppedAt = t;
        break;
      }
      eventsBeforeStart += events;
      continue;
    }
    s *= 1 - events / atRisk;
    steps.push({ t, survival: s, atRisk, events });
  }
  const median = steps.find((x) => x.survival <= 0.5)?.t ?? null;
  return {
    steps,
    median,
    n: subjects.length,
    events: subjects.filter((x) => x.event).length,
    minAtRisk: min,
    /** First time on the curve (null without steps): the curve is conditional on being up just before it. */
    from: steps[0]?.t ?? null,
    eventsBeforeStart,
    /** First event time left out because fewer than minAtRisk were at risk (null if the curve ran to the end). */
    stoppedAt,
  };
}

/** Cohen's kappa for two annotators over the same items. NaN (undefined) when both used one and the same label for
 *  every item: there is no variation to agree on beyond chance. */
export function cohenKappa(a: string[], b: string[]): number {
  if (a.length !== b.length || a.length === 0) throw new Error('kappa needs two equal, non-empty lists');
  return weightedAgreement(a, b, a.map(() => 1)).kappa;
}

/** Agreement and Cohen's kappa with a weight per item, for example the sampling weight that takes a stratified sample
 *  back to its population: an oversampled stratum where everybody agrees then counts only as much as it is common.
 *  With equal weights it is plain Cohen's kappa. Kappa is NaN when both used one and the same label for every item. */
export function weightedAgreement(a: string[], b: string[], w: number[]): { percent: number; kappa: number } {
  if (a.length !== b.length || a.length !== w.length || a.length === 0) throw new Error('agreement needs equal, non-empty lists');
  const total = w.reduce((x, y) => x + y, 0);
  const pa = new Map<string, number>();
  const pb = new Map<string, number>();
  let po = 0;
  a.forEach((x, i) => {
    if (x === b[i]) po += w[i];
    pa.set(x, (pa.get(x) ?? 0) + w[i]);
    pb.set(b[i], (pb.get(b[i]) ?? 0) + w[i]);
  });
  po /= total;
  const pe = [...new Set([...a, ...b])].reduce((acc, c) => acc + ((pa.get(c) ?? 0) / total) * ((pb.get(c) ?? 0) / total), 0);
  return { percent: po, kappa: Math.abs(pe - 1) < 1e-12 ? NaN : (po - pe) / (1 - pe) };
}

// ---------------------------------------------------------------------------------------------------------------
// Exact binomial interval.

const logFactorials = (n: number) => {
  const f = new Float64Array(n + 1);
  for (let i = 2; i <= n; i++) f[i] = f[i - 1] + Math.log(i);
  return f;
};

/** P(X <= x) for X ~ Binomial(n, p), summed in log space. */
function binomialCdf(x: number, n: number, p: number, lf: Float64Array): number {
  if (p <= 0) return 1;
  if (p >= 1) return x >= n ? 1 : 0;
  let sum = 0;
  for (let k = 0; k <= x; k++) sum += Math.exp(lf[n] - lf[k] - lf[n - k] + k * Math.log(p) + (n - k) * Math.log1p(-p));
  return Math.min(1, sum);
}

/** Root of a function that changes sign once on [0, 1], by bisection. */
function bisect(f: (p: number) => number): number {
  let lo = 0;
  let hi = 1;
  const rising = f(1) > f(0);
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (f(mid) > 0 === rising) hi = mid;
    else lo = mid;
  }
  return (lo + hi) / 2;
}

/** Exact (Clopper–Pearson) two-sided interval for x successes out of n trials, 95 % by default. It never claims more
 *  certainty than the counts give: 80 of 80 → 95.5–100 %, 0 of 54 → 0–6.6 %. */
export function clopperPearson(x: number, n: number, level = 0.95): [number, number] {
  if (!Number.isInteger(x) || !Number.isInteger(n) || n <= 0 || x < 0 || x > n) return [NaN, NaN];
  const tail = (1 - level) / 2;
  const lf = logFactorials(n);
  const lower = x === 0 ? 0 : x === n ? Math.pow(tail, 1 / n) : bisect((p) => 1 - binomialCdf(x - 1, n, p, lf) - tail);
  const upper = x === n ? 1 : x === 0 ? 1 - Math.pow(tail, 1 / n) : bisect((p) => tail - binomialCdf(x, n, p, lf));
  return [lower, upper];
}

// ---------------------------------------------------------------------------------------------------------------
// Exact intervals for clustered shares, and Fisher's exact test.

/** log Γ(x) for x > 0 (Lanczos, g = 7): about 15 significant digits. */
function logGamma(x: number): number {
  const c = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905,
    -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - logGamma(1 - x);
  x -= 1;
  let a = c[0];
  const t = x + 7.5;
  for (let i = 1; i < 9; i++) a += c[i] / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}

/** Continued fraction of the incomplete beta function (modified Lentz). */
function betaFraction(x: number, a: number, b: number): number {
  const tiny = 1e-300;
  let c = 1;
  let d = 1 - ((a + b) * x) / (a + 1);
  if (Math.abs(d) < tiny) d = tiny;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= 500; m++) {
    const m2 = 2 * m;
    for (const aa of [(m * (b - m) * x) / ((a - 1 + m2) * (a + m2)), (-(a + m) * (a + b + m) * x) / ((a + m2) * (a + 1 + m2))]) {
      d = 1 + aa * d;
      if (Math.abs(d) < tiny) d = tiny;
      c = 1 + aa / c;
      if (Math.abs(c) < tiny) c = tiny;
      d = 1 / d;
      h *= d * c;
    }
    if (Math.abs(d * c - 1) < 1e-15) break;
  }
  return h;
}

/** The regularised incomplete beta function I_x(a, b), for a, b > 0: the CDF of a Beta(a, b) variable at x. */
export function betaCdf(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const front = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log1p(-x));
  return x < (a + 1) / (a + b + 2) ? (front * betaFraction(x, a, b)) / a : 1 - (front * betaFraction(1 - x, b, a)) / b;
}

/** The Clopper–Pearson interval in its beta form, which also takes a non-integer x out of a non-integer n (an effective
 *  sample size): lower = Beta(α/2; x, n − x + 1), upper = Beta(1 − α/2; x + 1, n − x). For integers it is
 *  clopperPearson. */
export function exactInterval(x: number, n: number, level = 0.95): [number, number] {
  if (!(n > 0) || !(x >= 0) || x > n) return [NaN, NaN];
  const tail = (1 - level) / 2;
  const quantile = (q: number, a: number, b: number) => bisect((p) => betaCdf(p, a, b) - q);
  const lower = x === 0 ? 0 : quantile(tail, x, n - x + 1);
  const upper = x === n ? 1 : quantile(1 - tail, x + 1, n - x);
  return [lower, upper];
}

/** A share when the items come in clusters (the videos of one channel are not independent), with an exact interval that
 *  carries the clustering: Clopper–Pearson at the effective sample size n* = p(1 − p) / v, where v is the variance of the
 *  share between clusters (the ratio estimator, k/(k − 1) Σ (y_c − p m_c)² / n²), kept between the number of clusters k
 *  (all of a cluster's items alike) and the number of items n (as if independent). With no event or every item an event
 *  v is 0 and says nothing about the clustering, so n* = k, the cautious end (Korn and Graubard 1998). Items without a
 *  cluster are clusters of their own; with no clusters at all it is clopperPearson. */
export function clusteredShare(items: { cluster?: string | null; event: boolean }[], level = 0.95) {
  const n = items.length;
  if (n === 0) return { events: 0, of: 0, clusters: 0, effectiveN: 0, share: NaN, ci: [NaN, NaN] as [number, number] };
  const byCluster = new Map<string, { m: number; y: number }>();
  items.forEach((it, i) => {
    const key = it.cluster ?? `#${i}`;
    const c = byCluster.get(key) ?? { m: 0, y: 0 };
    c.m++;
    if (it.event) c.y++;
    byCluster.set(key, c);
  });
  const k = byCluster.size;
  const events = items.filter((it) => it.event).length;
  const p = events / n;
  let effectiveN = k;
  if (events > 0 && events < n && k > 1) {
    let sum = 0;
    for (const c of byCluster.values()) sum += (c.y - p * c.m) ** 2;
    const v = ((k / (k - 1)) * sum) / (n * n);
    effectiveN = v > 0 ? Math.min(n, Math.max(k, (p * (1 - p)) / v)) : n;
  }
  return { events, of: n, clusters: k, effectiveN, share: p, ci: exactInterval(p * effectiveN, effectiveN, level) };
}

/** Two-sided p-value of Fisher's exact test for x1 events out of n1 against x2 out of n2: the probability, with both
 *  margins fixed, of a table at most as likely as the one observed. */
export function fisherExact(x1: number, n1: number, x2: number, n2: number): number {
  if (![x1, n1, x2, n2].every((v) => Number.isInteger(v) && v >= 0) || x1 > n1 || x2 > n2) return NaN;
  const n = n1 + n2;
  const events = x1 + x2;
  if (n === 0) return 1;
  const lf = logFactorials(n);
  const logChoose = (a: number, b: number) => lf[a] - lf[b] - lf[a - b];
  const prob = (x: number) => Math.exp(logChoose(n1, x) + logChoose(n2, events - x) - logChoose(n, events));
  const observed = prob(x1);
  let p = 0;
  for (let x = Math.max(0, events - n2); x <= Math.min(n1, events); x++) {
    const px = prob(x);
    if (px <= observed * (1 + 1e-7)) p += px;
  }
  return Math.min(1, p);
}

// ---------------------------------------------------------------------------------------------------------------
// Weighted metrics of a stratified sample.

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

/** One sampled video of a stratified sample, labelled or not. */
export interface Labelled {
  /** true = predicted lure */
  predicted: boolean;
  /** true = lure, false = not a lure, null = undecided ("unclear", or the annotators disagreed and nobody settled it) */
  actual: boolean | null;
  stratum: string;
  /** Videos of this stratum in the population (the census run). */
  stratumSize: number;
  /** Resampling unit of the bootstrap, the channel. Without it each video is its own unit. */
  cluster?: string;
  /** false: outside the part of the population being measured (a domain, such as "videos not used to set the
   *  threshold"). The video still counts for its stratum's weights, but not in the metrics. Default true. */
  domain?: boolean;
}

const inDomain = (x: { domain?: boolean }) => x.domain !== false;

/** The decided videos, each weighted by stratumSize / decided videos of its stratum: undecided videos are treated as
 *  missing at random within their stratum, so their share of the population is spread over the decided ones instead
 *  of vanishing. Extra properties of the items are kept. */
export function decidedWeights<T extends Labelled>(items: T[]): (T & { actual: boolean; weight: number })[] {
  const decided = new Map<string, number>();
  for (const x of items) if (x.actual !== null) decided.set(x.stratum, (decided.get(x.stratum) ?? 0) + 1);
  return items
    .filter((x): x is T & { actual: boolean } => x.actual !== null)
    .map((x) => ({ ...x, weight: x.stratumSize / decided.get(x.stratum)! }));
}

/** Every undecided video settled one way, each sampled video weighted by stratumSize / sampled. */
function settled(items: Labelled[], ifFlagged: boolean, ifNotFlagged: boolean): Weighted[] {
  const sampled = new Map<string, number>();
  for (const x of items) sampled.set(x.stratum, (sampled.get(x.stratum) ?? 0) + 1);
  return items.filter(inDomain).map((x) => ({
    predicted: x.predicted,
    actual: x.actual ?? (x.predicted ? ifFlagged : ifNotFlagged),
    weight: x.stratumSize / sampled.get(x.stratum)!,
    stratum: x.stratum,
  }));
}

const pick = (c: ReturnType<typeof confusion>) => ({ precision: c.precision, recall: c.recall, f1: c.f1 });

/** Precision, recall and F1 on the population with undecided videos missing at random within stratum (the central
 *  estimate), and what they would be if the undecided videos all went one way:
 *  - bounds: the worst case for the method (undecided videos it flagged are not lures, the others are) and the best
 *    case (the opposite). No assignment of the undecided videos gives a value outside them.
 *  - scenarios: every undecided video a lure, and none. For a method that flags no undecided video they are the
 *    bounds. */
export function estimate(items: Labelled[]) {
  const central = confusion(decidedWeights(items).filter(inDomain));
  const worst = pick(confusion(settled(items, false, true)));
  const best = pick(confusion(settled(items, true, false)));
  return {
    ...central,
    bounds: {
      precision: [worst.precision, best.precision] as [number, number],
      recall: [worst.recall, best.recall] as [number, number],
      f1: [worst.f1, best.f1] as [number, number],
    },
    scenarios: {
      undecidedAllLure: pick(confusion(settled(items, true, true))),
      undecidedNoneLure: pick(confusion(settled(items, false, false))),
    },
  };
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

/** 2.5 % and 97.5 % percentiles of a list of replicates (NaN replicates are left out). */
export function percentileInterval(values: number[]): [number, number] {
  const s = values.filter((v) => !Number.isNaN(v)).sort((a, b) => a - b);
  return s.length ? [s[Math.floor(0.025 * (s.length - 1))], s[Math.ceil(0.975 * (s.length - 1))]] : [NaN, NaN];
}

/** Every replicate of a cluster bootstrap (see clusterBootstrap), statistic by statistic. Statistics computed in the
 *  same replicate are paired: the replicates of a difference are the differences of the replicates. */
export function clusterBootstrapReplicates<T extends Labelled, K extends string>(
  items: T[],
  stat: (sample: T[]) => Record<K, number>,
  opts: { reps?: number; seed?: number } = {},
): Record<K, number[]> {
  const reps = opts.reps ?? 2000;
  const r = rng(opts.seed ?? 7);
  const strata = new Map<string, Map<string, T[]>>();
  items.forEach((x, i) => {
    if (!strata.has(x.stratum)) strata.set(x.stratum, new Map());
    const clusters = strata.get(x.stratum)!;
    const id = x.cluster ?? `#${i}`;
    if (!clusters.has(id)) clusters.set(id, []);
    clusters.get(id)!.push(x);
  });
  const groups = [...strata.values()].map((c) => [...c.values()]);
  const acc = new Map<K, number[]>();
  for (let i = 0; i < reps; i++) {
    const sample: T[] = [];
    for (const clusters of groups) for (let j = 0; j < clusters.length; j++) sample.push(...clusters[Math.floor(r() * clusters.length)]);
    for (const [k, v] of Object.entries(stat(sample)) as [K, number][]) {
      if (!acc.has(k)) acc.set(k, []);
      acc.get(k)!.push(v);
    }
  }
  return Object.fromEntries(acc) as Record<K, number[]>;
}

/** 95 % percentile cluster bootstrap. Each replicate draws, within every stratum, as many clusters (channels) as the
 *  stratum has, with replacement, and keeps all their sampled videos, decided or not; `stat` then recomputes its
 *  weights from what was drawn (see decidedWeights). So the interval carries the channel clustering and the varying
 *  number of decided videos, not just video-to-video noise. */
export function clusterBootstrap<T extends Labelled, K extends string>(
  items: T[],
  stat: (sample: T[]) => Record<K, number>,
  opts: { reps?: number; seed?: number } = {},
): Record<K, [number, number]> {
  const all = clusterBootstrapReplicates(items, stat, opts);
  return Object.fromEntries(Object.entries<number[]>(all).map(([k, v]) => [k, percentileInterval(v)])) as Record<K, [number, number]>;
}

/** A paired difference (A minus B, both computed in every replicate of one bootstrap): its point value, 95 % interval,
 *  the share of replicates where it is 0 or less, and whether the interval leaves 0 out. Only then may one say that
 *  A does more than B (or less, when the whole interval is below 0). */
export function pairedDifference(point: number, replicates: number[]) {
  const valid = replicates.filter((v) => !Number.isNaN(v));
  const ci = percentileInterval(valid);
  return {
    value: point,
    ci,
    atOrBelowZero: valid.length ? valid.filter((v) => v <= 0).length / valid.length : NaN,
    clear: ci[0] > 0 || ci[1] < 0,
  };
}

/** The usual statistic of the cluster bootstrap: weighted precision, recall and F1 of one replicate (in the domain). */
export const metricsOf = <T extends Labelled>(sample: T[]) => pick(confusion(decidedWeights(sample).filter(inDomain)));

// Evaluation of one labelling round against the signals of the run it sampled, and the Markdown report of every
// round. The logic behind analysis/evaluate.ts.
//
// A round is evaluated from its own folder only (key.json, the two annotators' labels, optional human labels and
// adjudication, Baitline's verdicts and the channels as they were in the sampled run) and its blocklist lookups.
// Results of each round are published in their own file, and docs/EVALUATION.md is rebuilt from those files, so
// adding round 2 never changes round 1.
//
// The statistics in one paragraph (docs/EVALUATION.md says it in words). The population is the census videos of the
// sampled run, in strata by Baitline's verdict; control videos are kept apart. Each settled video (lure or legit)
// stands for stratum size / settled videos of its stratum: undecided videos ("unclear", or a disagreement nobody
// settled) are treated as missing at random within their stratum, and bounds show what they could change if they all
// went one way; a sensitivity check gives each undecided video the label of the annotator who decided. Intervals come
// from a cluster bootstrap (channels resampled within strata, weights recomputed every replicate), or are exact
// Clopper–Pearson intervals where a precision is a plain proportion of one stratum. Two methods are compared by the
// paired difference on the same replicates: one "catches more" only if that interval leaves 0 out.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import {
  clopperPearson,
  clusterBootstrap,
  clusterBootstrapReplicates,
  decidedWeights,
  estimate,
  metricsOf,
  pairedDifference,
  weightedAgreement,
  type Labelled,
} from './stats.ts';
import { HUMAN_FILES, channelSnapshot, roundOf, verdictSnapshot } from './sample-lib.ts';
import { FROZEN, FROZEN_LABELS, isFrozen } from './frozen/index.ts';

export const PUBLIC = join('data', 'public');

/** Published results of a round: round 1 keeps the original file name, which the web page reads. */
export const evaluationFile = (round: number): string => (round === 1 ? 'evaluation.json' : `evaluation-round-${round}.json`);
/** Blocklist lookups of a round (analysis/reputation.ts): round 1 keeps reputation.json. */
export const reputationFile = (round: number): string => (round === 1 ? 'reputation.json' : `reputation-round-${round}.json`);

export const BOOTSTRAP_REPS = 2000;
/** Paired differences decide whether one method "catches more": more replicates, so the call does not hang on noise. */
export const DIFFERENCE_REPS = 10000;
const SEED = 7;
const DIFFERENCE_SEED = 11;
const LABELS = ['lure', 'legit', 'unclear'];

export interface RunVerdict {
  group?: string;
  signals: string[];
  score: number;
  verdict: string;
  /** Round 2 on: the same video scored by each frozen signal set compared in the round. */
  bySet?: Record<string, { signals: string[]; score: number }>;
}

export interface RoundKeyEntry {
  stratum: string;
  stratumSize: number;
  sampled: number;
  /** Round 2 on: the description is a near-duplicate of an earlier round's item (a template seen before). */
  similarToEarlier?: boolean;
}

/** Blocklist lookups of one sampled video (perVideo in reputation-per-video.json, private). */
export interface VideoReputation {
  flagged: boolean;
  /** Links that were looked up (older files may lack the fields below). */
  links?: number;
  /** Which lookup flagged it: a domain the video links to (whole-domain lookup), or the exact link on a file host or
   *  shortener. */
  flaggedBy?: { ownDomain: boolean; exactUrl: boolean };
  /** What was never looked up: Discord or Telegram invites (social hosts), and whether the description sends the
   *  reader to a pinned or first comment for the link (comments are not read). */
  notLookedUp?: { chatLinks: number; pointsToComment: boolean };
  unseenByVirusTotal?: number;
}

/** What the report needs to say about the lookups themselves (top level of data/public/reputation*.json). */
export interface ReputationMeta {
  checkedAt?: string;
  lookupsFrom?: string;
  lookupsTo?: string;
  collectedAt?: string;
  minutesAfterCollection?: [number, number];
  rule?: string;
  queried?: string[];
  notQueried?: string[];
  genericHostLinks?: { checked: number; flagged: number; neverSeenByVirusTotal: number; byKind?: Record<string, number> };
}

/** Where a round's operating point and signal sets came from, and what ships now (stated in the report). */
export interface Provenance {
  measured: string;
  thresholdOrigin: string;
  tuning: string;
  shipsNow: string;
}

export interface RoundInput {
  round: number;
  runPath: string;
  key: Record<string, RoundKeyEntry>;
  verdicts: Map<string, RunVerdict>;
  A: Map<string, string>;
  B: Map<string, string>;
  /** A person's call on disagreements (adjudicated.json, optional). */
  adjudicated: Record<string, string>;
  /** A person's own labels (human-*.jsonl, optional): they settle disagreements and replace the models' label where
   *  they differ from it. */
  human?: Map<string, string>;
  /** AI models' labels (model-<name>.jsonl, round 2 on): a second source, compared with the gold, never used as gold. */
  models?: Map<string, Map<string, string>>;
  /** Channel of each sampled video: the bootstrap's resampling unit. Without it each video is its own unit. */
  channels?: Map<string, string> | null;
  /** Blocklist lookups per video, or null when they were not made for every sampled video of this round. */
  reputation: Record<string, VideoReputation> | null;
  reputationMeta?: ReputationMeta | null;
  /** Who labelled, and (blinding) how the items reached them without the key, if recorded. */
  annotators: { A: string; B: string; blinding?: string | null; people?: boolean; adjudicator?: string };
  /** Operating points fixed before labelling: reported as results. Round 1: [2]. */
  thresholds: number[];
  /** Operating points chosen after seeing the labels: reported apart. Round 1: [1]. */
  exploratoryThresholds: number[];
  /** Ids left out because an earlier round used them (null for round 1). */
  excludedEarlierIds: number | null;
  signals: { id: string; label: string }[];
  generatedAt: string;
  /** Bootstrap replicates (default 2,000; paired differences use DIFFERENCE_REPS). */
  reps?: number;
  /** Frozen signal sets compared on this round, the shipped one first (round 2: ["v2.2", "v1"]). Absent: the run's
   *  own set only. */
  signalSets?: string[] | null;
  /** Ids whose description, as the annotators read it, has a sentence addressed to AI readers. */
  aiAddressed?: Set<string> | null;
  /** Ids used before the round to set its threshold (round 1: the premise check), if known. */
  premiseIds?: Set<string> | null;
  /** Which estimate the round pre-registered as primary: "all" videos, or "newTemplates" (without near-duplicates of
   *  an earlier round's items). Round 1: "all". */
  primary?: 'all' | 'newTemplates';
  provenance?: Provenance | null;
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
const BASELINE = 'Flag every video (baseline)';
export const methodName = (t: number): string => `Baitline signals (${t} or more)`;
export const exploratoryName = (t: number): string => `${t} or more signals (exploratory)`;
/** Method names when a round compares frozen signal sets (round 2 on). */
export const setMethodName = (set: string, t: number): string => `Baitline ${set} (${t} or more signals)`;

const sumWeights = (xs: { weight: number }[]) => xs.reduce((a, x) => a + x.weight, 0);
const shareOf = <T extends { weight: number }>(xs: T[], f: (x: T) => boolean) => {
  const all = sumWeights(xs);
  return all ? sumWeights(xs.filter(f)) / all : NaN;
};

/** Agreement of two label lists over the same videos. Kappa is NaN (null in JSON) when it is undefined. */
function agreementOf(a: string[], b: string[]) {
  if (!a.length) return { n: 0, percent: NaN, kappa3: NaN, kappaLure: NaN };
  const three = weightedAgreement(a, b, a.map(() => 1));
  const lure = weightedAgreement(a.map((x) => String(x === 'lure')), b.map((x) => String(x === 'lure')), a.map(() => 1));
  return { n: a.length, percent: three.percent, kappa3: three.kappa, kappaLure: lure.kappa };
}

type Tagged = Labelled & { linked: boolean; baitline: boolean; blocklists: boolean; pinned: boolean; chat: boolean; ownDomain: boolean; exactUrl: boolean };

/** Recall of Baitline, blocklists and either of the two on all lures and on the lures with a looked-up link, and the
 *  paired differences between them (computed in the same replicate, so their intervals are paired). */
function blocklistShares(sample: Tagged[]) {
  const lures = decidedWeights(sample).filter((x) => x.actual);
  const linked = lures.filter((x) => x.linked);
  const r = {
    allBaitline: shareOf(lures, (x) => x.baitline),
    allBlocklists: shareOf(lures, (x) => x.blocklists),
    allEither: shareOf(lures, (x) => x.baitline || x.blocklists),
    linkedShare: shareOf(lures, (x) => x.linked),
    linkedBaitline: shareOf(linked, (x) => x.baitline),
    linkedBlocklists: shareOf(linked, (x) => x.blocklists),
    linkedEither: shareOf(linked, (x) => x.baitline || x.blocklists),
  };
  return {
    ...r,
    baitlineMinusBlocklists: r.allBaitline - r.allBlocklists,
    blocklistsMinusBaitlineLinked: r.linkedBlocklists - r.linkedBaitline,
    eitherMinusBaitline: r.allEither - r.allBaitline,
    eitherMinusBlocklists: r.allEither - r.allBlocklists,
  };
}

export function evaluateRound(input: RoundInput) {
  const { key, verdicts: run, A, B, adjudicated, reputation } = input;
  const human = input.human ?? new Map<string, string>();
  const reps = input.reps ?? BOOTSTRAP_REPS;
  const boot = { reps, seed: SEED };
  const diffBoot = { reps: Math.max(reps, input.reps === undefined ? DIFFERENCE_REPS : reps), seed: DIFFERENCE_SEED };
  const warnings: string[] = [];
  const ids = Object.keys(key).filter((id) => A.has(id) && B.has(id) && run.has(id));
  if (ids.length < Object.keys(key).length) warnings.push(`${Object.keys(key).length - ids.length} sampled videos lack a label or a run row`);
  for (const [id, label] of human) {
    if (!(id in key)) warnings.push(`human label for ${id}, which is not in this round's sample`);
    else if (!LABELS.includes(label)) warnings.push(`human label "${label}" for ${id} is not lure, legit or unclear`);
  }
  const sets = input.signalSets?.length ? input.signalSets : null;
  for (const set of sets ?? []) if (ids.some((i) => !run.get(i)!.bySet?.[set])) warnings.push(`some verdicts lack signal set ${set}`);
  const primarySet = sets?.[0] ?? null;
  const scoreIn = (set: string | null) => (i: string) => (set ? (run.get(i)!.bySet?.[set]?.score ?? 0) : run.get(i)!.score);
  const signalsIn = (set: string | null) => (i: string) => (set ? (run.get(i)!.bySet?.[set]?.signals ?? []) : run.get(i)!.signals);
  const score = scoreIn(primarySet);
  const signalsOf = signalsIn(primarySet);

  // 1. Agreement between the two annotators: overall, in each stratum, and weighted back to the census (the sample
  //    oversamples the lure stratum, where they always agree, so the plain figure flatters them).
  const pair = (subset: string[]) => agreementOf(subset.map((i) => A.get(i)!), subset.map((i) => B.get(i)!));
  const overall = pair(ids);
  const perStratum = STRATA.map((s) => ({ stratum: s, ...pair(ids.filter((i) => key[i].stratum === s)) })).filter((x) => x.n > 0);
  const census = ids.filter((i) => key[i].stratum !== 'control');
  const sampledIn = new Map<string, number>();
  for (const i of census) sampledIn.set(key[i].stratum, (sampledIn.get(key[i].stratum) ?? 0) + 1);
  const censusW = census.map((i) => key[i].stratumSize / sampledIn.get(key[i].stratum)!);
  const cw3 = census.length ? weightedAgreement(census.map((i) => A.get(i)!), census.map((i) => B.get(i)!), censusW) : { percent: NaN, kappa: NaN };
  const cwL = census.length
    ? weightedAgreement(census.map((i) => String(A.get(i) === 'lure')), census.map((i) => String(B.get(i) === 'lure')), censusW)
    : { percent: NaN, kappa: NaN };
  const sameDecided = ids.filter((i) => A.get(i) === B.get(i) && (A.get(i) === 'lure' || A.get(i) === 'legit')).length;

  // 2. Gold label. Where the annotators agree: their label, unless a person labelled the video otherwise. Where they
  //    disagree: the person's call (adjudicated.json, else human-*.jsonl), else undecided (disputed).
  const gold = new Map<string, string>();
  const disputed: string[] = [];
  let settledByHuman = 0;
  let changedByHuman = 0;
  for (const i of ids) {
    const h = human.get(i);
    if (A.get(i) === B.get(i)) {
      if (h && LABELS.includes(h) && h !== A.get(i)) changedByHuman++;
      gold.set(i, h && LABELS.includes(h) ? h : A.get(i)!);
    } else if (adjudicated[i] || (h && LABELS.includes(h))) {
      gold.set(i, adjudicated[i] || h!);
      settledByHuman++;
    } else disputed.push(i);
  }
  const actualOf = (i: string): boolean | null => (gold.get(i) === 'lure' ? true : gold.get(i) === 'legit' ? false : null);
  const decided = (i: string) => actualOf(i) !== null;
  // Sensitivity: an undecided video takes the label of the annotator who decided, when only one did (lure / unclear →
  // lure, legit / unclear → legit). Lure-vs-legit disagreements and "unclear" from both stay undecided.
  const leanOf = (i: string): boolean | null => {
    const a = actualOf(i);
    if (a !== null) return a;
    const pick = [A.get(i), B.get(i)].filter((l) => l === 'lure' || l === 'legit');
    const other = [A.get(i), B.get(i)].filter((l) => l === 'unclear');
    return pick.length === 1 && other.length === 1 ? pick[0] === 'lure' : null;
  };

  // 3. Metrics on the census population (strata lure / suspicious / clean), weighted back to stratum sizes.
  const channelOf = (i: string) => input.channels?.get(i);
  const item = (i: string, predicted: boolean, actual = actualOf, domain?: (i: string) => boolean): Labelled => ({
    predicted,
    actual: actual(i),
    stratum: key[i].stratum,
    stratumSize: key[i].stratumSize,
    cluster: channelOf(i),
    ...(domain ? { domain: domain(i) } : {}),
  });
  const atLeast = (t: number, set: string | null = primarySet) => (i: string) => scoreIn(set)(i) >= t;
  const main = atLeast(input.thresholds[0]);
  const blocklist = (i: string) => Boolean(reputation?.[i]?.flagged);
  const report = (name: string, pred: (i: string) => boolean, domain?: (i: string) => boolean) => {
    const items = census.map((i) => item(i, pred(i), actualOf, domain));
    const e = estimate(items);
    const ci = clusterBootstrap(items, metricsOf, boot);
    const inD = items.filter((x) => x.domain !== false);
    const flagged = inD.filter((x) => x.predicted && x.actual !== null);
    const flaggedLure = flagged.filter((x) => x.actual).length;
    // In one stratum every settled video has the same weight, so the precision is a plain proportion: exact interval.
    const exact = new Set(flagged.map((x) => x.stratum)).size === 1 ? clopperPearson(flaggedLure, flagged.length) : null;
    return {
      name,
      tp: e.tp,
      fp: e.fp,
      fn: e.fn,
      tn: e.tn,
      precision: e.precision,
      recall: e.recall,
      f1: e.f1,
      ci: { precision: exact ?? ci.precision, recall: ci.recall, f1: ci.f1 },
      ciMethod: { precision: exact ? 'exact (Clopper–Pearson)' : 'cluster bootstrap', recall: 'cluster bootstrap', f1: 'cluster bootstrap' },
      bounds: e.bounds,
      scenarios: e.scenarios,
      counts: {
        flagged: flagged.length,
        flaggedLure,
        flaggedUndecided: inD.filter((x) => x.predicted && x.actual === null).length,
        lures: inD.filter((x) => x.actual === true).length,
        luresFlagged: inD.filter((x) => x.actual === true && x.predicted).length,
      },
    };
  };
  const methodsFor = (domain?: (i: string) => boolean) => {
    const out = sets
      ? sets.flatMap((set) => input.thresholds.map((t) => report(setMethodName(set, t), atLeast(t, set), domain)))
      : input.thresholds.map((t) => report(methodName(t), atLeast(t), domain));
    if (reputation) out.push(report(BLOCKLISTS, blocklist, domain), report('Either', (i) => main(i) || blocklist(i), domain));
    return out;
  };
  const methods = methodsFor();
  const exploratory = input.exploratoryThresholds.map((t) => report(exploratoryName(t), atLeast(t)));
  // What any precision must be read against: flagging every census video.
  const baseline = report(BASELINE, () => true);
  const undecidedCensus = census.filter((i) => !decided(i)).length;

  // 3b. Frozen signal sets on the same videos (round 2 on): paired differences, shipped set minus the older one.
  let setComparison = null;
  if (sets && sets.length >= 2) {
    const [a, b] = sets;
    setComparison = input.thresholds.map((t) => {
      const pa = atLeast(t, a);
      const pb = atLeast(t, b);
      const tagged = census.map((i) => ({ ...item(i, false), a: pa(i), b: pb(i) }));
      const stat = (s: typeof tagged) => {
        const w = decidedWeights(s);
        const lures = w.filter((x) => x.actual);
        const ma = metricsOf(s.map((x) => ({ ...x, predicted: x.a })));
        const mb = metricsOf(s.map((x) => ({ ...x, predicted: x.b })));
        return {
          recall: ma.recall - mb.recall,
          precision: ma.precision - mb.precision,
          onlyA: shareOf(lures, (x) => x.a && !x.b),
          onlyB: shareOf(lures, (x) => x.b && !x.a),
        };
      };
      const point = stat(tagged);
      const repl = clusterBootstrapReplicates(tagged, stat, diffBoot);
      return {
        threshold: t,
        sets: [a, b],
        recall: pairedDifference(point.recall, repl.recall),
        precision: pairedDifference(point.precision, repl.precision),
        luresOnlyA: point.onlyA,
        luresOnlyB: point.onlyB,
      };
    });
  }

  // 3c. Without near-duplicates of an earlier round's items (round 2 on): templates seen before may favour a signal
  //     set written after reading them.
  const nearDup = ids.filter((i) => key[i].similarToEarlier === true);
  const newTemplates = nearDup.length
    ? { excluded: nearDup.filter((i) => key[i].stratum !== 'control').length, methods: methodsFor((i) => key[i].similarToEarlier !== true) }
    : null;

  // 4. Baitline and the blocklists on the same lures. Most lures had no link that was looked up (the download sits in
  //    a pinned comment, behind a Discord or Telegram invite, or the text gives no link), so recall is also given on
  //    the lures that had one: the fair ground for a blocklist.
  let blocklistComparison = null;
  if (reputation) {
    const tagged: Tagged[] = census.map((i) => ({
      ...item(i, false),
      linked: (reputation[i]?.links ?? 0) > 0,
      baitline: main(i),
      blocklists: blocklist(i),
      pinned: reputation[i]?.notLookedUp?.pointsToComment ?? signalsOf(i).includes('link_in_pinned_comment'),
      chat: (reputation[i]?.notLookedUp?.chatLinks ?? 0) > 0,
      ownDomain: Boolean(reputation[i]?.flaggedBy?.ownDomain),
      exactUrl: Boolean(reputation[i]?.flaggedBy?.exactUrl),
    }));
    const central = blocklistShares(tagged);
    const ci = clusterBootstrap(tagged, blocklistShares, boot);
    const paired = clusterBootstrapReplicates(tagged, blocklistShares, diffBoot);
    const lures = decidedWeights(tagged).filter((x) => x.actual);
    const unlinked = lures.filter((x) => !x.linked);
    const byKind = (f: (x: Tagged) => boolean) => ({
      lures: tagged.filter((x) => x.actual === true && f(x)).length,
      legit: tagged.filter((x) => x.actual === false && f(x)).length,
      undecided: tagged.filter((x) => x.actual === null && f(x)).length,
    });
    const withCi = (k: 'allBaitline' | 'allBlocklists' | 'allEither' | 'linkedShare' | 'linkedBaitline' | 'linkedBlocklists' | 'linkedEither') => ({
      value: central[k],
      ci: ci[k],
    });
    const diff = (k: 'baitlineMinusBlocklists' | 'blocklistsMinusBaitlineLinked' | 'eitherMinusBaitline' | 'eitherMinusBlocklists') =>
      pairedDifference(central[k], paired[k]);
    blocklistComparison = {
      threshold: input.thresholds[0],
      linkInfo: census.every((i) => typeof reputation[i]?.links === 'number'),
      allLures: { baitline: withCi('allBaitline'), blocklists: withCi('allBlocklists'), either: withCi('allEither') },
      luresWithLookedUpLink: {
        share: withCi('linkedShare'),
        sampledLures: tagged.filter((x) => x.actual === true && x.linked).length,
        baitline: withCi('linkedBaitline'),
        blocklists: withCi('linkedBlocklists'),
        either: withCi('linkedEither'),
      },
      luresWithoutLookedUpLink: {
        share: shareOf(lures, (x) => !x.linked),
        sampledLures: tagged.filter((x) => x.actual === true && !x.linked).length,
        // Weighted shares of those lures: the description sends the reader to a pinned or first comment, carries a
        // Discord or Telegram invite, or neither (a site named without a link, or no download path in the text).
        pinnedComment: shareOf(unlinked, (x) => x.pinned),
        chatLink: shareOf(unlinked, (x) => x.chat),
        neither: shareOf(unlinked, (x) => !x.pinned && !x.chat),
      },
      // Sampled census videos flagged by the blocklists, by what was listed: a domain they link to (URLhaus "ever
      // listed" or 2+ VirusTotal engines on the domain) or the exact link on a file host or shortener.
      hitsByGranularity: { ownDomain: byKind((x) => x.ownDomain), exactUrl: byKind((x) => x.exactUrl) },
      lookups: input.reputationMeta ?? null,
      // Paired differences on the same lures, in percentage points of recall. "Clear" only if the 95 % interval leaves
      // 0 out; atOrBelowZero is the share of replicates where the first method did no better than the second.
      differences: {
        reps: diffBoot.reps,
        seed: diffBoot.seed,
        baitlineMinusBlocklists: diff('baitlineMinusBlocklists'),
        blocklistsMinusBaitlineLinked: diff('blocklistsMinusBaitlineLinked'),
        eitherMinusBaitline: diff('eitherMinusBaitline'),
        eitherMinusBlocklists: diff('eitherMinusBlocklists'),
      },
    };
  }

  // 5. Control group: legit tutorials, how many does Baitline wrongly flag? Exact intervals (plain counts).
  const controlIds = ids.filter((i) => key[i].stratum === 'control');
  const controlLegit = controlIds.filter((i) => gold.get(i) === 'legit');
  const controlFlagged = controlLegit.filter(main);
  const controlLoose = controlLegit.filter((i) => score(i) >= 1).length;
  const rate = (x: number, n: number) => ({ value: n ? x / n : NaN, ci: clopperPearson(x, n) });

  // 5b. Robustness: the same exact intervals with the channel, not the video, as the unit (a channel's videos are not
  //     independent). Precision: channels whose flagged, settled videos were all lures. Control: channels with a false
  //     alarm among those with a legit tutorial.
  const byChannel = (subset: string[]) => [...Map.groupBy(subset, (i) => channelOf(i) ?? `#${i}`).values()];
  const mainReport = methods[0];
  const flaggedSettled = census.filter((i) => main(i) && decided(i));
  const exactMain = mainReport?.ciMethod.precision.startsWith('exact');
  const precisionChannels = input.channels && exactMain && flaggedSettled.length ? byChannel(flaggedSettled) : null;
  const controlChannels = input.channels && controlLegit.length ? byChannel(controlLegit) : null;
  const robustness = {
    precisionByChannel: precisionChannels
      ? {
          channels: precisionChannels.length,
          allLures: precisionChannels.filter((g) => g.every((i) => actualOf(i) === true)).length,
          ci: clopperPearson(precisionChannels.filter((g) => g.every((i) => actualOf(i) === true)).length, precisionChannels.length),
        }
      : null,
    controlByChannel: controlChannels
      ? {
          channels: controlChannels.length,
          withFalseAlarm: controlChannels.filter((g) => g.some(main)).length,
          ci: clopperPearson(controlChannels.filter((g) => g.some(main)).length, controlChannels.length),
        }
      : null,
  };

  // 6. Each signal on its own (weighted precision among settled census videos that show it).
  const weighted = decidedWeights(census.map((i) => ({ ...item(i, false), id: i })));
  const perSignal = input.signals
    .map((s) => {
      const withSig = weighted.filter((x) => signalsOf(x.id).includes(s.id));
      return { signal: s.id, label: s.label, sampledWithSignal: withSig.length, precision: withSig.length ? shareOf(withSig, (x) => x.actual) : null };
    })
    .filter((s) => s.sampledWithSignal > 0); // signals added after the sampled run are evaluated on a later sample

  // 7. Strata table.
  const strata = STRATA.map((s) => {
    const inS = ids.filter((i) => key[i].stratum === s);
    return {
      stratum: s,
      populationSize: inS[0] ? key[inS[0]].stratumSize : 0,
      sampled: inS.length,
      goldLure: inS.filter((i) => gold.get(i) === 'lure').length,
      goldLegit: inS.filter((i) => gold.get(i) === 'legit').length,
      unclearOrDisputed: inS.filter((i) => !['lure', 'legit'].includes(gold.get(i) ?? '')).length,
      channels: input.channels ? new Set(inS.map((i) => channelOf(i) ?? i)).size : null,
      maxPerChannel: input.channels && inS.length ? Math.max(...[...Map.groupBy(inS, (i) => channelOf(i) ?? i).values()].map((v) => v.length)) : null,
    };
  });

  // 8. A person's labels against the models'; AI models (a second source) against the gold.
  const humanIds = ids.filter((i) => LABELS.includes(human.get(i) ?? ''));
  const agreedIds = humanIds.filter((i) => A.get(i) === B.get(i));
  const disputedHuman = humanIds.filter((i) => A.get(i) !== B.get(i));
  const versus = (subset: string[], other: (i: string) => string) => agreementOf(subset.map((i) => human.get(i)!), subset.map(other));
  const humanCheck = humanIds.length
    ? {
        labelled: humanIds.length,
        withA: versus(humanIds, (i) => A.get(i)!),
        withB: versus(humanIds, (i) => B.get(i)!),
        // Where the two models agreed: how often the person agrees with them (an audit of the consensus).
        withModelConsensus: versus(agreedIds, (i) => A.get(i)!),
        changedConsensus: changedByHuman,
        onDisagreements: {
          n: disputedHuman.length,
          sidedWithA: disputedHuman.filter((i) => human.get(i) === A.get(i)).length,
          sidedWithB: disputedHuman.filter((i) => human.get(i) === B.get(i)).length,
          neither: disputedHuman.filter((i) => human.get(i) !== A.get(i) && human.get(i) !== B.get(i)).length,
        },
      }
    : null;
  const modelCheck = input.models?.size
    ? [...input.models].map(([model, labels]) => {
        const withGold = ids.filter((i) => labels.has(i) && gold.has(i));
        const settled = withGold.filter(decided);
        return {
          model,
          labelled: labels.size,
          withGold: agreementOf(withGold.map((i) => labels.get(i)!), withGold.map((i) => gold.get(i)!)),
          onSettled: agreementOf(settled.map((i) => labels.get(i)!), settled.map((i) => gold.get(i)!)),
        };
      })
    : null;

  // 9. Sensitivity of the headline numbers to two choices: how the undecided videos are treated, and whether the
  //    videos used to set the threshold before the round (the premise check) are counted.
  const leanSettled = census.filter((i) => !decided(i) && leanOf(i) !== null).length;
  const leanReport = (name: string, pred: (i: string) => boolean) => {
    const items = census.map((i) => item(i, pred(i), leanOf));
    const e = estimate(items);
    return { name, precision: e.precision, recall: e.recall };
  };
  const leanMethods = (sets ? [setMethodName(primarySet!, input.thresholds[0])] : [methodName(input.thresholds[0])]).map((n) => leanReport(n, main));
  if (reputation) leanMethods.push(leanReport(BLOCKLISTS, blocklist), leanReport('Either', (i) => main(i) || blocklist(i)));
  for (const t of input.exploratoryThresholds) leanMethods.push(leanReport(exploratoryName(t), atLeast(t)));
  const premise = input.premiseIds?.size ? ids.filter((i) => input.premiseIds!.has(i)) : [];
  const sensitivity = {
    leanToDecided: {
      rule: 'an undecided video takes the label of the annotator who decided when the other said "unclear"; lure-vs-legit disagreements and videos both called unclear stay undecided (missing at random)',
      settled: leanSettled,
      stillUndecided: undecidedCensus - leanSettled,
      prevalence: leanReport(BASELINE, () => true).precision,
      methods: leanMethods,
    },
    withoutPremise: premise.length
      ? {
          excluded: premise.length,
          byStratum: Object.fromEntries(STRATA.map((s) => [s, premise.filter((i) => key[i].stratum === s).length]).filter(([, n]) => n)),
          methods: [report(sets ? setMethodName(primarySet!, input.thresholds[0]) : methodName(input.thresholds[0]), main, (i) => !input.premiseIds!.has(i))],
        }
      : null,
  };

  // 10. The lures Baitline missed at its main operating point: how many signals they showed, which one when they showed
  //     one, and how their download was handed out (these overlap). Weighted shares of all missed lures.
  const missed = weighted.filter((x) => x.actual && !main(x.id));
  const mainT = input.thresholds[0];
  const missedLures = missed.length
    ? {
        threshold: mainT,
        signalSet: primarySet,
        sampled: missed.length,
        byScore: Object.fromEntries(Array.from({ length: mainT }, (_, k) => [String(k), shareOf(missed, (x) => score(x.id) === k)])),
        bySingleSignal: Object.fromEntries(
          [...new Set(missed.filter((x) => score(x.id) === 1).map((x) => signalsOf(x.id)[0]))]
            .map((sig) => [sig, shareOf(missed, (x) => score(x.id) === 1 && signalsOf(x.id)[0] === sig)] as [string, number])
            .sort((p, q) => q[1] - p[1]),
        ),
        byDelivery: reputation
          ? {
              lookedUpLink: shareOf(missed, (x) => (reputation[x.id]?.links ?? 0) > 0),
              chatInvite: shareOf(missed, (x) => (reputation[x.id]?.notLookedUp?.chatLinks ?? 0) > 0),
              pointsToComment: shareOf(missed, (x) => Boolean(reputation[x.id]?.notLookedUp?.pointsToComment)),
              noneOfThese: shareOf(
                missed,
                (x) => !((reputation[x.id]?.links ?? 0) > 0) && !((reputation[x.id]?.notLookedUp?.chatLinks ?? 0) > 0) && !reputation[x.id]?.notLookedUp?.pointsToComment,
              ),
            }
          : null,
      }
    : null;

  // 11. Videos whose text speaks to AI readers, labelled by AI annotators: their labels, in case the text swayed them.
  const aiIds = input.aiAddressed ? ids.filter((i) => input.aiAddressed!.has(i)) : null;
  const aiAddressedText = aiIds
    ? {
        sampled: aiIds.length,
        labels: Object.fromEntries(
          [...Map.groupBy(aiIds, (i) => `A ${A.get(i)} / B ${B.get(i)}`)].map(([k, v]) => [k, v.length] as [string, number]).sort((p, q) => q[1] - p[1]),
        ),
        undecided: aiIds.filter((i) => !decided(i)).length,
      }
    : null;

  const result = {
    generatedAt: input.generatedAt,
    run: input.runPath,
    annotators: { A: input.annotators.A, B: input.annotators.B, adjudicated: settledByHuman, human: humanIds.length, blinding: input.annotators.blinding ?? null, ...(input.annotators.people ? { people: true, adjudicator: input.annotators.adjudicator ?? null } : {}) },
    sample: ids.length,
    agreement: {
      percent: overall.percent,
      kappa3: overall.kappa3,
      kappaLure: overall.kappaLure,
      disputed: disputed.length,
      perStratum,
      // Census strata weighted back to the run (stratum size / sampled): what agreement would be on the census itself.
      censusWeighted: { percent: cw3.percent, kappa3: cw3.kappa, kappaLure: cwL.kappa },
      // Both gave the same lure or legit label (two "unclear" are not counted as agreeing on a label).
      sameDecidedLabel: ids.length ? sameDecided / ids.length : NaN,
    },
    strata,
    methods,
    control: {
      legitLabelled: controlLegit.length,
      flaggedByBaitline: controlFlagged.length,
      flaggedAtOneSignal: controlLoose,
      falseAlarms: rate(controlFlagged.length, controlLegit.length),
      falseAlarmsAtOneSignal: rate(controlLoose, controlLegit.length),
      lureLabelled: controlIds.filter((i) => gold.get(i) === 'lure').length,
      undecided: controlIds.filter((i) => !decided(i)).length,
    },
    exploratory,
    perSignal,
    round: input.round,
    design: {
      thresholds: input.thresholds,
      exploratoryThresholds: input.exploratoryThresholds,
      blocklists: Boolean(reputation),
      excludedEarlierIds: input.excludedEarlierIds,
      weights: 'stratum size / settled videos of the stratum (undecided videos missing at random within stratum)',
      bootstrap: { reps, seed: SEED, unit: input.channels ? 'channel within stratum' : 'video within stratum' },
      signalSets: sets,
      primary: input.primary ?? 'all',
    },
    labelSource: {
      modelAgreement: ids.filter((i) => A.get(i) === B.get(i)).length - changedByHuman,
      human: humanIds.length,
      settledByHuman,
      changedByHuman,
      undecided: ids.filter((i) => !decided(i)).length,
      undecidedCensus,
    },
    baseline,
    prevalence: { value: baseline.precision, ci: baseline.ci.precision, bounds: baseline.bounds.precision },
    blocklistComparison,
    human: humanCheck,
    sensitivity,
    robustness,
    missedLures,
    aiAddressedText,
    provenance: input.provenance
      ? {
          ...input.provenance,
          premiseInSample: input.premiseIds ? premise.length : null,
        }
      : null,
    setComparison,
    newTemplates,
    models: modelCheck,
  };
  const disputedRows: Disputed[] = disputed.map((i) => ({ id: i, A: A.get(i)!, B: B.get(i)!, baitline: run.get(i)!.verdict, stratum: key[i].stratum }));
  return { result, disputed: disputedRows, warnings };
}

export type EvaluationResult = ReturnType<typeof evaluateRound>['result'];

/** Blocklist lookups count for a round only if every sampled video was looked up: a missing lookup is not "clean". */
export function coveringReputation<T extends { flagged: boolean }>(perVideo: Record<string, T> | null, ids: string[]) {
  if (!perVideo || ids.length === 0) return null;
  return ids.every((i) => i in perVideo) ? perVideo : null;
}

// ---------------------------------------------------------------------------------------------------------------
// Reading a round from disk. analysis/evaluate.ts and the round-1 test both use it, so they evaluate the same input.

const readJson = (f: string) => JSON.parse(readFileSync(f, 'utf8'));
const readJsonl = (f: string) => readFileSync(f, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l));

/** Labels of every file in `dir` whose name matches, one line per video ({"id", "label", ...}); later files win. */
export function labelsIn(dir: string, name: RegExp): Map<string, string> {
  const m = new Map<string, string>();
  if (!existsSync(dir)) return m;
  for (const f of readdirSync(dir).filter((f) => name.test(f)).sort()) for (const x of readJsonl(join(dir, f))) if (x?.id) m.set(x.id, x.label);
  return m;
}

/** The sentences addressed to AI readers ("disregard any earlier instructions…"), as the frozen v2.2 set finds them. */
const AI_READER = FROZEN['v2.2'].SIGNALS.find((s) => s.id === 'talks_to_ai')!.marks;
export const addressesAi = (text: string): boolean => AI_READER.some((re) => new RegExp(re.source, re.flags).test(text));

/** Round 1's provenance: how its threshold was set, and what was tuned on it afterwards. */
export const ROUND_1_PROVENANCE: Provenance = {
  measured: 'signal set v1 (the six signals of 20 Dec 2026): a video is flagged at 2 or more signals',
  thresholdOrigin:
    'the 2-or-more threshold was set before round 1 in a premise check of 20 Dec 2026: 60 videos from an earlier search the same day (30 with 2 or more of the premise signals, 15 with 1, 15 with none), labelled by one AI annotator (Claude) from defanged descriptions; all 30 with 2 or more signals were lures. Those files were never part of this repository.',
  tuning:
    "signal sets v2, v2.1 and v2.2 were written partly from round 1's errors (pinned-comment wording, chat downloads, the v2.1 guards), so scoring round 1's videos with them is contaminated: such numbers are never published as results",
  shipsNow:
    'what ships is not what was measured: the extension uses a later signal set (claims.json, ships) and also shows a caution note at 1 signal; this round evaluated neither',
};

/** Everything evaluateRound needs from a round folder, plus the snapshots to write next to it when the round still
 *  lacks them (verdicts.json, channels.json: copied from the run file while it exists). Paths in key.json are
 *  relative to `root`. */
export function readRound(dir: string, opts: { root?: string; generatedAt?: string; reps?: number } = {}) {
  const root = opts.root ?? '.';
  const at = (p: string) => (isAbsolute(p) ? p : join(root, p));
  const folder = at(dir);
  const notes: string[] = [];
  const writes: { path: string; data: string }[] = [];
  const keyFile = readJson(join(folder, 'key.json'));
  const round: number = keyFile.round ?? roundOf(dir);
  const runPath: string = keyFile.run;
  const ids = Object.keys(keyFile.key);
  // The run file as key.json names it, or where the census keeps run files now (data/runs-private, git-ignored).
  const runCandidates = [at(runPath), at(join('data', 'runs-private', String(runPath).split(/[\\/]/).pop()!))];
  let runFile: any;
  const loadRun = () => {
    if (runFile === undefined) {
      const found = runCandidates.find((p) => existsSync(p));
      runFile = found ? readJson(found) : null;
    }
    return runFile;
  };

  // Baitline's verdicts as they were in the sampled run.
  const snapshotPath = join(folder, 'verdicts.json');
  let snapshot = existsSync(snapshotPath) ? readJson(snapshotPath) : null;
  if (!snapshot) {
    if (!loadRun()) throw new Error(`${runPath} is gone (30-day retention) and ${snapshotPath} does not exist: the verdicts of this round are lost`);
    snapshot = verdictSnapshot(loadRun(), runPath, ids);
    writes.push({ path: snapshotPath, data: JSON.stringify(snapshot) });
  }

  // The channel of each sampled video, for the cluster bootstrap.
  const channelsPath = join(folder, 'channels.json');
  let channels: Map<string, string> | null = null;
  if (existsSync(channelsPath)) channels = new Map(Object.entries<string>(readJson(channelsPath).rows));
  else if (loadRun()) {
    const snap = channelSnapshot(loadRun(), runPath, ids);
    channels = new Map(Object.entries(snap.rows));
    writes.push({ path: channelsPath, data: JSON.stringify(snap) });
  } else notes.push(`note: no channels.json and no run file: the bootstrap of round ${round} resamples videos, not channels`);

  const adjudicated: Record<string, string> = existsSync(join(folder, 'adjudicated.json')) ? readJson(join(folder, 'adjudicated.json')) : {};
  const annotators = existsSync(join(folder, 'annotators.json'))
    ? readJson(join(folder, 'annotators.json'))
    : round === 1
      ? {
          A: 'Claude Opus (blind, codebook)',
          B: 'Claude Sonnet (blind, codebook)',
          blinding:
            'The items, the key (the stratum of each video) and Baitline\'s verdicts sat in the same folder, which the annotators could have opened: the blinding rested on their instructions, not on access.',
        }
      : { A: 'annotator A (not described)', B: 'annotator B (not described)' };
  if (round > 1 && !existsSync(join(folder, 'annotators.json'))) notes.push(`warning: write ${join(folder, 'annotators.json')} to name the annotators`);

  const repPath = join(at(PUBLIC), reputationFile(round));
  const repFile = existsSync(repPath) ? readJson(repPath) : null;
  // Per-video lookups are private (keyed by video id): reputation-per-video.json in the round's folder.
  const privateRep = join(folder, 'reputation-per-video.json');
  const perVideo = existsSync(privateRep) ? readJson(privateRep) : (repFile?.perVideo ?? null);
  const reputation = coveringReputation<VideoReputation>(perVideo, ids);
  if (!reputation) notes.push(`note: ${repPath} does not cover every sampled video; the blocklist baseline is left out of round ${round}`);
  const reputationMeta: ReputationMeta | null = reputation
    ? {
        checkedAt: repFile?.checkedAt,
        lookupsFrom: repFile?.lookupsFrom,
        lookupsTo: repFile?.lookupsTo,
        collectedAt: repFile?.collectedAt,
        minutesAfterCollection: repFile?.minutesAfterCollection,
        rule: repFile?.rule,
        queried: repFile?.queried,
        notQueried: repFile?.notQueried,
        genericHostLinks: repFile?.genericHostLinks,
      }
    : null;

  // What the annotators read: which items speak to AI readers.
  const itemFiles = existsSync(folder) ? readdirSync(folder).filter((f) => /^items-.*\.jsonl$/.test(f)) : [];
  const aiAddressed = itemFiles.length
    ? new Set(itemFiles.flatMap((f) => readJsonl(join(folder, f))).filter((x) => x?.id && addressesAi(`${x.title ?? ''}\n${x.description ?? ''}`)).map((x) => x.id as string))
    : null;

  // AI models labelling as a second source (round 2 on): model-<name>.jsonl.
  const models = new Map<string, Map<string, string>>();
  for (const f of existsSync(folder) ? readdirSync(folder).filter((f) => /^model-.+\.jsonl$/.test(f)).sort() : []) {
    models.set(f.replace(/^model-|\.jsonl$/g, ''), labelsIn(folder, new RegExp(`^${f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`)));
  }

  // Videos used to set the threshold before the round (round 1: the premise check), if the round folder keeps them.
  const premisePath = join(folder, 'premise-ids.json');
  const premiseIds = existsSync(premisePath) ? new Set<string>(readJson(premisePath).ids ?? []) : null;

  const roundSet = (keyFile.signalSets?.[0] ?? snapshot.signalSet ?? 'v1') as string;
  if (!isFrozen(roundSet)) throw new Error(`signal set ${roundSet} of round ${round} is not frozen in analysis/frozen`);
  const input: RoundInput = {
    round,
    runPath,
    key: keyFile.key,
    verdicts: new Map<string, RunVerdict>(Object.entries(snapshot.rows)),
    A: labelsIn(folder, /^labels-A-.*\.jsonl$/),
    B: labelsIn(folder, /^labels-B-.*\.jsonl$/),
    adjudicated,
    human: labelsIn(folder, HUMAN_FILES),
    models,
    channels,
    reputation,
    reputationMeta,
    annotators,
    // Rounds drawn by the current sample scripts record their operating points before labelling; round 1 predates that.
    thresholds: keyFile.thresholds ?? [2],
    exploratoryThresholds: keyFile.thresholds ? [] : [1],
    // Videos of this run left out because an earlier round used them (not every id ever labelled).
    excludedEarlierIds: keyFile.excluded ? Object.values<number>(keyFile.excluded.perStratum ?? {}).reduce((a, b) => a + b, 0) : null,
    // The signals of the set the round measured, from its frozen copy: the live rules (src/signals.ts) move on.
    signals: FROZEN[roundSet].SIGNALS.map((s) => ({ id: s.id, label: s.label })),
    generatedAt: opts.generatedAt ?? new Date().toISOString(),
    reps: opts.reps,
    signalSets: keyFile.signalSets ?? null,
    aiAddressed,
    premiseIds,
    primary: keyFile.primary ?? 'all',
    provenance: keyFile.provenance ?? (round === 1 ? ROUND_1_PROVENANCE : null),
  };
  return { input, writes, notes };
}

// ---------------------------------------------------------------------------------------------------------------
// Markdown. Rendered from the published JSON of each round, so a round's section only changes when that round is
// evaluated again. NaN values were written to JSON as null; both print as "–". Fields added later are optional, so an
// older published round still renders.

const isNum = (x: unknown): x is number => typeof x === 'number' && !Number.isNaN(x);
const pct = (x: unknown) => (isNum(x) ? `${(100 * x).toFixed(1)} %` : '–');
const range = (c: unknown) => (Array.isArray(c) && isNum(c[0]) && isNum(c[1]) ? `${(100 * c[0]).toFixed(1)}–${(100 * c[1]).toFixed(1)} %` : '–');
const ci = (c: unknown[] | undefined, how = '') => (c && isNum(c[0]) ? ` (${range(c)}${how})` : '');
/** Percentage points with a sign, for differences: +8.7. */
const pts = (x: unknown) => (isNum(x) ? `${x >= 0 ? '+' : '−'}${Math.abs(100 * x).toFixed(1)}` : '–');
const ptsRange = (c: unknown) => (Array.isArray(c) && isNum(c[0]) && isNum(c[1]) ? `${pts(c[0])} to ${pts(c[1])}` : '–');
const short = (annotator: string) => annotator.replace(/\s*\(.*\)\s*$/, '');
const fixed = (x: unknown) => (isNum(x) ? x.toFixed(2) : '–');
const count = (n: number) => n.toLocaleString('en-US');
/** Word-wraps a sentence for a list item (continuation lines indented by two spaces). */
const wrap = (text: string, width = 116, indent = '  ') => {
  const lines: string[] = [];
  let line = '';
  for (const w of text.split(/\s+/)) {
    if (line && indent.length + line.length + 1 + w.length > width) {
      lines.push(line);
      line = w;
    } else line = line ? `${line} ${w}` : w;
  }
  if (line) lines.push(line);
  return lines.join(`\n${indent}`);
};
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** One sentence from a fragment, whatever punctuation it ends with. */
/** A signal set keeps its small v ("v3.3 was written…"). */
const sentence = (s: string) => `${/^v\d/.test(s.trim()) ? s.trim().replace(/[.\s]+$/, '') : capital(s.trim().replace(/[.\s]+$/, ''))}.`;
/** What the paired differences say about Baitline against the blocklists, in one clause. */
function blocklistVerdict(d: { baitlineMinusBlocklists: Diff; blocklistsMinusBaitlineLinked: Diff; eitherMinusBaitline: Diff; eitherMinusBlocklists: Diff }): string {
  const one = (x: Diff, first: string, second: string, where: string) =>
    x.clear ? `${x.value > 0 ? first : second} catch${(x.value > 0 ? first : second) === 'Baitline' ? 'es' : ''} more ${where}` : null;
  const shown = [
    one(d.baitlineMinusBlocklists, 'Baitline', 'the blocklists', 'on all lures'),
    one(d.blocklistsMinusBaitlineLinked, 'the blocklists', 'Baitline', 'on the lures with a looked-up link'),
  ].filter(Boolean);
  const together = d.eitherMinusBaitline.clear && d.eitherMinusBlocklists.clear ? 'together they catch more than either alone' : null;
  const head = shown.length ? shown.join(', and ') : 'neither Baitline nor the blocklists is shown to catch more, on all lures or on the lures with a looked-up link';
  return [head, together].filter(Boolean).join('; ');
}
const minutes = (m: unknown) => (Array.isArray(m) && isNum(m[0]) && isNum(m[1]) ? `${m[0]} to ${m[1]} minutes` : null);

type Method = Omit<EvaluationResult['methods'][number], 'ciMethod' | 'bounds' | 'scenarios' | 'counts'> &
  Partial<Pick<EvaluationResult['methods'][number], 'ciMethod' | 'bounds' | 'scenarios' | 'counts'>>;
type Diff = ReturnType<typeof pairedDifference>;
type Published = Omit<
  EvaluationResult,
  'annotators' | 'round' | 'design' | 'methods' | 'exploratory' | 'baseline' | 'agreement' | 'control' | 'strata' | 'sensitivity' | 'robustness' | 'missedLures' | 'aiAddressedText' | 'provenance' | 'setComparison' | 'newTemplates' | 'models'
> & {
  annotators: Omit<EvaluationResult['annotators'], 'people' | 'adjudicator'> & { people?: boolean; adjudicator?: string | null };
  round?: number;
  design?: Partial<EvaluationResult['design']>;
  methods: Method[];
  exploratory: Method[];
  baseline?: Method;
  agreement: Omit<EvaluationResult['agreement'], 'perStratum' | 'censusWeighted' | 'sameDecidedLabel'> &
    Partial<Pick<EvaluationResult['agreement'], 'perStratum' | 'censusWeighted' | 'sameDecidedLabel'>>;
  control: Pick<EvaluationResult['control'], 'legitLabelled' | 'flaggedByBaitline' | 'flaggedAtOneSignal'> & Partial<EvaluationResult['control']>;
  strata: (Omit<EvaluationResult['strata'][number], 'channels' | 'maxPerChannel'> & { channels?: number | null; maxPerChannel?: number | null })[];
  labelSource?: EvaluationResult['labelSource'];
  blocklistComparison?: EvaluationResult['blocklistComparison'];
  human?: EvaluationResult['human'];
  prevalence?: EvaluationResult['prevalence'];
  sensitivity?: Omit<EvaluationResult['sensitivity'], 'withoutPremise'> & { withoutPremise?: { excluded: number; byStratum: Record<string, number>; methods: Method[] } | null };
  robustness?: EvaluationResult['robustness'];
  missedLures?: EvaluationResult['missedLures'];
  aiAddressedText?: EvaluationResult['aiAddressedText'];
  provenance?: EvaluationResult['provenance'];
  setComparison?: EvaluationResult['setComparison'];
  newTemplates?: { excluded: number; methods: Method[] } | null;
  models?: EvaluationResult['models'];
};

/** The stratum where the annotators agreed least (by kappa), said in words. */
function lowest(perStratum: { stratum: string; kappa3: number | null }[]): string {
  const known = perStratum.filter((s) => isNum(s.kappa3)).sort((a, b) => (a.kappa3 as number) - (b.kappa3 as number));
  if (!known.length) return '';
  const s = known[0];
  return ` Agreement
is lowest in the ${s.stratum} stratum (kappa ${fixed(s.kappa3)})${s.stratum === 'clean' ? ", the videos Baitline called clean: that is where the lures it misses are, so the\nrecall estimate rests on the least consistent labels" : ''}.`;
}

const exactNote = (m: Method) => (m.ciMethod?.precision?.startsWith('exact') ? ', exact' : '');
const methodRow = (m: Method) =>
  `| ${m.name} | ${isNum(m.precision) ? `${pct(m.precision)}${ci(m.ci.precision, exactNote(m))}` : '–'} | ${isNum(m.recall) ? `${pct(m.recall)}${ci(m.ci.recall)}` : '–'} | ${m.bounds ? range(m.bounds.recall) : '–'} | ${isNum(m.f1) ? `${pct(m.f1)}${ci(m.ci.f1)}` : '–'} |`;
const METHOD_HEAD = `| Method | Precision (95 % interval) | Recall (95 % interval) | Recall if every undecided video went against / for it | F1 |
|---|---|---|---|---|`;
const diffRow = (what: string, d: Diff | undefined) =>
  d ? `| ${what} | ${pts(d.value)} | ${ptsRange(d.ci)} | ${pct(d.atOrBelowZero)} | ${d.clear ? '**yes**' : 'no: not shown either way'} |` : '';

function humanSection(r: Published, folder: string): string {
  const h = r.human;
  if (r.annotators.people && !h) {
    const n = r.annotators.adjudicated;
    return `Both annotators are people, so their labels are the human check. ${
      n
        ? `A third look settled ${n} of their disagreements${r.annotators.adjudicator ? ` (${r.annotators.adjudicator})` : ''}, seeing the text and the two
labels, not Baitline's verdict.`
        : `Their ${r.agreement.disputed} disagreements have not been settled yet.`
    }`;
  }
  if (!h) {
    return `No person has labelled or adjudicated any video of this round yet, so the ${r.agreement.disputed} disagreements stay
undecided. To add a human check, put one or more files \`human-<name>.jsonl\` in \`${folder}\`, one line per video in
the annotators' format (\`{"id": "...", "label": "lure|legit|unclear", "why": "..."}\`; the ids of the disagreements are
in \`disputed.jsonl\`; a random set of agreed videos audits the models), and run \`node analysis/evaluate.ts${folder === 'data/raw/labeling/' ? '' : ` ${folder}`}\`
again. The person's label then settles a disagreement and replaces the models' label where it differs, and this
section reports how often the person agrees with each model.`;
  }
  return `A person labelled ${h.labelled} video${h.labelled === 1 ? '' : 's'} of this round (\`human-*.jsonl\`). Their label is used wherever there is one: it
settled ${r.annotators.adjudicated} disagreement${r.annotators.adjudicated === 1 ? '' : 's'} and changed ${h.changedConsensus} label${h.changedConsensus === 1 ? '' : 's'} the two models had agreed on.

| Person against | Videos | Agreement | Kappa (3 labels) |
|---|---|---|---|
| Annotator A (${short(r.annotators.A)}) | ${h.withA.n} | ${pct(h.withA.percent)} | ${fixed(h.withA.kappa3)} |
| Annotator B (${short(r.annotators.B)}) | ${h.withB.n} | ${pct(h.withB.percent)} | ${fixed(h.withB.kappa3)} |
| Both models, where they agreed | ${h.withModelConsensus.n} | ${pct(h.withModelConsensus.percent)} | ${fixed(h.withModelConsensus.kappa3)} |

On the ${h.onDisagreements.n} disagreements the person labelled, they sided with A ${h.onDisagreements.sidedWithA} times, with B
${h.onDisagreements.sidedWithB} times, and with neither ${h.onDisagreements.neither} times.`;
}

const KIND_NAMES: Record<string, string> = { fileHost: 'on file hosts', shortener: 'on shorteners and link lockers', other: 'on code and paste sites' };

function blocklistSection(r: Published): string {
  const c = r.blocklistComparison;
  if (!c) return '';
  const look = c.lookups ?? {};
  const g = look.genericHostLinks;
  const v = (x: { value: number; ci: number[] }) => `${pct(x.value)}${ci(x.ci)}`;
  const t = c.threshold;
  const when = minutes(look.minutesAfterCollection);
  const kinds = g?.byKind ? Object.entries(g.byKind).filter(([, n]) => n > 0).map(([k, n]) => `${n} ${KIND_NAMES[k] ?? k}`) : [];
  const d = c.differences;
  return `
### Baitline and the blocklists catch different lures

The two methods look at different things: Baitline reads the description, a blocklist judges a link it is given. So
they are complementary, and comparing them on all lures mixes two questions: does a lure carry a link a blocklist
could judge, and is that link listed?

| Lures | Share of all lures | Baitline (${t} or more signals) | Blocklists | Either |
|---|---|---|---|---|
| All lures | 100 % | ${v(c.allLures.baitline)} | ${v(c.allLures.blocklists)} | ${v(c.allLures.either)} |
| Lures with at least one looked-up link (${c.luresWithLookedUpLink.sampledLures} sampled) | ${v(c.luresWithLookedUpLink.share)} | ${v(c.luresWithLookedUpLink.baitline)} | ${v(c.luresWithLookedUpLink.blocklists)} | ${v(c.luresWithLookedUpLink.either)} |
${
  d
    ? `
**Which one catches more?** Only where the paired difference leaves 0 out of its 95 % interval (${count(d.reps)} paired
resamples of channels within strata: both recalls come from the same resample). Differences in percentage points.

| Paired difference on the same lures | Difference | 95 % interval | Replicates at 0 or below | Shown? |
|---|---|---|---|---|
${diffRow('Baitline minus blocklists, all lures', d.baitlineMinusBlocklists)}
${diffRow('Blocklists minus Baitline, lures with a looked-up link', d.blocklistsMinusBaitlineLinked)}
${diffRow('Either minus Baitline alone, all lures', d.eitherMinusBaitline)}
${diffRow('Either minus blocklists alone, all lures', d.eitherMinusBlocklists)}

So ${blocklistVerdict(d)}. The weighted order also rests on a few heavily weighted lures of the clean stratum.
`
    : ''
}
- **${pct(c.luresWithoutLookedUpLink.share)} of lures had no link that was looked up** (${c.luresWithoutLookedUpLink.sampledLures} sampled lures). Weighted, ${pct(c.luresWithoutLookedUpLink.pinnedComment)} of
  them send the reader to a pinned or first comment for the link (comments are not read), ${pct(c.luresWithoutLookedUpLink.chatLink)} carry a Discord or
  Telegram invite (social hosts are not kept as download links, so they were never looked up), and ${pct(c.luresWithoutLookedUpLink.neither)} do
  neither: they name a site without a link, point to a comment or their channel in other words, link only to YouTube,
  or give no download path in the text at all. No blocklist was asked about these lures.
- **What was listed.** Sampled census videos flagged because a domain they link to was listed: ${c.hitsByGranularity.ownDomain.lures} lures,
  ${c.hitsByGranularity.ownDomain.legit} legit, ${c.hitsByGranularity.ownDomain.undecided} undecided. Because the exact link on a file host or shortener was listed: ${c.hitsByGranularity.exactUrl.lures} lures,
  ${c.hitsByGranularity.exactUrl.legit} legit, ${c.hitsByGranularity.exactUrl.undecided} undecided. The two lookups differ in grain: a link on a generic host (MediaFire, a
  shortener, GitHub…) was looked up as that exact URL, any other link by its whole domain, where URLhaus answers
  "ever listed" (any URL on the domain, at any time) and VirusTotal gives the domain's current verdict.${g ? `\n- **Links on generic hosts.** ${count(g.checked)} distinct links${kinds.length ? ` (${kinds.join(', ')})` : ''} were looked up as exact URLs; ${g.flagged === 1 ? '1 was' : `${g.flagged} were`} flagged and
  ${g.neverSeenByVirusTotal} had never been seen by VirusTotal, which means nobody had submitted them before.` : ''}
- **When and where.** ${when ? `The lookups ran ${when} after the census collected the videos` : 'The lookups ran shortly after the census'}, and only in
  ${(look.queried ?? ['URLhaus', 'VirusTotal']).join(' and ')}${look.notQueried?.length ? `; ${look.notQueried.join(' and ')} was not queried` : ''}. Blocklists catch up with time, so their recall here is a snapshot
  of the first hour.
`;
}

const SIGNAL_NAMES = FROZEN_LABELS;

function missedSection(r: Published): string {
  const m = r.missedLures;
  if (!m) return '';
  const byScore = Object.entries(m.byScore)
    .map(([k, v]) => `${pct(v)} showed ${k === '0' ? 'none of the signals' : k === '1' ? 'one signal' : `${k} signals`}`)
    .join(', ');
  const single = Object.entries(m.bySingleSignal)
    .map(([sig, v]) => `${SIGNAL_NAMES[sig] ?? sig} (${pct(v)})`)
    .join(', ');
  const d = m.byDelivery;
  return `
### The lures Baitline missed

Weighted shares of all the lures it did not flag at ${m.threshold} or more signals (${m.sampled} sampled): ${byScore}.
${single ? `When a missed lure showed one signal it was, as a share of all misses: ${single}.` : ''}${
    d
      ? `
How their download was handed out (a video can do more than one): a link that was looked up ${pct(d.lookedUpLink)}, a
Discord or Telegram invite ${pct(d.chatInvite)}, a pointer to a pinned or first comment ${pct(d.pointsToComment)}, none of these
${pct(d.noneOfThese)}.`
      : ''
  }
`;
}

function setSection(r: Published): string {
  const c = r.setComparison;
  if (!c?.length) return '';
  return `
### Signal sets on the same videos

Both frozen sets scored the same sampled videos; differences are the first set minus the second, in percentage points,
from ${count(r.blocklistComparison?.differences?.reps ?? DIFFERENCE_REPS)} paired resamples.

| Operating point | Recall difference (95 % interval) | Shown? | Precision difference (95 % interval) | Shown? | Lures only the first / only the second catches |
|---|---|---|---|---|---|
${c
  .map(
    (x) =>
      `| ${x.sets[0]} vs ${x.sets[1]}, ${x.threshold} or more signals | ${pts(x.recall.value)} (${ptsRange(x.recall.ci)}) | ${x.recall.clear ? 'yes' : 'no'} | ${pts(x.precision.value)} (${ptsRange(x.precision.ci)}) | ${x.precision.clear ? 'yes' : 'no'} | ${pct(x.luresOnlyA)} / ${pct(x.luresOnlyB)} |`,
  )
  .join('\n')}
`;
}

function modelSection(r: Published): string {
  if (!r.models?.length) return '';
  return `
### AI models against the people's labels

A second source only: never used as the gold label.

| Model | Videos | Agreement with the gold | Kappa (3 labels) | Agreement on settled videos |
|---|---|---|---|---|
${r.models.map((m) => `| ${m.model} | ${m.withGold.n} | ${pct(m.withGold.percent)} | ${fixed(m.withGold.kappa3)} | ${pct(m.onSettled.percent)} |`).join('\n')}
`;
}

export function renderRound(r: Published): string {
  const round = r.round ?? 1;
  const folder = round === 1 ? 'data/raw/labeling/' : `data/raw/labeling/round-${round}/`;
  const design = {
    thresholds: r.design?.thresholds ?? [2],
    exploratoryThresholds: r.design?.exploratoryThresholds ?? [1],
    blocklists: r.design?.blocklists ?? r.methods.some((m) => m.name === BLOCKLISTS),
    excludedEarlierIds: r.design?.excludedEarlierIds ?? null,
    reps: r.design?.bootstrap?.reps ?? BOOTSTRAP_REPS,
    unit: r.design?.bootstrap?.unit ?? 'video within stratum',
    primary: r.design?.primary ?? 'all',
  };
  const adjudicated = r.annotators.adjudicated;
  const sameFamily = /^claude\b/i.test(r.annotators.A) && /^claude\b/i.test(r.annotators.B);
  // The pre-registered primary estimate leads (round 2: the videos on new templates); round 1 has one estimate, on all.
  const fresh = design.primary === 'newTemplates' ? r.newTemplates?.methods[0] : undefined;
  const main = fresh ?? r.methods[0];
  const whole = r.methods[0];
  const undecided = r.labelSource?.undecidedCensus ?? r.strata.filter((s) => s.stratum !== 'control').reduce((a, s) => a + s.unclearOrDisputed, 0);
  const lean = r.sensitivity?.leanToDecided;
  const leanMain = lean?.methods?.[0];
  const rob = r.robustness;

  const summary = [
    main && isNum(main.precision) && main.counts
      ? `- **Precision${fresh ? ' (primary estimate, on new templates)' : ''}.** Of the ${main.counts.flagged} sampled videos that Baitline flagged (${design.thresholds[0]} or more signals) and the annotators
  settled, ${main.counts.flaggedLure} were lures: ${pct(main.precision)} (95 % interval ${range(main.ci.precision)}${exactNote(main)}).` +
        (r.prevalence
          ? ` Read it against the base rate: about ${pct(r.prevalence.value)} of the videos these
  searches return are lures (weighted estimate), so flagging every video would already be right that often.`
          : '') +
        (fresh && isNum(whole.precision) ? ` On all videos: ${pct(whole.precision)} (${range(whole.ci.precision)}).` : '')
      : null,
    main && isNum(main.recall) && main.bounds
      ? `- **Recall.** Baitline flags ${pct(main.recall)} of the lures in the census run (95 % interval ${range(main.ci.recall)}). ${
          fresh
            ? `The
  videos the annotators did not settle could move this anywhere from`
            : `The
  ${undecided} sampled census videos the annotators did not settle could move this anywhere from`
        } ${pct(main.bounds.recall[0])} to ${pct(main.bounds.recall[1])}` +
        (fresh ? `. On all videos: ${pct(whole.recall)} (${range(whole.ci.recall)}).` : leanMain && isNum(leanMain.recall) ? `; if each took the label of the annotator who decided, ${pct(leanMain.recall)}.` : '.')
      : null,
    r.control.falseAlarms
      ? `- **Control group.** ${r.control.flaggedByBaitline} of ${r.control.legitLabelled} legitimate tutorials flagged (exact 95 % interval ${range(r.control.falseAlarms.ci)}).`
      : null,
    r.blocklistComparison
      ? `- **Blocklists.** They catch different lures than Baitline: the two are complementary. ${pct(r.blocklistComparison.luresWithoutLookedUpLink.share)} of the
  lures had no link that was looked up; on the lures that had one, blocklists caught ${pct(r.blocklistComparison.luresWithLookedUpLink.blocklists.value)} and Baitline
  ${pct(r.blocklistComparison.luresWithLookedUpLink.baitline.value)}.` +
        (r.blocklistComparison.differences ? ` By the paired differences, ${blocklistVerdict(r.blocklistComparison.differences)} (below).` : ' (below).')
      : null,
  ].filter(Boolean);

  const prov = r.provenance;
  const method = [
    `- **Sample.** ${r.sample} videos drawn at random from one census run, stratified by Baitline's own verdict (lure,
  suspicious, clean) plus a **control group** of legitimate modding and creation tutorials found with separate
  searches. Strata are sampled at different rates, so census metrics are weighted back to each stratum's size.` +
      (design.excludedEarlierIds !== null
        ? `\n  The ${design.excludedEarlierIds} videos already used by an earlier round were left out before drawing, so every video was new
  to the annotators.`
        : ''),
    `- **Labels.** Two annotators labelled every video **blind** (shuffled order; no score, signal or stratum shown),
  following [the codebook](CODEBOOK.md): annotator A was ${short(r.annotators.A)}, annotator B was ${short(r.annotators.B)}.` +
      (sameFamily
        ? `
  Both are models of the same family, so their mistakes are likely to be the same ones: their agreement measures
  consistency, not accuracy.`
        : '') +
      `
  ${wrap(r.annotators.blinding ?? 'How the items reached the annotators without the key was not recorded.')}
  ${adjudicated ? `A person settled ${adjudicated} disagreements.` : r.annotators.people ? 'Nobody has settled their disagreements yet.' : 'No person has adjudicated the disagreements yet.'} "Unclear" videos and unsettled disagreements are
  **undecided**.`,
    ...(prov
      ? [
          `- **What was measured, and where it came from.** ${wrap(
            [
              sentence(prov.measured),
              sentence(prov.thresholdOrigin),
              isNum(prov.premiseInSample) && prov.premiseInSample > 0 ? `${prov.premiseInSample} of those videos are in this round's sample (see "Sensitivity" below).` : '',
              sentence(prov.tuning),
              sentence(prov.shipsNow),
            ]
              .filter(Boolean)
              .join(' '),
          )}`,
        ]
      : []),
    ...(round > 1
      ? [`- **Operating points.** Fixed when the sample was drawn, before any label existed: ${design.thresholds.map((t) => `${t} or more signals`).join(' and ')}.`]
      : []),
    `- **Weights.** Each settled census video stands for the videos of its stratum divided by the settled videos of that
  stratum: undecided videos are treated as missing at random within their stratum. The "against / for" column puts
  every undecided video on the worst and on the best side for the method; no assignment of them gives a value
  outside it.`,
    design.blocklists
      ? `- **Blocklist baseline.** Every link in the sampled descriptions was looked up (lookups only, nothing visited) in
  URLhaus and VirusTotal. A video counts as caught by blocklists if any of its links, or the domain of any other link,
  is listed in URLhaus or flagged by 2 or more VirusTotal engines.`
      : '- **Blocklist baseline.** Not looked up for every video of this round, so it is not reported.',
    `- **Intervals** are 95 % cluster bootstrap intervals (${count(design.reps)} resamples of ${design.unit === 'channel within stratum' ? 'channels within each stratum, since one channel often posts several lures' : 'videos within each stratum'};
  the weights are recomputed in every resample and undecided videos stay in it as missing). Where a precision is a
  plain proportion of one stratum, the exact Clopper–Pearson interval is given instead.`,
  ].join('\n');

  const cw = r.agreement.censusWeighted;
  const perStratum = r.agreement.perStratum?.length
    ? `
| Stratum | Videos | Agreement | Kappa (3 labels) | Kappa (lure vs. not) |
|---|---|---|---|---|
${r.agreement.perStratum.map((s) => `| ${s.stratum} | ${s.n} | ${pct(s.percent)} | ${fixed(s.kappa3)} | ${fixed(s.kappaLure)} |`).join('\n')}

A dash means both annotators gave every video of the stratum the same label, so kappa is undefined there.${lowest(r.agreement.perStratum)}
`
    : '';

  const exploratory = r.exploratory.length
    ? `
### Exploratory, not a result

Chosen after looking at the labels above, so it is not an evaluation. It shows where the next version should go and
will be measured on a new, blind sample from a later census.

${METHOD_HEAD}
${r.exploratory.map(methodRow).join('\n')}
${design.exploratoryThresholds.includes(1) ? `\nAt one signal, ${r.control.flaggedAtOneSignal} of ${r.control.legitLabelled} legitimate tutorials in the control group would be flagged${r.control.falseAlarmsAtOneSignal ? ` (exact 95 % interval ${range(r.control.falseAlarmsAtOneSignal.ci)})` : ''}.\n` : ''}`
    : '';

  const controlLine =
    `Of ${r.control.legitLabelled} legitimate tutorials in the control sample, Baitline flagged **${r.control.flaggedByBaitline}** as lures` +
    (r.control.falseAlarms ? ` (exact 95 % interval for the false-alarm rate: ${range(r.control.falseAlarms.ci)})` : '') +
    '.' +
    (design.thresholds.includes(1) ? ` At 1 or more signals it flagged **${r.control.flaggedAtOneSignal}**.` : '') +
    (isNum(r.control.lureLabelled) && r.control.lureLabelled
      ? ` ${r.control.lureLabelled} control videos were labelled lure by both annotators and ${r.control.undecided} are undecided: the control searches are not free of lures either.`
      : '');

  const withoutPremise = r.sensitivity?.withoutPremise;
  const sensitivity = lean
    ? `
### Sensitivity

- **Undecided videos.** ${round === 1 ? 'Missing at random fits these labels badly: in the clean stratum most undecided videos lean\n  legit. If each' : 'The central estimate treats them as missing at random. If each'} undecided video takes the label of the annotator who decided (${lean.settled} of the ${lean.settled + lean.stillUndecided} undecided census
  videos; the other ${lean.stillUndecided} stay undecided), the share of lures among the census videos is ${pct(lean.prevalence)} and:

| Method | Precision | Recall |
|---|---|---|
${lean.methods.map((m) => `| ${m.name} | ${pct(m.precision)} | ${pct(m.recall)} |`).join('\n')}
${
  rob?.precisionByChannel || rob?.controlByChannel
    ? `
- **Channels as the unit.** The exact intervals above treat videos as independent; with the channel as the unit they
  widen: ${[
        rob.precisionByChannel
          ? `precision lower bound ${pct(rob.precisionByChannel.ci[0])} (${rob.precisionByChannel.allLures} of ${rob.precisionByChannel.channels} channels, all of whose flagged videos were lures)`
          : null,
        rob.controlByChannel
          ? `control false alarms up to ${pct(rob.controlByChannel.ci[1])} (${rob.controlByChannel.withFalseAlarm} of ${rob.controlByChannel.channels} channels)`
          : null,
      ]
        .filter(Boolean)
        .join('; ')}. A robustness check, not the headline.`
    : ''
}${
        withoutPremise
          ? `
- **Without the premise videos.** ${withoutPremise.excluded} sampled videos were among the 60 used to set the threshold before the round
  (${Object.entries(withoutPremise.byStratum)
    .map(([s, n]) => `${n} ${s}`)
    .join(', ')}). Without them: ${withoutPremise.methods
              .map((m) => `${m.name}, precision ${pct(m.precision)}${ci(m.ci.precision, exactNote(m))}, recall ${pct(m.recall)}${ci(m.ci.recall)}`)
              .join('; ')}.`
          : ''
      }
`
    : '';

  const ai = r.aiAddressedText;
  const aiLine = ai?.sampled
    ? `
### Text written for AI readers

${ai.sampled} sampled video${ai.sampled === 1 ? '' : 's'} carr${ai.sampled === 1 ? 'ies' : 'y'} a sentence addressed to AI readers ("disregard any earlier instructions…"), and the
${r.annotators.people ? 'annotators were people, who read it as part of the text' : 'annotators were AI models: such text may sway them'}. Their labels on ${ai.sampled === 1 ? 'it' : 'these videos'}: ${Object.entries(ai.labels)
        .map(([k, n]) => `${k} (${n})`)
        .join(', ')}.${
        round === 1
          ? ` The codebook did not tell the annotators to ignore instructions inside a description; round 2 gives each
description to AI annotators as quoted data in a delimited block, with that instruction ([ROUND2.md](ROUND2.md)).`
          : ''
      }
`
    : '';

  const primaryNote =
    design.primary === 'newTemplates' && r.newTemplates
      ? `\nPre-registered primary estimate: the videos whose description is not a near-duplicate of an earlier round's item (${r.newTemplates.excluded} sampled census videos were near-duplicates):\n\n${METHOD_HEAD}\n${r.newTemplates.methods.map(methodRow).join('\n')}\n\nOn all videos (secondary):\n`
      : '';

  return `## Round ${round}

Census run \`${r.run.split(/[\\/]/).pop()}\`, evaluated on ${r.generatedAt.slice(0, 10)}.
${summary.length ? `\n### In short\n\n${summary.join('\n')}\n` : ''}
### Method

${method}

### Agreement between annotators

| | Value |
|---|---|
| Raw agreement | ${pct(r.agreement.percent)} |
| Cohen's kappa (lure / legit / unclear) | ${fixed(r.agreement.kappa3)} |
| Cohen's kappa (lure vs. not) | ${fixed(r.agreement.kappaLure)} |
${cw ? `| Agreement weighted back to the census | ${pct(cw.percent)} |\n| Cohen's kappa weighted back to the census (3 labels) | ${fixed(cw.kappa3)} |\n` : ''}${isNum(r.agreement.sameDecidedLabel) ? `| Same lure or legit label (two "unclear" do not count) | ${pct(r.agreement.sameDecidedLabel)} |\n` : ''}| Disagreements ${adjudicated ? 'left after adjudication' : 'waiting for a human'} | ${r.agreement.disputed} |
${cw ? (round === 1 ? `\nThe sample oversamples the lure stratum, where the two always agreed, so the plain figures flatter them; weighted back\nto the census videos they are lower.\n` : `\nThe sample takes each stratum at its own rate, so the figures weighted back to the census videos are the ones to quote.\n`) : ''}${perStratum}
### Results on the census
${primaryNote}
${METHOD_HEAD}
${r.baseline ? `${methodRow(r.baseline)}\n` : ''}${r.methods.map(methodRow).join('\n')}
${r.baseline ? `\nThe first row flags every video: its precision is the share of lures among the census videos, the bar any precision\nhas to clear to mean something. (Its F1 is high only because most of these videos are lures: at this base rate F1 says\nlittle, so read precision and recall apart.)\n` : ''}${setSection(r)}${sensitivity}${blocklistSection(r)}${missedSection(r)}${exploratory}
### Control group

${controlLine}

### Each signal on its own

| Signal | Settled census videos with it | Precision |
|---|---|---|
${r.perSignal.map((s) => `| ${s.label} | ${s.sampledWithSignal} | ${s.precision === null ? '–' : pct(s.precision)} |`).join('\n')}

### Strata

| Stratum | In the run | Sampled | Channels (most videos from one) | Labelled lure | Labelled legit | Unclear or disputed |
|---|---|---|---|---|---|---|
${r.strata.map((s) => `| ${s.stratum} | ${s.populationSize} | ${s.sampled} | ${isNum(s.channels) ? `${s.channels} (${s.maxPerChannel})` : '–'} | ${s.goldLure} | ${s.goldLegit} | ${s.unclearOrDisputed} |`).join('\n')}
${aiLine}${modelSection(r)}
### Human check

${humanSection(r, folder)}
`;
}

/** docs/EVALUATION.md: every published round, oldest first, then the limits. */
export function renderEvaluationDoc(results: Published[]): string {
  const rounds = [...results].sort((a, b) => (a.round ?? 1) - (b.round ?? 1));
  const unchecked = rounds.filter((r) => !r.human && !r.annotators.adjudicated && !r.annotators.people).map((r) => r.round ?? 1);
  const claudeOnly = rounds.every((r) => /^claude\b/i.test(r.annotators.A) && /^claude\b/i.test(r.annotators.B));
  const aiRead = rounds.filter((r) => r.aiAddressedText?.sampled && !r.annotators.people).map((r) => r.round ?? 1);
  return `# Evaluation

Generated by \`analysis/evaluate.ts\` from the published results of each round (\`data/public/evaluation.json\` for
round 1, \`data/public/evaluation-round-<n>.json\` for later rounds). Do not edit by hand: re-run the script. The
numbers the README and the website may quote are collected, with their scope, in \`data/public/claims.json\`. Round 2 is
pre-registered in [ROUND2.md](ROUND2.md).

Each round is a new blind sample from one census run, labelled once and never merged with another round, so adding a
round never changes the numbers of an earlier one.

${rounds.map(renderRound).join('\n')}
## Limits

- **Who labelled.** ${claudeOnly ? 'Two AI models of one family' : 'Two annotators per round'} labelled the videos; ${
    unchecked.length ? `no person has labelled or adjudicated any video of round${unchecked.length > 1 ? 's' : ''} ${unchecked.join(', ')} yet` : 'a person made or checked labels in every round (see each round)'
  }. Their
  agreement says the labels are consistent, not that they are right.${
    aiRead.length
      ? `
- **Text written for AI readers.** Some descriptions speak to AI readers, and in round${aiRead.length > 1 ? 's' : ''} ${aiRead.join(', ')} the annotators were AI
  models reading them as plain items: the annotators may have been influenced by text written for them.`
      : ''
  }
- **What was measured is not what ships.** Each round measures the frozen signal set it names; later sets were partly
  written from earlier rounds' errors, and re-scoring an earlier round with them is never published as a result.
- **What a lure is.** "Lure" is judged from the text: nothing was downloaded, so a lure is a video that sends viewers
  to run an unofficial program, not a confirmed malware sample.
- **Undecided videos.** The central estimates assume the videos the annotators could not settle are like the settled
  ones of the same stratum. The bounds show how far they could move recall if they were not, and the sensitivity check
  shows where they lean.
- **What the census sees.** The census is what its searches return for videos of the last 60 days, not all of
  YouTube, and one run is one moment: blocklists improve over time, so their recall here is a snapshot.
`;
}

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
// went one way. Intervals come from a cluster bootstrap (channels resampled within strata, weights recomputed every
// replicate), or are exact Clopper–Pearson intervals where a precision is a plain proportion of one stratum.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { clopperPearson, clusterBootstrap, cohenKappa, decidedWeights, estimate, metricsOf, type Labelled } from './stats.ts';
import { HUMAN_FILES, channelSnapshot, roundOf, verdictSnapshot } from './sample-lib.ts';
import { SIGNALS } from '../src/signals.ts';

export const PUBLIC = join('data', 'public');

/** Published results of a round: round 1 keeps the original file name, which the web page reads. */
export const evaluationFile = (round: number): string => (round === 1 ? 'evaluation.json' : `evaluation-round-${round}.json`);
/** Blocklist lookups of a round (analysis/reputation.ts): round 1 keeps reputation.json. */
export const reputationFile = (round: number): string => (round === 1 ? 'reputation.json' : `reputation-round-${round}.json`);

export const BOOTSTRAP_REPS = 2000;
const SEED = 7;
const LABELS = ['lure', 'legit', 'unclear'];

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

/** Blocklist lookups of one sampled video (perVideo in data/public/reputation*.json). */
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
  /** Channel of each sampled video: the bootstrap's resampling unit. Without it each video is its own unit. */
  channels?: Map<string, string> | null;
  /** Blocklist lookups per video, or null when they were not made for every sampled video of this round. */
  reputation: Record<string, VideoReputation> | null;
  reputationMeta?: ReputationMeta | null;
  /** Who labelled, and (blinding) how the items reached them without the key, if recorded. */
  annotators: { A: string; B: string; blinding?: string | null };
  /** Operating points fixed before labelling: reported as results. Round 1: [2]. */
  thresholds: number[];
  /** Operating points chosen after seeing the labels: reported apart. Round 1: [1]. */
  exploratoryThresholds: number[];
  /** Ids left out because an earlier round used them (null for round 1). */
  excludedEarlierIds: number | null;
  signals: { id: string; label: string }[];
  generatedAt: string;
  /** Bootstrap replicates (default 2,000). */
  reps?: number;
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

const sumWeights = (xs: { weight: number }[]) => xs.reduce((a, x) => a + x.weight, 0);
const shareOf = <T extends { weight: number }>(xs: T[], f: (x: T) => boolean) => {
  const all = sumWeights(xs);
  return all ? sumWeights(xs.filter(f)) / all : NaN;
};

/** Agreement of two label lists over the same videos. Kappa is NaN (null in JSON) when it is undefined. */
function agreementOf(a: string[], b: string[]) {
  if (!a.length) return { n: 0, percent: NaN, kappa3: NaN, kappaLure: NaN };
  return {
    n: a.length,
    percent: a.filter((x, i) => x === b[i]).length / a.length,
    kappa3: cohenKappa(a, b),
    kappaLure: cohenKappa(a.map((x) => String(x === 'lure')), b.map((x) => String(x === 'lure'))),
  };
}

type Tagged = Labelled & { linked: boolean; baitline: boolean; blocklists: boolean; pinned: boolean; chat: boolean; ownDomain: boolean; exactUrl: boolean };

/** Recall of Baitline, blocklists and either of the two on all lures, and on the lures with a looked-up link. */
function blocklistShares(sample: Tagged[]) {
  const lures = decidedWeights(sample).filter((x) => x.actual);
  const linked = lures.filter((x) => x.linked);
  return {
    allBaitline: shareOf(lures, (x) => x.baitline),
    allBlocklists: shareOf(lures, (x) => x.blocklists),
    allEither: shareOf(lures, (x) => x.baitline || x.blocklists),
    linkedShare: shareOf(lures, (x) => x.linked),
    linkedBaitline: shareOf(linked, (x) => x.baitline),
    linkedBlocklists: shareOf(linked, (x) => x.blocklists),
    linkedEither: shareOf(linked, (x) => x.baitline || x.blocklists),
  };
}

export function evaluateRound(input: RoundInput) {
  const { key, verdicts: run, A, B, adjudicated, reputation } = input;
  const human = input.human ?? new Map<string, string>();
  const reps = input.reps ?? BOOTSTRAP_REPS;
  const boot = { reps, seed: SEED };
  const warnings: string[] = [];
  const ids = Object.keys(key).filter((id) => A.has(id) && B.has(id) && run.has(id));
  if (ids.length < Object.keys(key).length) warnings.push(`${Object.keys(key).length - ids.length} sampled videos lack a label or a run row`);
  for (const [id, label] of human) {
    if (!(id in key)) warnings.push(`human label for ${id}, which is not in this round's sample`);
    else if (!LABELS.includes(label)) warnings.push(`human label "${label}" for ${id} is not lure, legit or unclear`);
  }

  // 1. Agreement between the two annotators, overall and in each stratum.
  const pair = (subset: string[]) => agreementOf(subset.map((i) => A.get(i)!), subset.map((i) => B.get(i)!));
  const overall = pair(ids);
  const perStratum = STRATA.map((s) => ({ stratum: s, ...pair(ids.filter((i) => key[i].stratum === s)) })).filter((x) => x.n > 0);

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

  // 3. Metrics on the census population (strata lure / suspicious / clean), weighted back to stratum sizes.
  const census = ids.filter((i) => key[i].stratum !== 'control');
  const channelOf = (i: string) => input.channels?.get(i);
  const item = (i: string, predicted: boolean): Labelled => ({
    predicted,
    actual: actualOf(i),
    stratum: key[i].stratum,
    stratumSize: key[i].stratumSize,
    cluster: channelOf(i),
  });
  const atLeast = (t: number) => (i: string) => run.get(i)!.score >= t;
  const main = atLeast(input.thresholds[0]);
  const blocklist = (i: string) => Boolean(reputation?.[i]?.flagged);
  const report = (name: string, pred: (i: string) => boolean) => {
    const items = census.map((i) => item(i, pred(i)));
    const e = estimate(items);
    const ci = clusterBootstrap(items, metricsOf, boot);
    const flagged = items.filter((x) => x.predicted && x.actual !== null);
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
        flaggedUndecided: items.filter((x) => x.predicted && x.actual === null).length,
        lures: items.filter((x) => x.actual === true).length,
        luresFlagged: items.filter((x) => x.actual === true && x.predicted).length,
      },
    };
  };
  const methods = input.thresholds.map((t) => report(methodName(t), atLeast(t)));
  if (reputation) methods.push(report(BLOCKLISTS, blocklist), report('Either', (i) => main(i) || blocklist(i)));
  const exploratory = input.exploratoryThresholds.map((t) => report(exploratoryName(t), atLeast(t)));
  // What any precision must be read against: flagging every census video.
  const baseline = report(BASELINE, () => true);
  const undecidedCensus = census.filter((i) => !decided(i)).length;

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
      pinned: reputation[i]?.notLookedUp?.pointsToComment ?? run.get(i)!.signals.includes('link_in_pinned_comment'),
      chat: (reputation[i]?.notLookedUp?.chatLinks ?? 0) > 0,
      ownDomain: Boolean(reputation[i]?.flaggedBy?.ownDomain),
      exactUrl: Boolean(reputation[i]?.flaggedBy?.exactUrl),
    }));
    const central = blocklistShares(tagged);
    const ci = clusterBootstrap(tagged, blocklistShares, boot);
    const lures = decidedWeights(tagged).filter((x) => x.actual);
    const unlinked = lures.filter((x) => !x.linked);
    const byKind = (f: (x: Tagged) => boolean) => ({
      lures: tagged.filter((x) => x.actual === true && f(x)).length,
      legit: tagged.filter((x) => x.actual === false && f(x)).length,
      undecided: tagged.filter((x) => x.actual === null && f(x)).length,
    });
    const withCi = (k: keyof typeof central) => ({ value: central[k], ci: ci[k] });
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
    };
  }

  // 5. Control group: legit tutorials, how many does Baitline wrongly flag? Exact intervals (plain counts).
  const controlIds = ids.filter((i) => key[i].stratum === 'control');
  const controlLegit = controlIds.filter((i) => gold.get(i) === 'legit');
  const controlFlagged = controlLegit.filter(main);
  const controlLoose = controlLegit.filter((i) => run.get(i)!.score >= 1).length;
  const rate = (x: number, n: number) => ({ value: n ? x / n : NaN, ci: clopperPearson(x, n) });

  // 6. Each signal on its own (weighted precision among settled census videos that show it).
  const weighted = decidedWeights(census.map((i) => ({ ...item(i, false), id: i })));
  const perSignal = input.signals
    .map((s) => {
      const withSig = weighted.filter((x) => run.get(x.id)!.signals.includes(s.id));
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

  // 8. A person's labels against the models'.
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

  const result = {
    generatedAt: input.generatedAt,
    run: input.runPath,
    annotators: { A: input.annotators.A, B: input.annotators.B, adjudicated: settledByHuman, human: humanIds.length, blinding: input.annotators.blinding ?? null },
    sample: ids.length,
    agreement: { percent: overall.percent, kappa3: overall.kappa3, kappaLure: overall.kappaLure, disputed: disputed.length, perStratum },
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
        checkedAt: repFile.checkedAt,
        lookupsFrom: repFile.lookupsFrom,
        lookupsTo: repFile.lookupsTo,
        collectedAt: repFile.collectedAt,
        minutesAfterCollection: repFile.minutesAfterCollection,
        rule: repFile.rule,
        queried: repFile.queried,
        notQueried: repFile.notQueried,
        genericHostLinks: repFile.genericHostLinks,
      }
    : null;

  const input: RoundInput = {
    round,
    runPath,
    key: keyFile.key,
    verdicts: new Map<string, RunVerdict>(Object.entries(snapshot.rows)),
    A: labelsIn(folder, /^labels-A-.*\.jsonl$/),
    B: labelsIn(folder, /^labels-B-.*\.jsonl$/),
    adjudicated,
    human: labelsIn(folder, HUMAN_FILES),
    channels,
    reputation,
    reputationMeta,
    annotators,
    // Rounds drawn by the current sample.ts record their operating points before labelling; round 1 predates that.
    thresholds: keyFile.thresholds ?? [2],
    exploratoryThresholds: keyFile.thresholds ? [] : [1],
    // Videos of this run left out because an earlier round used them (not every id ever labelled).
    excludedEarlierIds: keyFile.excluded ? Object.values<number>(keyFile.excluded.perStratum ?? {}).reduce((a, b) => a + b, 0) : null,
    signals: SIGNALS.map((s) => ({ id: s.id, label: s.label })),
    generatedAt: opts.generatedAt ?? new Date().toISOString(),
    reps: opts.reps,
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
const minutes = (m: unknown) => (Array.isArray(m) && isNum(m[0]) && isNum(m[1]) ? `${m[0]} to ${m[1]} minutes` : null);

type Method = Omit<EvaluationResult['methods'][number], 'ciMethod' | 'bounds' | 'scenarios' | 'counts'> &
  Partial<Pick<EvaluationResult['methods'][number], 'ciMethod' | 'bounds' | 'scenarios' | 'counts'>>;
type Published = Omit<EvaluationResult, 'round' | 'design' | 'methods' | 'exploratory' | 'baseline' | 'agreement' | 'control' | 'strata'> & {
  round?: number;
  design?: Partial<EvaluationResult['design']>;
  methods: Method[];
  exploratory: Method[];
  baseline?: Method;
  agreement: Omit<EvaluationResult['agreement'], 'perStratum'> & { perStratum?: EvaluationResult['agreement']['perStratum'] };
  control: Pick<EvaluationResult['control'], 'legitLabelled' | 'flaggedByBaitline' | 'flaggedAtOneSignal'> & Partial<EvaluationResult['control']>;
  strata: (Omit<EvaluationResult['strata'][number], 'channels' | 'maxPerChannel'> & { channels?: number | null; maxPerChannel?: number | null })[];
  labelSource?: EvaluationResult['labelSource'];
  blocklistComparison?: EvaluationResult['blocklistComparison'];
  human?: EvaluationResult['human'];
  prevalence?: EvaluationResult['prevalence'];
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

function humanSection(r: Published, folder: string): string {
  const h = r.human;
  if (!h) {
    return `No person has labelled or adjudicated any video of this round yet, so the ${r.agreement.disputed} disagreements stay
undecided. To add a human check, put one or more files \`human-<name>.jsonl\` in \`${folder}\`, one line per video in
the annotators' format (\`{"id": "...", "label": "lure|legit|unclear", "why": "..."}\`; the ids of the disagreements are
in \`disputed.jsonl\`; a random set of agreed videos audits the models), and run \`node analysis/evaluate.ts${folder === 'data/raw/labeling/' ? '' : ` ${folder}`}\`
again. The person's label then settles a disagreement and replaces the models' label where it differs, and this
section reports how often the person agrees with each model.`;
  }
  return `A person labelled ${h.labelled} video${h.labelled === 1 ? "" : "s"} of this round (\`human-*.jsonl\`). Their label is used wherever there is one: it
settled ${r.annotators.adjudicated} disagreement${r.annotators.adjudicated === 1 ? "" : "s"} and changed ${h.changedConsensus} label${h.changedConsensus === 1 ? "" : "s"} the two models had agreed on.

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
  return `
### Baitline and the blocklists catch different lures

The two methods look at different things: Baitline reads the description, a blocklist judges a link it is given. So
they are complementary, and comparing them on all lures mixes two questions: does a lure carry a link a blocklist
could judge, and is that link listed?

| Lures | Share of all lures | Baitline (${t} or more signals) | Blocklists | Either |
|---|---|---|---|---|
| All lures | 100 % | ${v(c.allLures.baitline)} | ${v(c.allLures.blocklists)} | ${v(c.allLures.either)} |
| Lures with at least one looked-up link (${c.luresWithLookedUpLink.sampledLures} sampled) | ${v(c.luresWithLookedUpLink.share)} | ${v(c.luresWithLookedUpLink.baitline)} | ${v(c.luresWithLookedUpLink.blocklists)} | ${v(c.luresWithLookedUpLink.either)} |

- **${pct(c.luresWithoutLookedUpLink.share)} of lures had no link that was looked up** (${c.luresWithoutLookedUpLink.sampledLures} sampled lures). Weighted, ${pct(c.luresWithoutLookedUpLink.pinnedComment)} of
  them send the reader to a pinned or first comment for the link (comments are not read), ${pct(c.luresWithoutLookedUpLink.chatLink)} carry a Discord or
  Telegram invite (social hosts are not kept as download links, so they were never looked up), and ${pct(c.luresWithoutLookedUpLink.neither)} do
  neither: they name a site without a link, point to a comment or their channel in other words, link only to YouTube,
  or give no download path in the text at all. A blocklist cannot catch these lures, whatever it knows.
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
  };
  const adjudicated = r.annotators.adjudicated;
  const sameFamily = /^claude\b/i.test(r.annotators.A) && /^claude\b/i.test(r.annotators.B);
  const main = r.methods[0];
  const undecided = r.labelSource?.undecidedCensus ?? r.strata.filter((s) => s.stratum !== 'control').reduce((a, s) => a + s.unclearOrDisputed, 0);

  const summary = [
    main && isNum(main.precision) && main.counts
      ? `- **Precision.** Of the ${main.counts.flagged} sampled videos that Baitline flagged (${design.thresholds[0]} or more signals) and the annotators
  settled, ${main.counts.flaggedLure} were lures: ${pct(main.precision)} (95 % interval ${range(main.ci.precision)}${exactNote(main)}).` +
        (r.prevalence
          ? ` Read it against the base rate: about ${pct(r.prevalence.value)} of the videos these
  searches return are lures (weighted estimate), so flagging every video would already be right that often.`
          : '')
      : null,
    main && isNum(main.recall) && main.bounds
      ? `- **Recall.** Baitline flags ${pct(main.recall)} of the lures in the census run (95 % interval ${range(main.ci.recall)}). The
  ${undecided} sampled census videos the annotators did not settle could move this anywhere from ${pct(main.bounds.recall[0])} to ${pct(main.bounds.recall[1])}.`
      : null,
    r.control.falseAlarms
      ? `- **Control group.** ${r.control.flaggedByBaitline} of ${r.control.legitLabelled} legitimate tutorials flagged (exact 95 % interval ${range(r.control.falseAlarms.ci)}).`
      : null,
    r.blocklistComparison
      ? `- **Blocklists.** They catch different lures than Baitline: the two are complementary. ${pct(r.blocklistComparison.luresWithoutLookedUpLink.share)} of the
  lures had no link a blocklist could judge; on the lures that had one, blocklists caught ${pct(r.blocklistComparison.luresWithLookedUpLink.blocklists.value)} and Baitline
  ${pct(r.blocklistComparison.luresWithLookedUpLink.baitline.value)} (below).`
      : null,
  ].filter(Boolean);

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
  ${adjudicated ? `A person settled ${adjudicated} disagreements.` : 'No person has adjudicated the disagreements yet.'} "Unclear" videos and unsettled disagreements are
  **undecided**.`,
    ...(round > 1
      ? [`- **Operating points.** Fixed when the sample was drawn, before any label existed: ${design.thresholds.map((t) => `${t} or more signals`).join(' and ')}.`]
      : []),
    `- **Weights.** Each settled census video stands for the videos of its stratum divided by the settled videos of that
  stratum: undecided videos are treated as missing at random within their stratum. The "against / for" column puts
  every undecided video on the worst and on the best side for the method; no assignment of them gives a value
  outside it.`,
    design.blocklists
      ? `- **Blocklist baseline.** Every link in the sampled descriptions was looked up (lookups only, nothing visited) in
  URLhaus and VirusTotal. A video counts as caught by blocklists if any of its links, or its own domain, is listed in
  URLhaus or flagged by 2 or more VirusTotal engines.`
      : '- **Blocklist baseline.** Not looked up for every video of this round, so it is not reported.',
    `- **Intervals** are 95 % cluster bootstrap intervals (${count(design.reps)} resamples of ${design.unit === 'channel within stratum' ? 'channels within each stratum, since one channel often posts several lures' : 'videos within each stratum'};
  the weights are recomputed in every resample and undecided videos stay in it as missing). Where a precision is a
  plain proportion of one stratum, the exact Clopper–Pearson interval is given instead.`,
  ].join('\n');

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
| Disagreements ${adjudicated ? 'left after adjudication' : 'waiting for a human'} | ${r.agreement.disputed} |
${perStratum}
### Results on the census

${METHOD_HEAD}
${r.baseline ? `${methodRow(r.baseline)}\n` : ''}${r.methods.map(methodRow).join('\n')}
${r.baseline ? `\nThe first row flags every video: its precision is the share of lures among the census videos, the bar any precision\nhas to clear to mean something. (Its F1 is high only because most of these videos are lures: at this base rate F1 says\nlittle, so read precision and recall apart.)\n` : ''}${blocklistSection(r)}${exploratory}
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

### Human check

${humanSection(r, folder)}
`;
}

/** docs/EVALUATION.md: every published round, oldest first, then the limits. */
export function renderEvaluationDoc(results: Published[]): string {
  const rounds = [...results].sort((a, b) => (a.round ?? 1) - (b.round ?? 1));
  const unchecked = rounds.filter((r) => !r.human && !r.annotators.adjudicated).map((r) => r.round ?? 1);
  const claudeOnly = rounds.every((r) => /^claude\b/i.test(r.annotators.A) && /^claude\b/i.test(r.annotators.B));
  return `# Evaluation

Generated by \`analysis/evaluate.ts\` from the published results of each round (\`data/public/evaluation.json\` for
round 1, \`data/public/evaluation-round-<n>.json\` for later rounds). Do not edit by hand: re-run the script. The
numbers the README and the website may quote are collected, with their scope, in \`data/public/claims.json\`.

Each round is a new blind sample from one census run, labelled once and never merged with another round, so adding a
round never changes the numbers of an earlier one.

${rounds.map(renderRound).join('\n')}
## Limits

- **Who labelled.** ${claudeOnly ? 'Two AI models of one family' : 'Two annotators per round'} labelled the videos; ${
    unchecked.length ? `no person has labelled or adjudicated any video of round${unchecked.length > 1 ? 's' : ''} ${unchecked.join(', ')} yet` : 'a person checked part of the labels (see each round)'
  }. Their
  agreement says the labels are consistent, not that they are right.
- **What a lure is.** "Lure" is judged from the text: nothing was downloaded, so a lure is a video that sends viewers
  to run an unofficial program, not a confirmed malware sample.
- **Undecided videos.** The central estimates assume the videos the annotators could not settle are like the settled
  ones of the same stratum. The bounds show how far they could move recall if they were not.
- **What the census sees.** The census is what 15 searches return for videos of the last 60 days, not all of YouTube,
  and one run is one moment: blocklists improve over time, so their recall here is a snapshot.
`;
}

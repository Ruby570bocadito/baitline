// The numbers Baitline may quote, each with its exact scope and denominator: data/public/claims.json.
//
//   node analysis/claims.ts            (also run at the end of analysis/evaluate.ts)
//
// The README and the website should quote a headline number only from this file, with the scope written next to it.
// Everything is read from the other published files (latest.json and the run file it names, evaluation.json,
// reputation.json, survival.json, findings.json); nothing is typed by hand. A section whose source file is missing
// is null. The file carries no timestamp of its own, so rebuilding it from the same sources changes nothing.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { writeFileAtomic } from '../census/files.ts';
import { querySetOfRun } from '../census/query-set.ts';

/** File name of a run (as census/lib.ts names it): 2026-12-20T11:47:33.015Z → 2026-12-20T1147. */
const runName = (stamp: string): string => stamp.replace(/[:]/g, '').slice(0, 15);

const round3 = (x: number) => Math.round(x * 1000) / 1000;
const r3 = (x: unknown) => (typeof x === 'number' && !Number.isNaN(x) ? round3(x) : null);
const pair = (c: unknown): [number | null, number | null] | null => (Array.isArray(c) ? [r3(c[0]), r3(c[1])] : null);
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null;
};

/** Census numbers of one run, from its summary (latest.json) and, while it exists, its run file. */
function censusClaims(latest: any, run: any, runId: string) {
  const census = run ? run.videos.filter((v: any) => (v.group ?? 'census') === 'census') : null;
  const lures = census ? census.filter((v: any) => v.verdict === 'lure') : null;
  const views = lures ? lures.map((v: any) => v.views as number).sort((a: number, b: number) => b - a) : null;
  const totalViews = views ? views.reduce((a: number, b: number) => a + b, 0) : latest.viewsOnLures;
  const top7 = views ? views.slice(0, 7).reduce((a: number, b: number) => a + b, 0) : null;
  let half = 0;
  if (views) for (let acc = 0; acc < totalViews / 2; half++) acc += views[half];
  const lureCount = lures?.length ?? latest.lures;
  return {
    run: runId,
    date: latest.generatedAt,
    searches: latest.queries,
    windowDays: latest.windowDays ?? 60,
    signalSet: run?.signalSet ?? null,
    // The searches behind these numbers (census/query-set.ts): numbers of different query sets are not comparable.
    querySet: typeof latest.querySet === 'string' ? latest.querySet : run ? querySetOfRun(run) : null,
    rule: `a video is flagged as a lure at 2 or more signals of the signal set the run used${run?.signalSet ? '' : ' (v1: this run predates the signalSet field)'}`,
    videosSeen: {
      value: latest.videosSeen,
      scope: `distinct videos returned by the ${latest.queries} census searches for free cheats, executors and Robux, published in the ${latest.windowDays ?? 60} days before the run; videos found only by the control searches are not counted`,
    },
    lures: {
      value: latest.lures,
      of: latest.videosSeen,
      share: r3(latest.lures / latest.videosSeen),
      scope: "videos Baitline flagged as lures (its verdict, not a label). The blind evaluation of this kind of flag: see evaluation.precision; most lures are not flagged (evaluation.recall)",
    },
    viewsOnLures: {
      value: totalViews,
      of: lureCount,
      scope: 'sum of the view counts of the flagged lures at the time of the run: views, not people, and never infections',
    },
    medianViewsPerLure: views ? { value: median(views), of: lureCount, scope: 'median view count of the flagged lures: a typical lure is small' } : null,
    top7ShareOfViews: views
      ? { value: r3(top7! / totalViews), views: top7, of: totalViews, scope: 'share of the views on flagged lures held by the 7 most-viewed lures: the views total is driven by a few videos' }
      : null,
    luresHoldingHalfOfViews: views ? { value: half, of: lureCount, scope: 'fewest flagged lures that together hold half of the views on lures' } : null,
    lureChannels: {
      value: latest.lureChannels,
      scope: 'distinct channels with at least one flagged lure in this run (many are hijacked accounts of real creators: never named)',
    },
    controlFlagged: latest.control
      ? {
          value: latest.control.flaggedAsLure,
          of: latest.control.videos,
          scope: 'videos found only by the control searches (legitimate tutorials) that Baitline flagged; most were never labelled, so this is not a false-alarm rate (see evaluation.controlFalseAlarms)',
        }
      : null,
  };
}

function evaluationClaims(ev: any, rep: any) {
  const main = ev.methods[0];
  const byName = (n: string) => ev.methods.find((m: any) => m.name === n) ?? null;
  const metric = (m: any, k: 'precision' | 'recall') => ({ value: r3(m[k]), ci95: pair(m.ci[k]), interval: m.ciMethod?.[k] ?? 'bootstrap', bounds: pair(m.bounds?.[k]) });
  const perStratum = Object.fromEntries((ev.agreement.perStratum ?? []).map((s: any) => [s.stratum, { videos: s.n, agreement: r3(s.percent), kappa: r3(s.kappa3) }]));
  const bc = ev.blocklistComparison;
  const vc = (x: any) => (x ? { value: r3(x.value), ci95: pair(x.ci) } : null);
  const explore = ev.exploratory?.[0];
  const t = ev.design?.thresholds?.[0] ?? 2;
  return {
    round: ev.round ?? 1,
    run: String(ev.run).split(/[\\/]/).pop()!.replace(/\.json$/, ''),
    evaluatedOn: ev.generatedAt.slice(0, 10),
    signalSet: 'v1: the six signals of 20 Dec 2026, flag at 2 or more; signals changed or added since are not measured by this round',
    labels: {
      sample: ev.sample,
      annotators: `${ev.annotators.A.replace(/\s*\(.*\)$/, '')} and ${ev.annotators.B.replace(/\s*\(.*\)$/, '')}, blind, following docs/CODEBOOK.md`,
      sameModelFamily: /^claude\b/i.test(ev.annotators.A) && /^claude\b/i.test(ev.annotators.B),
      humanLabelled: ev.annotators.human ?? 0,
      humanAdjudicated: ev.annotators.adjudicated,
      agreement: r3(ev.agreement.percent),
      kappa: r3(ev.agreement.kappa3),
      kappaPerStratum: perStratum,
      disputed: ev.agreement.disputed,
      undecidedCensusVideos: ev.labelSource?.undecidedCensus ?? null,
      scope: 'agreement between two AI models of one family measures consistency, not accuracy; no person has checked the labels unless humanLabelled or humanAdjudicated is above 0',
    },
    precision: {
      ...metric(main, 'precision'),
      lures: main.counts?.flaggedLure ?? null,
      of: main.counts?.flagged ?? null,
      scope: `sampled census videos that Baitline flagged (${t} or more signals) and the annotators settled: how many were lures. Read it against baseline.precision`,
    },
    baseline: ev.baseline
      ? {
          precision: metric(ev.baseline, 'precision'),
          recall: 1,
          scope: 'flagging every census video: its precision is the share of lures among the census videos (weighted estimate), the bar any precision must clear',
        }
      : null,
    prevalence: ev.prevalence
      ? {
          value: r3(ev.prevalence.value),
          ci95: pair(ev.prevalence.ci),
          bounds: pair(ev.prevalence.bounds),
          estimatedLures: ev.strata ? Math.round(ev.prevalence.value * ev.strata.filter((s: any) => s.stratum !== 'control').reduce((a: number, s: any) => a + s.populationSize, 0)) : null,
          scope: 'share of lures among the census videos of the run, weighted from the stratified sample (undecided videos missing at random within stratum); these are search results for free cheats, not YouTube as a whole',
        }
      : null,
    recall: {
      ...metric(main, 'recall'),
      boundsScope: 'every undecided sampled video a lure / none of them',
      scope: `share of all lures among the census videos that Baitline flagged (${t} or more signals), weighted from the stratified sample; undecided videos missing at random within stratum`,
    },
    controlFalseAlarms: ev.control.falseAlarms
      ? {
          value: r3(ev.control.falseAlarms.value),
          flagged: ev.control.flaggedByBaitline,
          of: ev.control.legitLabelled,
          ci95: pair(ev.control.falseAlarms.ci),
          interval: 'exact (Clopper–Pearson)',
          scope: `legitimate tutorials from the control searches, sampled and labelled legit, that Baitline flagged (${t} or more signals)`,
        }
      : null,
    exploratoryOneSignal: explore
      ? {
          precision: metric(explore, 'precision'),
          recall: metric(explore, 'recall'),
          controlFalseAlarms: ev.control.falseAlarmsAtOneSignal
            ? { flagged: ev.control.flaggedAtOneSignal, of: ev.control.legitLabelled, ci95: pair(ev.control.falseAlarmsAtOneSignal.ci) }
            : null,
          scope: 'operating point chosen after seeing the labels: exploratory, not a result; it counts only once a new blind round measures it',
        }
      : null,
    blocklists: bc
      ? {
          method: 'URLhaus listed, or 2 or more VirusTotal engines, on any looked-up link of the description (lookups only)',
          relation: 'complementary: Baitline reads the description, a blocklist judges a link; each catches lures the other misses',
          allLures: {
            baitline: vc(bc.allLures.baitline),
            blocklists: vc(bc.allLures.blocklists),
            either: vc(bc.allLures.either),
            scope: 'recall on all lures of the census run (weighted)',
          },
          luresWithLookedUpLink: {
            share: vc(bc.luresWithLookedUpLink.share),
            baitline: vc(bc.luresWithLookedUpLink.baitline),
            blocklists: vc(bc.luresWithLookedUpLink.blocklists),
            either: vc(bc.luresWithLookedUpLink.either),
            scope: 'recall on the lures whose description had at least one link that was looked up (the fair ground for blocklists); the other lures send viewers to a pinned comment or a Discord or Telegram invite, name a site without a link, or give no download path in the text (luresWithoutLookedUpLink)',
          },
          luresWithoutLookedUpLink: {
            share: r3(bc.luresWithoutLookedUpLink.share),
            pinnedComment: r3(bc.luresWithoutLookedUpLink.pinnedComment),
            chatLink: r3(bc.luresWithoutLookedUpLink.chatLink),
            neither: r3(bc.luresWithoutLookedUpLink.neither),
            scope: 'weighted share of lures with no looked-up link; of those, the shares that point to a pinned or first comment, carry a Discord or Telegram invite (never looked up), or neither (they overlap a little)',
          },
          hitsByGranularity: { ...bc.hitsByGranularity, scope: 'sampled census videos flagged through a whole-domain lookup (URLhaus: ever listed) or through the exact link on a file host or shortener' },
          genericHostLinks: rep?.genericHostLinks
            ? {
                ...rep.genericHostLinks,
                scope: 'distinct links on generic hosts (file hosts, shorteners and link lockers, GitHub, Pastebin) in the descriptions of all sampled videos, legit ones included, looked up as exact URLs; "never seen" means nobody had submitted the URL to VirusTotal',
              }
            : null,
          domains: rep?.domains
            ? { ...rep.domains, scope: 'distinct domains of every other link in the sampled descriptions, legit videos included (not only scammers\' domains), looked up as whole domains' }
            : null,
          lookups: rep
            ? {
                minutesAfterCollection: rep.minutesAfterCollection ?? null,
                queried: rep.queried ?? ['URLhaus', 'VirusTotal'],
                notQueried: rep.notQueried ?? [],
                scope: 'blocklists catch up with time: these lookups are a snapshot of the first hour after the census',
              }
            : null,
        }
      : null,
  };
}

function survivalClaims(s: any, latest: any) {
  const hours = typeof s.observedHours === 'number' ? s.observedHours : null;
  const ready = Boolean(s.steps?.length) && s.medianDaysUp !== null;
  return {
    tracked: latest?.tracked ?? s.tracked + (s.missingPublishDate ?? 0),
    withPublishDate: s.tracked,
    removed: s.removed,
    followUp: { from: s.followUp?.from ?? null, to: s.followUp?.to ?? s.generatedAt, days: s.observedDays, hours },
    curve: Boolean(s.steps?.length),
    medianDaysUp: s.medianDaysUp,
    status: ready
      ? `half of the lures were still up ${s.medianDaysUp} days after publication (Kaplan–Meier with delayed entry, steps with at least ${s.minAtRisk ?? 10} lures at risk)`
      : `too early: ${s.removed} removals in ${hours !== null && hours < 48 ? `${hours} hours` : `${s.observedDays} days`} of follow-up, so no survival number can be quoted yet`,
    scope: 'lures tracked by the census since they were first seen; a lure counts as removed when a later census no longer finds it public',
  };
}

function findingClaims(f: any) {
  const t = f.talksToAi;
  return {
    run: f.run,
    sentence: t.sentence,
    videos: t.videos,
    channels: t.channels,
    views: t.views,
    topChannelVideos: t.topChannelVideos ?? null,
    distinctWordings: t.distinctWordings ?? null,
    games: t.games ?? null,
    flaggedByV1Signals: t.flaggedByV1Signals,
    otherSignalsNow: t.signalNow?.withOtherSignals ?? null,
    anyInstructionToAi: t.anyInstructionToAi ?? null,
    labelled: t.labelled ?? null,
    reading: t.reading ?? null,
    scope: t.scope ?? 'census videos whose description contains this sentence',
  };
}

/** Everything in claims.json, from the files in `pub`. */
export function buildClaims(pub = join('data', 'public')) {
  const read = (f: string) => (existsSync(join(pub, f)) ? JSON.parse(readFileSync(join(pub, f), 'utf8')) : null);
  const latest = read('latest.json');
  const runId: string | null = latest ? (latest.run ?? runName(latest.generatedAt)) : null;
  // Run files moved out of data/public (data/runs-private, git-ignored); older checkouts still have data/public/runs.
  const runPath = runId ? [join(pub, '..', 'runs-private', `${runId}.json`), join(pub, 'runs', `${runId}.json`)].find((p) => existsSync(p)) : undefined;
  const run = runPath ? JSON.parse(readFileSync(runPath, 'utf8')) : null;
  const ev = read('evaluation.json');
  const rep = read('reputation.json');
  const survival = read('survival.json');
  const findings = read('findings.json');
  return {
    about:
      'Every headline number the README and the website may quote, each with its exact scope and denominator. Written by analysis/claims.ts from the other files in data/public; do not edit by hand, and quote a number together with its scope.',
    rules: [
      'A view is not an infection: say "views on lure videos", never "infected" or "victims".',
      'Channels are never named: many lure channels are hijacked accounts of real creators.',
      'Baitline flags (census.lures) are its own verdicts; how often they are right is evaluation.precision, how many lures they miss is evaluation.recall.',
      'Precision is read against evaluation.baseline: most videos these searches return are lures.',
      'Blocklists and Baitline are complementary: compare them on the same lures (evaluation.blocklists), not as a ratio of their recall on all lures.',
    ],
    sources: {
      census: runId ? `latest.json${run ? ` and the run file ${runId}.json` : ` (the run file ${runId}.json is not on this machine: run-level numbers are null)`}` : null,
      evaluation: ev ? `evaluation.json (round ${ev.round ?? 1})` : null,
      reputation: rep ? 'reputation.json' : null,
      survival: survival ? 'survival.json' : null,
      findings: findings ? 'findings.json' : null,
    },
    census: latest && runId ? censusClaims(latest, run, runId) : null,
    evaluation: ev ? evaluationClaims(ev, rep) : null,
    survival: survival ? survivalClaims(survival, latest) : null,
    talksToAi: findings?.talksToAi ? findingClaims(findings) : null,
  };
}

export function writeClaims(pub = join('data', 'public')) {
  const claims = buildClaims(pub);
  writeFileAtomic(join(pub, 'claims.json'), JSON.stringify(claims, null, 1));
  return claims;
}

if (import.meta.main) {
  const c = writeClaims();
  console.log(
    `claims: census ${c.census?.run ?? 'missing'} · evaluation round ${c.evaluation?.round ?? 'missing'} · survival ${c.survival ? (c.survival.curve ? 'curve' : 'too early') : 'missing'}`,
  );
}

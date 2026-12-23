// The numbers Baitline may quote, each with its exact scope and denominator: data/public/claims.json.
//
//   node analysis/claims.ts            (also run at the end of analysis/evaluate.ts)
//
// The README and the website should quote a headline number only from this file, with the scope written next to it.
// Everything is read from the other published files (latest.json and the run file it names, evaluation.json,
// reputation.json, survival.json, findings.json, removals.json, reports.json); nothing is typed by hand. A section
// whose source file is missing is null. The file carries no timestamp of its own, so rebuilding it from the same sources
// changes nothing.
//
// `census` is the cheats family (census/families.ts). `downloads` holds the same kind of numbers for the downloads family,
// from latest-downloads.json, its run file, network-downloads.json and the downloads block of survival.json, with their own
// scopes and the counts by topic; it does not exist before that family's first run.
//
// One writer on the server: the census Action runs this script after every census, and analysis/evaluate.ts at the end
// of an evaluation. analysis/reports.ts (run by hand) writes reports.json only, so the author's commits and the bot's
// never edit claims.json at the same time; reportExperiment follows reports.json at the next census.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LATEST_FILE, NETWORK_FILE, type Family } from '../census/families.ts';
import { writeFileAtomic } from '../census/files.ts';
import { FEW_VIDEOS, roundViews, viewsTotal } from '../census/lib.ts';
import { TOPICS, querySetNamed, querySetOfRun } from '../census/query-set.ts';
import { templateGroups } from '../census/templates.ts';
import { SIGNAL_SET } from '../src/signals.ts';
import { corrected } from './corrections.ts';

/** File name of a run (as census/lib.ts names it): 2026-12-20T11:47:33.015Z → 2026-12-20T1147. */
const runName = (stamp: string): string => stamp.replace(/[:]/g, '').slice(0, 15);

const round3 = (x: number) => Math.round(x * 1000) / 1000;
const r3 = (x: unknown) => (typeof x === 'number' && !Number.isNaN(x) ? round3(x) : null);
const pair = (c: unknown): [number | null, number | null] | null => (Array.isArray(c) ? [r3(c[0]), r3(c[1])] : null);
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null;
};

/** The Spanish census searches of a query set of either family (census/query-set.ts); none for an unnamed one. */
export const spanishQueries = (querySet: string | null): string[] => [...(querySetNamed(querySet)?.spanish ?? [])];

/** What a family's census searches look for and what its control searches return, as its scopes say it. The evaluation
 *  measured flags on the free-cheat searches only, so the downloads scopes say that nothing was measured there. */
export const WORDS: Readonly<Record<Family, { searches: string; flags: string; control: string }>> = {
  cheats: {
    searches: 'free cheats, executors and Robux',
    flags: 'The blind evaluation of this kind of flag: see evaluation.precision; most lures are not flagged (evaluation.recall)',
    control: 'legitimate tutorials) that Baitline flagged; most were never labelled, so this is not a false-alarm rate (see evaluation.controlFalseAlarms)',
  },
  downloads: {
    // The topics of census/query-set.ts, in words (test/claims.test.ts keeps the two the same).
    searches:
      'other fake downloads that target young people (cracked programs and activators; GTA 6 for PC, phone or beta; premium apps for free and modded APKs; free AI video and image apps; free Robux, V-Bucks and Nitro; Roblox and Minecraft mods and extensions)',
    flags: 'Not evaluated: the blind evaluation (evaluation) measured the flags on the free-cheat searches only, with signal set v1, so neither how many of these are lures nor how many lures were missed is known',
    control: 'honest tutorials, reviews and official features on the same subjects) that Baitline flagged; none was labelled, so this is not a false-alarm rate',
  },
};

/** Run-level numbers (they need the private run file). Without it (a fresh clone, the Action before its first census,
 *  a lost cache), the values already published for the same run are kept: a known value is never replaced by null. */
export const RUN_LEVEL = [
  'medianViewsPerLure',
  'top7ShareOfViews',
  'luresHoldingHalfOfViews',
  'topChannelShareOfViews',
  'top2ChannelsShareOfViews',
  'spanishSearches',
  'mostViewedTemplateShareOfViews',
] as const;
export function keepRunLevel<T extends Record<string, any>>(fresh: T, old: Record<string, any> | null | undefined): T {
  if (!old || old.run !== fresh.run) return fresh;
  const out: Record<string, any> = { ...fresh };
  const single = oneLureEach(fresh.lures?.value, fresh.lureChannels?.value);
  for (const k of RUN_LEVEL) {
    if (single && CHANNEL_SHARES.has(k)) continue;
    if ((out[k] === null || out[k] === undefined) && old[k] != null) out[k] = currentChannelForm(k, old[k]);
  }
  return out as T;
}

/** The two figures about the biggest channels. In a run with as many lures as lure channels every channel has one lure, so
 *  its number of videos is known and a share of the exact total would be the views of that one video: neither figure is
 *  given then (docs/DATA.md, "No exact numbers for one video, channel or link"). luresHoldingHalfOfViews still says when a
 *  single video holds half of the views. */
const CHANNEL_SHARES: ReadonlySet<string> = new Set(['topChannelShareOfViews', 'top2ChannelsShareOfViews']);
const oneLureEach = (lures: unknown, channels: unknown): boolean => typeof lures === 'number' && lures > 0 && lures === channels;

/** A channel figure kept from an older claims.json in today's form: no views and no video count of a single channel
 *  (docs/DATA.md), shares to two decimals, the two top channels' videos as one sum. Other values pass unchanged. */
function currentChannelForm(key: string, value: any): any {
  if (!value || typeof value !== 'object') return value;
  if (key === 'topChannelShareOfViews') {
    const { views: _v, videos: _n, ...rest } = value;
    return { ...rest, value: round2(rest.value) };
  }
  if (key === 'top2ChannelsShareOfViews') {
    const { views: _v, ...rest } = value;
    return { ...rest, value: round2(rest.value), videos: Array.isArray(rest.videos) ? rest.videos.reduce((a: number, b: number) => a + b, 0) : rest.videos };
  }
  return value;
}

/** Views rounded to two significant figures (728,465 → 730,000). No single channel's views are published any more, rounded
 *  or not (docs/DATA.md); kept for the tests and for sums of several channels. */
export const twoFigures = (n: number): number => (n > 0 ? Number(n.toPrecision(2)) : n);
/** "the United States" for US: the country of a run's searches, in words. */
const countryName = (code: string): string => (code === 'US' ? 'the United States' : (new Intl.DisplayNames('en', { type: 'region' }).of(code) ?? code));
/** A share of one or two channels, to two decimals: with the total views public, a finer share would give their views. */
const round2 = (x: unknown) => (typeof x === 'number' && !Number.isNaN(x) ? Math.round(x * 100) / 100 : null);

/** Census numbers of one run of a family, from its summary (latest.json, or latest-downloads.json), its network when it
 *  describes the same run, and, while it exists, the run file. */
function censusClaims(latest: any, run: any, runId: string, network: any, family: Family = 'cheats') {
  const words = WORDS[family];
  const netFile = NETWORK_FILE[family];
  const census = run ? run.videos.filter((v: any) => (v.group ?? 'census') === 'census') : null;
  const lures = census ? census.filter((v: any) => v.verdict === 'lure') : null;
  const views = lures ? lures.map((v: any) => v.views as number).sort((a: number, b: number) => b - a) : null;
  const totalViews = lures ? viewsTotal(lures) : latest.viewsOnLures;
  const top7 = views ? views.slice(0, 7).reduce((a: number, b: number) => a + b, 0) : null;
  // What could give the views of one lure, or of a few. The cheats family has around 200 lures a run and keeps its exact
  // form; a downloads run can have few, so there the median is rounded (with an odd number of lures it is one lure's
  // count) and the top 7 are left out when fewer than FEW_VIDEOS lures are left beside them (the total minus the top 7).
  const beside = (lures?.length ?? 0) - 7;
  const showTop7 = family === 'cheats' || beside <= 0 || beside >= FEW_VIDEOS;
  const rounded = family === 'cheats' ? '' : ', rounded to two significant figures';
  let half = 0;
  if (views) for (let acc = 0; acc < totalViews / 2; half++) acc += views[half];
  const lureCount = lures?.length ?? latest.lures;
  // Views on lures by channel (the run's salted channel key, never an id or a name).
  const byChannel = lures ? [...Map.groupBy(lures, (v: any) => v.channelKey ?? v.channelId ?? v.id).values()].map((vs) => ({ views: vs.reduce((a: number, v: any) => a + v.views, 0), videos: vs.length })) : null;
  byChannel?.sort((a, b) => b.views - a.views);
  const single = oneLureEach(latest.lures, latest.lureChannels);
  // The country the searches were asked as, for the runs that named one (census/lib.ts SEARCH_REGION).
  const askedAs = typeof latest.region === 'string' ? `, asked as from ${countryName(latest.region)} (YouTube answers a search differently by country)` : '';
  // A share of the top one or two channels, to two decimals; never views, and never the video count of one channel.
  const topChannels = (n: number) => {
    const top = byChannel!.slice(0, n);
    return { value: round2(top.reduce((a, c) => a + c.views, 0) / totalViews), videos: top.reduce((a, c) => a + c.videos, 0), of: totalViews };
  };
  // Lures found by the Spanish searches of the run's query set (each run row lists the searches that found it).
  const querySet = typeof latest.querySet === 'string' ? latest.querySet : run ? querySetOfRun(run) : null;
  const spanish = new Set(spanishQueries(querySet));
  const bySpanish = lures && spanish.size ? lures.filter((v: any) => (v.queries ?? []).some((q: string) => spanish.has(q))) : null;
  const onlySpanish = bySpanish ? bySpanish.filter((v: any) => (v.queries ?? []).every((q: string) => spanish.has(q))) : null;
  // Description templates: the clusters network.json counts (census/templates.ts, the same rule), here for the share of
  // views the most-viewed one holds, exactly, from the run file. Only templates used by 2 or more channels count.
  // For the most-viewed one, also how much of it its two biggest channels hold: "6 channels" can be 2 large ones and 4
  // that copied the text.
  const viewsOf = new Map<string, any>((lures ?? []).map((v: any) => [v.id, v]));
  const templateClusters = lures
    ? templateGroups(lures.filter((v: any) => v.template).map((v: any) => ({ key: v.id, template: v.template })))
        .map((ids) => {
          const byCh = new Map<string, { views: number; videos: number }>();
          for (const id of ids) {
            const v = viewsOf.get(id);
            const ch = v.channelKey ?? v.channelId ?? id;
            const c = byCh.get(ch) ?? { views: 0, videos: 0 };
            c.views += v.views;
            c.videos++;
            byCh.set(ch, c);
          }
          const topTwo = [...byCh.values()].sort((a, b) => b.views - a.views).slice(0, 2);
          return {
            channels: byCh.size,
            videos: ids.length,
            views: ids.reduce((a, id) => a + viewsOf.get(id).views, 0),
            topTwo: { views: topTwo.reduce((a, c) => a + c.views, 0), videos: topTwo.reduce((a, c) => a + c.videos, 0) },
          };
        })
        .filter((t) => t.channels >= 2)
    : null;
  const mostViewedTemplate = templateClusters?.length ? templateClusters.reduce((a, b) => (b.views > a.views ? b : a)) : null;
  const net = network && network.run === runId ? network : null;
  return {
    run: runId,
    date: latest.generatedAt,
    searches: latest.queries,
    windowDays: latest.windowDays ?? 60,
    // The country the searches were asked as; null for a run that named none.
    region: latest.region ?? null,
    signalSet: run?.signalSet ?? latest.signalSet ?? null,
    // The searches behind these numbers (census/query-set.ts): numbers of different query sets are not comparable.
    querySet: typeof latest.querySet === 'string' ? latest.querySet : run ? querySetOfRun(run) : null,
    rule: `a video is flagged as a lure at 2 or more signals of the signal set the run used; since v3.0 a strong signal, a command to paste and run, counts as two${run?.signalSet ?? latest.signalSet ? '' : ' (v1: this run predates the signalSet field)'}`,
    videosSeen: {
      value: latest.videosSeen,
      scope: `distinct videos returned by the ${latest.queries} census searches for ${words.searches}${askedAs}, published in the ${latest.windowDays ?? 60} days before the run; videos found only by the control searches are not counted`,
    },
    lures: {
      value: latest.lures,
      of: latest.videosSeen,
      share: r3(latest.lures / latest.videosSeen),
      scope: `videos Baitline flagged as lures (its verdict, not a label). ${words.flags}`,
    },
    viewsOnLures: {
      value: totalViews,
      of: lureCount,
      scope: 'sum of the view counts of the flagged lures at the time of the run: views, not people, and never infections',
    },
    medianViewsPerLure: views
      ? { value: rounded ? roundViews(median(views) ?? 0) : median(views), of: lureCount, scope: `median view count of the flagged lures${rounded}: a typical lure is small` }
      : null,
    top7ShareOfViews: views && showTop7
      ? { value: r3(top7! / totalViews), views: top7, of: totalViews, scope: 'share of the views on flagged lures held by the 7 most-viewed lures: the views total is driven by a few videos' }
      : null,
    luresHoldingHalfOfViews: views ? { value: half, of: lureCount, scope: 'fewest flagged lures that together hold half of the views on lures' } : null,
    topChannelShareOfViews: byChannel?.length && !single
      ? (({ videos: _one, ...top }) => ({
          ...top,
          scope: "share of the views on flagged lures held by the one channel with the most (never named), to two decimals; no views and no video count of a single channel are published, as they would help identify it (docs/DATA.md)",
        }))(topChannels(1))
      : null,
    top2ChannelsShareOfViews:
      byChannel && byChannel.length >= 2 && !single
        ? { ...topChannels(2), scope: 'share of the views on flagged lures held by the two channels with the most, to two decimals; videos: their flagged lures together (never per channel)' }
        : null,
    sharedTemplates: net?.templates
      ? {
          value: net.templates.sharedTemplates,
          channels: net.templates.channelsInSharedTemplates,
          luresWithTemplate: net.templates.luresWithTemplate,
          of: lureCount,
          largest: net.templates.largest ?? null,
          mostViewed: net.templates.mostViewed ?? null,
          method: net.templates.method ?? null,
          scope: `description templates (a fingerprint of the description with links, numbers and passwords removed) shared by 2 or more channels among the flagged lures, from ${netFile} (views rounded there to two significant figures); they see campaigns whose link sits in a comment, which grouping by link cannot`,
        }
      : null,
    coordination: net?.coordination
      ? {
          ...net.coordination,
          scope: `channels joined by a download link or a description template that 2 or more of them share, from ${netFile}: how many channels, in how many groups, and the largest group (views rounded); never named`,
        }
      : null,
    largestSharedLink: net?.largestCluster
      ? { ...net.largestCluster, scope: `the largest group of channels tied by one download link (destinations: how many links tie them), from ${netFile}; views rounded` }
      : null,
    mostViewedTemplateShareOfViews: mostViewedTemplate
      ? {
          value: r3(mostViewedTemplate.views / totalViews),
          channels: mostViewedTemplate.channels,
          videos: mostViewedTemplate.videos,
          of: totalViews,
          topTwoChannels: {
            share: round2(mostViewedTemplate.topTwo.views / mostViewedTemplate.views),
            videos: mostViewedTemplate.topTwo.videos,
            scope:
              "the share of this template's views held by its two channels with the most views (to two decimals), and how many of its videos they hold together (never per channel); the other channels hold the rest. Quote the number of channels together with this share (\"N channels; 2 of them hold X% of its views\"), never as if the channels shared it equally",
          },
          scope: 'share of the views on flagged lures held by the most-viewed description template shared by 2 or more channels, computed exactly from the private run file (census/templates.ts); only shares are published, not its views',
        }
      : null,
    spanishSearches: bySpanish
      ? {
          querySet,
          searches: spanish.size,
          flaggedFoundBySpanish: { value: bySpanish.length, of: lureCount },
          flaggedOnlyBySpanish: { value: onlySpanish!.length, of: lureCount },
          languageOfDescription: null,
          scope: `flagged lures that at least one of the ${spanish.size} Spanish census searches of query set ${querySet} found, and those that only Spanish searches found (an English search may also have found the others). The language of the descriptions is not recorded in the run file, so these counts say which searches found a lure, not which language it is written in`,
        }
      : null,
    lureChannels: {
      value: latest.lureChannels,
      scope: 'distinct channels with at least one flagged lure in this run (many are hijacked accounts of real creators: never named)',
    },
    controlFlagged: latest.control
      ? {
          value: latest.control.flaggedAsLure,
          of: latest.control.videos,
          scope: `videos found only by the control searches (${words.control}`,
        }
      : null,
  };
}

/** The downloads family's section: the numbers of its last run with their own scopes, the counts by topic and, once the
 *  tracker follows its lures, how long they stay up. */
function downloadsClaims(latest: any, run: any, runId: string, network: any, survival: any, old: any) {
  return {
    ...corrected(keepRunLevel(censusClaims(latest, run, runId, network, 'downloads'), old)),
    topics: {
      counts: (latest.topics ?? []).map((t: any) => ({ name: TOPICS[t.topic] ?? null, ...t })),
      scope: `the same run by kind of fake download: ${latest.topicRule ?? 'videos found by at least one census search of the topic'}. Views rounded to two significant figures`,
    },
    survival: survival ? survivalClaims(survival, latest) : null,
  };
}

/** What the paired differences of the blocklist comparison allow one to say, as one rule. */
function differencesRule(d: any): string | null {
  if (!d) return null;
  const p = (v: number) => `${v >= 0 ? '+' : '−'}${Math.abs(100 * v).toFixed(1)}`;
  const say = (x: any, what: string) => `${what} (${p(x.value)} points, 95 % interval ${p(x.ci[0])} to ${p(x.ci[1])})`;
  const items = [
    [d.eitherMinusBaitline, 'Either catches more than Baitline alone'],
    [d.eitherMinusBlocklists, 'Either catches more than the blocklists alone'],
    [d.baitlineMinusBlocklists, 'Baitline catches more than the blocklists on all lures'],
    [d.blocklistsMinusBaitlineLinked, 'the blocklists catch more than Baitline on the lures with a looked-up link'],
  ] as const;
  const clear = items.filter(([x]) => x.clear).map(([x, w]) => say(x, w));
  const not = items.filter(([x]) => !x.clear).map(([x, w]) => say(x, w));
  return `Say that one method catches more than another only when the 95 % interval of their paired difference leaves 0 out (evaluation.blocklists.differences.*.clear).${clear.length ? ` Shown: ${clear.join('; ')}.` : ''}${not.length ? ` Not shown, so never say it: ${not.join('; ')}.` : ''}`;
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
      agreementCensusWeighted: r3(ev.agreement.censusWeighted?.percent),
      kappaCensusWeighted: r3(ev.agreement.censusWeighted?.kappa3),
      sameDecidedLabel: r3(ev.agreement.sameDecidedLabel),
      aiAddressedText: ev.aiAddressedText ?? null,
      scope:
        'agreement between two AI models of one family measures consistency, not accuracy; the plain figures are on the sample, which oversamples the lure stratum where they always agreed, so quote the census-weighted ones next to them. sameDecidedLabel: both gave the same lure or legit label. aiAddressedText: sampled videos whose text speaks to AI readers, which the AI annotators read as plain items. No person has checked the labels unless humanLabelled or humanAdjudicated is above 0',
    },
    provenance: ev.provenance
      ? {
          measured: ev.provenance.measured,
          thresholdOrigin: ev.provenance.thresholdOrigin,
          premiseInSample: ev.provenance.premiseInSample ?? null,
          tuning: ev.provenance.tuning,
          shipsNow: ev.provenance.shipsNow,
          scope: 'what this round measured, how its threshold was set before it, what was tuned on it afterwards, and what ships now: what ships is not what was measured',
        }
      : null,
    precision: {
      ...metric(main, 'precision'),
      lures: main.counts?.flaggedLure ?? null,
      of: main.counts?.flagged ?? null,
      channelsAsUnit: ev.robustness?.precisionByChannel
        ? { ci95: pair(ev.robustness.precisionByChannel.ci), channels: ev.robustness.precisionByChannel.channels, scope: 'robustness check: the exact interval with the channel, not the video, as the unit' }
        : null,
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
          leanToDecided: r3(ev.sensitivity?.leanToDecided?.prevalence),
          scope: 'share of lures among the census videos of the run, weighted from the stratified sample (undecided videos missing at random within stratum); these are search results for free cheats, not YouTube as a whole',
        }
      : null,
    recall: {
      ...metric(main, 'recall'),
      boundsScope: 'every undecided sampled video a lure / none of them',
      leanToDecided: r3(ev.sensitivity?.leanToDecided?.methods?.[0]?.recall),
      leanToDecidedScope: 'each undecided video takes the label of the annotator who decided (they lean legit, so missing-at-random fits badly); quote it next to the bounds',
      scope: `share of all lures among the census videos that Baitline flagged (${t} or more signals), weighted from the stratified sample; undecided videos missing at random within stratum`,
    },
    controlFalseAlarms: ev.control.falseAlarms
      ? {
          value: r3(ev.control.falseAlarms.value),
          flagged: ev.control.flaggedByBaitline,
          of: ev.control.legitLabelled,
          ci95: pair(ev.control.falseAlarms.ci),
          interval: 'exact (Clopper–Pearson)',
          channelsAsUnit: ev.robustness?.controlByChannel
            ? { ci95: pair(ev.robustness.controlByChannel.ci), channels: ev.robustness.controlByChannel.channels, scope: 'robustness check: the exact interval with the channel, not the video, as the unit' }
            : null,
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
          differences: bc.differences
            ? {
                ...Object.fromEntries(
                  (['baitlineMinusBlocklists', 'blocklistsMinusBaitlineLinked', 'eitherMinusBaitline', 'eitherMinusBlocklists'] as const).map((k) => [
                    k,
                    {
                      value: r3(bc.differences[k].value),
                      ci95: pair(bc.differences[k].ci),
                      atOrBelowZero: r3(bc.differences[k].atOrBelowZero),
                      clear: bc.differences[k].clear,
                    },
                  ]),
                ),
                reps: bc.differences.reps,
                scope:
                  'paired differences of recall on the same lures (first method minus second, as a fraction: 0.087 = 8.7 points), from one cluster bootstrap where both recalls come from the same resample; clear = the 95 % interval leaves 0 out. An interval that includes 0 means neither method is shown to catch more',
              }
            : null,
        }
      : null,
    sensitivity: ev.sensitivity
      ? {
          leanToDecided: {
            recall: r3(ev.sensitivity.leanToDecided.methods?.[0]?.recall),
            precision: r3(ev.sensitivity.leanToDecided.methods?.[0]?.precision),
            prevalence: r3(ev.sensitivity.leanToDecided.prevalence),
            settled: ev.sensitivity.leanToDecided.settled,
            stillUndecided: ev.sensitivity.leanToDecided.stillUndecided,
            scope: ev.sensitivity.leanToDecided.rule,
          },
          withoutPremise: ev.sensitivity.withoutPremise
            ? {
                excluded: ev.sensitivity.withoutPremise.excluded,
                precision: {
                  value: r3(ev.sensitivity.withoutPremise.methods[0].precision),
                  ci95: pair(ev.sensitivity.withoutPremise.methods[0].ci.precision),
                  lures: ev.sensitivity.withoutPremise.methods[0].counts?.flaggedLure ?? null,
                  of: ev.sensitivity.withoutPremise.methods[0].counts?.flagged ?? null,
                },
                recall: { value: r3(ev.sensitivity.withoutPremise.methods[0].recall), ci95: pair(ev.sensitivity.withoutPremise.methods[0].ci.recall) },
                scope: 'the same estimates without the sampled videos that were part of the premise check on which the threshold was set',
              }
            : null,
        }
      : null,
    missedLures: ev.missedLures
      ? {
          threshold: ev.missedLures.threshold,
          sampled: ev.missedLures.sampled,
          noSignal: r3(ev.missedLures.byScore?.['0']),
          oneSignal: r3(ev.missedLures.byScore?.['1']),
          bySingleSignal: Object.fromEntries(Object.entries<number>(ev.missedLures.bySingleSignal ?? {}).map(([k, v]) => [k, r3(v)])),
          byDelivery: ev.missedLures.byDelivery ? Object.fromEntries(Object.entries<number>(ev.missedLures.byDelivery).map(([k, v]) => [k, r3(v)])) : null,
          scope: `weighted shares of all the lures Baitline did not flag (${ev.missedLures.threshold} or more signals): how many signals they showed, which signal when they showed one (as a share of all misses), and how their download was handed out (these overlap: a video can link out and carry a chat invite)`,
        }
      : null,
  };
}

const plain = (n: number) => n.toLocaleString('en-US');

/** The sentence about how long lures stay up after Baitline flags them and the views they gain meanwhile, built only
 *  from numbers that are ready: null until the follow-up gives at least one of them. */
export function survivalSentence(s: any): string | null {
  const af = s.afterFlagged;
  const gained = s.viewsGainedAfterFlagged?.value;
  const last = Array.isArray(af?.stillUp) && af.stillUp.length ? af.stillUp.at(-1) : null;
  const up =
    af?.medianDays != null
      ? `half of them were removed within ${af.medianDays} days of being flagged`
      : last
        ? `${Math.round(last.share * 100)}% were still up ${last.days} days after Baitline first flagged them`
        : null;
  if (up === null && gained == null) return null;
  const parts = [up, gained != null ? `they gained ${plain(gained)} views after Baitline flagged them` : null].filter(Boolean);
  return `The census followed ${plain(s.tracked + (s.missingPublishDate ?? 0))} lures for ${s.observedDays} days: ${parts.join(', and ')}.`;
}

function survivalClaims(s: any, latest: any) {
  const hours = typeof s.observedHours === 'number' ? s.observedHours : null;
  const ready = Boolean(s.steps?.length) && s.medianDaysUp !== null;
  const af = s.afterFlagged ?? null;
  const gained = s.viewsGainedAfterFlagged ?? null;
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
    // How long lures stay up after the census flags them, and the views they gain meanwhile (survival.json).
    afterFlagged: af
      ? {
          medianDays: af.medianDays ?? null,
          stillUp: af.stillUp ?? [],
          lures: af.lures ?? null,
          scope: `Kaplan–Meier on days since the census first flagged each lure (every lure enters when it is flagged; a lure that stops being a lure is censored there): medianDays is when half had been removed, null until it happens; stillUp is the share still up 7, 14, 21 and 28 days after the flag, given only for days that at least ${s.minAtRisk ?? 10} lures were followed`,
        }
      : null,
    viewsGainedAfterFlagged: gained
      ? {
          value: gained.value ?? null,
          lures: gained.lures ?? null,
          scope: `views, not people, and never infections: the views the tracked lures gained between the census that first flagged each one and the last census that saw it up (about 30 days at most per lure), summed over the lures that have both counts (lures); null until the census has followed lures for ${gained.minFollowUpDays ?? 7} days`,
        }
      : null,
    sentence: survivalSentence(s),
  };
}

/** Removal as a weak external label, from removals.json (analysis/removals-lib.ts). */
function removalClaims(r: any) {
  const atDay = (g: any) => {
    const x = g?.byDay?.find((d: any) => d?.day === r.primaryDay) ?? null;
    return x ? { removed: x.removed, of: x.of, share: x.share, ci95: x.ci95, channels: x.channels ?? null, unknown: x.unknown } : null;
  };
  const sensitivity = r.sensitivity?.lureWithoutReportedChannels;
  return {
    run: r.run,
    drawnOn: r.drawnOn,
    daysFollowed: r.daysFollowed,
    primaryDay: r.primaryDay,
    reportedExcluded: r.reported?.excluded ?? null,
    groups: Object.fromEntries(
      (r.groups ?? []).map((g: any) => [g.group, { followed: g.followed, channels: g.channels ?? null, population: g.population, removedSoFar: g.removed, atPrimaryDay: atDay(g) }]),
    ),
    lureWithoutReportedChannels: sensitivity ? { excluded: sensitivity.excluded, atPrimaryDay: atDay(sensitivity) } : null,
    status: r.status,
    scope: `${r.scope}. The lures the author reported by hand are left out (reportedExcluded); intervals treat a channel's videos as one cluster`,
  };
}

/** The report experiment, from reports.json (analysis/reports-lib.ts). Rebuilt by the census Action: reports.ts writes
 *  only reports.json. */
function reportClaims(r: any) {
  return {
    design: r.design ?? 1,
    plannedOn: r.plannedOn,
    unit: r.unit ?? null,
    commitment: r.preregistration?.commitment ?? null,
    batches: (r.batches ?? []).map((b: any) => ({
      batch: b.batch,
      planned: b.planned,
      reportedOn: b.reportedOn,
      reported: b.reported,
      within7Days: b.within7Days,
      within14Days: b.within14Days,
      stillUp: b.stillUp,
    })),
    concurrentWindow: r.concurrentWindow ?? null,
    lastCheck: r.lastCheck ?? null,
    status: r.status,
    scope: `${r.scope}. ${r.outcome}${r.preregistration?.power ? `. ${r.preregistration.power}` : ''}`,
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
  // A family's summary, the name of its run and, while it exists, its run file (run files moved out of data/public, into
  // data/runs-private, git-ignored; older checkouts still have data/public/runs).
  const last = (family: Family) => {
    const latest = read(LATEST_FILE[family]);
    const runId: string | null = latest ? (latest.run ?? runName(latest.generatedAt)) : null;
    const path = runId ? [join(pub, '..', 'runs-private', `${runId}.json`), join(pub, 'runs', `${runId}.json`)].find((p) => existsSync(p)) : undefined;
    return { latest, runId, run: path ? JSON.parse(readFileSync(path, 'utf8')) : null };
  };
  const { latest, runId, run } = last('cheats');
  const downloads = last('downloads');
  const ev = read('evaluation.json');
  const rep = read('reputation.json');
  const survival = read('survival.json');
  const findings = read('findings.json');
  const network = read(NETWORK_FILE.cheats);
  const removals = read('removals.json');
  const reports = read('reports.json');
  const old = read('claims.json');
  const census = latest && runId ? corrected(keepRunLevel(censusClaims(latest, run, runId, network), old?.census)) : null;
  // Where the numbers of a family's run come from. Without the run file, the run-level numbers of the same run are kept
  // (keepRunLevel), and so is this line.
  const source = (file: string, id: string, runFile: any, before: any, section: any): string =>
    runFile
      ? `${file} and the run file ${id}.json`
      : section?.run === id && before
        ? before
        : `${file} (the run file ${id}.json is not on this machine: run-level numbers are null)`;
  return {
    about:
      'Every headline number the README and the website may quote, each with its exact scope and denominator. Written by analysis/claims.ts from the other files in data/public; do not edit by hand, and quote a number together with its scope.',
    rules: [
      'A view is not an infection: say "views on lure videos", never "infected" or "victims".',
      'Channels are never named: many lure channels are hijacked accounts of real creators.',
      'Baitline flags (census.lures) are its own verdicts; how often they are right is evaluation.precision, how many lures they miss is evaluation.recall.',
      'Precision is read against evaluation.baseline: most videos these searches return are lures.',
      'Blocklists and Baitline are complementary: compare them on the same lures (evaluation.blocklists), not as a ratio of their recall on all lures.',
      ...(differencesRule(ev?.blocklistComparison?.differences) ? [differencesRule(ev.blocklistComparison.differences)!] : []),
      'Quote recall with its bounds (evaluation.recall.bounds) or next to evaluation.recall.leanToDecided: the central value assumes the undecided videos are like the decided ones, and they lean legit.',
      'Quote the annotators\' agreement weighted back to the census (evaluation.labels.agreementCensusWeighted, kappaCensusWeighted) next to the sample figure, and say they are two AI models of one family.',
      "Never publish round 1 re-scored with a signal set written after it (v2 and later): those sets were tuned partly on round 1's errors. Say which signal set a number belongs to: round 1 measured v1 at 2 or more signals; what ships (ships) has not been evaluated.",
      'Removal is a weak signal: YouTube removes videos for many reasons and leaves many lures up. Quote removalLabel as agreement with YouTube, never as precision or accuracy, and say a video "was no longer public", not that YouTube judged it.',
      'Report experiment: quote counts with their batch and dates (reportExperiment), as channels (one lure per channel); about 15 channels per batch shows a signal, not proof that the reports caused the removals, and a difference counts as shown only when its pre-registered test says so (concurrentWindow.test.shown). Never name or link a reported video.',
      'Single channels: quote the top channel\'s share of views only as a rounded share ("about 38%"); never its views or its number of videos.',
      ...(downloads.latest
        ? [
            'census is the free-cheat searches and downloads the searches for other fake downloads: say which one a number belongs to, never add them up or draw them as one trend (one video can be in both), and never quote the evaluation for downloads, which it did not measure. Its topics overlap: never add them up either.',
          ]
        : []),
    ],
    // What the extension and the census use now: not what round 1 measured.
    ships: {
      signalSet: SIGNAL_SET,
      warningAt: 2,
      cautionAt: 1,
      evaluated: false,
      scope: 'the live signal set (src/signals.ts) and the extension\'s operating points: a warning at 2 or more signals, or at one strong signal (a command to paste and run, which counts as two), and a caution note at 1. Not evaluated: the evaluation measured another set (evaluation.signalSet)',
    },
    sources: {
      census: runId ? source(LATEST_FILE.cheats, runId, run, old?.sources?.census, old?.census) : null,
      ...(downloads.runId ? { downloads: source(LATEST_FILE.downloads, downloads.runId, downloads.run, old?.sources?.downloads, old?.downloads) } : {}),
      network: network ? 'network.json' : null,
      evaluation: ev ? `evaluation.json (round ${ev.round ?? 1})` : null,
      reputation: rep ? 'reputation.json' : null,
      survival: survival ? 'survival.json' : null,
      findings: findings ? 'findings.json' : null,
      removals: removals ? 'removals.json' : null,
      reports: reports ? 'reports.json' : null,
    },
    census,
    ...(downloads.latest && downloads.runId
      ? { downloads: downloadsClaims(downloads.latest, downloads.run, downloads.runId, read(NETWORK_FILE.downloads), survival?.downloads ?? null, old?.downloads) }
      : {}),
    evaluation: ev ? evaluationClaims(ev, rep) : null,
    survival: survival ? survivalClaims(survival, latest) : null,
    talksToAi: findings?.talksToAi ? findingClaims(findings) : null,
    // Sections added on 20 Dec 2026, evening: null until their source file exists.
    removalLabel: removals ? removalClaims(removals) : null,
    reportExperiment: reports ? reportClaims(reports) : null,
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
    `claims: census ${c.census?.run ?? 'missing'} · downloads ${c.downloads?.run ?? 'not run yet'} · evaluation round ${c.evaluation?.round ?? 'missing'} · survival ${c.survival ? (c.survival.curve ? 'curve' : 'too early') : 'missing'}` +
      ` · removal label ${c.removalLabel ? `${c.removalLabel.daysFollowed} days` : 'not started'} · report experiment ${c.reportExperiment ? `design ${c.reportExperiment.design}` : 'missing'}`,
  );
}

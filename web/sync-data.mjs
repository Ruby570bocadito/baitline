// Copies the published census numbers into web/src/data/data.json for the pages beside the home page (/week), so they
// always show the figures of the last census and never a number typed by hand. The home page reads what it needs from
// data/public itself (web/src/abismo/facts.mjs).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const PUB = join(here, '..', 'data', 'public');
const read = (f) => (existsSync(join(PUB, f)) ? JSON.parse(readFileSync(join(PUB, f), 'utf8')) : null);

const latest = read('latest.json');
const survival = read('survival.json');
const network = read('network.json');
const evaluation = read('evaluation.json');
const reputation = read('reputation.json');
const findings = read('findings.json');
const claims = read('claims.json');
const week = read('week.json');
const history = read('history.json');

const data = {
  census: latest && {
    generatedAt: latest.generatedAt,
    windowDays: latest.windowDays,
    queries: latest.queries,
    videosSeen: latest.videosSeen,
    lures: latest.lures,
    suspicious: latest.suspicious,
    viewsOnLures: latest.viewsOnLures,
    lureChannels: latest.lureChannels,
    lureChannelsOldQuiet: latest.lureChannelsOldQuiet,
    control: latest.control,
    tracked: latest.tracked,
    trackedRemoved: latest.trackedRemoved,
  },
  survival: survival && {
    tracked: survival.tracked,
    removed: survival.removed,
    stillUp: survival.stillUp,
    medianDaysUp: survival.medianDaysUp,
    observedDays: survival.observedDays,
    trackingSince: survival.trackingSince ?? null,
    steps: survival.steps,
  },
  network: network && {
    lureChannels: network.lureChannels,
    channelsInSharedClusters: network.channelsInSharedClusters,
    sharedDestinations: network.sharedDestinations,
    clusters: network.clusters.slice(0, 8),
    nodes: network.nodes.map(({ id, kind, host, channels, oldQuiet }) => ({ id, kind, host, channels, oldQuiet })),
    links: network.links,
  },
  evaluation: evaluation && {
    sample: evaluation.sample,
    agreement: evaluation.agreement,
    methods: evaluation.methods.map(({ name, precision, recall, f1, ci, bounds }) => ({ name, precision, recall, f1, ci, bounds })),
    control: evaluation.control,
    adjudicated: evaluation.annotators?.adjudicated ?? 0,
  },
  claims,
  findings: findings && (findings.exactSentence ?? findings.talksToAi),
  week: week && week.lure && { ...week.lure, weekFrom: week.weekFrom, weekTo: week.weekTo, fallback: week.fallback },
  // The trend of the free-cheat searches only: the runs of the downloads family (census/families.ts) come in between, and
  // their counts are of other searches, so drawing both in one row of bars would show a trend that is not there.
  history:
    history &&
    history.runs
      .filter((r) => (r.family ?? 'cheats') === 'cheats')
      .map(({ run, date, videosSeen, lures, viewsOnLures, signalSet, querySet }) => ({ run, date, videosSeen, lures, viewsOnLures, signalSet, querySet })),
  reputation: reputation && {
    checkedAt: reputation.checkedAt,
    genericHostLinks: reputation.genericHostLinks ?? null,
    domains: reputation.domains ?? null,
  },
};

mkdirSync(join(here, 'src', 'data'), { recursive: true });

writeFileSync(join(here, 'src', 'data', 'data.json'), JSON.stringify(data, null, 1));

// The specimens without emoji, for the sheet at /week when the census has no lure of the week.
const { SPECIMENS, noEmoji } = await import('./src/specimens.js');
const specimens = SPECIMENS.map((s) => ({ ...s, title: noEmoji(s.title), description: noEmoji(s.description) }));
writeFileSync(join(here, 'src', 'data', 'specimens.json'), JSON.stringify(specimens));
console.log(`web data: census ${data.census?.generatedAt ?? 'missing'} · evaluation ${data.evaluation ? 'yes' : 'not yet'}`);

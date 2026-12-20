// Copies the published census numbers into the web build (web/src/data/data.json), so the page always shows the
// figures of the last census and never a number typed by hand.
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
    methods: evaluation.methods.map(({ name, precision, recall, f1, ci }) => ({ name, precision, recall, f1, ci })),
    control: evaluation.control,
    adjudicated: evaluation.annotators?.adjudicated ?? 0,
  },
  claims,
  findings: findings && (findings.exactSentence ?? findings.talksToAi),
  week: week && week.lure && { ...week.lure, weekFrom: week.weekFrom, weekTo: week.weekTo, fallback: week.fallback },
  history: history && history.runs.map(({ run, date, videosSeen, lures, viewsOnLures, signalSet }) => ({ run, date, videosSeen, lures, viewsOnLures, signalSet })),
  reputation: reputation && {
    checkedAt: reputation.checkedAt,
    genericHostLinks: reputation.genericHostLinks ?? null,
    domains: reputation.domains ?? null,
  },
};

mkdirSync(join(here, 'src', 'data'), { recursive: true });

// The extension's own words for the warning drawn on the site, without the notes for translators.
const EXT = join(here, '..', 'extension', '_locales');
const slim = (lang) =>
  Object.fromEntries(
    Object.entries(JSON.parse(readFileSync(join(EXT, lang, 'messages.json'), 'utf8'))).map(([k, m]) => [
      k,
      m.placeholders ? { message: m.message, placeholders: Object.fromEntries(Object.entries(m.placeholders).map(([p, v]) => [p, { content: v.content }])) } : { message: m.message },
    ]),
  );
writeFileSync(join(here, 'src', 'data', 'ext-messages.json'), JSON.stringify({ en: slim('en'), es: slim('es') }));
writeFileSync(join(here, 'src', 'data', 'data.json'), JSON.stringify(data, null, 1));
console.log(`web data: census ${data.census?.generatedAt ?? 'missing'} · evaluation ${data.evaluation ? 'yes' : 'not yet'}`);

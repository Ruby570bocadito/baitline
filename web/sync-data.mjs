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

// The extension's own words for the warning drawn on the site, without the notes for translators: English from
// extension/_locales/en (the only locale Chrome sees) and Spanish from extension/i18n/es.json (the extension bundles
// both and shows the one chosen in its popup).
const EXT = join(here, '..', 'extension');
const MESSAGE_FILES = { en: join(EXT, '_locales', 'en', 'messages.json'), es: join(EXT, 'i18n', 'es.json') };
const slim = (lang) =>
  Object.fromEntries(
    Object.entries(JSON.parse(readFileSync(MESSAGE_FILES[lang], 'utf8'))).map(([k, m]) => [
      k,
      m.placeholders ? { message: m.message, placeholders: Object.fromEntries(Object.entries(m.placeholders).map(([p, v]) => [p, { content: v.content }])) } : { message: m.message },
    ]),
  );
const LOCALES = { en: slim('en'), es: slim('es') };
writeFileSync(join(here, 'src', 'data', 'ext-messages.json'), JSON.stringify(LOCALES));
writeFileSync(join(here, 'src', 'data', 'data.json'), JSON.stringify(data, null, 1));

// The specimens as the page shows them (without emoji), so the page never compiles the emoji pattern.
const { SPECIMENS, noEmoji, refang } = await import('./src/specimens.js');
const specimens = SPECIMENS.map((s) => ({ ...s, title: noEmoji(s.title), description: noEmoji(s.description) }));
writeFileSync(join(here, 'src', 'data', 'specimens.json'), JSON.stringify(specimens));

// What the first screen shows (web/src/hero.jsx): a few census figures, the first specimen, and the extension's warning
// about it in both languages. The warning is worked out here with the extension's own code and words (the functions
// the page and the extension run), so the first chunk carries neither the signal rules nor the extension's messages;
// the rest of the page reads data.json and runs the rules in its own chunk.
const { scoreVideo } = await import('../src/signals.ts');
const { evidence, lureTitleKey } = await import('../extension/src/logic.ts');
const { fillMessage } = await import('./src/ext-fill.js');
const { warningModel } = await import('./src/warning.js');
const first = specimens[0];
const hero = {
  census: data.census && { lures: data.census.lures },
  claims: data.claims && { census: data.claims.census ?? null },
  reputation: data.reputation && { genericHostLinks: data.reputation.genericHostLinks },
  specimen: { title: first.title, description: first.description.split('\n').slice(0, 2).join(' ') },
  warning: Object.fromEntries(
    ['en', 'es'].map((lang) => [lang, warningModel({ scoreVideo, evidence, lureTitleKey, refang, msg: (key, ...subs) => fillMessage(LOCALES, lang, key, ...subs) }, first)]),
  ),
};
writeFileSync(join(here, 'src', 'data', 'hero.json'), JSON.stringify(hero));
console.log(`web data: census ${data.census?.generatedAt ?? 'missing'} · evaluation ${data.evaluation ? 'yes' : 'not yet'}`);

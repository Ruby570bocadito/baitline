// Everything under data/public/ is public. It must never hold a clickable link, a bare domain, a raw description, a
// channel id, or the video id of any census video (lures appear only as hashes). The per-video run files and the
// tracker are not published at all: they live in the git-ignored data/runs-private. See docs/DATA.md.
//
// The same rules are checked in two places: this repository's data/public, and what the pipeline and the analysis publish
// for a made-up census of both families of searches (test/helpers/made-up-census.ts), so the files of the downloads family
// were held to them before its first real run.
import { after, test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { LATEST_FILE, NETWORK_FILE, familyOf } from '../census/families.ts';
import { OTHER_SITE, RETENTION_DAYS, TOPIC_MIN, VIEWS_ROUNDING, findBareHosts, isGenericHost, roundViews } from '../census/lib.ts';
import { TOPICS } from '../census/query-set.ts';
import { readRun, readTracker, runNames } from '../census/runs.ts';
import { signalSetChanges, type RunAggregate } from '../analysis/history-lib.ts';
import { VIEW_BANDS, isCategoryLine, periodOf } from '../analysis/week-lib.ts';
import { madeUpCensus } from './helpers/made-up-census.ts';

interface Place {
  name: string;
  /** What is published there. */
  DIR: string;
  /** The private data behind it, when this machine has it. */
  PRIVATE: string;
}
const REPO: Place = { name: 'the repository', DIR: join(import.meta.dirname, '..', 'data', 'public'), PRIVATE: join(import.meta.dirname, '..', 'data', 'runs-private') };
const made = await madeUpCensus();
after(() => rmSync(made.root, { recursive: true, force: true }));
const MADE: Place = { name: 'a made-up census of both families', DIR: join(made.root, 'data', 'public'), PRIVATE: join(made.root, 'data', 'runs-private') };
/** One test per place. */
const inBoth = (name: string, check: (place: Place, t: TestContext) => void) => {
  for (const place of [REPO, MADE]) test(`${name} · ${place.name}`, (t) => check(place, t));
};
const DAY = 864e5;

function files(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : [p];
  });
}

const readJson = ({ DIR }: Place, name: string) => (existsSync(join(DIR, name)) ? JSON.parse(readFileSync(join(DIR, name), 'utf8')) : null);

// A bare domain is any dotted host-like token (census/lib.ts findBareHosts), whatever its ending, with three kinds of
// exception, all of them references to this repository written by its own scripts:
//   - our data file names, "2026-12-20T1147.json" (neither .json nor .jsonl is a top-level domain);
//   - a repository path, "docs/CODEBOOK.md", "analysis/claims.ts" (only right after a "/": .md is a real ending);
//   - a field of our own data, "evaluation.precision", "census.lures": the first part is the name of a published file
//     or of a key inside one.
// Titles and hosts taken from YouTube are defanged where they are written, so none of them can look like these.
function ownNames({ DIR }: Place): Set<string> {
  const names = new Set<string>();
  const walk = (v: unknown) => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') {
      for (const [k, x] of Object.entries(v)) {
        names.add(k);
        walk(x);
      }
    }
  };
  for (const f of files(DIR).filter((f) => f.endsWith('.json'))) {
    names.add(basename(f, '.json'));
    walk(JSON.parse(readFileSync(f, 'utf8')));
  }
  return names;
}

inBoth('published data has no live links, no bare domains and no descriptions', (place) => {
  const { DIR } = place;
  // The scripts that write both places name the same fields of their own data, also of files only the repository has.
  const names = new Set([...ownNames(REPO), ...ownNames(place)]);
  const reference = (text: string, { host, at }: { host: string; at: number }) =>
    /\.jsonl?$/i.test(host) || (/\.(?:md|ts|mjs)$/i.test(host) && text[at - 1] === '/') || names.has(host.split(/[.\u3002\uFF0E\uFF61]/)[0]);
  for (const f of files(DIR)) {
    const text = readFileSync(f, 'utf8');
    assert.doesNotMatch(text, /\bhttps?:\/\//i, `${f} contains a live link`);
    assert.doesNotMatch(text, /"description"/, `${f} contains a raw description`);
    const hosts = findBareHosts(text).filter((h) => !reference(text, h)).map((h) => h.host);
    assert.deepEqual(hosts, [], `${f} contains a bare domain`);
  }
});

test('the bare-domain check catches what it must', () => {
  const caught = (text: string) => findBareHosts(text).map((h) => h.host);
  assert.deepEqual(caught('{"title":"FREE exec at bait-site.click/get and krnl.gg"}'), ['bait-site.click', 'krnl.gg']);
  assert.deepEqual(caught('{"sentence":"get it at evil。com or 45.12.3.4"}'), ['evil。com', '45.12.3.4']);
  assert.deepEqual(caught('{"host":"mediafire[.]com","title":"hxxps://x[.]y/z"}'), []);
});

inBoth('published data names no channel', ({ DIR }) => {
  for (const f of files(DIR)) {
    const text = readFileSync(f, 'utf8');
    assert.doesNotMatch(text, /"channelId"/, `${f} has a channelId field`);
    assert.doesNotMatch(text, /(?<![0-9A-Za-z_-])UC[0-9A-Za-z_-]{22}(?![0-9A-Za-z_-])/, `${f} contains a YouTube channel id`);
  }
});

inBoth('the run files (every video of a census) are not published', ({ DIR }) => {
  const runs = join(DIR, 'runs');
  assert.deepEqual(existsSync(runs) ? readdirSync(runs).filter((f) => f.endsWith('.json')) : [], [], 'run files belong in data/runs-private');
});

inBoth('the summary of each family lists its live lures only as hashes of their ids', (place) => {
  for (const file of Object.values(LATEST_FILE)) {
    const latest = readJson(place, file);
    if (!latest) continue;
    assert.ok(!('liveLureIds' in latest), `${file} lists plain video ids`);
    assert.ok(Array.isArray(latest.liveLureHashes), `${file} has no liveLureHashes`);
    for (const h of latest.liveLureHashes) assert.match(h, /^[0-9a-f]{16}$/);
  }
});

const VIDEO_ID = /(?<![A-Za-z0-9_-])[A-Za-z0-9_-]{11}(?![A-Za-z0-9_-])/g;

/** Every video id the census knows: the run files and the tracker in data/runs-private (none if it is absent: it is on the
 *  author's machine, and in the Action once it restored its cache). */
function censusIds({ PRIVATE }: Place): Set<string> {
  const ids = new Set<string>();
  for (const run of runNames(PRIVATE)) for (const v of readRun(PRIVATE, run).videos ?? []) if (typeof v?.id === 'string') ids.add(v.id);
  for (const id of Object.keys(readTracker(PRIVATE)?.videos ?? {})) ids.add(id);
  return ids;
}

/** Paths of every "videos" map (an object, not a list) keyed by 11-character, video-id-shaped keys. */
function videoMaps(value: unknown, path = ''): string[] {
  if (Array.isArray(value)) return value.flatMap((x, i) => videoMaps(x, `${path}[${i}]`));
  if (!value || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([k, x]) => {
    const here = k === 'videos' && x && typeof x === 'object' && !Array.isArray(x) && Object.keys(x).some((key) => /^[A-Za-z0-9_-]{11}$/.test(key));
    return [...(here ? [`${path}.${k}`] : []), ...videoMaps(x, `${path}.${k}`)];
  });
}

inBoth('no tracker is published: its video ids say where the live lures are, so it stays in data/runs-private', ({ DIR }) => {
  assert.ok(!existsSync(join(DIR, 'tracker.json')), 'data/public/tracker.json lists the lures by video id');
});

inBoth('no published file contains the video id of a census video', (place, t) => {
  const { DIR } = place;
  const ids = censusIds(place);
  if (ids.size === 0) t.diagnostic('no data/runs-private on this machine: the id check has nothing to compare against');
  for (const f of files(DIR)) {
    const named = [...new Set(readFileSync(f, 'utf8').match(VIDEO_ID) ?? [])].filter((x) => ids.has(x));
    assert.deepEqual(named, [], `${f} names census videos`);
  }
});

inBoth('no published file has a "videos" map keyed by video ids', ({ DIR }) => {
  assert.deepEqual(videoMaps({ updatedAt: 'x', videos: { bltTestLure: { firstSeen: 'x' } } }), ['.videos'], 'the check itself works');
  assert.deepEqual(videoMaps({ videos: [{ id: 'bltTestLure' }], lures: { videos: 3 } }), []);
  for (const f of files(DIR).filter((f) => f.endsWith('.json'))) assert.deepEqual(videoMaps(JSON.parse(readFileSync(f, 'utf8'))), [], f);
});

inBoth('the private tracker, when present, keeps the minimum: no channel or title, a signal set, no stale views', ({ PRIVATE }) => {
  const tracker = readTracker(PRIVATE);
  if (!tracker) return;
  const at = Date.parse(tracker.updatedAt ?? '');
  for (const [id, t] of Object.entries<any>(tracker.videos)) {
    assert.ok(!('channelId' in t) && !('title' in t), id);
    assert.equal(typeof t.signalSet, 'string', `${id} has no signal set`);
    if (at - Date.parse(t.lastAlive) > RETENTION_DAYS * DAY) assert.ok(!('views' in t), `${id} keeps views it can no longer refresh`);
  }
});

inBoth('the lure of the week is hard to trace: a category line, a views band and a week or coarser, never the title, the day or views', (place) => {
  const week = readJson(place, 'week.json');
  if (!week?.lure) return;
  const l = week.lure;
  for (const k of ['title', 'id', 'idHash', 'views', 'published', 'games', 'promises']) assert.ok(!(k in l), `week.json publishes lure.${k}`);
  if (l.redactedTitle !== null) assert.ok(isCategoryLine(l.redactedTitle), 'the title line is not a category line from the fixed lists');
  if (l.viewsBand !== null) assert.ok(VIEW_BANDS.some((b) => b.band === l.viewsBand), `${l.viewsBand} is not a views band`);
  if (l.publishedIn !== null) {
    assert.ok(['week', 'month', 'year'].includes(l.publishedIn.unit), 'a period finer than the week');
    assert.deepEqual(periodOf(`${l.publishedIn.from}T12:00:00Z`, l.publishedIn.unit), l.publishedIn, 'the period does not start and end where it should');
  }
  if (l.firstSeen !== null) assert.match(l.firstSeen, /^\d{4}-\d{2}-\d{2}$/, 'a date finer than the day');
  // The card names a kind of video that at least the minimum number of census videos share.
  assert.ok(week.traceability, 'week.json says nothing about how traceable the card is');
  assert.ok(week.traceability.met && week.traceability.matchingCensusVideos >= week.traceability.minimum, 'the card narrows the search to too few videos');
  assert.ok(week.rounding?.['lure.viewsBand'] && week.rounding?.['lure.publishedIn']);
  for (const h of l.downloadLink?.hosts ?? []) assert.ok(!h.replaceAll('[.]', '').includes('.'), `${h} is not defanged`);
});

/** Every host a public file names: "host" fields, "hosts" lists, and any defanged host written in a text. */
function namedHosts(text: string): string[] {
  const out: string[] = [];
  const walk = (v: unknown, key = '') => {
    if (Array.isArray(v)) v.forEach((x) => walk(x, key));
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, k);
    else if (typeof v === 'string' && (key === 'host' || key === 'hosts')) out.push(v);
  };
  walk(JSON.parse(text));
  for (const m of text.matchAll(/[\p{L}\p{N}-]+(?:\[\.\][\p{L}\p{N}-]+)+/gu)) out.push(m[0]);
  return out;
}

inBoth('a download site is named only when it is a generic file host or shortener; any other is "other site"', ({ DIR }) => {
  assert.deepEqual(namedHosts('{"host":"cheat-vendor[.]example","note":"see mediafire[.]com"}'), ['cheat-vendor[.]example', 'cheat-vendor[.]example', 'mediafire[.]com']);
  for (const f of files(DIR).filter((f) => f.endsWith('.json'))) {
    for (const h of namedHosts(readFileSync(f, 'utf8'))) assert.ok(h === OTHER_SITE || isGenericHost(h), `${f} names ${h}, which is not a generic host`);
  }
});

inBoth('the network of each family: ordinal ids, channel nodes with nothing to re-identify, rounded views, template clusters by size only', (place) => {
  for (const file of Object.values(NETWORK_FILE)) {
    const n = readJson(place, file);
    if (!n) continue;
    for (const node of n.nodes) {
      assert.match(node.id, /^[cd]:\d+$/, `${file}: ${node.id} is not an ordinal id`);
      if (node.kind === 'channel') assert.deepEqual(Object.keys(node).sort(), ['id', 'kind', 'oldQuiet'], `${file}: ${node.id} carries more than the site draws`);
      if (typeof node.views === 'number') assert.equal(node.views, roundViews(node.views), `${file}: ${node.id} has exact views`);
    }
    for (const c of [...n.clusters, ...(n.templates?.clusters ?? []), n.largestCluster, n.templates?.largest, n.templates?.mostViewed, n.coordination?.largest].filter(Boolean)) {
      assert.equal(c.views, roundViews(c.views), `${file}: a cluster has exact views`);
    }
    for (const t of n.templates?.clusters ?? []) assert.deepEqual(Object.keys(t).sort(), ['channels', 'id', 'videos', 'views']);
    assert.equal(n.rounding?.views, VIEWS_ROUNDING);
  }
});

inBoth('the summary of each family: shared links with no key, a generic host or "other site", and rounded views', (place) => {
  for (const file of Object.values(LATEST_FILE)) {
    for (const d of readJson(place, file)?.sharedDestinations ?? []) {
      assert.deepEqual(Object.keys(d).sort(), ['channels', 'host', 'videos', 'views'], file);
      assert.equal(d.views, roundViews(d.views), file);
    }
  }
});

inBoth('latest-downloads.json: the fields of latest.json, and counts by topic that never point at one video', (place) => {
  const downloads = readJson(place, LATEST_FILE.downloads);
  if (!downloads) {
    assert.equal(place, REPO, 'the made-up census has a downloads run');
    return;
  }
  assert.equal(downloads.family, 'downloads');
  // The same summary as the cheats family's: every count, no field of its own but the topics and their rule.
  const cheats = readJson(place, LATEST_FILE.cheats);
  const own = Object.keys(downloads).filter((k) => !(k in cheats) && k !== 'family');
  assert.deepEqual(own.sort(), ['topicRule', 'topics']);
  assert.deepEqual(Object.keys(cheats).filter((k) => !(k in downloads)), [], 'nothing of latest.json is missing');
  for (const t of downloads.topics) {
    assert.deepEqual(Object.keys(t), ['topic', 'searches', 'videos', 'lures', 'viewsOnLures']);
    assert.ok(t.topic in TOPICS, `${t.topic} is a known topic`);
    if (t.videos === null) assert.deepEqual([t.lures, t.viewsOnLures], [null, null], 'no part of a topic is given without its videos');
    else {
      assert.ok(t.videos >= TOPIC_MIN && t.videos <= downloads.videosSeen, `${t.topic} has ${t.videos} videos`);
      assert.ok(t.lures <= t.videos && t.lures <= downloads.lures);
      if (t.viewsOnLures !== null) {
        assert.ok(t.lures === 0 || t.lures >= TOPIC_MIN, `${t.topic}: the views of ${t.lures} lures`);
        assert.equal(t.viewsOnLures, roundViews(t.viewsOnLures));
      }
    }
  }
  assert.match(downloads.topicRule, new RegExp(`fewer than ${TOPIC_MIN}`));
  assert.equal(downloads.rounding['topics[].viewsOnLures'], VIEWS_ROUNDING);
  // claims.json quotes the same counts, with their scope, in its own section.
  const claims = readJson(place, 'claims.json')?.downloads;
  if (claims) {
    assert.equal(claims.run, downloads.run);
    assert.deepEqual(claims.topics.counts.map(({ name, ...t }: any) => t), downloads.topics);
    for (const [k, v] of Object.entries<any>(claims)) if (v && typeof v === 'object' && 'value' in v) assert.ok(v.scope, `downloads.${k} has no scope`);
  }
});

inBoth('claims.json gives no share of the biggest channels when each has one lure: it would be the views of one video', (place) => {
  const claims = readJson(place, 'claims.json');
  for (const c of [claims?.census, claims?.downloads]) {
    if (!c || c.lures.value !== c.lureChannels.value) continue;
    assert.deepEqual([c.topChannelShareOfViews ?? null, c.top2ChannelsShareOfViews ?? null], [null, null], c.run);
  }
});

inBoth('every history line says which signal set scored it, and every change of set is listed', (place) => {
  const history = readJson(place, 'history.json');
  if (!history) return;
  const runs = history.runs as RunAggregate[];
  for (const r of runs) assert.equal(typeof r.signalSet, 'string', `${r.run} has no signal set`);
  assert.deepEqual(history.signalSetChanges ?? [], signalSetChanges(runs), 'each family of searches followed on its own');
});

inBoth('reputation files publish totals only, never a per-video list', ({ DIR }) => {
  for (const f of files(DIR).filter((f) => /reputation[^/\\]*\.json$/.test(f))) {
    const r = JSON.parse(readFileSync(f, 'utf8'));
    assert.ok(!('perVideo' in r), `${f} lists videos one by one`);
  }
});

/** Every key anywhere in a parsed JSON value. */
function allKeys(v: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(v)) v.forEach((x) => allKeys(x, out));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) allKeys(x, out.add(k));
  return out;
}
const PER_VIDEO_KEYS = ['id', 'ids', 'videoId', 'videos', 'items', 'title', 'titles', 'url', 'link', 'links', 'channel', 'channelKey', 'seed', 'observations', 'n'];

inBoth('removals.json (removal as a weak label) publishes counts and shares by group, never a video, of a run of the free-cheat searches', (place) => {
  const r = readJson(place, 'removals.json');
  if (!r) return;
  for (const k of PER_VIDEO_KEYS) assert.ok(!allKeys(r).has(k), `removals.json has a "${k}" field`);
  assert.match(r.scope, /weak signal/);
  for (const g of [...r.groups, r.sensitivity.lureWithoutReportedChannels]) {
    for (const k of ['followed', 'removed', 'stillUp']) assert.ok(Number.isInteger(g[k]), `${k} is a count`);
    for (const d of g.byDay.filter(Boolean)) assert.equal(d.removed + d.up + d.unknown, d.of);
  }
  assert.match(r.drawnOn, /^\d{4}-\d{2}-\d{2}$/, 'the draw is cut to the day');
  const drawn = (readJson(place, 'history.json')?.runs ?? []).find((l: RunAggregate) => l.run === r.run);
  if (drawn) assert.equal(familyOf(drawn), 'cheats', 'only a cheats run draws the cohort');
});

test('reports.json (the report experiment) publishes counts per batch, census keys and a commitment, never a video, a link or the seed', () => {
  const r = readJson(REPO, 'reports.json');
  if (!r) return;
  for (const k of [...PER_VIDEO_KEYS, 'nonce', 'document', 'network']) assert.ok(!allKeys(r).has(k), `reports.json has a "${k}" field`);
  assert.doesNotMatch(JSON.stringify(r), /watch\?v=|youtu\.be/i);
  // The plan is pre-registered by its hash, and the lures are named only by census keys, sorted (no batch, no rank).
  assert.match(r.preregistration.commitment, /^[0-9a-f]{64}$/);
  const keys: string[] = r.censusKeys.keys;
  for (const k of keys) assert.match(k, /^[0-9a-f]{16}$/);
  assert.deepEqual(keys, [...keys].sort(), 'census keys in rank or batch order would give the draw away');
  assert.equal(new Set(keys).size, keys.length);
  assert.equal(keys.length, r.batches.reduce((a: number, b: { planned: number }) => a + b.planned, 0));
  for (const b of r.batches) {
    assert.ok(Number.isInteger(b.planned) && Number.isInteger(b.reported) && Number.isInteger(b.stillUp));
    for (const w of [b.within7Days, b.within14Days].filter(Boolean)) assert.equal(w.removed + w.up + w.unknown, w.of);
  }
});

// The report experiment's list names lures by id and its checklist links to them: the plan stays in the git-ignored
// data/raw/reports/, the checklist outside the repository. Nothing in the repository may link to a census video.
const SKIP = new Set(['node_modules', '.git', 'raw', 'runs-private', 'dist', 'dist-lab', '.taste-skill']);
function repoTextFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (SKIP.has(e.name)) return [];
    const p = join(dir, e.name);
    if (e.isDirectory()) return repoTextFiles(p);
    return /\.(?:md|json|jsonl|ts|js|mjs|jsx|html|css|txt|ya?ml|csv)$/i.test(e.name) ? [p] : [];
  });
}

test('the private checklist and the report plan never sit in the repository, and nothing in it links to a census video', () => {
  const root = join(import.meta.dirname, '..');
  const text = repoTextFiles(root);
  assert.deepEqual(text.filter((f) => /denuncias/i.test(basename(f)) || /reports[\\/]plan\.json$/.test(f)), [], 'a copy of the private checklist or plan');
  assert.match(readFileSync(join(root, '.gitignore'), 'utf8'), /^data\/raw\/$/m, 'data/raw/ (where the plan lives) is git-ignored');
  const ids = censusIds(REPO);
  if (ids.size === 0) return;
  for (const f of text) {
    const linked = [...readFileSync(f, 'utf8').matchAll(/(?:watch\?v=|youtu\.be\/|shorts\/)([A-Za-z0-9_-]{11})/g)].map((m) => m[1]).filter((x) => ids.has(x));
    assert.deepEqual(linked, [], `${f} links to a census video`);
  }
});

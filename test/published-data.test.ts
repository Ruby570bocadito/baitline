// Everything under data/public/ is public. It must never hold a clickable link, a bare domain, a raw description, a
// channel id, or the video id of any census video (lures appear only as hashes). The per-video run files and the
// tracker are not published at all: they live in the git-ignored data/runs-private. See docs/DATA.md.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { OTHER_SITE, RETENTION_DAYS, VIEWS_ROUNDING, findBareHosts, isGenericHost, roundViews } from '../census/lib.ts';
import { readRun, readTracker, runNames } from '../census/runs.ts';
import { VIEW_BANDS, isCategoryLine, periodOf } from '../analysis/week-lib.ts';

const DIR = join(import.meta.dirname, '..', 'data', 'public');
const DAY = 864e5;

function files(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : [p];
  });
}

const readJson = (name: string) => (existsSync(join(DIR, name)) ? JSON.parse(readFileSync(join(DIR, name), 'utf8')) : null);

// A bare domain is any dotted host-like token (census/lib.ts findBareHosts), whatever its ending, with three kinds of
// exception, all of them references to this repository written by its own scripts:
//   - our data file names, "2026-12-20T1147.json" (neither .json nor .jsonl is a top-level domain);
//   - a repository path, "docs/CODEBOOK.md", "analysis/claims.ts" (only right after a "/": .md is a real ending);
//   - a field of our own data, "evaluation.precision", "census.lures": the first part is the name of a published file
//     or of a key inside one.
// Titles and hosts taken from YouTube are defanged where they are written, so none of them can look like these.
function ownNames(): Set<string> {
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

test('published data has no live links, no bare domains and no descriptions', () => {
  const names = ownNames();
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

test('published data names no channel', () => {
  for (const f of files(DIR)) {
    const text = readFileSync(f, 'utf8');
    assert.doesNotMatch(text, /"channelId"/, `${f} has a channelId field`);
    assert.doesNotMatch(text, /(?<![0-9A-Za-z_-])UC[0-9A-Za-z_-]{22}(?![0-9A-Za-z_-])/, `${f} contains a YouTube channel id`);
  }
});

test('the run files (every video of a census) are not published', () => {
  const runs = join(DIR, 'runs');
  assert.deepEqual(existsSync(runs) ? readdirSync(runs).filter((f) => f.endsWith('.json')) : [], [], 'run files belong in data/runs-private');
});

test('latest.json lists the live lures only as hashes of their ids', () => {
  const latest = readJson('latest.json');
  if (!latest) return;
  assert.ok(!('liveLureIds' in latest), 'latest.json still lists plain video ids');
  assert.ok(Array.isArray(latest.liveLureHashes), 'latest.json has no liveLureHashes');
  for (const h of latest.liveLureHashes) assert.match(h, /^[0-9a-f]{16}$/);
});

// The census's own data, when this machine has it: the author's machine, or the Action once it restored its cache.
const PRIVATE = join(import.meta.dirname, '..', 'data', 'runs-private');
const VIDEO_ID = /(?<![A-Za-z0-9_-])[A-Za-z0-9_-]{11}(?![A-Za-z0-9_-])/g;

/** Every video id the census knows: the run files and the tracker in data/runs-private (none if it is absent). */
function censusIds(): Set<string> {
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

test('no tracker is published: its video ids say where the live lures are, so it stays in data/runs-private', () => {
  assert.ok(!existsSync(join(DIR, 'tracker.json')), 'data/public/tracker.json lists the lures by video id');
});

test('no published file contains the video id of a census video', (t) => {
  const ids = censusIds();
  if (ids.size === 0) t.diagnostic('no data/runs-private on this machine: the id check has nothing to compare against');
  for (const f of files(DIR)) {
    const named = [...new Set(readFileSync(f, 'utf8').match(VIDEO_ID) ?? [])].filter((x) => ids.has(x));
    assert.deepEqual(named, [], `${f} names census videos`);
  }
});

test('no published file has a "videos" map keyed by video ids', () => {
  assert.deepEqual(videoMaps({ updatedAt: 'x', videos: { bltTestLure: { firstSeen: 'x' } } }), ['.videos'], 'the check itself works');
  assert.deepEqual(videoMaps({ videos: [{ id: 'bltTestLure' }], lures: { videos: 3 } }), []);
  for (const f of files(DIR).filter((f) => f.endsWith('.json'))) assert.deepEqual(videoMaps(JSON.parse(readFileSync(f, 'utf8'))), [], f);
});

test('the private tracker, when present, keeps the minimum: no channel or title, a signal set, no stale views', () => {
  const tracker = readTracker(PRIVATE);
  if (!tracker) return;
  const at = Date.parse(tracker.updatedAt ?? '');
  for (const [id, t] of Object.entries<any>(tracker.videos)) {
    assert.ok(!('channelId' in t) && !('title' in t), id);
    assert.equal(typeof t.signalSet, 'string', `${id} has no signal set`);
    if (at - Date.parse(t.lastAlive) > RETENTION_DAYS * DAY) assert.ok(!('views' in t), `${id} keeps views it can no longer refresh`);
  }
});

test('the lure of the week is hard to trace: a category line, a views band and a week or coarser, never the title, the day or views', () => {
  const week = readJson('week.json');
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

test('a download site is named only when it is a generic file host or shortener; any other is "other site"', () => {
  assert.deepEqual(namedHosts('{"host":"cheat-vendor[.]example","note":"see mediafire[.]com"}'), ['cheat-vendor[.]example', 'cheat-vendor[.]example', 'mediafire[.]com']);
  for (const f of files(DIR).filter((f) => f.endsWith('.json'))) {
    for (const h of namedHosts(readFileSync(f, 'utf8'))) assert.ok(h === OTHER_SITE || isGenericHost(h), `${f} names ${h}, which is not a generic host`);
  }
});

test('network.json: ordinal ids, channel nodes with nothing to re-identify, rounded views, template clusters by size only', () => {
  const n = readJson('network.json');
  if (!n) return;
  for (const node of n.nodes) {
    assert.match(node.id, /^[cd]:\d+$/, `${node.id} is not an ordinal id`);
    if (node.kind === 'channel') assert.deepEqual(Object.keys(node).sort(), ['id', 'kind', 'oldQuiet'], `${node.id} carries more than the site draws`);
    if (typeof node.views === 'number') assert.equal(node.views, roundViews(node.views), `${node.id} has exact views`);
  }
  for (const c of [...n.clusters, ...(n.templates?.clusters ?? []), n.largestCluster, n.templates?.largest, n.templates?.mostViewed, n.coordination?.largest].filter(Boolean)) {
    assert.equal(c.views, roundViews(c.views), 'a cluster has exact views');
  }
  for (const t of n.templates?.clusters ?? []) assert.deepEqual(Object.keys(t).sort(), ['channels', 'id', 'videos', 'views']);
  assert.equal(n.rounding?.views, VIEWS_ROUNDING);
});

test('latest.json: shared links with no key, a generic host or "other site", and rounded views', () => {
  const latest = readJson('latest.json');
  if (!latest) return;
  for (const d of latest.sharedDestinations ?? []) {
    assert.deepEqual(Object.keys(d).sort(), ['channels', 'host', 'videos', 'views']);
    assert.equal(d.views, roundViews(d.views));
  }
});

test('every history line says which signal set scored it, and every change of set is listed', () => {
  const history = readJson('history.json');
  if (!history) return;
  const runs = history.runs as { run: string; signalSet: string }[];
  for (const r of runs) assert.equal(typeof r.signalSet, 'string', `${r.run} has no signal set`);
  const changes = runs.slice(1).filter((r, i) => r.signalSet !== runs[i].signalSet).map((r) => r.run);
  assert.deepEqual((history.signalSetChanges ?? []).map((c: { run: string }) => c.run), changes);
});

test('reputation files publish totals only, never a per-video list', () => {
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

test('removals.json (removal as a weak label) publishes counts and shares by group, never a video', () => {
  const r = readJson('removals.json');
  if (!r) return;
  for (const k of PER_VIDEO_KEYS) assert.ok(!allKeys(r).has(k), `removals.json has a "${k}" field`);
  assert.match(r.scope, /weak signal/);
  for (const g of [...r.groups, r.sensitivity.lureWithoutReportedChannels]) {
    for (const k of ['followed', 'removed', 'stillUp']) assert.ok(Number.isInteger(g[k]), `${k} is a count`);
    for (const d of g.byDay.filter(Boolean)) assert.equal(d.removed + d.up + d.unknown, d.of);
  }
  assert.match(r.drawnOn, /^\d{4}-\d{2}-\d{2}$/, 'the draw is cut to the day');
});

test('reports.json (the report experiment) publishes counts per batch, census keys and a commitment, never a video, a link or the seed', () => {
  const r = readJson('reports.json');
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
  const ids = censusIds();
  if (ids.size === 0) return;
  for (const f of text) {
    const linked = [...readFileSync(f, 'utf8').matchAll(/(?:watch\?v=|youtu\.be\/|shorts\/)([A-Za-z0-9_-]{11})/g)].map((m) => m[1]).filter((x) => ids.has(x));
    assert.deepEqual(linked, [], `${f} links to a census video`);
  }
});

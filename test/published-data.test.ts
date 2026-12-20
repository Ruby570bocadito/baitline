// Everything under data/public/ is public. It must never hold a clickable link, a bare domain, a raw description, a
// channel id, or the video id of any census video (lures appear only as hashes). The per-video run files and the
// tracker are not published at all: they live in the git-ignored data/runs-private. See docs/DATA.md.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { RETENTION_DAYS, findBareHosts } from '../census/lib.ts';
import { readRun, readTracker, runNames } from '../census/runs.ts';
import { redactTitle } from '../analysis/week-lib.ts';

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

test('the lure of the week has no exact title, no video id and no link: only a redacted title', () => {
  const week = readJson('week.json');
  if (!week?.lure) return;
  assert.ok(!('title' in week.lure), 'week.json publishes the exact title');
  assert.ok(!('id' in week.lure), 'week.json publishes the video id');
  assert.match(week.lure.idHash, /^[0-9a-f]{16}$/);
  if (week.lure.redactedTitle !== null) assert.equal(redactTitle(week.lure.redactedTitle), week.lure.redactedTitle, 'the title is not redacted');
  for (const h of week.lure.downloadLink?.hosts ?? []) assert.ok(!h.replaceAll('[.]', '').includes('.'), `${h} is not defanged`);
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

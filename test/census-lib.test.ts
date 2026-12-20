// Pure census logic (census/lib.ts), checked on made-up videos and on the pseudonymised run of 20 Dec 2026.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  addLures,
  applyAliveCheck,
  buildRow,
  count,
  defangTitle,
  destination,
  destinationsOf,
  mergeSearch,
  openLureIds,
  rawLine,
  runFile,
  runName,
  sharedDestinations,
  summarize,
  type Tracker,
  type VideoRow,
  type YtVideo,
} from '../census/lib.ts';

const FIXTURE = join(import.meta.dirname, 'fixtures', 'run-2026-12-20T1147.pseudo.json');
const NOW = Date.parse('2026-12-20T12:00:00Z');

const video = (over: Partial<YtVideo['snippet']> & { id?: string; views?: string } = {}): YtVideo => ({
  id: over.id ?? 'fxVideo0001',
  snippet: {
    title: over.title ?? 'Roblox Executor FREE Keyless 2026',
    description:
      over.description ??
      'Download: https://www.mediafire.com/file/fixture000/Executor.zip?dkey=1\nPassword: 1234\nDisable your antivirus first',
    publishedAt: over.publishedAt ?? '2026-12-01T10:00:00Z',
    channelId: over.channelId ?? 'UCfixtureChannel00000001',
  },
  statistics: { viewCount: over.views ?? '1500' },
});

test('a destination is a defanged host plus a hash that ignores query, fragment, trailing slash and case', () => {
  const a = destination('https://www.mediafire.com/folder/Fixture000/Loader?dkey=x#top');
  const b = destination('https://www.mediafire.com/folder/fixture000/loader/');
  assert.deepEqual(a, b);
  assert.equal(a!.host, 'mediafire[.]com');
  assert.match(a!.key, /^[0-9a-f]{16}$/);
  assert.equal(destination('https://discord.gg/fixture'), null, 'social links are not destinations');
  assert.equal(destination('https://www.roblox.com/games/1'), null);
  assert.equal(destination('not a url'), null);
});

test('destinations of a description are distinct and in order of first appearance', () => {
  const d = destinationsOf(
    'A https://cutt.ly/fixture1 B https://mega.nz/folder/fixture2 C https://cutt.ly/fixture1/ D https://youtube.com/@me',
  );
  assert.deepEqual(d.map((x) => x.host), ['cutt[.]ly', 'mega[.]nz']);
});

test('titles are defanged: full links and bare domains', () => {
  assert.equal(defangTitle('Kawaii Executor | https://lua.example.su/'), 'Kawaii Executor | hxxps://lua[.]example[.]su/');
  assert.equal(defangTitle('Get it at KRNL.gg or xeno.lol (works 2026)'), 'Get it at KRNL[.]gg or xeno[.]lol (works 2026)');
  // Ordinary titles are untouched.
  for (const t of ['Fortnite Hack | Fortnite Cheats [Aimbot & Legit]', 'Best Free Fornite Cheat (ft.Broke CHEATS)', 'GTA 5 Mod Menu V2.748.1527']) {
    assert.equal(defangTitle(t), t);
  }
  assert.doesNotMatch(defangTitle('x https://a.b/c y http://d.e'), /https?:\/\//);
});

test('counts from the API: strings become numbers, junk falls back', () => {
  assert.equal(count('1234', 0), 1234);
  assert.equal(count(undefined, 7), 7);
  assert.equal(count('', 7), 7);
  assert.equal(count('n/a', 7), 7);
});

test('search merge: a video found by any census query is census, control-only ones are control', () => {
  const { found, controlOnly } = mergeSearch([
    { query: 'free robux executor', control: false, ids: ['a', 'b'] },
    { query: 'fortnite hack', control: false, ids: ['b'] },
    { query: 'roblox studio tutorial', control: true, ids: ['b', 'c'] },
  ]);
  assert.deepEqual(found.get('b'), ['free robux executor', 'fortnite hack', 'roblox studio tutorial']);
  assert.deepEqual([...controlOnly], ['c']);
});

test('a row has the defanged title, scores and destinations, and never the description', () => {
  const row = buildRow(
    video({ title: 'Roblox Executor FREE | krnl.gg' }),
    { id: 'UCfixtureChannel00000001', snippet: { publishedAt: '2015-01-01T00:00:00Z' }, statistics: { videoCount: '6' } },
    { now: NOW, group: 'census', queries: ['free robux executor'] },
  );
  assert.equal(row.title, 'Roblox Executor FREE | krnl[.]gg');
  assert.equal(row.verdict, 'lure');
  assert.deepEqual(row.signals, ['archive_password', 'disable_antivirus', 'file_host']);
  assert.equal(row.views, 1500);
  assert.equal(row.oldQuietChannel, true);
  assert.equal(row.destinations.length, 1);
  assert.ok(!('description' in row));
  assert.doesNotMatch(JSON.stringify(row), /https?:\/\/|fixture000/);
});

test('a row survives a missing channel and missing statistics', () => {
  const v = video();
  delete v.statistics;
  const row = buildRow(v, undefined, { now: NOW, group: 'census', queries: [] });
  assert.equal(row.views, 0);
  assert.equal(row.channelAgeDays, null);
  assert.equal(row.channelVideos, null);
  assert.equal(row.oldQuietChannel, false);
});

const row = (id: string, over: Partial<VideoRow> = {}): VideoRow => ({
  id,
  title: `title ${id}`,
  group: 'census',
  published: '2026-12-01T00:00:00Z',
  views: 100,
  channelId: `ch-${id}`,
  channelAgeDays: 100,
  channelVideos: 50,
  oldQuietChannel: false,
  signals: ['file_host', 'archive_password'],
  score: 2,
  verdict: 'lure',
  queries: [],
  destinations: [],
  ...over,
});

test('tracker: new census lures join with their first sight; control lures and non-lures do not', () => {
  const before: Tracker = {
    old: { firstSeen: '2026-12-01T00:00:00Z', lastAlive: '2026-12-10T00:00:00Z', removedAt: null, views: 5, channelId: 'c', signals: ['file_host'] },
  };
  const after = addLures(
    before,
    [row('old', { views: 50 }), row('new'), row('ctl', { group: 'control' }), row('sus', { verdict: 'suspicious', score: 1 })],
    '2026-12-20T00:00:00Z',
  );
  assert.deepEqual(Object.keys(after), ['old', 'new']);
  assert.equal(after.old.firstSeen, '2026-12-01T00:00:00Z');
  assert.equal(after.old.views, 50);
  assert.equal(after.old.published, '2026-12-01T00:00:00Z');
  assert.equal(after.new.firstSeen, '2026-12-20T00:00:00Z');
  assert.equal(before.old.views, 5, 'the input tracker is not modified');
});

test('alive check: public lures stay, missing or unlisted ones are marked removed, removed ones are not asked again', () => {
  const t0: Tracker = {
    up: { firstSeen: 'a', lastAlive: 'a', removedAt: null, views: 1, channelId: 'c', signals: [] },
    gone: { firstSeen: 'a', lastAlive: 'a', removedAt: null, views: 1, channelId: 'c', signals: [] },
    hidden: { firstSeen: 'a', lastAlive: 'a', removedAt: null, views: 1, channelId: 'c', signals: [] },
    before: { firstSeen: 'a', lastAlive: 'a', removedAt: 'b', views: 1, channelId: 'c', signals: [] },
  };
  const open = openLureIds(t0);
  assert.deepEqual(open, ['up', 'gone', 'hidden']);
  const t1 = applyAliveCheck(
    t0,
    open,
    [
      { id: 'up', status: { privacyStatus: 'public' }, statistics: { viewCount: '42' } },
      { id: 'hidden', status: { privacyStatus: 'unlisted' }, statistics: { viewCount: '9' } },
    ],
    'now',
  );
  assert.equal(t1.up.lastAlive, 'now');
  assert.equal(t1.up.views, 42);
  assert.equal(t1.up.removedAt, null);
  assert.equal(t1.gone.removedAt, 'now');
  assert.equal(t1.hidden.removedAt, 'now');
  assert.equal(t1.before.removedAt, 'b');
});

test('shared destinations: two channels on one link count, one channel on its own link does not', () => {
  const d = (key: string) => ({ host: 'mediafire[.]com', key });
  const rows = [
    row('v1', { channelId: 'A', destinations: [d('k1')], views: 10 }),
    row('v2', { channelId: 'B', destinations: [d('k1')], views: 20 }),
    row('v3', { channelId: 'B', destinations: [d('k2')] }),
    row('v4', { channelId: 'C', destinations: [d('k2')], verdict: 'suspicious', score: 1 }),
    row('v5', { channelId: 'C', destinations: [d('k2')], group: 'control' }),
  ];
  assert.deepEqual(sharedDestinations(rows), [{ key: 'k1', host: 'mediafire[.]com', channels: 2, videos: 2, views: 30 }]);
});

test('run names and run files', () => {
  assert.equal(runName('2026-12-20T15:30:12.345Z'), '2026-12-20T1530');
  const f = runFile({ stamp: 's', queries: ['q'], controlQueries: ['c'], rows: [row('v1')] });
  assert.deepEqual(Object.keys(f), ['generatedAt', 'queries', 'controlQueries', 'windowDays', 'signalSet', 'videos']);
  assert.ok(f.signalSet.includes('archive_password'));
});

test('the raw export line is defanged and keeps only non-social links (it stays in git-ignored data/raw)', () => {
  const line = JSON.parse(rawLine(video({ description: 'https://discord.gg/x and https://cutt.ly/fixture9' }), 'census'));
  assert.equal(line.description, 'hxxps://discord[.]gg/x and hxxps://cutt[.]ly/fixture9');
  assert.deepEqual(line.links, ['https://cutt.ly/fixture9']);
});

// The published summary of 20 Dec 2026 (latest.json, run 2026-12-20T1147), reproduced from the run's rows.
test('the summary of the 20 Dec 2026 run is reproduced from its rows', () => {
  const run = JSON.parse(readFileSync(FIXTURE, 'utf8'));
  const s = summarize({ rows: run.videos, tracker: {}, stamp: run.generatedAt, run: '2026-12-20T1147', queries: run.queries.length });
  assert.equal(s.videosSeen, 651);
  assert.equal(s.lures, 139);
  assert.equal(s.suspicious, 174);
  assert.equal(s.lureChannels, 82);
  assert.equal(s.lureChannelsOldQuiet, 8);
  assert.deepEqual(s.control, { videos: 247, flaggedAsLure: 2 });
  assert.equal(s.viewsOnLures, 1104419);
  assert.deepEqual(s.sharedDestinations, [
    { key: '6c38c8838c3f7f51', host: 'mediafire[.]com', channels: 8, videos: 8, views: 1417 },
    { key: '137b8f36902dee7e', host: 'divinex[.]to', channels: 6, videos: 13, views: 12203 },
    { key: '1afea6cd7748ca02', host: 'mediafire[.]com', channels: 4, videos: 4, views: 7560 },
    { key: '37d17ec3df933957', host: 'mediafire[.]com', channels: 3, videos: 3, views: 7177 },
    { key: 'f75e4678a3a934c0', host: 'spaceware[.]to', channels: 2, videos: 3, views: 8612 },
    { key: '5a04b477d196d8d5', host: 'blood-soft[.]com', channels: 2, videos: 2, views: 2839 },
  ]);
});

test('latest.json keeps every field the web page and the extension read', () => {
  const s = summarize({ rows: [row('v1')], tracker: {}, stamp: 's', run: 'r', queries: 1 });
  // Fields of latest.json on 20 Dec 2026, read by web/sync-data.mjs and extension/build.mjs.
  for (const k of ['generatedAt', 'windowDays', 'queries', 'videosSeen', 'lures', 'suspicious', 'lureChannelsOldQuiet', 'lureChannels',
    'control', 'viewsOnLures', 'tracked', 'trackedRemoved', 'liveLureIds', 'sharedDestinations']) {
    assert.ok(k in s, `latest.json lost ${k}`);
  }
});

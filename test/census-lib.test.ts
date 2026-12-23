// Pure census logic (census/lib.ts), checked on made-up videos and on the pseudonymised run of 20 Dec 2026.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  SIGNAL_IDS,
  SIGNAL_SET,
  addLures,
  applyRefresh,
  buildNetwork,
  buildRow,
  channelKeyer,
  compactTracker,
  count,
  defangTitle,
  destination,
  destinationsOf,
  OTHER_SITE,
  findBareHosts,
  isGenericHost,
  lureHash,
  mergeSearch,
  normalizeTracker,
  openLureIds,
  publicHost,
  rawLine,
  refreshPlan,
  roundViews,
  runFile,
  runName,
  sharedDestinations,
  summarize,
  upgradeLatest,
  type RefreshChunk,
  type Tracked,
  type Tracker,
  type VideoRow,
  type YtVideo,
} from '../census/lib.ts';
import { QUERY_SET } from '../census/query-set.ts';
import { templateFingerprint } from '../census/templates.ts';

const FIXTURE = join(import.meta.dirname, 'fixtures', 'run-2026-12-20T1147.pseudo.json');
const QUERIES: string[] = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'census', 'queries.json'), 'utf8'));
const CONTROL_QUERIES: string[] = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'census', 'control-queries.json'), 'utf8'));
const NOW = Date.parse('2026-12-20T12:00:00Z');
const DAY = 864e5;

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

// --- destinations ---------------------------------------------------------------------------------------------------

test('a destination is a defanged host plus a hash that ignores scheme, www, noise parameters, fragment, trailing slash and case', () => {
  const a = destination('https://www.mediafire.com/folder/Fixture000/Loader?dkey=x&utm_source=yt#top');
  const b = destination('http://mediafire.com/folder/fixture000/loader/');
  assert.deepEqual(a, b);
  assert.equal(a!.host, 'mediafire[.]com');
  assert.match(a!.key, /^[0-9a-f]{16}$/);
  assert.equal(destination('https://discord.gg/fixture'), null, 'social links are not destinations');
  assert.equal(destination('https://www.roblox.com/games/1'), null);
  assert.equal(destination('not a url'), null);
});

test('a destination keeps the query parameters and fragments that name the file, so two files never share a key', () => {
  const key = (u: string) => destination(u)!.key;
  // Google Drive: the file id is a parameter.
  assert.notEqual(key('https://drive.google.com/uc?id=FixtureA&export=download'), key('https://drive.google.com/uc?id=FixtureB&export=download'));
  assert.equal(key('https://drive.google.com/uc?export=download&id=FixtureA'), key('https://drive.google.com/uc?id=FixtureA&usp=sharing'));
  assert.notEqual(key('https://drive.google.com/open?id=FixtureA'), key('https://drive.google.com/open?id=FixtureB'));
  // OneDrive, Dropbox and redirectors.
  assert.notEqual(key('https://onedrive.live.com/?cid=1&resid=1!2&authkey=a'), key('https://onedrive.live.com/?cid=1&resid=1!3&authkey=a'));
  assert.notEqual(key('https://www.dropbox.com/scl/fi/x/f.zip?rlkey=a&dl=0'), key('https://www.dropbox.com/scl/fi/x/f.zip?rlkey=b&dl=0'));
  assert.notEqual(key('https://example.test/go?url=https%3A%2F%2Fa.test'), key('https://example.test/go?url=https%3A%2F%2Fb.test'));
  // A bare query is the id itself (old MediaFire links, key-system shorteners).
  assert.notEqual(key('https://www.mediafire.com/?fixture1'), key('https://www.mediafire.com/?fixture2'));
  assert.notEqual(key('https://loot-link.com/s?Fixture1'), key('https://loot-link.com/s?Fixture2'));
  // Old MEGA links carry the file in the fragment; a normal fragment is dropped.
  assert.notEqual(key('https://mega.nz/#!fixtureA!k'), key('https://mega.nz/#!fixtureB!k'));
  assert.notEqual(key('https://mega.nz/#F!fixtureA!k'), key('https://mega.nz/#F!fixtureB!k'));
  assert.equal(key('https://mega.nz/file/fixtureA#key1'), key('https://mega.nz/file/fixtureA#key2'));
});

test('destinations of a description are distinct and in order of first appearance', () => {
  const d = destinationsOf(
    'A https://cutt.ly/fixture1 B https://mega.nz/folder/fixture2 C https://cutt.ly/fixture1/ D https://youtube.com/@me',
  );
  assert.deepEqual(d.map((x) => x.host), ['cutt[.]ly', 'mega[.]nz']);
});

// --- titles ---------------------------------------------------------------------------------------------------------

test('titles are defanged: full links and every bare host-like token, whatever its ending', () => {
  assert.equal(defangTitle('Kawaii Executor | https://lua.example.su/'), 'Kawaii Executor | hxxps://lua[.]example[.]su/');
  assert.equal(defangTitle('Get it at KRNL.gg or xeno.lol (works 2026)'), 'Get it at KRNL[.]gg or xeno[.]lol (works 2026)');
  // Endings no fixed list knew.
  for (const tld of ['click', 'lat', 'cfd', 'sbs', 'icu', 'today', 'one', 'zip', 'mov', 'download']) {
    assert.equal(defangTitle(`FREE exec at bait-site.${tld}/get`), `FREE exec at bait-site[.]${tld}/get`, tld);
  }
  assert.equal(defangTitle('sub.domain.example.co.uk'), 'sub[.]domain[.]example[.]co[.]uk');
  assert.equal(defangTitle('punycode xn--80ak6aa92e.xn--p1ai'), 'punycode xn--80ak6aa92e[.]xn--p1ai');
  assert.equal(defangTitle('unicode пример.рф'), 'unicode пример[.]рф');
  // Look-alike dots that browsers accept in host names, and a bare IP address.
  assert.equal(defangTitle('evil。com and evil．net'), 'evil[.]com and evil[.]net');
  assert.equal(defangTitle('panel at 45.12.3.4/x'), 'panel at 45[.]12[.]3[.]4/x');
  // Ordinary titles are untouched: versions, abbreviations, single-letter endings.
  for (const t of ['Fortnite Hack | Fortnite Cheats [Aimbot & Legit]', 'GTA 5 Mod Menu V2.748.1527', 'e.g. U.S.A. No.1 v1.2.3', 'Top 10 aimbots 2.0']) {
    assert.equal(defangTitle(t), t);
  }
  // "ft.Broke" looks like a host, so it is defanged too: harmless.
  assert.equal(defangTitle('Best Free Fornite Cheat (ft.Broke CHEATS)'), 'Best Free Fornite Cheat (ft[.]Broke CHEATS)');
  assert.doesNotMatch(defangTitle('x https://a.b/c y http://d.e'), /https?:\/\//);
});

test('a defanged title has no bare host left, and defanging it again changes nothing', () => {
  for (const t of ['krnl.gg', 'a.b.c.click/x', 'evil。com', '1.2.3.4', 'mix https://x.y.zip/a.b and z.lat']) {
    const once = defangTitle(t);
    assert.deepEqual(findBareHosts(once), [], once);
    assert.ok(findBareHosts(t).length > 0, `${t} has a bare host before defanging`);
    assert.equal(defangTitle(once), once);
  }
});

// --- rows -----------------------------------------------------------------------------------------------------------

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

test('channel keys: the same channel gets the same key within a run, another key in another run, and never its id', () => {
  const run1 = channelKeyer(new Uint8Array(32).fill(1));
  const run2 = channelKeyer(new Uint8Array(32).fill(2));
  const ch = 'UCfixtureChannel00000001';
  assert.equal(run1(ch), run1(ch));
  assert.notEqual(run1(ch), run1('UCfixtureChannel00000002'));
  assert.notEqual(run1(ch), run2(ch), 'keys of two runs cannot be matched');
  assert.match(run1(ch), /^[0-9a-f]{16}$/);
  assert.notEqual(run1(ch), createHash('sha256').update(ch).digest('hex').slice(0, 16), 'not a plain hash anyone can recompute');
});

test('a row has the defanged title, scores, destinations and a channel key, and never the description or the channel id', () => {
  const row = buildRow(
    video({ title: 'Roblox Executor FREE | krnl.gg' }),
    { id: 'UCfixtureChannel00000001', snippet: { publishedAt: '2015-01-01T00:00:00Z' }, statistics: { videoCount: '6' } },
    { now: NOW, group: 'census', queries: ['free robux executor'], channelKey: 'k1' },
  );
  assert.equal(row.title, 'Roblox Executor FREE | krnl[.]gg');
  assert.equal(row.verdict, 'lure');
  assert.deepEqual(row.signals, ['archive_password', 'disable_antivirus', 'file_host', 'bait_title']);
  assert.equal(row.views, 1500);
  assert.equal(row.channelKey, 'k1');
  assert.equal(row.oldQuietChannel, true);
  assert.equal(row.destinations.length, 1);
  assert.ok(!('description' in row));
  assert.ok(!('channelId' in row));
  assert.doesNotMatch(JSON.stringify(row), /https?:\/\/|fixture000|UCfixture/);
});

test('a row survives a missing channel and missing statistics', () => {
  const v = video();
  delete v.statistics;
  const row = buildRow(v, undefined, { now: NOW, group: 'census', queries: [], channelKey: 'k' });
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
  channelKey: `ch-${id}`,
  channelAgeDays: 100,
  channelVideos: 50,
  oldQuietChannel: false,
  signals: ['file_host', 'archive_password'],
  score: 2,
  verdict: 'lure',
  queries: [],
  destinations: [],
  template: null,
  ...over,
});

// --- tracker --------------------------------------------------------------------------------------------------------

const entry = (over: Partial<Tracked> = {}): Tracked => ({
  firstSeen: '2026-12-01T00:00:00Z',
  lastAlive: '2026-12-10T00:00:00Z',
  removedAt: null,
  views: 5,
  signals: ['file_host', 'archive_password'],
  signalSet: 'v1',
  family: 'cheats',
  ...over,
});

test('tracker: new census lures join with their first sight and the signal set; control lures and non-lures do not', () => {
  const before: Tracker = { old: entry() };
  const after = addLures(
    before,
    [row('old', { views: 50 }), row('new'), row('ctl', { group: 'control' }), row('sus', { verdict: 'suspicious', score: 1 })],
    '2026-12-20T00:00:00Z',
    'cheats',
  );
  assert.deepEqual(Object.keys(after), ['old', 'new']);
  assert.equal(after.old.firstSeen, '2026-12-01T00:00:00Z');
  assert.equal(after.old.views, 50);
  assert.equal(after.old.lastAlive, '2026-12-20T00:00:00Z');
  assert.equal(after.old.published, '2026-12-01T00:00:00Z');
  assert.equal(after.old.signalSet, 'v1', 'the set that flagged it first is kept');
  assert.equal(after.new.firstSeen, '2026-12-20T00:00:00Z');
  assert.equal(after.new.signalSet, SIGNAL_SET);
  assert.equal(before.old.views, 5, 'the input tracker is not modified');
});

test('tracker: a removed lure that the search finds again is re-opened; one that is no longer a lure is closed as cleaned', () => {
  const before: Tracker = {
    back: entry({ removedAt: '2026-12-15T00:00:00Z' }),
    clean: entry(),
    relure: entry({ cleanedAt: '2026-12-12T00:00:00Z', cleanedSet: SIGNAL_SET }),
  };
  const t = addLures(before, [row('back'), row('clean', { verdict: 'suspicious', score: 1 }), row('relure')], 'now', 'cheats');
  assert.equal(t.back.removedAt, null);
  assert.equal(t.back.reopenedAt, 'now');
  assert.equal(t.clean.cleanedAt, 'now');
  assert.equal(t.clean.cleanedSet, SIGNAL_SET);
  assert.equal(t.clean.lastAlive, 'now');
  assert.equal(t.relure.cleanedAt, undefined);
  assert.equal(t.relure.reopenedAt, 'now');
  assert.deepEqual(openLureIds(t).sort(), ['back', 'relure']);
});

test('older tracker entries lose their channel id and are marked as flagged by set v1', () => {
  const t = normalizeTracker({ a: { firstSeen: 'x', lastAlive: 'y', removedAt: null, views: 3, channelId: 'UCfixtureChannel00000001', signals: ['file_host'], published: 'p' } });
  assert.deepEqual(t.a, { firstSeen: 'x', lastAlive: 'y', removedAt: null, published: 'p', views: 3, signals: ['file_host'], signalSet: 'v1', family: 'cheats' }, 'and as lures of the free-cheat searches');
});

test('refresh plan: open lures the search missed, and lures removed in the last 30 days; never cleaned ones', () => {
  const tracker: Tracker = {
    seen: entry(),
    open: entry(),
    recent: entry({ removedAt: new Date(NOW - 10 * DAY).toISOString() }),
    old: entry({ removedAt: new Date(NOW - 40 * DAY).toISOString() }),
    clean: entry({ cleanedAt: 'x', cleanedSet: 'v2.1' }),
  };
  assert.deepEqual(refreshPlan(tracker, new Set(['seen']), NOW), { open: ['open'], removed: ['recent'] });
});

const item = (id: string, privacy = 'public', title = 'Roblox Executor FREE', description = 'Password: 1 https://www.mediafire.com/file/fx') => ({
  id,
  snippet: { title, description, publishedAt: '2026-11-30T00:00:00Z' },
  status: { privacyStatus: privacy },
  statistics: { viewCount: '42' },
});

test('refresh: public lures stay (views refreshed, publication date filled), gone or unlisted ones are marked removed', () => {
  const t0: Tracker = { up: entry(), gone: entry(), hidden: entry(), before: entry({ removedAt: 'b' }) };
  const answers: RefreshChunk[] = [{ ids: ['up', 'gone', 'hidden'], recheck: false, items: [item('up'), item('hidden', 'unlisted')] }];
  const { tracker: t1, stats } = applyRefresh(t0, answers, { stamp: 'now', protect: new Set() });
  assert.equal(t1.up.lastAlive, 'now');
  assert.equal(t1.up.views, 42);
  assert.equal(t1.up.published, '2026-11-30T00:00:00Z');
  assert.equal(t1.up.removedAt, null);
  assert.equal(t1.gone.removedAt, 'now');
  assert.equal(t1.hidden.removedAt, 'now');
  assert.equal(t1.before.removedAt, 'b');
  assert.deepEqual(stats, { asked: 3, alive: 1, removed: 2, cleaned: 0, reopened: 0, unchecked: 0, rechecked: 0 });
});

test('refresh: a lure whose description was cleaned is re-scored with the current signals and closed as cleaned', () => {
  const { tracker, stats } = applyRefresh(
    { a: entry() },
    [{ ids: ['a'], recheck: false, items: [item('a', 'public', 'Roblox Executor FREE', 'Thanks for watching, see my channel')] }],
    { stamp: 'now', protect: new Set() },
  );
  assert.equal(tracker.a.cleanedAt, 'now');
  assert.equal(tracker.a.cleanedSet, SIGNAL_SET);
  assert.equal(tracker.a.removedAt, null);
  assert.equal(stats.cleaned, 1);
  assert.deepEqual(openLureIds(tracker), []);
});

test('refresh: a broken chunk marks nothing removed, and neither does a missing answer for a video this run found', () => {
  const ids = Array.from({ length: 12 }, (_, i) => `v${i}`);
  const t0: Tracker = Object.fromEntries([...ids, 'small', 'found', 'nostatus'].map((id) => [id, entry()]));
  const answers: RefreshChunk[] = [
    { ids, recheck: false, items: [] }, // 12 asked, none back: a glitch, not 12 removals
    { ids: ['small'], recheck: false, items: null }, // not a list at all
    { ids: ['found', 'nostatus'], recheck: false, items: [{ id: 'nostatus', snippet: { title: 'x' } }] },
  ];
  const { tracker, stats, untrustedChunks } = applyRefresh(t0, answers, { stamp: 'now', protect: new Set(['found']) });
  assert.equal(untrustedChunks, 2);
  for (const id of [...ids, 'small', 'found', 'nostatus']) assert.equal(tracker[id].removedAt, null, id);
  assert.equal(stats.unchecked, 15);
  assert.equal(stats.removed, 0);
  // A small chunk with a well-formed empty answer is believed: those lures are gone.
  const small = applyRefresh({ a: entry(), b: entry() }, [{ ids: ['a', 'b'], recheck: false, items: [] }], { stamp: 'now', protect: new Set() });
  assert.equal(small.tracker.a.removedAt, 'now');
  assert.equal(small.untrustedChunks, 0);
});

test('refresh: a removed lure asked again is re-opened when it is public and still a lure, and left alone when still gone', () => {
  const t0: Tracker = { back: entry({ removedAt: 'r' }), still: entry({ removedAt: 'r' }) };
  const { tracker, stats } = applyRefresh(t0, [{ ids: ['back', 'still'], recheck: true, items: [item('back')] }], { stamp: 'now', protect: new Set() });
  assert.equal(tracker.back.removedAt, null);
  assert.equal(tracker.back.reopenedAt, 'now');
  assert.equal(tracker.still.removedAt, 'r');
  assert.deepEqual(stats, { asked: 0, alive: 0, removed: 0, cleaned: 0, reopened: 1, unchecked: 0, rechecked: 2 });
});

test('tracker retention: views go once a lure has not been seen public for 30 days; id, dates and signals stay', () => {
  const tracker: Tracker = {
    gone: entry({ lastAlive: new Date(NOW - 31 * DAY).toISOString(), removedAt: new Date(NOW - 30.5 * DAY).toISOString(), published: 'p' }),
    up: entry({ lastAlive: new Date(NOW - DAY).toISOString() }),
  };
  const { tracker: t, dropped } = compactTracker(tracker, NOW);
  assert.equal(dropped, 1);
  assert.ok(!('views' in t.gone));
  assert.equal(t.gone.published, 'p');
  assert.deepEqual(t.gone.signals, ['file_host', 'archive_password']);
  assert.equal(t.up.views, 5);
});

// --- summaries ------------------------------------------------------------------------------------------------------

test('shared destinations: two channels on one link count, one channel on its own link does not', () => {
  const d = (key: string) => ({ host: 'mediafire[.]com', key });
  const rows = [
    row('v1', { channelKey: 'A', destinations: [d('k1')], views: 10 }),
    row('v2', { channelKey: 'B', destinations: [d('k1')], views: 20 }),
    row('v3', { channelKey: 'B', destinations: [d('k2')] }),
    row('v4', { channelKey: 'C', destinations: [d('k2')], verdict: 'suspicious', score: 1 }),
    row('v5', { channelKey: 'C', destinations: [d('k2')], group: 'control' }),
  ];
  assert.deepEqual(sharedDestinations(rows), [{ host: 'mediafire[.]com', channels: 2, videos: 2, views: 30 }]);
});

test('run names and run files carry the signal set and the query set', () => {
  assert.equal(runName('2026-12-20T15:30:12.345Z'), '2026-12-20T1530');
  const f = runFile({ stamp: 's', queries: ['q'], controlQueries: ['c'], rows: [row('v1')] });
  assert.deepEqual(Object.keys(f), ['generatedAt', 'family', 'queries', 'controlQueries', 'querySet', 'windowDays', 'region', 'signalSet', 'signalIds', 'videos']);
  assert.equal(f.family, 'cheats');
  assert.equal(f.signalSet, SIGNAL_SET);
  assert.equal(f.signalSet, SIGNAL_SET);
  assert.ok(f.signalIds.includes('archive_password'));
  assert.deepEqual(f.signalIds, SIGNAL_IDS);
  // Lists that no query set names are recorded by their fingerprint, never under a name they do not have.
  assert.match(f.querySet, /^x-[0-9a-f]{8}$/);
  const real = runFile({ stamp: 's', queries: QUERIES, controlQueries: CONTROL_QUERIES, rows: [] });
  assert.equal(real.querySet, QUERY_SET);
  const s = summarize({ rows: [], tracker: {}, stamp: 's', run: 'r', queries: QUERIES.length, querySet: real.querySet });
  assert.equal(s.querySet, QUERY_SET);
  assert.equal(summarize({ rows: [], tracker: {}, stamp: 's', run: 'r', queries: 0 }).querySet, null);
});

test('the raw export line is defanged and keeps only non-social links (it stays in git-ignored data/raw)', () => {
  const line = JSON.parse(rawLine(video({ description: 'https://discord.gg/x and https://cutt.ly/fixture9' }), 'census'));
  assert.equal(line.description, 'hxxps://discord[.]gg/x and hxxps://cutt[.]ly/fixture9');
  assert.deepEqual(line.links, ['https://cutt.ly/fixture9']);
});

// The published summary of 20 Dec 2026 (latest.json, run 2026-12-20T1147), reproduced from the run's rows (whose
// pseudonymised channelId stands for the channel key of runs written since).
test('the summary of the 20 Dec 2026 run is reproduced from its rows', () => {
  const run = JSON.parse(readFileSync(FIXTURE, 'utf8'));
  const s = summarize({ rows: run.videos, tracker: {}, stamp: run.generatedAt, run: '2026-12-20T1147', queries: run.queries.length });
  assert.equal(s.videosSeen, 651);
  assert.equal(s.lures, 139);
  assert.equal(s.suspicious, 174);
  assert.equal(s.lureChannels, 82);
  assert.equal(s.lureChannelsOldQuiet, 8);
  assert.deepEqual(s.control, { videos: 247, flaggedAsLure: 2 });
  // The fixture's views are rounded per video (two significant figures); its documented exact total is the published one.
  assert.equal(run.viewsOnLures, 1104419);
  assert.ok(Math.abs(s.viewsOnLures - run.viewsOnLures) / run.viewsOnLures < 0.005, `${s.viewsOnLures}`);
  // Who shares a link is exact; hosts are generic or "other site", views rounded; no link key is published.
  assert.deepEqual(s.sharedDestinations, [
    { host: 'mediafire[.]com', channels: 8, videos: 8, views: 1400 },
    { host: OTHER_SITE, channels: 6, videos: 13, views: 12000 },
    { host: 'mediafire[.]com', channels: 4, videos: 4, views: 7700 },
    { host: 'mediafire[.]com', channels: 3, videos: 3, views: 7200 },
    { host: OTHER_SITE, channels: 2, videos: 3, views: 8600 },
    { host: OTHER_SITE, channels: 2, videos: 2, views: 2900 },
  ]);
});

test('public hosts: generic file hosts and shorteners by name, any other site as "other site"; views to two figures', () => {
  for (const h of ['mediafire[.]com', 'www.mediafire.com', 'mega[.]nz', 'cutt[.]ly', 'linkvertise.com', 'loot-link[.]com', 'drive.google.com']) {
    assert.ok(isGenericHost(h), h);
  }
  assert.equal(publicHost('mediafire.com'), 'mediafire[.]com');
  assert.equal(publicHost('cutt[.]ly'), 'cutt[.]ly');
  // A subdomain of a generic host is published as that host; chat invites count as generic too.
  assert.equal(publicHost('download9999.mediafire.com'), 'mediafire[.]com');
  assert.equal(publicHost('discordapp[.]com'), 'discordapp[.]com');
  for (const h of ['cheat-vendor[.]example', 'scripts.example.xyz', 'sites.google.com', 'github.com']) assert.equal(publicHost(h), OTHER_SITE, h);
  assert.deepEqual([16008, 1417, 13897, 1104419, 999, 95, 7, 0].map(roundViews), [16000, 1400, 14000, 1100000, 1000, 95, 7, 0]);
});

test('every row carries its template fingerprint, never its words', () => {
  const r = buildRow(video({ description: 'Get Real Executor: link in the pinned comment. Features: keyless, undetected, auto farm, fly, speed, infinite jump, updated daily.' }), undefined, {
    now: NOW,
    group: 'census',
    queries: [],
    channelKey: 'k',
  });
  assert.equal(typeof r.template, 'string');
  assert.equal(buildRow(video({ description: 'short' }), undefined, { now: NOW, group: 'census', queries: [], channelKey: 'k' }).template, null);
  assert.doesNotMatch(JSON.stringify(r), /Real Executor|pinned comment|keyless/);
});

test('latest.json lists the live lures as hashes of their ids, never the ids, and keeps the fields the web page reads', () => {
  const tracker: Tracker = { up1: entry(), up2: entry(), gone: entry({ removedAt: 'r' }), clean: entry({ cleanedAt: 'c', cleanedSet: 'v2.1' }) };
  const s = summarize({ rows: [row('v1')], tracker, stamp: 's', run: 'r', queries: 1 });
  for (const k of ['generatedAt', 'signalSet', 'querySet', 'windowDays', 'region', 'queries', 'videosSeen', 'lures', 'suspicious', 'lureChannelsOldQuiet', 'lureChannels',
    'control', 'viewsOnLures', 'trackingSince', 'tracked', 'trackedRemoved', 'trackedCleaned', 'trackedReopened', 'liveLureHashes', 'sharedDestinations']) {
    assert.ok(k in s, `latest.json lost ${k}`);
  }
  assert.ok(!('liveLureIds' in s));
  assert.deepEqual(s.liveLureHashes, [lureHash('up1'), lureHash('up2')].sort());
  // The extension computes the same key: SHA-256 of the id in UTF-8, first 16 hex characters.
  assert.equal(lureHash('bltTestLure'), createHash('sha256').update('bltTestLure', 'utf8').digest('hex').slice(0, 16));
  assert.equal(s.trackedRemoved, 1);
  assert.equal(s.trackedCleaned, 1);
});

test('an older latest.json with plain live lure ids is upgraded to hashes', () => {
  const latest: Record<string, any> = { generatedAt: 'g', liveLureIds: ['b', 'a', 'a'] };
  assert.equal(upgradeLatest(latest), true);
  assert.deepEqual(latest, { generatedAt: 'g', liveLureHashes: [lureHash('a'), lureHash('b')].sort(), signalSet: 'v1', region: null });
  assert.equal(upgradeLatest(latest), false);
  // A run that named its country keeps it.
  assert.equal(upgradeLatest({ generatedAt: 'g', signalSet: 'v3.0', region: 'US' }), false);
});

// --- network --------------------------------------------------------------------------------------------------------

test('the network of one run links channels by shared links, with ordinal ids, generic hosts and rounded views', () => {
  const d = (key: string, host = 'mediafire[.]com') => ({ host, key });
  const rows = [
    row('v1', { channelKey: 'kA', destinations: [d('k1')], views: 12_345 }),
    row('v2', { channelKey: 'kB', destinations: [d('k1'), d('k2', 'cheat-vendor[.]example')] }),
    row('v3', { channelKey: 'kC', destinations: [d('k2', 'cheat-vendor[.]example')] }),
    row('v4', { channelKey: 'kD', destinations: [d('k9')] }),
    row('v5', { channelKey: 'kE', destinations: [d('k9')], group: 'control' }),
  ];
  const n = buildNetwork(rows, { run: 'r', generatedAt: 'g', legacySalt: new Uint8Array(32) });
  assert.equal(n.lureChannels, 4);
  assert.equal(n.channelsInSharedClusters, 3);
  assert.equal(n.sharedDestinations, 2);
  assert.deepEqual(n.largestCluster, { channels: 3, destinations: 2, views: 13_000 });
  assert.deepEqual(
    n.nodes.filter((x) => x.kind === 'destination'),
    [
      { id: 'd:1', kind: 'destination', host: 'mediafire[.]com', channels: 2, videos: 2, views: 12_000 },
      { id: 'd:2', kind: 'destination', host: OTHER_SITE, channels: 2, videos: 2, views: 200 },
    ],
  );
  assert.deepEqual(n.nodes.filter((x) => x.kind === 'channel'), [
    { id: 'c:1', kind: 'channel', oldQuiet: false },
    { id: 'c:2', kind: 'channel', oldQuiet: false },
    { id: 'c:3', kind: 'channel', oldQuiet: false },
  ]);
  assert.deepEqual(n.links, [
    { source: 'c:1', target: 'd:1' },
    { source: 'c:2', target: 'd:1' },
    { source: 'c:2', target: 'd:2' },
    { source: 'c:3', target: 'd:2' },
  ]);
  assert.equal(n.rounding.views, 'two significant figures');
  assert.doesNotMatch(JSON.stringify(n), /kA|kB|k1|k2|cheat-vendor/);

  // Rows from before 20 Dec 2026 carry a channelId: it is keyed under a random salt only to group, and the published
  // network does not depend on that salt at all.
  const legacy = rows.map(({ channelKey, ...r }) => ({ ...r, channelId: `UCfixture${channelKey}000000000000000` }));
  const one = buildNetwork(legacy, { run: 'r', generatedAt: 'g', legacySalt: new Uint8Array(32).fill(7) });
  const two = buildNetwork(legacy, { run: 'r', generatedAt: 'g', legacySalt: new Uint8Array(32).fill(8) });
  assert.doesNotMatch(JSON.stringify(one), /UCfixture/);
  assert.deepEqual(one, two);
  assert.deepEqual(one.clusters, n.clusters);
});

// A made-up lure template: what differs from copy to copy is the link and the password.
const templated = (link: string, password: string) =>
  `Get Real Executor: Link in The Pinned Comment ${link}\nPassword: ${password}\nFeatures: works on every game, keyless and undetected, ` +
  'auto farm, fly, speed and infinite jump, updated daily for the newest version, no virus and the files are clean';

test('template clusters see channels that share a description and no link; coordination joins both pictures', () => {
  const t = (link: string, password: string) => templateFingerprint(templated(link, password));
  const rows = [
    // Three channels, one template, three different links (or none): no link cluster can see them.
    row('t1', { channelKey: 'kA', views: 50_000, template: t('https://cutt.ly/a', 'p1'), destinations: [] }),
    row('t2', { channelKey: 'kB', views: 40_000, template: t('https://mega.nz/file/b', 'p2'), destinations: [{ host: 'mega[.]nz', key: 'kb' }] }),
    row('t3', { channelKey: 'kC', views: 30_000, template: t('', 'p3'), destinations: [{ host: 'mediafire[.]com', key: 'shared' }] }),
    // One more channel shares a link with kC (a link cluster), and an unrelated template.
    row('u1', { channelKey: 'kD', views: 10, template: templateFingerprint('Minecraft Fabric tutorial: we add the loader, copy the mod into the folder, pick the version and launch the game to test.'), destinations: [{ host: 'mediafire[.]com', key: 'shared' }] }),
    // A template used by one channel only (twice) is not coordination.
    row('s1', { channelKey: 'kE', views: 7, template: templateFingerprint(`${other} 1`), destinations: [] }),
    row('s2', { channelKey: 'kE', views: 8, template: templateFingerprint(`${other} 2`), destinations: [] }),
    // Control videos are never in the network.
    row('c1', { channelKey: 'kF', group: 'control', template: t('https://cutt.ly/f', 'y') }),
  ];
  const n = buildNetwork(rows, { run: 'r', generatedAt: 'g', legacySalt: new Uint8Array(32) });
  assert.equal(n.templates.luresWithTemplate, 6);
  assert.deepEqual(n.templates.clusters, [{ id: 't1', channels: 3, videos: 3, views: 120_000 }]);
  assert.equal(n.templates.sharedTemplates, 1);
  assert.equal(n.templates.channelsInSharedTemplates, 3);
  assert.deepEqual(n.templates.largest, n.templates.clusters[0]);
  assert.equal(n.templates.threshold, 0.5);
  assert.deepEqual(n.templates.mostViewed, n.templates.clusters[0]);
  // The link cluster alone has 2 channels; joined by template and by link, 4 channels coordinate.
  assert.equal(n.largestCluster!.channels, 2);
  assert.deepEqual(n.coordination.largest, { channels: 4, videos: 4, views: 120_000 });
  assert.equal(n.coordination.channels, 4);
  assert.doesNotMatch(JSON.stringify(n), /Executor|Pinned|aimbot|kA|kB/);
});

const other =
  'Fortnite aimbot and wallhack menu, download from my discord server, undetected for the new season, read the rules ' +
  'before you ask for help in the chat';

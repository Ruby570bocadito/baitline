// The two families of searches (census/families.ts): which one each run does, what each run writes, one tracker that
// follows the lures of both and checks them at every census, the counts by topic, and what the analysis makes of it
// (history lines and changes per family, survival per family, the week sheet on cheats only). Everything is made up.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { FAMILIES, familyOf, lastRuns, nextFamily, type Family } from '../census/families.ts';
import { SEARCH_REGION, TOPIC_MIN, addLures, applyRefresh, compactTracker, lureHash, summarize, topicCounts, viewsTotal, withGains, type Tracker, type VideoRow } from '../census/lib.ts';
import { familySince, familyTracker, joinFamily, newestRun, type TrackerFile } from '../census/runs.ts';
import { readSearches } from '../census/searches.ts';
import { options, report } from '../census/run.ts';
import { QuotaExceededError } from '../census/youtube.ts';
import { aggregateRun, formatHistory, mergeHistory, querySetChanges, signalSetChanges, updateHistory, type RunAggregate } from '../analysis/history-lib.ts';
import { survivalFile } from '../analysis/survival.ts';
import { googleError, type FakeCall } from './helpers/fake-youtube.ts';
import { HOUR, START, analyse, emptyRoot, madeUpCensus, madeUpWorld, pass, vid } from './helpers/made-up-census.ts';

const read = (root: string, ...p: string[]) => JSON.parse(readFileSync(join(root, 'data', ...p), 'utf8'));
const at = (hours: number) => new Date(START + hours * HOUR).toISOString();

// One made-up census of both families for the whole file (cheats, downloads, cheats, downloads, twelve hours apart).
const made = await madeUpCensus();
after(() => rmSync(made.root, { recursive: true, force: true }));

// --- which family runs ------------------------------------------------------------------------------------------------

test('each run does the family whose last run is older; a family that never ran goes first', () => {
  // Today's data: cheats ran on 21 Dec 2026 and downloads never did, so the first run after the change is downloads.
  assert.equal(nextFamily({ cheats: '2026-12-21T09:28:27.147Z', downloads: null }), 'downloads');
  assert.equal(nextFamily({ cheats: at(0), downloads: at(12) }), 'cheats');
  assert.equal(nextFamily({ cheats: at(24), downloads: at(12) }), 'downloads');
  assert.equal(nextFamily({ cheats: null, downloads: at(12) }), 'cheats');
  assert.equal(nextFamily({}), 'cheats', 'neither ever ran');
  assert.equal(nextFamily({ cheats: at(0), downloads: 'not a date' }), 'downloads', 'an unreadable date is no run');
});

test('missed and late runs do not break the turns: over a week with half the runs lost, the families still take turns', () => {
  const last: Partial<Record<Family, string>> = { cheats: at(-12) };
  const done: Family[] = [];
  for (let run = 0; run < 14; run++) {
    if (run % 2 === 1 || run === 6) continue; // dropped by the scheduler
    const late = run % 4 === 0 ? 7 : 0; // some start hours late
    const family = nextFamily(last);
    done.push(family);
    last[family] = at(run * 12 + late);
  }
  assert.deepEqual(done, ['downloads', 'cheats', 'downloads', 'cheats', 'downloads', 'cheats']);
});

test('the turn is read from the summaries in data/public: a missing or broken file counts as never', () => {
  const root = emptyRoot();
  try {
    const pub = join(root, 'data', 'public');
    assert.deepEqual(lastRuns(pub), { cheats: null, downloads: null });
    writeFileSync(join(pub, 'latest.json'), JSON.stringify({ generatedAt: at(0) }));
    assert.deepEqual(lastRuns(pub), { cheats: at(0), downloads: null });
    assert.equal(nextFamily(lastRuns(pub)), 'downloads');
    writeFileSync(join(pub, 'latest-downloads.json'), '{"generatedAt": "2026-');
    assert.equal(lastRuns(pub).downloads, null);
    // The repository's own files say the same as the page: today the downloads family goes next, or it has run already.
    const real = lastRuns(join(import.meta.dirname, '..', 'data', 'public'));
    assert.ok(real.cheats && !Number.isNaN(Date.parse(real.cheats)));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('a downloads run that runs out of quota changes nothing, and the next run is downloads again', async () => {
  const root = emptyRoot();
  try {
    const w = madeUpWorld();
    await pass(root, 'cheats', START, w);
    const before = readFileSync(join(root, 'data', 'public', 'latest.json'), 'utf8');
    const spent = (c: FakeCall) => (c.endpoint === 'search' && c.params.q === 'gta 6 beta download' ? googleError(403, 'quotaExceeded') : undefined);
    await assert.rejects(pass(root, 'downloads', START + 12 * HOUR, w, spent), QuotaExceededError);
    assert.deepEqual(readdirSync(join(root, 'data', 'public')), ['latest.json']);
    assert.equal(readFileSync(join(root, 'data', 'public', 'latest.json'), 'utf8'), before);
    assert.equal(readdirSync(join(root, 'data', 'runs-private')).filter((f) => /^\d{4}-/.test(f)).length, 1);
    assert.equal(nextFamily(lastRuns(join(root, 'data', 'public'))), 'downloads');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// --- what a run writes --------------------------------------------------------------------------------------------------

test('a run writes the summary of its own family and leaves the other family\'s file exactly as it was', async () => {
  const root = emptyRoot();
  try {
    const w = madeUpWorld();
    const pub = join(root, 'data', 'public');
    await pass(root, 'cheats', START, w);
    const cheats = readFileSync(join(pub, 'latest.json'), 'utf8');
    const { result, calls } = await pass(root, 'downloads', START + 12 * HOUR, w);
    assert.equal(readFileSync(join(pub, 'latest.json'), 'utf8'), cheats, 'latest.json still describes the cheats run');
    const downloads = JSON.parse(readFileSync(join(pub, 'latest-downloads.json'), 'utf8'));
    assert.deepEqual(downloads, JSON.parse(JSON.stringify(result.summary)));
    assert.deepEqual([downloads.family, downloads.querySet, downloads.queries, downloads.run], ['downloads', 'd1', 20, '2026-12-22T2128']);
    // It searched its own lists, with the same rules: the last 60 days, one page of ids, always asked as from one country.
    const searches = calls.filter((c) => c.endpoint === 'search');
    const { queries, controlQueries } = readSearches('downloads');
    assert.deepEqual(searches.map((c) => c.params.q), [...queries, ...controlQueries]);
    for (const c of searches) assert.deepEqual([c.params.publishedAfter, c.params.maxResults, c.params.regionCode], [at(12 - 60 * 24), '50', SEARCH_REGION]);
    assert.equal(downloads.region, SEARCH_REGION, 'and the summary says which');
    // The run file names its family and the topic of each search.
    const file = read(root, 'runs-private', '2026-12-22T2128.json');
    assert.equal(familyOf(file), 'downloads');
    assert.equal(file.topics['gta 6 beta download'], 'gta-6-fake-versions');
    assert.equal(familyOf(read(root, 'runs-private', '2026-12-22T0928.json')), 'cheats');
    assert.equal(newestRun(join(root, 'data', 'runs-private'), 'cheats')!.name, '2026-12-22T0928');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('a run of either family takes 27 searches and a few calls of 1 unit', () => {
  for (const { family, searches, units } of made.runs) {
    assert.equal(searches, 27, family);
    assert.ok(units > 0 && units <= 162, `a ${family} run took ${units} units`);
  }
});

// --- counts by topic ------------------------------------------------------------------------------------------------------

const row = (id: string, over: Partial<VideoRow> = {}): VideoRow => ({
  id,
  title: 't',
  group: 'census',
  published: '2026-12-01T00:00:00Z',
  views: 100,
  channelKey: `ch-${id}`,
  channelAgeDays: 1,
  channelVideos: 1,
  oldQuietChannel: false,
  signals: [],
  score: 0,
  verdict: 'clean',
  queries: ['a1'],
  destinations: [],
  template: null,
  ...over,
});

test('counts by topic: distinct census videos found by its census searches, a video of two topics in both, controls in none', () => {
  const topics = { a1: 'A', a2: 'A', b1: 'B', ctl: 'A' };
  const lure = { verdict: 'lure' as const, score: 2 };
  const rows = [
    ...Array.from({ length: 6 }, (_, i) => row(`a${i}`, { ...lure, views: 1234 + i, queries: i ? ['a1'] : ['a1', 'a2'] })),
    row('both', { queries: ['a2', 'b1'] }),
    ...Array.from({ length: 4 }, (_, i) => row(`b${i}`, { queries: ['b1'] })),
    row('control', { ...lure, group: 'control', queries: ['ctl'] }),
    row('found-by-control-too', { queries: ['b1', 'ctl'] }),
  ];
  assert.deepEqual(topicCounts(rows, ['a1', 'a2', 'b1'], topics), [
    { topic: 'A', searches: 2, videos: 7, lures: 6, viewsOnLures: 7400 }, // 7,419 rounded to two figures
    { topic: 'B', searches: 1, videos: 6, lures: 0, viewsOnLures: 0 },
  ]);
});

test('a topic with fewer than 5 videos gives no count, and one with fewer than 5 lures no views: nothing points at one video', () => {
  assert.equal(TOPIC_MIN, 5);
  const lure = { verdict: 'lure' as const, score: 2, views: 98765 };
  const four = [row('v1', lure), row('v2'), row('v3'), row('v4')];
  assert.deepEqual(topicCounts(four, ['a1'], { a1: 'A' }), [{ topic: 'A', searches: 1, videos: null, lures: null, viewsOnLures: null }]);
  // One lure among 5 videos: how many there are, never its views.
  assert.deepEqual(topicCounts([...four, row('v5')], ['a1'], { a1: 'A' }), [{ topic: 'A', searches: 1, videos: 5, lures: 1, viewsOnLures: null }]);
  // The made-up run: two GTA lures of 10 videos, and three AI videos.
  const topics = new Map<string, any>(read(made.root, 'public', 'latest-downloads.json').topics.map((t: any) => [t.topic, t]));
  assert.deepEqual([topics.get('gta-6-fake-versions').lures, topics.get('gta-6-fake-versions').viewsOnLures], [2, null]);
  assert.equal(topics.get('fake-ai-apps').videos, null);
  assert.ok(topics.get('cracked-programs').viewsOnLures > 0);
});

test('the views of a whole run stay exact, except over fewer than 5 lures: a total over one lure would be its own views', () => {
  assert.equal(viewsTotal(Array(5).fill({ views: 1234 })), 6170);
  assert.equal(viewsTotal([{ views: 12345 }]), 12000);
  assert.equal(viewsTotal([]), 0);
  const s = summarize({ rows: [row('v1', { verdict: 'lure', score: 2, views: 16008 })], tracker: {}, stamp: 's', run: 'r', family: 'downloads', queries: 1 });
  assert.equal(s.viewsOnLures, 16000);
  const line = aggregateRun('r', { generatedAt: 'g', family: 'downloads', videos: [{ group: 'census', verdict: 'lure', views: 16008, channelKey: 'c' }] });
  assert.equal(line.viewsOnLures, 16000, 'the history line says the same');
});

// --- one tracker for both families ----------------------------------------------------------------------------------------

test('the tracker follows the lures of both families: each keeps the family that first flagged it, and every run checks them all', () => {
  const tracker = read(made.root, 'runs-private', 'tracker.json');
  const families = Object.values<any>(tracker.videos).map((t) => t.family);
  assert.deepEqual([...new Set(families)].sort(), ['cheats', 'downloads']);
  assert.equal(tracker.videos[vid('Both', 0)].family, 'cheats', 'a downloads run found it again: it still counts once, for cheats');
  assert.equal(tracker.videos[vid('Both', 0)].lastAlive, at(36));
  assert.ok(!(vid('CtlLu', 0) in tracker.videos), 'control videos are never tracked, in either family');
  // Taken down before the third run (cheats): the cheats run noticed the downloads lure, and the downloads run the cheats one.
  assert.equal(tracker.videos[vid('Photo', 0)].removedAt, at(24));
  assert.equal(tracker.videos[vid('Cheat', 0)].removedAt, at(36));
  const [, , cheats2, downloads2] = made.runs.map((r) => r.result);
  assert.deepEqual([cheats2.check.removed, cheats2.summary.trackerCheck!.removed], [1, 0], 'the summary counts its own family only');
  assert.deepEqual([downloads2.check.removed, downloads2.summary.trackerCheck!.removed], [1, 0]);
  // Each summary lists the live lures of its family, by hash.
  const live = (family: Family) => Object.entries<any>(tracker.videos).filter(([, t]) => t.family === family && !t.removedAt).map(([id]) => lureHash(id)).sort();
  assert.deepEqual(read(made.root, 'public', 'latest-downloads.json').liveLureHashes, live('downloads'));
  // latest.json is of the cheats run before the last: it still lists the lure that the downloads run found gone since.
  assert.deepEqual(read(made.root, 'public', 'latest.json').liveLureHashes, [...live('cheats'), lureHash(vid('Cheat', 0))].sort());
});

test('new lures join with the family of the run; a lure of the other family keeps its own', () => {
  const lure = { verdict: 'lure' as const, score: 2 };
  const before: Tracker = addLures({}, [row('mine', lure)], at(0), 'cheats');
  const next = addLures(before, [row('mine', lure), row('new', lure)], at(12), 'downloads');
  assert.deepEqual([next.mine.family, next.new.family], ['cheats', 'downloads']);
  // Entries from before there were families are cheats.
  const { family: _f, ...older } = next.mine;
  assert.equal(familyOf(older as { family?: unknown }), 'cheats');
  // The refresh counts each lure in its own family.
  const answers = [{ ids: ['mine', 'new'], recheck: false, items: [{ id: 'mine', status: { privacyStatus: 'public' } }] }];
  const { stats, byFamily } = applyRefresh(next, answers, { stamp: at(24), protect: new Set() });
  assert.deepEqual([stats.asked, stats.alive, stats.removed], [2, 1, 1]);
  assert.deepEqual([byFamily.cheats.alive, byFamily.downloads.alive, byFamily.cheats.removed, byFamily.downloads.removed], [1, 0, 0, 1]);
});

test('each family\'s gains after 30 days go to its own archive, and an existing cheats archive stays where it was', () => {
  const day = (d: number) => new Date(START + d * 864e5).toISOString();
  const entry = (family: Family, views: number) => ({ firstSeen: day(0), lastAlive: day(31), removedAt: null, views, firstViews: 100, signals: [], signalSet: 'v2.5', family });
  const c = compactTracker({ a: entry('cheats', 300), b: entry('downloads', 150) }, START + 32 * 864e5);
  assert.deepEqual(c.archived, { cheats: { lures: 1, views: 200 }, downloads: { lures: 1, views: 50 } });
  const top = withGains({ startedAt: 's', updatedAt: 'u', gainArchive: { lures: 2, views: 10 } }, c.archived);
  assert.deepEqual(top, { startedAt: 's', updatedAt: 'u', gainArchive: { lures: 3, views: 210 }, families: { downloads: { gainArchive: { lures: 1, views: 50 } } } });
  assert.deepEqual(withGains({ startedAt: 's' }, { cheats: { lures: 0, views: 0 }, downloads: { lures: 0, views: 0 } }), { startedAt: 's' }, 'nothing is written for a family without gains');
});

test('each family is followed since its own first run in this tracker, also when a lost cache starts it with a downloads run', () => {
  const file = read(made.root, 'runs-private', 'tracker.json') as TrackerFile;
  assert.equal(file.startedAt, at(0));
  assert.deepEqual(file.families, { downloads: { startedAt: at(12) } });
  assert.deepEqual([familySince(file, 'cheats'), familySince(file, 'downloads')], [at(0), at(12)]);
  assert.equal(read(made.root, 'public', 'latest-downloads.json').trackingSince, at(12));
  // An older tracker, before families: cheats since it began.
  assert.equal(familySince({ startedAt: at(0), videos: {} }, 'cheats'), at(0));
  assert.equal(familySince({ startedAt: at(0), videos: {} }, 'downloads'), null);
  // A tracker that a downloads run started (the cache was lost): cheats only since its next run, and it says so.
  const lost = joinFamily(null, 'downloads', at(48));
  const started: TrackerFile = { startedAt: at(48), families: lost, videos: {} };
  assert.equal(familySince(started, 'cheats'), null);
  assert.deepEqual(joinFamily(started, 'cheats', at(60)), { downloads: { startedAt: at(48) }, cheats: { startedAt: at(60) } });
  // A cheats run on a tracker cheats started writes nothing about itself: the file keeps the form it always had.
  assert.deepEqual(joinFamily({ startedAt: at(0), videos: {} }, 'cheats', at(12)), {});
});

test('the removal cohort is drawn by cheats runs only, never by a downloads run, and every run of either family refreshes it', async () => {
  const root = emptyRoot();
  try {
    const w = madeUpWorld();
    const priv = join(root, 'data', 'runs-private');
    const first = await pass(root, 'downloads', START, w);
    assert.equal(first.result.cohort, null);
    assert.ok(!existsSync(join(priv, 'removal-cohort.json')), 'a downloads run draws none, even with enough lures');
    const second = await pass(root, 'cheats', START + 12 * HOUR, w);
    assert.equal(second.result.cohort?.drawn, true);
    const drawn = read(root, 'runs-private', 'removal-cohort.json');
    w.videos.find((v) => v.id === vid('House', 5))!.privacy = 'gone';
    const third = await pass(root, 'downloads', START + 24 * HOUR, w);
    assert.deepEqual([third.result.cohort?.drawn, third.result.cohort?.followed, third.result.cohort?.check?.removed], [false, true, 1]);
    const after = read(root, 'runs-private', 'removal-cohort.json');
    for (const k of ['drawnAt', 'run', 'querySet', 'seed', 'population', 'sampled']) assert.deepEqual(after[k], drawn[k], `${k} never changes`);
    assert.deepEqual(Object.keys(after.videos), Object.keys(drawn.videos));
    assert.equal(after.videos[vid('House', 5)].removedAt, new Date(START + 24 * HOUR).toISOString());
    assert.equal(after.updatedAt, new Date(START + 24 * HOUR).toISOString());
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// --- the analysis ---------------------------------------------------------------------------------------------------------

test('history: a line names its family, older lines without one are cheats, and each family changes on its own', () => {
  const line = (run: string, over: Partial<RunAggregate> = {}): RunAggregate => ({
    run,
    date: `${run.slice(0, 10)}T${run.slice(11, 13)}:${run.slice(13, 15)}:00.000Z`,
    signalSet: 'v2.5',
    querySet: 'q2',
    queries: 20,
    videosSeen: 10,
    lures: 1,
    suspicious: 0,
    viewsOnLures: 0,
    lureChannels: 1,
    sharedDestinations: 0,
    control: null,
    ...over,
  });
  const cheats = { family: 'cheats' as const };
  const downloads = { family: 'downloads' as const, querySet: 'd1' };
  const runs = [
    line('2026-12-20T1529', { signalSet: 'v2.2' }), // before families
    line('2026-12-21T0928'),
    line('2026-12-22T2128', downloads),
    line('2026-12-23T0928', { ...cheats, signalSet: 'v3.0' }),
    line('2026-12-23T2128', { ...downloads, signalSet: 'v3.0' }),
    line('2026-12-24T0928', { ...cheats, signalSet: 'v3.0' }),
    line('2026-12-24T2128', { ...downloads, signalSet: 'v3.0' }),
  ];
  assert.deepEqual(querySetChanges(runs), [], 'taking turns is no change of searches');
  assert.deepEqual(signalSetChanges(runs).map(({ run, family, from, to }) => [run, family ?? 'cheats', from, to]), [
    ['2026-12-21T0928', 'cheats', 'v2.2', 'v2.5'],
    ['2026-12-23T0928', 'cheats', 'v2.5', 'v3.0'],
    ['2026-12-23T2128', 'downloads', 'v2.5', 'v3.0'],
  ]);
  // Older lines stay without a family; new ones keep theirs, in a fixed place.
  const merged = mergeHistory(runs, []);
  assert.ok(!('family' in merged[0]));
  assert.deepEqual(Object.keys(merged[2]).slice(0, 4), ['run', 'date', 'family', 'signalSet']);
  assert.equal(JSON.parse(formatHistory({ updatedAt: 'u', retentionDays: 30, note: 'n', signalSetChanges: [], querySetChanges: [], runs: merged })).runs[2].family, 'downloads');
  // A run file from before families gives a line without one.
  assert.ok(!('family' in aggregateRun('r', { generatedAt: 'g', videos: [] })));
  assert.equal(aggregateRun('r', { generatedAt: 'g', family: 'downloads', videos: [] }).family, 'downloads');
});

test('history.json of cheats runs alone is written exactly as before; with downloads runs, its note says how to read the lines', () => {
  const root = emptyRoot();
  try {
    cpSync(join(made.root, 'data'), join(root, 'data'), { recursive: true });
    const now = START + 40 * HOUR;
    const pub = join(root, 'data', 'public');
    const both = updateHistory({ dir: pub, runsDir: join(root, 'data', 'runs-private'), now });
    assert.deepEqual(both.history.runs.map((r) => familyOf(r)), ['cheats', 'downloads', 'cheats', 'downloads']);
    assert.match(both.history.note, /"downloads" is not comparable/);
    for (const name of ['2026-12-22T2128', '2026-12-23T2128']) rmSync(join(root, 'data', 'runs-private', `${name}.json`));
    rmSync(join(pub, 'history.json'));
    const cheats = updateHistory({ dir: pub, runsDir: join(root, 'data', 'runs-private'), now });
    assert.doesNotMatch(cheats.history.note, /family|families/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('survival.json: the cheats numbers at the top as before, the same block for downloads once it has lures', () => {
  const s = read(made.root, 'public', 'survival.json');
  const tracker = read(made.root, 'runs-private', 'tracker.json') as TrackerFile;
  assert.deepEqual(JSON.parse(JSON.stringify(survivalFile(tracker, new Map()))), s);
  assert.deepEqual([s.tracked, s.removed, s.trackingSince], [13, 1, at(0)]);
  assert.deepEqual([s.downloads.tracked, s.downloads.removed, s.downloads.trackingSince], [14, 1, at(12)]);
  // The same fields as the top level (which has the block besides), both checked at the last census of either family.
  const { downloads, ...cheats } = s;
  assert.deepEqual(Object.keys(downloads), Object.keys(cheats));
  assert.deepEqual([cheats.generatedAt, downloads.generatedAt], [at(36), at(36)]);
  // A tracker of cheats lures alone, as before 22 Dec 2026, gives the file without the block.
  const alone = survivalFile({ ...familyTracker(tracker, 'cheats') }, new Map());
  assert.ok(!('downloads' in alone));
  assert.deepEqual(JSON.parse(JSON.stringify(alone)), cheats);
});

test('each family has its own network; before the first downloads run there is only network.json', () => {
  const cheats = read(made.root, 'public', 'network.json');
  const downloads = read(made.root, 'public', 'network-downloads.json');
  assert.deepEqual([cheats.run, downloads.run], ['2026-12-23T0928', '2026-12-23T2128']);
  assert.ok(downloads.templates.sharedTemplates > 0 && downloads.lureChannels > 0);
  const root = emptyRoot();
  try {
    for (const f of readdirSync(join(made.root, 'data', 'runs-private')).filter((f) => f.includes('T0928'))) {
      cpSync(join(made.root, 'data', 'runs-private', f), join(root, 'data', 'runs-private', f));
    }
    analyse(root);
    assert.deepEqual(readdirSync(join(root, 'data', 'public')).sort(), ['claims.json', 'history.json', 'network.json', 'survival.json', 'week.json']);
    assert.ok(!('downloads' in read(root, 'public', 'claims.json')) && !('downloads' in read(root, 'public', 'claims.json').sources));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('the week sheet stays on cheats: a downloads run after the last cheats run changes nothing in it', () => {
  const root = emptyRoot();
  try {
    // The same census without its last run (downloads), but with its tracker as that run left it.
    cpSync(join(made.root, 'data', 'runs-private'), join(root, 'data', 'runs-private'), { recursive: true });
    rmSync(join(root, 'data', 'runs-private', '2026-12-23T2128.json'));
    analyse(root);
    const without = read(root, 'public', 'week.json');
    const week = read(made.root, 'public', 'week.json');
    assert.deepEqual(week, without);
    assert.equal(week.weekTo, at(24), 'the week ends at the last cheats census');
    assert.equal(week.lure.game, 'Roblox');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('the website\'s trend chart follows the free-cheat searches only, so taking turns never looks like a trend', () => {
  const root = emptyRoot();
  const repo = join(import.meta.dirname, '..');
  try {
    // What web/sync-data.mjs reads, over the made-up census of both families.
    for (const p of [['web', 'sync-data.mjs'], ['web', 'src'], ['src'], ['extension', 'src'], ['extension', '_locales'], ['extension', 'i18n']]) cpSync(join(repo, ...p), join(root, ...p), { recursive: true });
    cpSync(join(made.root, 'data', 'public'), join(root, 'data', 'public'), { recursive: true });
    const r = spawnSync(process.execPath, [join(root, 'web', 'sync-data.mjs')], { cwd: root, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    const data = JSON.parse(readFileSync(join(root, 'web', 'src', 'data', 'data.json'), 'utf8'));
    assert.deepEqual(data.history.map((h: { run: string }) => h.run), ['2026-12-22T0928', '2026-12-23T0928']);
    assert.equal(data.census.generatedAt, at(24), 'the page describes the last cheats run');
    assert.equal(data.claims.downloads.run, '2026-12-23T2128', 'and has the downloads numbers for a page that shows them');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// --- the command line ---------------------------------------------------------------------------------------------------

test('census/run.ts takes a family and a folder to write to, and refuses anything else before asking YouTube', () => {
  assert.deepEqual(options([]), { family: null, out: null });
  assert.deepEqual(options(['--family', 'downloads']), { family: 'downloads', out: null });
  const both = options(['--family=cheats', '--out=C:/tmp/first look']) as { family: Family; out: string };
  assert.equal(both.family, 'cheats');
  assert.match(both.out, /first look$/);
  for (const bad of [['--family'], ['--family', 'mods'], ['--out'], ['--out', ''], ['--famly', 'cheats'], ['downloads']]) assert.equal(typeof options(bad), 'string', bad.join(' '));
});

test('what a run prints is counts only: no id, title, channel or link, and no count that is not published', () => {
  for (const { result } of made.runs) {
    const text = report(result, { requests: 66, searches: 27, units: 39 }).join('\n');
    assert.ok(text.includes("66 requests: 27 of the day's 100 searches and 39 units"), text);
    const names = made.runs.flatMap((r) => Object.keys(read(made.root, 'runs-private', 'tracker.json').videos)).filter((id) => text.includes(id));
    assert.deepEqual(names, [], 'a video id');
    assert.doesNotMatch(text, /Photoshop Free|Keyless|UCfx|https?:|mediafire|vendor/i);
    if (result.family === 'downloads') {
      assert.match(text, /Cracked programs and activators \(4 searches\): 1[56] videos, (?:9|10) lures, ~\d+ views/);
      assert.match(text, /GTA 6 for PC, phone or beta \(4 searches\): 10 videos, 2 lures, views not given/);
      assert.match(text, /Free AI video and image apps \(2 searches\): fewer than 5 videos, no counts/);
    } else assert.doesNotMatch(text, /searches\):/, 'a cheats run has no topics');
  }
  assert.ok(FAMILIES.every((f) => made.runs.some((r) => r.family === f)));
});

test('--out keeps the repository out of it: a first look at the downloads searches writes only under its folder', async () => {
  const root = emptyRoot();
  try {
    // As census/run.ts --family downloads --out <folder> does, against the made-up world.
    mkdirSync(root, { recursive: true });
    const { result } = await pass(root, 'downloads', START, madeUpWorld());
    assert.deepEqual(readdirSync(join(root, 'data', 'public')), ['latest-downloads.json']);
    assert.deepEqual(readdirSync(join(root, 'data', 'runs-private')).sort(), ['2026-12-22T0928.json', 'tracker.json']);
    for (const p of result.written) assert.ok(p.startsWith(join(root, 'data')), p);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

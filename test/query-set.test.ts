// The query sets (census/query-set.ts): the searches behind every census count have a name, the lists each family reads
// are its current one (with the topic of every downloads search), every history line records it, and the searches of a
// whole day stay within the YouTube quota.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CURRENT_SET, QUERY_SET, QUERY_SETS, TOPICS, fingerprint, querySetNamed, querySetOf, querySetOfRun } from '../census/query-set.ts';
import { FAMILIES, familyOf } from '../census/families.ts';
import { readSearches } from '../census/searches.ts';
import { DAILY, UNIT_COST } from '../census/youtube.ts';
import { COHORT_REFRESH_UNITS } from '../census/cohort.ts';
import { querySetChanges, type RunAggregate } from '../analysis/history-lib.ts';

const ROOT = join(import.meta.dirname, '..');
const read = (...p: string[]) => JSON.parse(readFileSync(join(ROOT, ...p), 'utf8'));
const QUERIES: string[] = read('census', 'queries.json');
const CONTROL: string[] = read('census', 'control-queries.json');
const FIXTURE = read('test', 'fixtures', 'run-2026-12-20T1147.pseudo.json');

test('the lists each family reads are its current query set: change them and add a new set in census/query-set.ts', () => {
  for (const family of FAMILIES) {
    const { queries, controlQueries, topics } = readSearches(family);
    const current = querySetNamed(CURRENT_SET[family])!;
    assert.equal(current.family, family);
    assert.equal(querySetOf(queries, controlQueries), current.id, `the ${family} lists in census/ changed: add a query set`);
    assert.deepEqual([...current.census].sort(), [...queries].sort());
    assert.deepEqual([...current.control].sort(), [...controlQueries].sort());
    assert.equal(new Set([...queries, ...controlQueries]).size, queries.length + controlQueries.length, 'no search twice');
    assert.deepEqual(topics, current.topics ?? null, `a ${family} search moved to another topic: add a query set`);
  }
});

test('the free-cheat searches are q2, as on 20 Dec 2026, so their history stays comparable', () => {
  assert.equal(QUERY_SET, 'q2');
  assert.deepEqual(readSearches('cheats'), { queries: QUERIES, controlQueries: CONTROL, topics: null });
  assert.equal(fingerprint(QUERIES, CONTROL), '889956ea94894857', 'the lists of the runs since 2026-12-20T1529');
});

test('the downloads family: 15 English and 5 Spanish census searches, 7 controls, each with a topic, none of them a free-cheat search', () => {
  const { queries, controlQueries, topics } = readSearches('downloads');
  const d1 = querySetNamed('d1')!;
  assert.deepEqual([queries.length, d1.spanish.length, controlQueries.length], [20, 5, 7]);
  assert.ok(d1.spanish.every((q) => queries.includes(q)));
  const known = Object.keys(TOPICS);
  assert.deepEqual(Object.keys(topics!).sort(), [...queries, ...controlQueries].sort(), 'every search has a topic, and only they do');
  assert.ok(Object.values(topics!).every((t) => known.includes(t)));
  for (const t of known) {
    assert.ok(queries.filter((q) => topics![q] === t).length >= 2, `${t} has at least two census searches`);
    assert.ok(controlQueries.some((q) => topics![q] === t), `${t} has a control search`);
  }
  // No search is in both families (the same video can still turn up in both).
  const cheats = new Set(QUERY_SETS.filter((s) => s.family === 'cheats').flatMap((s) => [...s.census, ...s.control]));
  assert.deepEqual([...queries, ...controlQueries].filter((q) => cheats.has(q)), []);
});

test('every query set has its own name and its own lists, and the sets of 20 Dec 2026 match their runs', () => {
  assert.equal(new Set(QUERY_SETS.map((s) => s.id)).size, QUERY_SETS.length);
  assert.equal(new Set(QUERY_SETS.map((s) => fingerprint(s.census, s.control))).size, QUERY_SETS.length);
  for (const family of FAMILIES) assert.equal(QUERY_SETS.filter((s) => s.family === family).at(-1)!.id, CURRENT_SET[family], `the newest ${family} set is the current one`);
  // The census of 2026-12-20T1147 (q1.1) and the one before it, without control searches (q1).
  assert.equal(querySetOfRun(FIXTURE), 'q1.1');
  assert.equal(querySetOfRun({ queries: FIXTURE.queries }), 'q1');
  // Within its family, a set changes its census searches before the dot and only its control searches after it.
  for (const family of FAMILIES) {
    const sets = QUERY_SETS.filter((s) => s.family === family);
    for (let i = 1; i < sets.length; i++) {
      const [a, b] = [sets[i - 1], sets[i]];
      const sameCensus = fingerprint(a.census, []) === fingerprint(b.census, []);
      assert.equal(a.id.split('.')[0] === b.id.split('.')[0], sameCensus, `${a.id} → ${b.id}`);
    }
  }
});

test('the fingerprint ignores order, capitals, spaces and repeats, which change nothing in what YouTube returns', () => {
  assert.equal(fingerprint(['B a', 'c'], ['x']), fingerprint(['c', ' b   A ', 'c'], ['X']));
  assert.notEqual(fingerprint(['a'], ['x']), fingerprint(['a', 'x'], []), 'a control search is not a census search');
  assert.match(querySetOf(['a search nobody named'], []), /^x-[0-9a-f]{8}$/);
  assert.equal(querySetOfRun({ querySet: 'q2', queries: ['other'] }), 'q2', 'what the run recorded wins');
  assert.equal(querySetOfRun({}), 'unknown');
});

// docs/DATA.md ("Searches and quota") shows the same arithmetic. A project has 100 searches a day, and 10,000 units for every
// other method. Per run: one search per query; videos.list and channels.list take 50 ids per call (1 unit), at most one
// call each per search; the tracker refresh asks 50 tracked lures per call (1 unit): 100 units cover 5,000 lures asked, far
// more than the census follows; the removal cohort (census/cohort.ts) asks at most 400 ids, 50 per call: 8 units. Two runs
// a day by themselves, and room for one more by hand.
test("two census runs a day and one by hand fit in the day's 100 searches, whichever family each one searches", () => {
  assert.deepEqual({ ...DAILY }, { searches: 100, units: 10_000 });
  assert.equal(COHORT_REFRESH_UNITS, 8);
  const cost = FAMILIES.map((family) => {
    const { queries, controlQueries } = readSearches(family);
    const searches = queries.length + controlQueries.length;
    return { searches, units: searches * (UNIT_COST.videos + UNIT_COST.channels) + 100 + COHORT_REFRESH_UNITS };
  });
  assert.deepEqual(cost, [{ searches: 27, units: 162 }, { searches: 27, units: 162 }], 'what docs/DATA.md gives for one run of each family');
  const most = Math.max(...cost.map((c) => c.searches));
  assert.ok(3 * most <= DAILY.searches, `three runs of ${most} searches need ${3 * most} of the day's ${DAILY.searches}`);
  assert.ok(3 * Math.max(...cost.map((c) => c.units)) <= DAILY.units / 10, 'the other calls take under a tenth of their allowance');
});

test('every published history line names its query set, and every change of query set is listed', { skip: !existsSync(join(ROOT, 'data', 'public', 'history.json')) && 'no history.json' }, () => {
  const history = read('data', 'public', 'history.json');
  const runs = history.runs as RunAggregate[];
  for (const r of runs) {
    assert.equal(typeof r.querySet, 'string', `${r.run} has no query set`);
    // A line's family is the one its searches belong to (a line without one is a cheats run).
    const set = querySetNamed(r.querySet);
    if (set) assert.equal(familyOf(r as { family?: unknown }), set.family, `${r.run} was searched with ${r.querySet}`);
  }
  assert.deepEqual(history.querySetChanges ?? [], querySetChanges(runs), 'each family followed on its own');
});

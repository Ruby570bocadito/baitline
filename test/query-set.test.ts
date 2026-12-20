// The query set (census/query-set.ts): the searches behind every census count have a name, the lists the census reads
// are that name, every history line records it, and the searches of a whole day stay within the YouTube quota.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { QUERY_SET, QUERY_SETS, fingerprint, querySetOf, querySetOfRun } from '../census/query-set.ts';
import { QUOTA_COST } from '../census/youtube.ts';
import { COHORT_REFRESH_UNITS } from '../census/cohort.ts';

const ROOT = join(import.meta.dirname, '..');
const read = (...p: string[]) => JSON.parse(readFileSync(join(ROOT, ...p), 'utf8'));
const QUERIES: string[] = read('census', 'queries.json');
const CONTROL: string[] = read('census', 'control-queries.json');
const FIXTURE = read('test', 'fixtures', 'run-2026-12-20T1147.pseudo.json');

test('the lists the census reads are the current query set: change them and add a new set in census/query-set.ts', () => {
  assert.equal(querySetOf(QUERIES, CONTROL), QUERY_SET, 'census/queries.json or census/control-queries.json changed: add a query set');
  const current = QUERY_SETS.find((s) => s.id === QUERY_SET)!;
  assert.deepEqual([...current.census].sort(), [...QUERIES].sort());
  assert.deepEqual([...current.control].sort(), [...CONTROL].sort());
  assert.equal(new Set(QUERIES).size, QUERIES.length, 'no search twice');
});

test('every query set has its own name and its own lists, and the sets of 20 Dec 2026 match their runs', () => {
  assert.equal(new Set(QUERY_SETS.map((s) => s.id)).size, QUERY_SETS.length);
  assert.equal(new Set(QUERY_SETS.map((s) => fingerprint(s.census, s.control))).size, QUERY_SETS.length);
  assert.equal(QUERY_SETS.at(-1)!.id, QUERY_SET, 'the newest set is the current one');
  // The census of 2026-12-20T1147 (q1.1) and the one before it, without control searches (q1).
  assert.equal(querySetOfRun(FIXTURE), 'q1.1');
  assert.equal(querySetOfRun({ queries: FIXTURE.queries }), 'q1');
  // A set changes its census searches before the dot, only its control searches after it.
  for (const [a, b] of QUERY_SETS.slice(1).map((s, i) => [QUERY_SETS[i], s])) {
    const sameCensus = fingerprint(a.census, []) === fingerprint(b.census, []);
    assert.equal(a.id.split('.')[0] === b.id.split('.')[0], sameCensus, `${a.id} → ${b.id}`);
  }
});

test('the fingerprint ignores order, capitals, spaces and repeats, which change nothing in what YouTube returns', () => {
  assert.equal(fingerprint(['B a', 'c'], ['x']), fingerprint(['c', ' b   A ', 'c'], ['X']));
  assert.notEqual(fingerprint(['a'], ['x']), fingerprint(['a', 'x'], []), 'a control search is not a census search');
  assert.match(querySetOf(['a search nobody named'], []), /^x-[0-9a-f]{8}$/);
  assert.equal(querySetOfRun({ querySet: 'q2', queries: ['other'] }), 'q2', 'what the run recorded wins');
  assert.equal(querySetOfRun({}), 'unknown');
});

// docs/DATA.md ("Searches and quota") shows the same arithmetic. Per run: 100 units per search; videos.list and
// channels.list take 50 ids per call (1 unit), at most one call each per search; the tracker refresh asks 50 tracked lures
// per call (1 unit): 100 units cover 5,000 lures asked, far more than the census follows; the removal cohort
// (census/cohort.ts) asks at most 400 ids, 50 per call: 8 units. Two runs a day.
test('two census runs a day stay under 6,000 of the 10,000 daily quota units', () => {
  const searches = QUERIES.length + CONTROL.length;
  const perRun = searches * QUOTA_COST.search + searches * QUOTA_COST.videos + searches * QUOTA_COST.channels + 100 + COHORT_REFRESH_UNITS;
  assert.equal(QUOTA_COST.search, 100);
  assert.equal(COHORT_REFRESH_UNITS, 8);
  assert.equal(perRun, 2862, 'the bound docs/DATA.md gives for one run');
  assert.ok(2 * perRun <= 6000, `${searches} searches cost ${2 * perRun} units a day`);
});

test('every published history line names its query set, and every change of query set is listed', { skip: !existsSync(join(ROOT, 'data', 'public', 'history.json')) && 'no history.json' }, () => {
  const history = read('data', 'public', 'history.json');
  const runs = history.runs as { run: string; querySet: string }[];
  for (const r of runs) assert.equal(typeof r.querySet, 'string', `${r.run} has no query set`);
  const changes = runs.slice(1).filter((r, i) => r.querySet !== runs[i].querySet).map((r) => r.run);
  assert.deepEqual((history.querySetChanges ?? []).map((c: { run: string }) => c.run), changes);
});

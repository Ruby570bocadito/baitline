// Round 2, after the labels: a file is taken only when it is whole, and the person who settles the disagreements gets the
// two labels and the text, never a result (docs/ROUND2.md). And the report says what people did as people's work, with the
// pre-registered primary estimate first. Every video here is made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { completeLabels, disagreements, type Label } from '../analysis/round2-lib.ts';

const ROOT = join(import.meta.dirname, '..');
const IDS = ['v1', 'v2', 'v3', 'v4'];
const lines = (labels: string[]) => IDS.map((id, n) => ({ id, label: labels[n], why: '' }));
const A = lines(['lure', 'legit', 'unclear', 'lure']);
const B = lines(['lure', 'lure', 'legit', 'lure']);

test('a labels file is taken only when every video has one label', () => {
  assert.equal(completeLabels('A', IDS, A).size, 4);
  const bad = (l: { id?: unknown; label?: unknown }[], says: RegExp) => assert.throws(() => completeLabels('A', IDS, l), says);
  bad(A.slice(1), /1 missing/);
  bad([...A, A[0]], /1 given twice/);
  bad([...A, { id: 'other', label: 'lure' }], /1 of no video of the round/);
  bad(lines(['lure', 'yes', 'unclear', 'lure']), /1 that are no label, 1 missing/);
});

test('who settles sees the text and the two labels, in an order that says nothing of whose they are', () => {
  const items = IDS.map((id) => ({ id, title: `Fixture ${id}`, description: 'text', stratum: 'lure', verdict: 'lure' }));
  const open = disagreements(items, completeLabels('A', IDS, A), completeLabels('B', IDS, B));
  assert.deepEqual(open.map((x) => [x.id, x.labels]), [['v2', ['lure', 'legit']], ['v3', ['legit', 'unclear']]]);
  assert.ok(open.every((x) => Object.keys(x).join() === 'id,title,description,labels'));
  const swapped = disagreements(items, completeLabels('A', IDS, B), completeLabels('B', IDS, A));
  assert.deepEqual(swapped, open, 'the same whoever said what');
  const same = new Map<string, Label>([['v1', 'lure']]);
  assert.deepEqual(disagreements([items[0]], same, same), []);
});

test('round2.ts settle: counts and hashes only, nothing evaluated, and it stops on an unfinished file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'baitline-settle-'));
  const out = mkdtempSync(join(tmpdir(), 'baitline-settle-out-'));
  const run = () => spawnSync(process.execPath, [join(ROOT, 'analysis', 'round2.ts'), 'settle', '--out', out], { cwd: dir, encoding: 'utf8' });
  try {
    assert.match(run().stdout, /^no private data on this machine/);
    const round = join(dir, 'data', 'raw', 'labeling', 'round-2');
    mkdirSync(round, { recursive: true });
    writeFileSync(join(round, 'key.json'), '{}');
    writeFileSync(join(round, 'items-1.jsonl'), IDS.map((id) => JSON.stringify({ id, title: `Fixture ${id}`, description: 'text' })).join('\n'));
    const put = (who: string, l: object[]) => writeFileSync(join(round, `labels-${who}-1.jsonl`), l.map((x) => JSON.stringify(x)).join('\n'));
    put('A', A);
    assert.match(run().stderr, /no labels-B/);
    put('B', B.slice(1));
    assert.match(run().stderr, /labels of B are not complete: 1 missing/);
    assert.deepEqual(readdirSync(out), []);
    put('B', B);
    const r = run();
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /labelled the 4 videos; they differ on 2/);
    assert.equal(r.stdout.match(/SHA-256: `[0-9a-f]{64}`/g)?.length, 2);
    assert.doesNotMatch(r.stdout, /precision|recall|kappa|%/i);
    assert.equal(readFileSync(join(out, 'items-settle.jsonl'), 'utf8').split('\n').length, 2);
    assert.ok(!existsSync(join(dir, 'data', 'public')) && !existsSync(join(round, 'disputed.jsonl')));
  } finally {
    for (const d of [dir, out]) rmSync(d, { recursive: true, force: true });
  }
});

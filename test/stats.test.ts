import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bootstrap, cohenKappa, confusion, kaplanMeier } from '../analysis/stats.ts';

test('Kaplan–Meier without delayed entry matches the textbook example', () => {
  // Removals at 2, 3, 3 and censoring at 4 and 5, all entering at 0.
  const km = kaplanMeier([
    { entry: 0, exit: 2, event: true },
    { entry: 0, exit: 3, event: true },
    { entry: 0, exit: 3, event: true },
    { entry: 0, exit: 4, event: false },
    { entry: 0, exit: 5, event: false },
  ]);
  assert.equal(km.steps[0].survival, 0.8); // 1 - 1/5
  assert.ok(Math.abs(km.steps[1].survival - 0.8 * (1 - 2 / 4)) < 1e-12); // 0.4
  assert.equal(km.median, 3);
});

test('Kaplan–Meier with delayed entry keeps late-seen videos out of early risk sets', () => {
  // A video first seen at age 10 must not count as at risk at age 2.
  const km = kaplanMeier([
    { entry: 0, exit: 2, event: true },
    { entry: 0, exit: 6, event: false },
    { entry: 10, exit: 12, event: true },
  ]);
  assert.equal(km.steps[0].atRisk, 2);
  assert.equal(km.steps[0].survival, 0.5);
  assert.equal(km.steps[1].atRisk, 1);
  assert.equal(km.steps[1].survival, 0);
});

test('Cohen kappa: perfect, chance and a known value', () => {
  assert.equal(cohenKappa(['a', 'b', 'a'], ['a', 'b', 'a']), 1);
  // po = 0.5, pe = 0.5 → 0
  assert.equal(cohenKappa(['a', 'a', 'b', 'b'], ['a', 'b', 'a', 'b']), 0);
  // Classic 2x2: 20/5/10/15 → kappa = 0.4
  const a = [...Array(20).fill('y'), ...Array(5).fill('y'), ...Array(10).fill('n'), ...Array(15).fill('n')];
  const b = [...Array(20).fill('y'), ...Array(5).fill('n'), ...Array(10).fill('y'), ...Array(15).fill('n')];
  assert.ok(Math.abs(cohenKappa(a, b) - 0.4) < 1e-12);
});

test('weighted confusion counts each sampled video by its weight', () => {
  const c = confusion([
    { predicted: true, actual: true, weight: 2, stratum: 's' },
    { predicted: true, actual: false, weight: 2, stratum: 's' },
    { predicted: false, actual: true, weight: 4, stratum: 'c' },
  ]);
  assert.equal(c.precision, 0.5);
  assert.equal(c.recall, 2 / 6);
});

test('bootstrap interval contains the point estimate', () => {
  const items = Array.from({ length: 40 }, (_, i) => ({ predicted: i % 4 !== 0, actual: i % 5 !== 0, weight: 1, stratum: 's' }));
  const point = confusion(items).precision;
  const ci = bootstrap(items, 500);
  assert.ok(ci.precision[0] <= point && point <= ci.precision[1]);
});

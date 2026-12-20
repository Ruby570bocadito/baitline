import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clopperPearson, clusterBootstrap, cohenKappa, confusion, decidedWeights, estimate, kaplanMeier, metricsOf, type Labelled } from '../analysis/stats.ts';

const near = (a: number, b: number, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} is not ${b}`);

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

test('Kaplan–Meier counts a removal only inside its own risk interval (zero-length intervals never go below zero)', () => {
  // Two lures seen and gone at the same instant used to be counted as events against a risk set of one: 1 - 2/1 = -1.
  const km = kaplanMeier([
    { entry: 0, exit: 5, event: false },
    { entry: 5, exit: 5, event: true },
    { entry: 5, exit: 5, event: true },
  ]);
  assert.deepEqual(km.steps, []);
  assert.equal(km.events, 2, 'they are still counted as removals');
  const mixed = kaplanMeier([
    { entry: 0, exit: 5, event: false },
    { entry: 0, exit: 5, event: true },
    { entry: 5, exit: 5, event: true },
    { entry: 5, exit: 5, event: true },
  ]);
  assert.deepEqual(mixed.steps, [{ t: 5, survival: 0.5, atRisk: 2, events: 1 }]);
  for (const s of mixed.steps) assert.ok(s.survival >= 0 && s.survival <= 1);
});

test('Kaplan–Meier with a minimum risk set starts late and stops early instead of trusting tiny risk sets', () => {
  const subjects = [
    { entry: 0, exit: 1, event: true }, // at age 1 only 2 are at risk: skipped
    { entry: 0, exit: 3, event: false },
    ...Array.from({ length: 2 }, () => ({ entry: 2, exit: 5, event: true })),
    ...Array.from({ length: 10 }, () => ({ entry: 2, exit: 20, event: false })),
    { entry: 2, exit: 25, event: true }, // at age 25 only 1 is at risk: the curve stops before it
  ];
  const all = kaplanMeier(subjects);
  assert.equal(all.steps.length, 3);
  assert.equal(all.steps[0].survival, 0.5, 'one removal among 2 at risk halves the whole curve');
  const km = kaplanMeier(subjects, { minAtRisk: 10 });
  assert.deepEqual(km.steps, [{ t: 5, survival: 11 / 13, atRisk: 13, events: 2 }]);
  assert.equal(km.from, 5);
  assert.equal(km.eventsBeforeStart, 1);
  assert.equal(km.stoppedAt, 25);
  assert.equal(km.median, null);
  assert.equal(km.events, 4);
});

test('Cohen kappa: perfect, chance, a known value, and undefined with one label only', () => {
  assert.equal(cohenKappa(['a', 'b', 'a'], ['a', 'b', 'a']), 1);
  // po = 0.5, pe = 0.5 → 0
  assert.equal(cohenKappa(['a', 'a', 'b', 'b'], ['a', 'b', 'a', 'b']), 0);
  // Classic 2x2: 20/5/10/15 → kappa = 0.4
  const a = [...Array(20).fill('y'), ...Array(5).fill('y'), ...Array(10).fill('n'), ...Array(15).fill('n')];
  const b = [...Array(20).fill('y'), ...Array(5).fill('n'), ...Array(10).fill('y'), ...Array(15).fill('n')];
  assert.ok(Math.abs(cohenKappa(a, b) - 0.4) < 1e-12);
  assert.ok(Number.isNaN(cohenKappa(['lure', 'lure'], ['lure', 'lure'])), 'no variation: kappa is undefined, not 1');
});

test('Clopper–Pearson exact intervals match the closed forms and published tables', () => {
  const [lo80] = clopperPearson(80, 80);
  near(lo80, Math.pow(0.025, 1 / 80)); // 95.5 %
  assert.equal(clopperPearson(80, 80)[1], 1);
  assert.equal(clopperPearson(0, 54)[0], 0);
  near(clopperPearson(0, 54)[1], 1 - Math.pow(0.025, 1 / 54)); // 6.6 %
  near(clopperPearson(5, 10)[0], 0.187086, 1e-5);
  near(clopperPearson(5, 10)[1], 0.812914, 1e-5);
  near(clopperPearson(1, 10)[0], 0.0025286, 1e-6);
  near(clopperPearson(1, 10)[1], 0.4450161, 1e-6);
  assert.ok(clopperPearson(3, 2).every(Number.isNaN));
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

// A lure stratum of 8 (4 sampled, all flagged lures) and a clean stratum of 40 (4 sampled, none flagged: one lure,
// two legit, one undecided).
const small: Labelled[] = [
  ...Array.from({ length: 4 }, () => ({ predicted: true, actual: true, stratum: 'lure', stratumSize: 8 })),
  { predicted: false, actual: true, stratum: 'clean', stratumSize: 40 },
  { predicted: false, actual: false, stratum: 'clean', stratumSize: 40 },
  { predicted: false, actual: false, stratum: 'clean', stratumSize: 40 },
  { predicted: false, actual: null, stratum: 'clean', stratumSize: 40 },
];

test('undecided videos are missing at random within their stratum: the stratum keeps its share of the population', () => {
  const w = decidedWeights(small);
  assert.equal(w.length, 7);
  assert.equal(w.filter((x) => x.stratum === 'clean')[0].weight, 40 / 3);
  near(w.reduce((a, x) => a + x.weight, 0), 48);
});

test('estimate: central value, and bounds that put every undecided video on one side', () => {
  const e = estimate(small);
  near(e.recall, 8 / (8 + 40 / 3)); // 0.375
  assert.deepEqual(e.bounds.recall, [8 / 28, 8 / 18]); // the undecided one a lure / not a lure
  assert.deepEqual(e.bounds.precision, [1, 1]);
  assert.equal(e.scenarios.undecidedAllLure.recall, e.bounds.recall[0]);
  assert.equal(e.scenarios.undecidedNoneLure.recall, e.bounds.recall[1]);
  // A method that flags the undecided video: precision now has bounds too.
  const flagsIt = estimate(small.map((x) => (x.actual === null ? { ...x, predicted: true } : x)));
  assert.equal(flagsIt.bounds.precision[1], 1);
  assert.ok(flagsIt.bounds.precision[0] < 1);
});

test('the cluster bootstrap resamples channels, so a channel posting many videos widens the interval', () => {
  // One stratum, two channels of ten videos: one channel's lures are all flagged, the other's none. Recall is 0.5.
  const items: Labelled[] = Array.from({ length: 20 }, (_, i) => ({
    predicted: i < 10,
    actual: true,
    stratum: 's',
    stratumSize: 20,
    cluster: i < 10 ? 'x' : 'y',
  }));
  assert.equal(metricsOf(items).recall, 0.5);
  const byChannel = clusterBootstrap(items, metricsOf, { reps: 500 });
  assert.deepEqual(byChannel.recall, [0, 1], 'two channels: recall can only be 0, 0.5 or 1');
  const byVideo = clusterBootstrap(items.map(({ cluster, ...x }) => x), metricsOf, { reps: 500 });
  assert.ok(byVideo.recall[1] - byVideo.recall[0] < 0.6, `video-level interval ${byVideo.recall} ignores the clustering`);
  assert.deepEqual(clusterBootstrap(items, metricsOf, { reps: 200, seed: 3 }), clusterBootstrap(items, metricsOf, { reps: 200, seed: 3 }));
});

test('the cluster bootstrap recomputes the weights in every replicate and keeps undecided videos as missing', () => {
  const ci = clusterBootstrap(small, metricsOf, { reps: 500 });
  const point = metricsOf(small);
  assert.ok(ci.recall[0] <= point.recall && point.recall <= ci.recall[1]);
  assert.deepEqual(ci.precision, [1, 1]);
});

// The tricks normalise() (src/signals.ts) was written to undo, on the lures of the two private raw exports, where they are on
// this machine: every one is still flagged (docs/DATA.md). Apart from test/signals-heldout.test.ts, which has the disguises it
// was not designed around, because each takes seconds and files run at the same time.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scoreVideo } from '../src/signals.ts';
import { FROZEN } from '../analysis/frozen/index.ts';
import { DESIGNED, gainers, stillLures } from './helpers/disguises.ts';
import { NO_RAW, rawExports } from './helpers/raw-exports.ts';

test('the 204 distinct lures of the two raw exports are still flagged with each trick, where v2.3 flagged 1 to 28 (counts only)', { skip: NO_RAW }, () => {
  const v23 = FROZEN['v2.3'].scoreVideo;
  const { videos } = rawExports();
  const lures = videos.filter((v) => v23(v.title, v.description).score >= 2);
  assert.equal(lures.length, 204);
  assert.deepEqual(stillLures(DESIGNED, lures, scoreVideo), Object.fromEntries(Object.keys(DESIGNED).map((name) => [name, 204])));
  assert.deepEqual(Object.values(stillLures(DESIGNED, lures, v23)), [12, 12, 12, 12, 28, 1, 12, 12]);
  // No trick gives a control video (found by the control searches, not a lure) a signal it did not have.
  const controls = videos.filter((v) => v.group === 'control' && !lures.includes(v));
  assert.equal(controls.length, 363);
  assert.deepEqual(gainers(DESIGNED, controls, scoreVideo), {});
});

// The signal sets evaluation rounds measure are frozen byte for byte (analysis/frozen). Their hashes must not change,
// and, where the private data is on this machine, each must reproduce the census run it scored.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FROZEN, isFrozen } from '../analysis/frozen/index.ts';
import { refang } from '../analysis/round2-lib.ts';

const ROOT = join(import.meta.dirname, '..');
const sha = (f: string) => createHash('sha256').update(readFileSync(join(ROOT, 'analysis', 'frozen', f))).digest('hex');
const jsonl = (f: string) => readFileSync(f, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l));

test('the frozen signal sets are the exact files measured (analysis/frozen/README.md)', () => {
  assert.equal(sha('v1/signals.ts'), 'e29d801afef40705fc883b49d4fa5a598e440b8163b71d7cafb05117e2a45289');
  assert.equal(sha('v1/defang.ts'), '7cb859fe513a1f15cf32ae7842721924fae69b1ea984b41fe0f53b46c85cfef2');
  assert.equal(sha('v2.2/signals.ts'), '80bad63e6a5d381eeed489e9ec9b9fcf46cf1b806cc63debc43f075464960c9d');
  assert.equal(sha('v2.2/defang.ts'), '7cb859fe513a1f15cf32ae7842721924fae69b1ea984b41fe0f53b46c85cfef2');
  assert.equal(sha('v2.3/signals.ts'), '6ba5b8967c8e8a06ddea435ed52d62af2af549b8a97fb24fc700f2049b60670d');
  assert.equal(sha('v2.3/defang.ts'), 'ab85bf50bcf11b6517e60ba8c500782cc73146057ae576b6f44988e6b2ebf246');
  assert.equal(sha('v2.4/signals.ts'), '947f047b41706dd718e772d0ed7488c562b235e7fd59ba0deb3eef90434b3982');
  assert.equal(sha('v2.4/defang.ts'), 'ab85bf50bcf11b6517e60ba8c500782cc73146057ae576b6f44988e6b2ebf246');
  assert.equal(sha('v2.5/signals.ts'), 'cdef16320f3276baeb000e23dfc0215cdb0d5a0388aa259bac2de8a22ffa6c32');
  assert.equal(sha('v2.5/defang.ts'), '72c51f79502abc401e2eefb150be20edd907f2adb865a1a87e0de469cfdfece0');
  assert.deepEqual(Object.keys(FROZEN), ['v1', 'v2.2', 'v2.3', 'v2.4', 'v2.5']);
  assert.equal(FROZEN['v2.5'].SIGNAL_SET, 'v2.5');
  assert.equal(FROZEN['v2.4'].SIGNAL_SET, 'v2.4');
  assert.equal(FROZEN['v2.3'].SIGNAL_SET, 'v2.3');
  assert.equal(FROZEN.v1.SIGNALS.length, 6);
  assert.equal(FROZEN['v2.2'].SIGNAL_SET, 'v2.2');
  assert.ok(isFrozen('v1') && !isFrozen('v9'));
  assert.equal(FROZEN.v1.scoreVideo('FREE CHEAT', 'Password: 1234\nDisable your antivirus first').score, 2);
});

for (const [set, run] of [
  ['v1', '2026-12-20T1147'],
  ['v2.2', '2026-12-20T1529'],
] as const) {
  const runFile = join(ROOT, 'data', 'runs-private', `${run}.json`);
  const rawFile = join(ROOT, 'data', 'raw', `${run}.jsonl`);
  test(`frozen ${set} reproduces every verdict of run ${run}`, { skip: !(existsSync(runFile) && existsSync(rawFile)) && 'private run files are git-ignored' }, () => {
    const raw = new Map(jsonl(rawFile).map((x) => [x.id, x]));
    let compared = 0;
    for (const v of JSON.parse(readFileSync(runFile, 'utf8')).videos) {
      const x = raw.get(v.id);
      if (!x) continue;
      const s = FROZEN[set].scoreVideo(x.title, refang(x.description));
      assert.deepEqual([s.score, s.signals], [v.score, v.signals], v.id);
      compared++;
    }
    assert.ok(compared > 800);
  });
}

const LAB = join(ROOT, 'data', 'raw', 'labeling');
test('frozen v1 gives round 1 the verdicts it measured (items shorter than the 2,500-character cut)', { skip: !existsSync(join(LAB, 'verdicts.json')) && 'labels are git-ignored' }, () => {
  const verdicts = JSON.parse(readFileSync(join(LAB, 'verdicts.json'), 'utf8')).rows;
  const items = ['items-1.jsonl', 'items-2.jsonl'].flatMap((f) => jsonl(join(LAB, f)));
  const whole = items.filter((x) => x.description.length < 2500);
  assert.ok(whole.length > 200, `${whole.length} whole items`); // 242 of 280 were shown whole
  for (const x of whole) assert.equal(FROZEN.v1.scoreVideo(x.title, refang(x.description)).score, verdicts[x.id].score, x.id);
});

// A fresh clone has none of the private data (data/runs-private and data/raw are git-ignored). The README's analysis and
// evaluation commands must still exit cleanly there, and must not change a single published file: a judge who tries
// them must not end up with a dirty tree or with numbers missing from claims.json.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const DAY = 864e5;

/** What a clone holds and the scripts read: the code and the published data, without the private folders. */
function cleanCopy(): string {
  const dir = mkdtempSync(join(tmpdir(), 'baitline-clone-'));
  for (const p of ['package.json', 'src', 'census', 'analysis', 'docs']) cpSync(join(ROOT, p), join(dir, p), { recursive: true });
  cpSync(join(ROOT, 'data', 'public'), join(dir, 'data', 'public'), { recursive: true });
  return dir;
}

/** Every published JSON file, parsed, and docs/EVALUATION.md (which evaluate.ts writes), whatever the line endings. */
function published(dir: string): Map<string, unknown> {
  const pub = join(dir, 'data', 'public');
  const files = new Map<string, unknown>();
  for (const f of readdirSync(pub).filter((f) => f.endsWith('.json')).sort()) files.set(f, JSON.parse(readFileSync(join(pub, f), 'utf8')));
  files.set('docs/EVALUATION.md', readFileSync(join(dir, 'docs', 'EVALUATION.md'), 'utf8').replace(/\r\n/g, '\n'));
  return files;
}

test('on a fresh clone, npm run evaluate and npm run analysis exit cleanly and change no published file', () => {
  const dir = cleanCopy();
  try {
    const before = published(dir);
    const run = (script: string) => spawnSync(process.execPath, [join('analysis', script)], { cwd: dir, encoding: 'utf8' });
    const evaluate = run('evaluate.ts');
    assert.equal(evaluate.status, 0, `evaluate.ts exited ${evaluate.status}: ${evaluate.stderr}`);
    // the scripts of npm run analysis, in its order
    for (const script of ['history.ts', 'survival.ts', 'network.ts', 'week.ts', 'claims.ts']) {
      const r = run(script);
      assert.equal(r.status, 0, `${script} exited ${r.status}: ${r.stderr}`);
    }
    const after = published(dir);
    assert.deepEqual([...after.keys()], [...before.keys()], 'a published file appeared or disappeared');
    // network.json and week.json are emptied on purpose once they are 30 days older than the last run file (docs/DATA.md)
    const expired = (f: string) =>
      ['network.json', 'week.json'].includes(f) && Date.now() - Date.parse((before.get(f) as { generatedAt?: string } | null)?.generatedAt ?? '') > 30 * DAY;
    for (const [f, content] of before) if (!expired(f)) assert.deepEqual(after.get(f), content, `${f} changed`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

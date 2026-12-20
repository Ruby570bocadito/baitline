// Atomic writes: a file is replaced whole or not at all, and a failed batch replaces nothing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readJson, writeFileAtomic, writeFilesAtomic, writeJsonAtomic } from '../census/files.ts';

test('writes a new file and replaces an existing one, leaving no temp file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'baitline-atomic-'));
  try {
    const p = join(dir, 'sub', 'latest.json');
    writeFileAtomic(p, '{"a":1}');
    writeJsonAtomic(p, { a: 2 }, 1);
    assert.deepEqual(readJson(p), { a: 2 });
    assert.deepEqual(readdirSync(join(dir, 'sub')), ['latest.json']);
    assert.deepEqual(readJson(join(dir, 'missing.json'), { none: true }), { none: true });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('if one file of a batch cannot be written, no file is replaced and no temp file is left', () => {
  const dir = mkdtempSync(join(tmpdir(), 'baitline-atomic-'));
  try {
    writeFileSync(join(dir, 'tracker.json'), 'old tracker');
    writeFileSync(join(dir, 'blocker'), 'a file where a folder should be');
    assert.throws(() =>
      writeFilesAtomic([
        { path: join(dir, 'tracker.json'), data: 'new tracker' },
        { path: join(dir, 'blocker', 'latest.json'), data: 'new latest' },
      ]),
    );
    assert.equal(readFileSync(join(dir, 'tracker.json'), 'utf8'), 'old tracker');
    assert.deepEqual(readdirSync(dir).sort(), ['blocker', 'tracker.json']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// Everything under data/public/ will be public. It must never contain a clickable link or a raw description.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const DIR = join(import.meta.dirname, '..', 'data', 'public');

function files(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : [p];
  });
}

test('published data has no live links and no descriptions', () => {
  for (const f of files(DIR)) {
    const text = readFileSync(f, 'utf8');
    assert.doesNotMatch(text, /\bhttps?:\/\//i, `${f} contains a live link`);
    assert.doesNotMatch(text, /"description"/, `${f} contains a raw description`);
  }
});

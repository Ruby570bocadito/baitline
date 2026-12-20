// Titles are the only free text Baitline publishes. Every title in data/public/ must already be defanged: running the
// defanger on it again changes nothing (no live link, no bare domain).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { defangTitle } from '../census/lib.ts';

const PUB = join(import.meta.dirname, '..', 'data', 'public');

test('titles in published run files are defanged', () => {
  const dir = join(PUB, 'runs');
  for (const f of existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.json')) : []) {
    for (const v of JSON.parse(readFileSync(join(dir, f), 'utf8')).videos) {
      if (v.title !== undefined) assert.equal(defangTitle(v.title), v.title, `${f} ${v.id}`);
    }
  }
});

test('the lure of the week has a defanged title and no link', () => {
  const p = join(PUB, 'week.json');
  if (!existsSync(p)) return;
  const week = JSON.parse(readFileSync(p, 'utf8'));
  if (week.lure?.title) assert.equal(defangTitle(week.lure.title), week.lure.title);
  for (const h of week.lure?.downloadLink?.hosts ?? []) assert.ok(!h.replaceAll('[.]', '').includes('.'), `${h} is not defanged`);
});

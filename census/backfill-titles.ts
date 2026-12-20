// Adds the defanged title to the rows of a run file written before titles were stored, from the git-ignored raw
// export of the same run (BAITLINE_RAW=1). Only titles are copied: never a description, never a link.
//
//   node census/backfill-titles.ts data/runs-private/<run>.json data/raw/<run>.jsonl
//
// Rows that already have a title are left alone, so running it twice changes nothing.

import { readFileSync } from 'node:fs';
import { defangTitle } from './lib.ts';
import { writeFileAtomic } from './files.ts';

const [runPath, rawPath] = process.argv.slice(2);
if (!runPath || !rawPath) throw new Error('usage: node census/backfill-titles.ts <run.json> <raw.jsonl>');

const run = JSON.parse(readFileSync(runPath, 'utf8'));
const titles = new Map<string, string>(
  readFileSync(rawPath, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l))
    .map((r) => [r.id, r.title]),
);

let added = 0;
// Rebuild each row with the title right after the id, the order new runs use.
run.videos = run.videos.map((v: any) => {
  if (typeof v.title === 'string' || !titles.has(v.id)) return v;
  added++;
  const { id, ...rest } = v;
  return { id, title: defangTitle(titles.get(v.id)!), ...rest };
});
writeFileAtomic(runPath, JSON.stringify(run));
const missing = run.videos.filter((v: any) => typeof v.title !== 'string').length;
console.log(`titles added: ${added} · rows still without a title: ${missing} of ${run.videos.length}`);

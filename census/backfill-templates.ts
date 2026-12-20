// Adds the template fingerprint (census/templates.ts) to the rows of a private run file written before the census kept
// one, from the git-ignored raw export of the same run (BAITLINE_RAW=1). Only fingerprints are written: never a
// description, a word of one, or a link; nothing from the raw export is printed.
//
//   node census/backfill-templates.ts data/runs-private/<run>.json data/raw/<run>.jsonl
//
// Rows that already have a template field are left alone, so running it twice changes nothing. The raw export holds
// defanged descriptions; the fingerprint drops links in either form, so it matches what the census computes itself.

import { readFileSync } from 'node:fs';
import { writeFileAtomic } from './files.ts';
import { templateFingerprint } from './templates.ts';

const [runPath, rawPath] = process.argv.slice(2);
if (!runPath || !rawPath) throw new Error('usage: node census/backfill-templates.ts <run.json> <raw.jsonl>');

const run = JSON.parse(readFileSync(runPath, 'utf8'));
const descriptions = new Map<string, string>();
for (const line of readFileSync(rawPath, 'utf8').split('\n')) {
  if (!line.trim()) continue;
  const r = JSON.parse(line);
  if (typeof r?.id === 'string' && typeof r?.description === 'string') descriptions.set(r.id, r.description);
}

let added = 0;
let missing = 0;
run.videos = run.videos.map((v: any) => {
  if ('template' in v) return v;
  const description = descriptions.get(v.id);
  if (description === undefined) {
    missing++;
    return v;
  }
  added++;
  return { ...v, template: templateFingerprint(description) };
});
writeFileAtomic(runPath, JSON.stringify(run));
const withPrint = run.videos.filter((v: any) => typeof v.template === 'string').length;
console.log(`templates added to ${added} rows · ${withPrint} rows have a fingerprint · ${missing} rows not in the raw export`);

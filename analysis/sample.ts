// Draws the stratified sample that two annotators label without seeing Baitline's score.
// Strata come from one census run: Baitline "lure", "suspicious", "clean", and the control group of legit tutorials.
// Output (git-ignored, data/raw/labeling/): items-<n>.jsonl in a shuffled order with no score or stratum, and
// key.json with the stratum of each id, used later to weight the evaluation.
//
//   node analysis/sample.ts data/public/runs/<run>.json data/raw/<run>.jsonl

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [runPath, rawPath] = process.argv.slice(2);
if (!runPath || !rawPath) throw new Error('usage: node analysis/sample.ts <run.json> <raw.jsonl>');

const PER_STRATUM = { lure: 80, suspicious: 80, clean: 60, control: 60 } as const;
type Stratum = keyof typeof PER_STRATUM;

// Small deterministic PRNG (mulberry32) so the sample can be re-drawn exactly.
function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const shuffle = <T>(a: T[], r: () => number) => {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
};

const run = JSON.parse(readFileSync(runPath, 'utf8'));
const raw = new Map(
  readFileSync(rawPath, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l))
    .map((r) => [r.id, r]),
);

const strata: Record<Stratum, string[]> = { lure: [], suspicious: [], clean: [], control: [] };
for (const v of run.videos) {
  if (!raw.has(v.id)) continue;
  strata[v.group === 'control' ? 'control' : (v.verdict as Stratum)].push(v.id);
}

const r = rng(20261220);
const key: Record<string, { stratum: Stratum; stratumSize: number; sampled: number }> = {};
const picked: string[] = [];
for (const s of Object.keys(PER_STRATUM) as Stratum[]) {
  const ids = shuffle(strata[s], r).slice(0, PER_STRATUM[s]);
  for (const id of ids) key[id] = { stratum: s, stratumSize: strata[s].length, sampled: ids.length };
  picked.push(...ids);
}

const order = shuffle(picked, r);
const out = join('data', 'raw', 'labeling');
mkdirSync(out, { recursive: true });
const half = Math.ceil(order.length / 2);
for (const [i, ids] of [order.slice(0, half), order.slice(half)].entries()) {
  const lines = ids.map((id) => {
    const x = raw.get(id)!;
    return JSON.stringify({ id, title: x.title, description: x.description.slice(0, 2500) });
  });
  writeFileSync(join(out, `items-${i + 1}.jsonl`), lines.join('\n'));
}
writeFileSync(join(out, 'key.json'), JSON.stringify({ run: runPath, perStratum: PER_STRATUM, key }, null, 1));
console.log(
  Object.entries(strata)
    .map(([s, ids]) => `${s}: ${ids.length} → ${Math.min(ids.length, PER_STRATUM[s as Stratum])}`)
    .join(' · '),
  `· total ${order.length}`,
);

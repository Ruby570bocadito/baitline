// Builds the batch a human labels blind: every disputed video of round 1 plus a random sample of the other labelled
// videos (to measure how often the AI annotators agree with a person), shuffled, with no score, stratum or AI label.
//   node dev/human-batch.mjs [extra=100]  →  data/raw/labeling/human/batch-1.jsonl (git-ignored)
// Label it in dev/label.html (open the file from your disk; nothing is uploaded) and save the result as
// data/raw/labeling/human-1.jsonl, which analysis/evaluate.ts reads.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const LAB = join('data', 'raw', 'labeling');
const extra = Number(process.argv[2] ?? 100);
const jsonl = (f) => readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));

const items = new Map();
for (const f of readdirSync(LAB).filter((f) => /^items-\d+\.jsonl$/.test(f))) for (const x of jsonl(join(LAB, f))) items.set(x.id, x);
const disputed = existsSync(join(LAB, 'disputed.jsonl')) ? jsonl(join(LAB, 'disputed.jsonl')).map((d) => d.id) : [];

// Deterministic shuffle (mulberry32), so the batch can be rebuilt exactly.
let seed = 20261221;
const rnd = () => {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const shuffle = (a) => {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
};

const others = shuffle([...items.keys()].filter((id) => !disputed.includes(id))).slice(0, extra);
const batch = shuffle([...disputed, ...others]).map((id) => {
  const x = items.get(id);
  return { id, title: x.title, description: x.description };
});
mkdirSync(join(LAB, 'human'), { recursive: true });
writeFileSync(join(LAB, 'human', 'batch-1.jsonl'), batch.map((b) => JSON.stringify(b)).join('\n'));
writeFileSync(join(LAB, 'human', 'batch-1-key.json'), JSON.stringify({ disputed, others }, null, 1));
console.log(`batch of ${batch.length} videos (${disputed.length} disputed + ${others.length} others) → ${join(LAB, 'human', 'batch-1.jsonl')}`);

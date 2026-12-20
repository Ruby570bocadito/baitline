// Builds the batch a person labels blind for round 1: every video the two AI annotators left undecided (they disagreed,
// or both said "unclear"), the videos whose text speaks to AI readers (the AI annotators may have been swayed by it),
// then a random sample of the other labelled videos up to the batch size, to measure how often the AI consensus agrees
// with a person. Shuffled, with no score, stratum, verdict or AI label: only id, title and the description the AI
// annotators read.
//
//   node dev/human-batch.mjs [--size 126] [--lab data/raw/labeling]
//     → data/raw/labeling/human/batch-1.jsonl (replaced) and batch-1-key.json next to it (git-ignored)
//
// Label it in dev/label.html (open the file from your disk; nothing is uploaded) and save the result as
// data/raw/labeling/human-1.jsonl, which analysis/evaluate.ts reads. The key file says which videos are which: the
// person labelling must not open it.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { FROZEN } from '../analysis/frozen/index.ts';

const args = process.argv.slice(2);
const opt = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const LAB = opt('--lab', join('data', 'raw', 'labeling'));
const SIZE = Number(opt('--size', 126));
const SEED = 20261221;

if (!existsSync(join(LAB, 'key.json'))) {
  console.log(`no private labels on this machine: ${LAB.replaceAll('\\', '/')} is git-ignored; no batch to build`);
  process.exit(0);
}

const jsonl = (f) => readFileSync(f, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l));
const labels = (who) => {
  const m = new Map();
  for (const f of readdirSync(LAB).filter((f) => f.startsWith(`labels-${who}-`) && f.endsWith('.jsonl')).sort()) for (const x of jsonl(join(LAB, f))) m.set(x.id, x.label);
  return m;
};
const A = labels('A');
const B = labels('B');
const key = JSON.parse(readFileSync(join(LAB, 'key.json'), 'utf8')).key;
const items = new Map();
for (const f of readdirSync(LAB).filter((f) => /^items-\d+\.jsonl$/.test(f)).sort()) for (const x of jsonl(join(LAB, f))) items.set(x.id, x);

// The sentences addressed to AI readers, as the frozen v2.2 talks_to_ai signal finds them (any title): the same test
// analysis/evaluate-lib.ts uses.
const AI_READER = FROZEN['v2.2'].SIGNALS.find((s) => s.id === 'talks_to_ai').marks.map((re) => new RegExp(re.source, re.flags.replace('g', '')));

const ids = [...items.keys()].filter((id) => A.has(id) && B.has(id) && key[id]);
const disputed = ids.filter((id) => A.get(id) !== B.get(id));
const bothUnclear = ids.filter((id) => A.get(id) === 'unclear' && B.get(id) === 'unclear');
const aiAddressed = ids.filter((id) => AI_READER.some((re) => re.test(`${items.get(id).title}\n${items.get(id).description}`)));
const must = [...new Set([...disputed, ...bothUnclear, ...aiAddressed])];
if (must.length > SIZE) throw new Error(`${must.length} videos must be in the batch, more than --size ${SIZE}`);

// Deterministic shuffle (mulberry32), so the batch can be rebuilt exactly.
let seed = SEED;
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

const others = shuffle(ids.filter((id) => !must.includes(id)).sort()).slice(0, SIZE - must.length);
const order = shuffle([...must, ...others].sort());
const batch = order.map((id) => JSON.stringify({ id, title: items.get(id).title, description: items.get(id).description })).join('\n');

const undecidedCensus = must.filter((id) => key[id].stratum !== 'control' && (A.get(id) !== B.get(id) || A.get(id) === 'unclear'));
mkdirSync(join(LAB, 'human'), { recursive: true });
writeFileSync(join(LAB, 'human', 'batch-1.jsonl'), batch);
writeFileSync(
  join(LAB, 'human', 'batch-1-key.json'),
  JSON.stringify(
    {
      built: 'dev/human-batch.mjs',
      seed: SEED,
      size: order.length,
      sha256: createHash('sha256').update(batch).digest('hex'),
      // Why each video is in the batch. A video can be in more than one list.
      disputed,
      bothUnclear,
      aiAddressed,
      undecidedCensus: undecidedCensus.length,
      others,
    },
    null,
    1,
  ),
);
console.log(
  `batch of ${order.length} videos → ${join(LAB, 'human', 'batch-1.jsonl')}: ${disputed.length} disagreements, ${bothUnclear.length} both "unclear", ${aiAddressed.length} with text for AI readers (${must.length} distinct, ${undecidedCensus.length} of them undecided census videos) + ${others.length} at random`,
);

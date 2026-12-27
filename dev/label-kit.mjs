// The page each annotator of round 2 gets: one HTML file to open, with 15 round-1 videos to practise on (each answer and
// its reason shown), a 10-video check, and the videos of the round, in that annotator's own order (docs/ROUND2.md). It
// needs no server and sends nothing anywhere.
//
//   node dev/label-kit.mjs --out <folder outside the repository> [--items <folder `round2.ts draw` wrote the items to>]
//     → etiquetar-A.html and etiquetar-B.html; without --items, practica.html alone (nothing of round 2 is needed)
//   node dev/label-kit.mjs --out <folder outside the repository> --settle <folder `round2.ts settle` wrote to>
//     → decidir.html, for a third person: the videos the two labelled differently, with both answers and not whose each is
//
// Everything inside comes from the private labelling folder, so the output holds videos' texts (every link defanged): for
// the annotators only, never in the repository, and to be deleted with the rest of the round's texts.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defangAll, hasLink } from '../analysis/round2-lib.ts';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2);
const opt = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
const OUT = opt('--out');
const ITEMS = opt('--items');
const SETTLE = opt('--settle');
const LAB = opt('--lab') ?? join(ROOT, 'data', 'raw', 'labeling');
const TRAINING = join(LAB, 'round-2-training.json');

if (!OUT) throw new Error('usage: node dev/label-kit.mjs --out <folder outside the repository> [--items <items folder>]');
if (!relative(resolve(ROOT), resolve(OUT)).startsWith('..')) throw new Error('--out must be outside the repository: the page holds videos\u2019 texts');
if (!existsSync(TRAINING)) {
  console.log('no private labels on this machine: data/raw/labeling is git-ignored; no page to build');
  process.exit(0);
}

const jsonl = (f) => readFileSync(f, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l));
const earlier = new Map([...jsonl(join(LAB, 'items-1.jsonl')), ...jsonl(join(LAB, 'items-2.jsonl'))].map((x) => [x.id, x]));
const safe = (text) => {
  const t = defangAll(text ?? '');
  if (hasLink(t)) throw new Error('a text still holds something that could become a link');
  return t;
};
const training = JSON.parse(readFileSync(TRAINING, 'utf8'));
// Without their ids: nothing here needs them. The videos of the round keep theirs, which the labels file is made of.
const solved = (list) => list.map(({ id, label, why }) => ({ title: safe(earlier.get(id).title), description: safe(earlier.get(id).description), label, why }));
const page = readFileSync(join(ROOT, 'dev', 'label.html'), 'utf8');
const write = (name, kit) => {
  const json = JSON.stringify(kit).replace(/</g, '\\u003c');
  if (page.split('<!-- kit -->').length !== 2) throw new Error('dev/label.html has no place for the videos');
  writeFileSync(join(OUT, name), page.replace('<!-- kit -->', () => `<script type="application/json" id="kit">${json}</script>`));
  console.log(`${name}: ${kit.practice.length} to practise, ${kit.check.length} in the check, ${kit.items.length} to label`);
};

mkdirSync(OUT, { recursive: true });
const practice = solved(training.practice);
const check = solved(training.check);
if (SETTLE) {
  const items = jsonl(join(SETTLE, 'items-settle.jsonl')).map(({ id, title, description, labels }) => ({ id, title: safe(title), description: safe(description), labels }));
  write('decidir.html', { id: 'round-2-settle', file: 'adjudicated.json', practice, check, items });
} else if (!ITEMS) write('practica.html', { id: 'round-2-practice', file: '', practice, check, items: [] });
else {
  for (const [who, file] of [['A', 'items.jsonl'], ['B', 'items-order-2.jsonl']]) {
    const items = jsonl(join(ITEMS, file)).map(({ id, title, description }) => ({ id, title: safe(title), description: safe(description) }));
    write(`etiquetar-${who}.html`, { id: `round-2-${who}`, file: `labels-${who}-1.jsonl`, practice, check, items });
  }
}

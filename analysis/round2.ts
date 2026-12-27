// Round 2: the blind sample pre-registered in docs/ROUND2.md. Logic in analysis/round2-lib.ts.
//
//   node analysis/round2.ts check
//       Dry run on the private run: eligible videos per stratum, exclusions, near-duplicates of round-1 items, and
//       whether the frozen signal sets reproduce the run's verdicts. Uses a throwaway seed, prints counts only, writes
//       nothing.
//   node analysis/round2.ts seed [--seed-file <file outside the repository>]
//       Once: a secret 256-bit seed, saved outside the repository (never overwritten), and its SHA-256. Write the hash
//       into docs/ROUND2.md, commit and publish that commit before drawing.
//   node analysis/round2.ts draw --seed-file <file> --items-out <folder outside the repository> [--exclude-ids <json>]…
//       The draw. Refuses unless the seed's SHA-256 is in docs/ROUND2.md as committed (git HEAD). Writes the key,
//       Baitline's verdicts under both frozen sets, the channels and the items to data/raw/labeling/round-2/
//       (git-ignored), and the items alone, with the codebook and instructions, to the items-out folder for the
//       annotators.
//   node analysis/round2.ts settle --out <folder outside the repository>
//       When both people have finished (labels-A-*.jsonl and labels-B-*.jsonl in data/raw/labeling/round-2/): checks that
//       both files are complete, prints their SHA-256 to commit, and writes the videos they labelled differently for the
//       person who settles them (dev/label-kit.mjs --settle makes the page). It says how many there are and nothing else:
//       no result may be seen before every label is final, so analysis/evaluate.ts must not run until then.
//
// Inputs (private, git-ignored): data/runs-private/2026-12-20T1529.json and data/raw/2026-12-20T1529.jsonl. The raw
// export holds descriptions and links: no link is ever printed, opened or written; items are defanged. Without the
// private files the script says so in one line and changes nothing.

import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { writeFileAtomic } from '../census/files.ts';
import { LABELLING, STRATA, channelSnapshot, earlierRounds, idsInRound, roundDir, type Stratum } from './sample-lib.ts';
import {
  ROUND_2_PER_STRATUM,
  ROUND_2_SETS,
  ROUND_2_THRESHOLDS,
  TEMPLATE_CHARS,
  TEMPLATE_JACCARD,
  aiPrompt,
  blindItems,
  completeLabels,
  disagreements,
  drawRound2,
  hasLink,
  publishedSeedHash,
  seededStream,
  sha256,
  type RawRow,
  type RunRow,
} from './round2-lib.ts';

const ROUND = 2;
const args = process.argv.slice(2);
const command = args[0];
const opt = (name: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const all = (name: string) => args.flatMap((a, i) => (a === name && args[i + 1] ? [args[i + 1]] : []));
const RUN = opt('--run') ?? join('data', 'runs-private', '2026-12-20T1529.json');
const RAW = opt('--raw') ?? join('data', 'raw', '2026-12-20T1529.jsonl');
const DOC = join('docs', 'ROUND2.md');
const REPO = resolve('.');
const outside = (p: string) => relative(REPO, resolve(p)).startsWith('..');

if (!['check', 'seed', 'draw', 'settle'].includes(command)) {
  console.log('usage: node analysis/round2.ts check | seed [--seed-file <file>] | draw --seed-file <file> --items-out <folder> [--exclude-ids <json>]... | settle --out <folder>');
  process.exit(command ? 1 : 0);
}

if (command === 'seed') {
  const file = opt('--seed-file') ?? join(homedir(), '.baitline', 'round-2.seed');
  if (!outside(file)) throw new Error(`keep the seed outside the repository: ${file}`);
  if (existsSync(file)) throw new Error(`${file} exists: the seed is made once. Its SHA-256 is ${sha256(readFileSync(file, 'utf8').trim())}`);
  const seed = randomBytes(32).toString('hex');
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${seed}\n`, { flag: 'wx' });
  console.log(`secret seed saved to ${file} (keep it private until the labels are frozen)`);
  console.log(`Seed SHA-256: \`${sha256(seed)}\``);
  console.log(`next: put that line in ${DOC} ("Seed commitment"), commit and publish the commit, then run "draw"`);
  process.exit(0);
}

if (command === 'settle') {
  const dir = roundDir(ROUND);
  if (!existsSync(join(dir, 'key.json'))) {
    console.log('no private data on this machine (round 2 is not drawn here): data/raw is git-ignored; nothing to settle');
    process.exit(0);
  }
  const out = opt('--out');
  if (!out) throw new Error('settle needs --out <folder outside the repository>');
  if (!outside(out)) throw new Error(`the folder must be outside the repository: ${out}`);
  const lines = (f: string) => readFileSync(join(dir, f), 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l));
  const files = readdirSync(dir).sort();
  const items = files.filter((f) => /^items-\d+\.jsonl$/.test(f)).flatMap(lines);
  const ids = items.map((x) => x.id as string);
  const read = (who: string) => {
    const mine = files.filter((f) => f.startsWith(`labels-${who}-`) && f.endsWith('.jsonl'));
    if (!mine.length) throw new Error(`no labels-${who}-*.jsonl in ${dir} yet`);
    return { files: mine, labels: completeLabels(who, ids, mine.flatMap(lines)) };
  };
  const [a, b] = [read('A'), read('B')];
  const open = disagreements(items, a.labels, b.labels);
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'items-settle.jsonl'), open.map((x) => JSON.stringify(x)).join('\n'));
  console.log(`both people labelled the ${ids.length} videos; they differ on ${open.length}, now in ${join(out, 'items-settle.jsonl')}`);
  for (const f of [...a.files, ...b.files]) console.log(`${f} SHA-256: \`${sha256(readFileSync(join(dir, f)))}\``);
  console.log('next: node dev/label-kit.mjs --settle <that folder> --out <another folder outside the repository>; put the adjudicated.json it gives in the round folder. Do not evaluate before that');
  process.exit(0);
}

// check and draw need the private run.
const missing = [RUN, RAW].filter((p) => !existsSync(p));
if (missing.length) {
  console.log(`no private data on this machine (${missing.join(', ')}): data/raw and data/runs-private are git-ignored; nothing to ${command}`);
  process.exit(0);
}

const run = JSON.parse(readFileSync(RUN, 'utf8'));
const raw = new Map<string, RawRow>(
  readFileSync(RAW, 'utf8')
    .split('\n')
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l))
    .map((x) => [x.id, { id: x.id, title: x.title, description: x.description }]),
);
const readJsonl = (f: string) => readFileSync(f, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l));

// Exclusions: every video an earlier round used, the videos the threshold was set on (premise-ids.json, kept with round
// 1), and any --exclude-ids file (a JSON list of ids, or {"ids": [...]}).
const earlier = earlierRounds(ROUND);
const exclude = new Set<string>();
for (const d of earlier) for (const id of idsInRound(d)) exclude.add(id);
const fromRounds = exclude.size;
const extraFiles = [join(LABELLING, 'premise-ids.json'), ...all('--exclude-ids')].filter((f, i, a) => existsSync(f) && a.indexOf(f) === i);
for (const f of extraFiles) {
  const j = JSON.parse(readFileSync(f, 'utf8'));
  for (const id of Array.isArray(j) ? j : (j.ids ?? [])) exclude.add(id);
}
// The earlier rounds' items, for near-duplicate templates.
const earlierItems = new Map<string, string>();
for (const d of earlier) {
  for (const f of ['items-1.jsonl', 'items-2.jsonl']) if (existsSync(join(d, f))) for (const x of readJsonl(join(d, f))) earlierItems.set(x.id, x.description ?? '');
}

const rows: RunRow[] = run.videos;
const inRun = new Set(rows.map((r) => r.id));
const draw = (seedHex: string) => drawRound2({ rows, raw, exclude, earlierItems, seedHex });

if (command === 'check') {
  const d = draw(randomBytes(32).toString('hex'));
  const items = blindItems(d.order, raw);
  console.log(`run ${run.generatedAt} · signal set of the run ${run.signalSet} · frozen ${d.sets.join(' and ')}`);
  console.log(`frozen ${d.sets[0]} reproduces the run's verdicts on ${d.reproduced} of ${d.compared} videos`);
  console.log(`excluded: ${[...exclude].filter((id) => inRun.has(id)).length} videos of this run (${fromRounds} ids used by earlier rounds; files ${extraFiles.join(', ') || 'none'})`);
  console.log(`eligible after exclusions: ${STRATA.map((s) => `${s} ${d.eligible[s]}`).join(' · ')} → sampled ${STRATA.map((s) => `${s} ${Math.min(d.eligible[s], ROUND_2_PER_STRATUM[s])}`).join(' · ')}`);
  console.log(`near-duplicates of a round-1 item (Jaccard ≥ ${TEMPLATE_JACCARD}), eligible videos: ${STRATA.map((s) => `${s} ${d.similarPerStratum[s]}`).join(' · ')}`);
  console.log(`a throwaway draw would tag ${Object.values(d.key).filter((k) => k.similarToEarlier).length} of ${d.order.length} sampled videos · items with a link left: ${items.filter((l) => hasLink(l)).length}`);
  process.exit(0);
}

// draw
const seedFile = opt('--seed-file');
const itemsOut = opt('--items-out');
if (!seedFile || !itemsOut) throw new Error('draw needs --seed-file <file> and --items-out <folder outside the repository>');
if (!outside(itemsOut)) throw new Error(`the annotators' folder must be outside the repository: ${itemsOut}`);
const seed = readFileSync(seedFile, 'utf8').trim();
const hash = sha256(seed);
// The hash must be in docs/ROUND2.md as committed: pre-registered, then drawn.
let committed: string;
try {
  committed = execFileSync('git', ['show', `HEAD:${DOC.replaceAll('\\', '/')}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
} catch {
  throw new Error(`${DOC} is not committed: commit it, with the seed's SHA-256, and publish the commit before drawing`);
}
const published = publishedSeedHash(committed);
if (published !== hash) {
  throw new Error(
    published
      ? `the seed in ${seedFile} does not match the SHA-256 committed in ${DOC}`
      : `${DOC} (as committed) has no seed hash yet: write "Seed SHA-256: \`${hash}\`", commit and publish, then draw`,
  );
}
const out = roundDir(ROUND);
if (existsSync(join(out, 'key.json')) && !args.includes('--force')) throw new Error(`${join(out, 'key.json')} exists: round 2 is already drawn`);

const d = draw(seed);
const items = blindItems(d.order, raw);
if (items.some((l) => hasLink(l))) throw new Error('an item still holds a link after defanging: nothing written');
const half = Math.ceil(items.length / 2);
const files = { 'items-1.jsonl': items.slice(0, half).join('\n'), 'items-2.jsonl': items.slice(half).join('\n') };
const stream = seededStream(`${seed}:order-2`);
const order2 = [...items];
for (let i = order2.length - 1; i > 0; i--) {
  const j = Math.floor(stream() * (i + 1));
  [order2[i], order2[j]] = [order2[j], order2[i]];
}
const blind = { 'items.jsonl': items.join('\n'), 'items-order-2.jsonl': order2.join('\n') };
const codebook = readFileSync(join('docs', 'CODEBOOK.md'), 'utf8');

const key = {
  run: RUN.replaceAll('\\', '/'),
  round: ROUND,
  seedSha256: hash,
  drawnAt: new Date().toISOString(),
  perStratum: ROUND_2_PER_STRATUM,
  // Operating points and signal sets fixed before any label existed (docs/ROUND2.md).
  thresholds: ROUND_2_THRESHOLDS,
  signalSets: d.sets,
  primary: 'newTemplates',
  frozen: Object.fromEntries(d.sets.map((s) => [s, sha256(readFileSync(join('analysis', 'frozen', s, 'signals.ts')))])),
  excluded: {
    rounds: earlier.map((x) => x.replaceAll('\\', '/')),
    files: extraFiles.map((x) => x.replaceAll('\\', '/')),
    ids: [...exclude].filter((id) => inRun.has(id)).length,
    perStratum: d.excluded,
  },
  templates: {
    rule: `near-duplicate of an earlier round's item: Jaccard of word 5-shingles ≥ ${TEMPLATE_JACCARD} on the first ${TEMPLATE_CHARS} characters`,
    eligiblePerStratum: d.similarPerStratum,
  },
  inputs: { runSha256: sha256(readFileSync(RUN)), rawSha256: sha256(readFileSync(RAW)) },
  items: Object.fromEntries([...Object.entries(files), ...Object.entries(blind)].map(([f, data]) => [f, sha256(data)])),
  provenance: {
    measured: `two frozen signal sets on the same videos, ${d.sets.join(' (shipped at drawing time) and ')} (measured by round 1), each at ${ROUND_2_THRESHOLDS.map((t) => `${t} or more signals`).join(' and ')} (since v3.0 one strong signal, a command to paste, counts as two)`,
    thresholdOrigin: 'the operating points and the signal sets were fixed in docs/ROUND2.md, committed with the seed hash before the sample was drawn; no operating point is chosen after seeing round-2 labels',
    tuning: `${d.sets[0]} was written partly from round 1's errors: round 2 shares no video with round 1 or with the premise check, and descriptions that are near-duplicates of round-1 items are tagged so the primary estimate leaves them out`,
    shipsNow: 'the extension shows a warning at 2 or more signals (one strong signal counts as two) and a caution note at 1: both are pre-registered operating points of this round',
  },
  key: d.key,
};
const verdicts = { run: key.run, generatedAt: run.generatedAt, signalSet: d.sets[0], signalSets: d.sets, rows: d.verdicts };

mkdirSync(out, { recursive: true });
writeFileAtomic(join(out, 'key.json'), JSON.stringify(key, null, 1));
writeFileAtomic(join(out, 'verdicts.json'), JSON.stringify(verdicts));
writeFileAtomic(join(out, 'channels.json'), JSON.stringify(channelSnapshot(run, key.run, d.order)));
for (const [f, data] of Object.entries(files)) writeFileAtomic(join(out, f), data);

mkdirSync(itemsOut, { recursive: true });
for (const [f, data] of Object.entries(blind)) writeFileSync(join(itemsOut, f), data);
writeFileSync(join(itemsOut, 'CODEBOOK.md'), codebook);
writeFileSync(
  join(itemsOut, 'README.txt'),
  [
    'Baitline, round 2: blind labelling.',
    '',
    `${items.length} YouTube videos (title and description only; every link is defanged). Read CODEBOOK.md first.`,
    'Label each video lure, legit or unclear from its text alone. Do not search for the videos, do not open or rebuild any',
    'link, do not use the Baitline extension, and do not talk about the videos with the other annotators.',
    '',
    'People: open the page made for you by node dev/label-kit.mjs --items <this folder> (etiquetar-A.html for the first',
    'annotator, etiquetar-B.html for the second: the practice, the check and the videos in one file), and send back the',
    'file it gives you. One line per video: {"id": "...", "label": "lure|legit|unclear", "why": "max 12 words"}.',
    '',
    'AI models: one request per video, no tools and no file access, temperature 0; the prompt is ai-prompt-template.txt',
    'with the video in the quoted block. Record the model id and the prompt hash.',
    '',
    `Items SHA-256: ${sha256(blind['items.jsonl'])}`,
  ].join('\n'),
);
writeFileSync(join(itemsOut, 'ai-prompt-template.txt'), aiPrompt(codebook, { id: '<id>', title: '<title>', description: '<description>' }));

console.log(`round 2 drawn → ${out} (key, verdicts under ${d.sets.join(' and ')}, channels, items) and ${itemsOut} (items only)`);
console.log(`sampled ${STRATA.map((s: Stratum) => `${s} ${Object.values(d.key).filter((k) => k.stratum === s).length}`).join(' · ')} · near-duplicates of round 1: ${Object.values(d.key).filter((k) => k.similarToEarlier).length}`);
console.log(`frozen ${d.sets[0]} reproduces the run on ${d.reproduced} of ${d.compared} videos · write ${join(out, 'annotators.json')} (who labelled, and how the items reached them)`);

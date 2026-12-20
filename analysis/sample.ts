// Draws the stratified sample that two annotators label without seeing Baitline's score.
// Strata come from one census run: Baitline "lure", "suspicious", "clean", and the control group of legit tutorials.
// Output (git-ignored): items-<n>.jsonl in a shuffled order with no score or stratum; key.json with the stratum of
// each id, used later to weight the evaluation; verdicts.json with Baitline's verdict for each sampled id and
// channels.json with a salted key of each sampled video's channel (the evaluation's bootstrap resamples channels), so
// the round can still be evaluated once the run file is deleted by the 30-day retention.
//
// Blinding: the annotators must get the items-*.jsonl files only. Round 1 kept them in the same folder as the key, so
// its blinding rested on instructions; hand over the items alone (pasted, or copied to a folder with nothing else) and
// write how into the round's annotators.json ({"A": "...", "B": "...", "blinding": "..."}), which the report prints.
//
//   node analysis/sample.ts <run.json> <raw.jsonl>                  round 1 (data/raw/labeling/; already drawn)
//   node analysis/sample.ts <run.json> <raw.jsonl> --round 2        a new round in data/raw/labeling/round-2/
//        [--exclude <round folder>]… [--seed <n>] [--force]
//
// A new round leaves out every video already used by an earlier round (and any --exclude folder), so its sample is
// new to the annotators. It also records, before any label exists, the operating points it will report as results
// (2 or more signals, and 1 or more signals, the exploratory point of round 1). An existing round is never
// overwritten unless --force is given.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { writeFileAtomic } from '../census/files.ts';
import { PER_STRATUM, ROUND_1_SEED, STRATA, channelSnapshot, drawSample, earlierRounds, idsInRound, itemFiles, roundDir, verdictSnapshot } from './sample-lib.ts';

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const values = (name: string) => args.flatMap((a, i) => (a === name && args[i + 1] ? [args[i + 1]] : []));
const positional = args.filter((a, i) => !a.startsWith('--') && !['--round', '--exclude', '--seed'].includes(args[i - 1]));
const [runPath, rawPath] = positional;
if (!runPath || !rawPath) {
  throw new Error('usage: node analysis/sample.ts <run.json> <raw.jsonl> [--round N] [--exclude <dir>]... [--seed N] [--force]');
}
// The run file and the raw export are private (git-ignored): a fresh clone has neither.
if (![runPath, rawPath].every((p) => existsSync(p))) {
  console.log(`no private data on this machine (${[runPath, rawPath].filter((p) => !existsSync(p)).join(', ')}): data/raw and data/runs-private are git-ignored; nothing to draw`);
  process.exit(0);
}

const round = Number(values('--round')[0] ?? 1);
if (!Number.isInteger(round) || round < 1) throw new Error('--round must be a whole number from 1');
const seed = Number(values('--seed')[0] ?? ROUND_1_SEED + round - 1);
const out = roundDir(round);
if (existsSync(join(out, 'key.json')) && !flag('--force')) {
  throw new Error(`${join(out, 'key.json')} exists: round ${round} is already drawn. Use --round ${round + 1} for a new round (or --force to redraw it).`);
}

const run = JSON.parse(readFileSync(runPath, 'utf8'));
const raw = new Map<string, { title: string; description: string }>(
  readFileSync(rawPath, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l))
    .map((r) => [r.id, r]),
);

const excludeDirs = [...(round > 1 ? earlierRounds(round) : []), ...values('--exclude')];
const exclude = new Set<string>();
for (const d of excludeDirs) for (const id of idsInRound(d)) exclude.add(id);

const draw = drawSample({ rows: run.videos, available: new Set(raw.keys()), seed, exclude });
const [items1, items2] = itemFiles(draw.order, raw);
const key =
  round === 1 && excludeDirs.length === 0
    ? { run: runPath, perStratum: PER_STRATUM, key: draw.key } // the exact layout of round 1
    : {
        run: runPath,
        round,
        seed,
        drawnAt: new Date().toISOString(),
        perStratum: PER_STRATUM,
        // Operating points fixed before labelling: they are reported as results, not as exploration.
        thresholds: [2, 1],
        excluded: { rounds: excludeDirs.map((d) => d.replaceAll('\\', '/')), ids: exclude.size, perStratum: draw.excluded },
        key: draw.key,
      };

writeFileAtomic(join(out, 'items-1.jsonl'), items1);
writeFileAtomic(join(out, 'items-2.jsonl'), items2);
writeFileAtomic(join(out, 'key.json'), JSON.stringify(key, null, 1));
writeFileAtomic(join(out, 'verdicts.json'), JSON.stringify(verdictSnapshot(run, runPath, draw.order)));
writeFileAtomic(join(out, 'channels.json'), JSON.stringify(channelSnapshot(run, runPath, draw.order)));

console.log(
  `round ${round} → ${out}` + (excludeDirs.length ? ` · left out ${exclude.size} ids already used in ${excludeDirs.join(', ')}` : ''),
);
console.log(STRATA.map((s) => `${s}: ${draw.eligible[s]} → ${Math.min(draw.eligible[s], PER_STRATUM[s])}`).join(' · '), `· total ${draw.order.length}`);
console.log(
  `blinding: give the annotators items-1.jsonl and items-2.jsonl only, never this folder (key.json, verdicts.json and channels.json are here); say how in ${join(out, 'annotators.json')} ("blinding")`,
);

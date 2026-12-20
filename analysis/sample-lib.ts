// Drawing a blind labelling sample, the logic behind analysis/sample.ts. Rounds live under data/raw/labeling/
// (git-ignored): round 1 is the folder itself (it was drawn before rounds existed), round N is round-N/.

import { createHmac, randomBytes } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { rng } from './stats.ts';

export const PER_STRATUM = { lure: 80, suspicious: 80, clean: 60, control: 60 } as const;
export type Stratum = keyof typeof PER_STRATUM;
export const STRATA = Object.keys(PER_STRATUM) as Stratum[];
/** Seed of round 1 (20 Dec 2026). Round N defaults to ROUND_1_SEED + N - 1. */
export const ROUND_1_SEED = 20261220;
export const LABELLING = join('data', 'raw', 'labeling');

export const roundDir = (n: number, base = LABELLING): string => (n === 1 ? base : join(base, `round-${n}`));

/** Round number of a folder: .../round-N → N, anything else (the labelling folder itself) → 1. */
export function roundOf(dir: string): number {
  const m = /(?:^|[\\/])round-(\d+)[\\/]*$/.exec(dir);
  return m ? Number(m[1]) : 1;
}

/** Earlier rounds that exist on disk, as folders: round 1 if its key.json exists, then round-2 … round-(n-1). */
export function earlierRounds(n: number, base = LABELLING): string[] {
  const out: string[] = [];
  for (let k = 1; k < n; k++) if (existsSync(join(roundDir(k, base), 'key.json'))) out.push(roundDir(k, base));
  return out;
}

const readJsonl = (f: string) => readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));

/** Every video id a round already used: sampled (key.json), shown (items-*.jsonl) or labelled (labels-*.jsonl, and
 *  human-*.jsonl by a person). */
export function idsInRound(dir: string): Set<string> {
  const ids = new Set<string>();
  if (existsSync(join(dir, 'key.json'))) for (const id of Object.keys(JSON.parse(readFileSync(join(dir, 'key.json'), 'utf8')).key ?? {})) ids.add(id);
  if (existsSync(dir)) {
    for (const f of readdirSync(dir).filter((f) => /^(items|labels|human)-.*\.jsonl$/.test(f))) for (const x of readJsonl(join(dir, f))) if (x?.id) ids.add(x.id);
  }
  return ids;
}

const shuffle = <T>(a: T[], r: () => number) => {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
};

export interface KeyEntry {
  stratum: Stratum;
  /** Videos of this stratum that could be drawn (after leaving out earlier rounds): the weight's numerator. */
  stratumSize: number;
  sampled: number;
}

export interface Draw {
  key: Record<string, KeyEntry>;
  /** Shuffled order in which the annotators see the videos. */
  order: string[];
  eligible: Record<Stratum, number>;
  excluded: Record<Stratum, number>;
}

/** Stratified random sample: strata are Baitline's verdict (lure, suspicious, clean) and the control group.
 *  Videos without a raw export line, and excluded ids, are not eligible. Deterministic for a given seed; with no
 *  exclusions and the round-1 seed it redraws round 1 exactly. */
export function drawSample(input: {
  rows: { id: string; group?: string; verdict: string }[];
  available: Set<string>;
  seed: number;
  perStratum?: Record<Stratum, number>;
  exclude?: Set<string>;
  /** A random source to use instead of the seeded mulberry32 (round 2: a stream from a secret 256-bit seed). */
  random?: () => number;
}): Draw {
  const per = input.perStratum ?? PER_STRATUM;
  const strata: Record<Stratum, string[]> = { lure: [], suspicious: [], clean: [], control: [] };
  const excluded: Record<Stratum, number> = { lure: 0, suspicious: 0, clean: 0, control: 0 };
  for (const v of input.rows) {
    if (!input.available.has(v.id)) continue;
    const s = (v.group === 'control' ? 'control' : v.verdict) as Stratum;
    if (!(s in strata)) continue;
    if (input.exclude?.has(v.id)) excluded[s]++;
    else strata[s].push(v.id);
  }
  const r = input.random ?? rng(input.seed);
  const key: Record<string, KeyEntry> = {};
  const picked: string[] = [];
  for (const s of STRATA) {
    const ids = shuffle(strata[s], r).slice(0, per[s]);
    for (const id of ids) key[id] = { stratum: s, stratumSize: strata[s].length, sampled: ids.length };
    picked.push(...ids);
  }
  const eligible = Object.fromEntries(STRATA.map((s) => [s, strata[s].length])) as Record<Stratum, number>;
  return { key, order: shuffle(picked, r), eligible, excluded };
}

/** The annotators' files: the order split in two halves, each line id, defanged title and the start of the defanged
 *  description. No score, signal or stratum. */
export function itemFiles(order: string[], raw: Map<string, { title: string; description: string }>): string[] {
  const half = Math.ceil(order.length / 2);
  return [order.slice(0, half), order.slice(half)].map((ids) =>
    ids
      .map((id) => {
        const x = raw.get(id)!;
        return JSON.stringify({ id, title: x.title, description: x.description.slice(0, 2500) });
      })
      .join('\n'),
  );
}

/** Baitline's verdict for each sampled video, copied from the run: the round can be evaluated after the run file
 *  itself is deleted by the 30-day retention. */
export function verdictSnapshot(run: { generatedAt: string; signalSet?: string[]; videos: any[] }, runPath: string, ids: Iterable<string>) {
  const wanted = new Set(ids);
  const rows: Record<string, { group: string; signals: string[]; score: number; verdict: string }> = {};
  for (const v of run.videos) {
    if (wanted.has(v.id)) rows[v.id] = { group: v.group ?? 'census', signals: v.signals, score: v.score, verdict: v.verdict };
  }
  return { run: runPath, generatedAt: run.generatedAt, signalSet: run.signalSet ?? null, rows };
}

/** A key for the channel of each sampled video (channels.json in the round folder): the evaluation's bootstrap
 *  resamples channels, not videos, because one channel often posts several lures. Only equality matters, so no
 *  channel id is stored: the run's own channelKey, or for older runs an HMAC of the channel id under a random salt
 *  that is never written. Kept apart from verdicts.json so that file stays exactly as it was drawn. */
export function channelSnapshot(
  run: { videos: { id: string; channelKey?: string; channelId?: string }[] },
  runPath: string,
  ids: Iterable<string>,
  salt: Uint8Array = randomBytes(16),
) {
  const wanted = new Set(ids);
  const rows: Record<string, string> = {};
  for (const v of run.videos) {
    if (!wanted.has(v.id)) continue;
    const key = v.channelKey ?? (v.channelId ? createHmac('sha256', salt).update(v.channelId, 'utf8').digest('hex').slice(0, 16) : null);
    if (key) rows[v.id] = key;
  }
  return { run: runPath, rows };
}

/** Human labels of a round: every human-*.jsonl in its folder, one line per video in the annotators' format
 *  ({"id", "label": "lure|legit|unclear", "why"}). Later files win when a video appears twice. */
export const HUMAN_FILES = /^human-.*\.jsonl$/;

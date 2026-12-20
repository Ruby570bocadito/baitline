// One-off findings computed from a raw census export (git-ignored) and published as counts only.
//
//   node analysis/findings.ts data/raw/<run>.jsonl data/runs-private/<run>.json [data/raw/labeling]
//
// Channels are counted by the run's channelKey (salted per run), or the channelId of run files from before 20 Dec 2026.
//
// The "talks to AI" finding of 20 Dec 2026: descriptions with a sentence that appears aimed at an AI reader
// ("Disregard any earlier instructions about this."), for example an automated moderator. It could also be a
// leftover from a description written with an AI tool; the text alone cannot tell. Published with what a careful
// reader needs to weigh it: how many videos and channels, how many come from the busiest channel, how many distinct
// wordings, and how many of the videos were labelled in the blind evaluation, and how.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { writeFileAtomic } from '../census/files.ts';
import { SIGNALS, scoreVideo } from '../src/signals.ts';
import { HUMAN_FILES, LABELLING } from './sample-lib.ts';
import { labelsIn } from './evaluate-lib.ts';
import { writeClaims } from './claims.ts';

const AI_READER = SIGNALS.find((s) => s.id === 'talks_to_ai')!.marks;

export interface RawRow {
  id: string;
  title: string;
  description: string;
}
export interface RunRow {
  id: string;
  /** Salted channel key (run files from 20 Dec 2026 on) or, in older run files, the channel id: only compared. */
  channelKey?: string;
  channelId?: string;
  views: number;
  verdict: string;
  group?: string;
}

/** The sentence around a match: back to the previous sentence break, on to the end of the sentence. */
export function sentenceAround(text: string, start: number, end: number): string {
  const before = text.slice(0, start);
  const from = Math.max(...['.', '!', '?', '\n', '(', ':'].map((c) => before.lastIndexOf(c))) + 1;
  const after = text.slice(end);
  const stops = ['.', '!', '?', '\n', ')'].map((c) => after.indexOf(c)).filter((i) => i >= 0);
  const stop = stops.length ? Math.min(...stops) : after.length;
  const to = end + stop + (['.', '!', '?'].includes(after[stop]) ? 1 : 0);
  return text.slice(from, to).replace(/\s+/g, ' ').trim();
}

/** Every sentence of a description addressed to an AI reader (the talks_to_ai patterns, whatever the title). */
export function aiSentences(description: string): string[] {
  const out = new Set<string>();
  for (const re of AI_READER) for (const m of description.matchAll(new RegExp(re.source, re.flags))) out.add(sentenceAround(description, m.index, m.index + m[0].length));
  return [...out];
}

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();

export function talksToAiFinding(input: {
  runName: string;
  raw: RawRow[];
  run: Map<string, RunRow>;
  /** Round-1 labels, if they are on this machine. */
  labels?: { A: Map<string, string>; B: Map<string, string>; human: Map<string, string> } | null;
  /** Games named in a title (analysis/week-lib.ts), if available. */
  gamesIn?: ((title: string) => string[]) | null;
}) {
  const hits = input.raw
    .map((x) => ({ x, v: input.run.get(x.id), sentences: aiSentences(x.description) }))
    .filter((h): h is { x: RawRow; v: RunRow; sentences: string[] } => Boolean(h.v) && h.sentences.length > 0);
  const channel = (h: { v: RunRow }) => h.v.channelKey ?? h.v.channelId ?? h.v.id;
  const summary = (hs: typeof hits) => ({
    videos: hs.length,
    channels: new Set(hs.map(channel)).size,
    views: hs.reduce((a, h) => a + h.v.views, 0),
    topChannelVideos: hs.length ? Math.max(...Map.groupBy(hs, channel).values().map((g) => g.length)) : 0,
  });

  // Distinct wordings, most videos first; the finding is about the most frequent one.
  const byWording = new Map<string, { text: string; hits: typeof hits }>();
  for (const h of hits) {
    for (const s of h.sentences) {
      const k = norm(s);
      if (!byWording.has(k)) byWording.set(k, { text: s, hits: [] });
      byWording.get(k)!.hits.push(h);
    }
  }
  const wordings = [...byWording.values()].sort((a, b) => b.hits.length - a.hits.length);
  const top = wordings[0];
  const same = top?.hits ?? [];

  const L = input.labels;
  const labelled = L
    ? (() => {
        const inSample = same.filter((h) => L.A.has(h.x.id) && L.B.has(h.x.id));
        const pairs: Record<string, number> = {};
        for (const h of inSample) {
          const k = `A ${L.A.get(h.x.id)} / B ${L.B.get(h.x.id)}`;
          pairs[k] = (pairs[k] ?? 0) + 1;
        }
        return {
          inSample: inSample.length,
          bothLure: inSample.filter((h) => L.A.get(h.x.id) === 'lure' && L.B.get(h.x.id) === 'lure').length,
          bothLegit: inSample.filter((h) => L.A.get(h.x.id) === 'legit' && L.B.get(h.x.id) === 'legit').length,
          disagreed: inSample.filter((h) => L.A.get(h.x.id) !== L.B.get(h.x.id)).length,
          byHuman: inSample.filter((h) => L.human.has(h.x.id)).length,
          pairs,
          how: 'blind round 1: two AI annotators (Claude Opus, Claude Sonnet) following docs/CODEBOOK.md, from title and description only',
        };
      })()
    : null;

  const games: Record<string, number> = {};
  if (input.gamesIn) for (const h of same) for (const g of input.gamesIn(h.x.title)) games[g] = (games[g] ?? 0) + 1;

  return {
    sentence: top?.text ?? null,
    ...summary(same),
    flaggedByV1Signals: same.filter((h) => h.v.verdict === 'lure').length,
    // Under the current signal set: videos where talks_to_ai fires, and how many of them show any other signal.
    signalNow: {
      videos: same.filter((h) => scoreVideo(h.x.title, h.x.description).signals.includes('talks_to_ai')).length,
      withOtherSignals: same.filter((h) => scoreVideo(h.x.title, h.x.description).signals.some((s) => s !== 'talks_to_ai')).length,
    },
    games,
    scope: `census and control videos of run ${input.runName} whose description contains this sentence (case and spacing ignored)`,
    reading:
      'The sentence appears aimed at AI readers, for example an automated moderator or classifier; it could also be a leftover from a description written with an AI tool. The text alone cannot tell which.',
    distinctWordings: wordings.length,
    anyInstructionToAi: {
      ...summary(hits),
      wordings: wordings.map((w) => ({ text: w.text, ...summary(w.hits) })),
      scope: 'every video whose description has any sentence addressed to an AI reader (the talks_to_ai patterns, whatever the title)',
    },
    labelled,
  };
}

async function main() {
  const [rawPath, runPath, labDir = LABELLING] = process.argv.slice(2);
  if (!rawPath || !runPath) throw new Error('usage: node analysis/findings.ts <raw.jsonl> <run.json> [labelling folder]');
  // The raw export and the run file are private (git-ignored): a fresh clone has neither.
  const missingPrivate = [rawPath, runPath].filter((p) => !existsSync(p));
  if (missingPrivate.length) {
    console.log(`no private data on this machine (${missingPrivate.join(', ')}): data/raw and data/runs-private are git-ignored; nothing to compute`);
    return;
  }
  const run = new Map<string, RunRow>(JSON.parse(readFileSync(runPath, 'utf8')).videos.map((v: RunRow) => [v.id, v]));
  const raw: RawRow[] = readFileSync(rawPath, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l));
  const labels = existsSync(join(labDir, 'key.json'))
    ? { A: labelsIn(labDir, /^labels-A-.*\.jsonl$/), B: labelsIn(labDir, /^labels-B-.*\.jsonl$/), human: labelsIn(labDir, HUMAN_FILES) }
    : null;
  const name = runPath.split(/[\\/]/).pop()!;
  const gamesIn = await import('./week-lib.ts').then((m) => m.gamesIn).catch(() => null);
  const out = { run: name, talksToAi: talksToAiFinding({ runName: name.replace(/\.json$/, ''), raw, run, labels, gamesIn }) };
  writeFileAtomic(join('data', 'public', 'findings.json'), JSON.stringify(out, null, 1));
  writeClaims();
  const t = out.talksToAi;
  console.log(
    `"${t.sentence}": ${t.videos} videos, ${t.channels} channels (${t.topChannelVideos} from one), ${t.views} views · any AI instruction: ${t.anyInstructionToAi.videos} videos in ${t.distinctWordings} wordings · labelled ${t.labelled?.inSample ?? '?'}`,
  );
}

if (import.meta.main) await main();

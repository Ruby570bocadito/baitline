// One census pass, with the API client and the output folder passed in (tests use a fake client and a temp folder).
//
// All or nothing: every API call happens first, and the files are written only after the last call succeeded, all in
// one atomic step. A quota error, a network failure that outlasts the retries, or a suspicious answer leaves
// runs/, tracker.json and latest.json exactly as they were.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  DAY,
  WINDOW_DAYS,
  addLures,
  applyAliveCheck,
  buildRow,
  chunks,
  mergeSearch,
  openLureIds,
  rawLine,
  runFile,
  runName,
  summarize,
  type SearchResult,
  type Summary,
  type Tracker,
  type YtChannel,
  type YtStatus,
  type YtVideo,
} from './lib.ts';
import { writeFilesAtomic, type PendingFile } from './files.ts';
import { QuotaExceededError } from './youtube.ts';

export interface ApiClient {
  call(endpoint: string, params: Record<string, string>): Promise<any>;
}

export interface CensusOptions {
  client: ApiClient;
  queries: string[];
  controlQueries: string[];
  /** data/public */
  outDir: string;
  /** data/raw, only when BAITLINE_RAW=1: descriptions and raw links for labelling, git-ignored, never published. */
  rawDir?: string | null;
  now?: Date;
}

export interface CensusResult {
  run: string;
  summary: Summary;
  written: string[];
}

/** Thrown when YouTube's answer looks broken; writing it would corrupt the tracker. */
export class SuspiciousAnswerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SuspiciousAnswerError';
  }
}

/** Thrown when the files could not all be written (a disk or permission problem, not the API). */
export class CensusWriteError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CensusWriteError';
  }
}

/** Exit code of census/run.ts for an error thrown by a pass: 2 when the API quota ran out, 1 for anything else. */
export const exitCodeFor = (err: unknown): number => (err instanceof QuotaExceededError ? 2 : 1);

/** Below this many open lures, "none of them came back" can be real; above it, it is an API glitch. */
const MIN_OPEN_FOR_GLITCH = 10;

export async function runCensus(o: CensusOptions): Promise<CensusResult> {
  const now = o.now ?? new Date();
  const stamp = now.toISOString();
  const since = new Date(now.getTime() - WINDOW_DAYS * DAY).toISOString();
  const items = (r: any): any[] => (Array.isArray(r?.items) ? r.items : []);

  // 1. Search: census queries first, then the control group of legitimate tutorials.
  const results: SearchResult[] = [];
  for (const [list, control] of [[o.queries, false], [o.controlQueries, true]] as const) {
    for (const q of list) {
      const r = await o.client.call('search', { part: 'id', type: 'video', maxResults: '50', q, publishedAfter: since });
      results.push({ query: q, control, ids: items(r).map((it) => it?.id?.videoId).filter((id): id is string => typeof id === 'string') });
    }
  }
  const { found, controlOnly } = mergeSearch(results);
  if (o.queries.length > 0 && results.filter((r) => !r.control).every((r) => r.ids.length === 0)) {
    throw new SuspiciousAnswerError('every census search came back empty; refusing to publish an empty census');
  }

  // 2. Video and channel details.
  const videos: YtVideo[] = [];
  for (const ids of chunks([...found.keys()], 50)) {
    videos.push(...items(await o.client.call('videos', { part: 'snippet,statistics', id: ids.join(',') })).filter((v) => v?.id && v?.snippet));
  }
  const channels = new Map<string, YtChannel>();
  for (const ids of chunks([...new Set(videos.map((v) => v.snippet.channelId))], 50)) {
    for (const c of items(await o.client.call('channels', { part: 'snippet,statistics', id: ids.join(',') }))) channels.set(c.id, c);
  }
  const groupOf = (id: string) => (controlOnly.has(id) ? 'control' : 'census') as 'census' | 'control';
  const rows = videos.map((v) =>
    buildRow(v, channels.get(v.snippet.channelId), { now: now.getTime(), group: groupOf(v.id), queries: found.get(v.id) ?? [] }),
  );

  // 3. Tracker: add new lures, then ask YouTube which tracked lures it still serves.
  const trackerPath = join(o.outDir, 'tracker.json');
  const previous: Tracker = existsSync(trackerPath) ? JSON.parse(readFileSync(trackerPath, 'utf8')).videos : {};
  let tracker = addLures(previous, rows, stamp);
  const open = openLureIds(tracker);
  const answer: YtStatus[] = [];
  for (const ids of chunks(open, 50)) {
    answer.push(...items(await o.client.call('videos', { part: 'status,statistics', id: ids.join(',') })));
  }
  if (open.length >= MIN_OPEN_FOR_GLITCH && answer.length === 0) {
    throw new SuspiciousAnswerError(`YouTube returned none of the ${open.length} tracked lures; refusing to mark them all removed`);
  }
  tracker = applyAliveCheck(tracker, open, answer, stamp);

  // 4. Summary, then every file in one atomic step.
  const run = runName(stamp);
  const summary = summarize({ rows, tracker, stamp, run, queries: o.queries.length });
  const files: PendingFile[] = [
    { path: join(o.outDir, 'runs', `${run}.json`), data: JSON.stringify(runFile({ stamp, queries: o.queries, controlQueries: o.controlQueries, rows })) },
    { path: trackerPath, data: JSON.stringify({ updatedAt: stamp, videos: tracker }, null, 1) },
    { path: join(o.outDir, 'latest.json'), data: JSON.stringify(summary, null, 1) },
  ];
  if (o.rawDir) files.push({ path: join(o.rawDir, `${run}.jsonl`), data: videos.map((v) => rawLine(v, groupOf(v.id))).join('\n') });
  try {
    writeFilesAtomic(files);
  } catch (err: any) {
    throw new CensusWriteError(`could not write the census files (${err?.code ?? err?.message ?? err})`);
  }
  return { run, summary, written: files.map((f) => f.path) };
}

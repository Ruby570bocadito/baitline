// YouTube Data API v3 client for the census: public metadata only, API key, retries with backoff.
//
//   5xx, timeouts and network errors                    → retried with exponential backoff and jitter
//   429 and rate limits                                  → retried slowly (15 s, 30 s, then 60 s, or Retry-After); if
//                                                          they persist, QuotaExceededError (stop the run: a rate
//                                                          limit that lasts a minute means the project's quota is spent)
//   403 quotaExceeded / dailyLimitExceeded               → QuotaExceededError at once (retrying only burns more quota)
//   any other 4xx                                        → YouTubeApiError at once
//
// The request URL carries the API key, so no error message ever contains the URL, and the key is redacted from any
// text taken from a response.

export const API_BASE = 'https://www.googleapis.com/youtube/v3/';

/** What a project may ask in a day, both counted again from midnight Pacific time: since 1 June 2026 searches have an
 *  allowance of their own, 100 search.list calls, and every other method shares 10,000 units
 *  (developers.google.com/youtube/data/determine_quota_cost, read on 22 Dec 2026). */
export const DAILY = { searches: 100, units: 10_000 } as const;
/** Units per call of the other methods the census uses. A search takes none: it is one of the day's searches. */
export const UNIT_COST: Readonly<Record<string, number>> = { videos: 1, channels: 1 };

const QUOTA_REASONS = new Set(['quotaExceeded', 'dailyLimitExceeded', 'dailyLimitExceededUnreg']);
const RATE_REASONS = new Set(['rateLimitExceeded', 'userRateLimitExceeded', 'RATE_LIMIT_EXCEEDED']);

export class QuotaExceededError extends Error {
  endpoint: string;
  reason: string;
  constructor(endpoint: string, reason: string) {
    super(`YouTube API quota exhausted (${reason}) on ${endpoint}`);
    this.name = 'QuotaExceededError';
    this.endpoint = endpoint;
    this.reason = reason;
  }
}

export class YouTubeApiError extends Error {
  endpoint: string;
  status: number | null;
  reason: string | null;
  constructor(endpoint: string, status: number | null, reason: string | null, message: string) {
    super(message);
    this.name = 'YouTubeApiError';
    this.endpoint = endpoint;
    this.status = status;
    this.reason = reason;
  }
}

/** The machine-readable reason of a Google API error body, e.g. "quotaExceeded". */
export function errorReason(body: string): string | null {
  try {
    const e = JSON.parse(body)?.error;
    const fromErrors = Array.isArray(e?.errors) ? e.errors.find((x: any) => typeof x?.reason === 'string')?.reason : undefined;
    const fromDetails = Array.isArray(e?.details) ? e.details.find((x: any) => typeof x?.reason === 'string')?.reason : undefined;
    return fromErrors ?? fromDetails ?? (typeof e?.status === 'string' ? e.status : null);
  } catch {
    return null;
  }
}

export type FailureKind = 'quota' | 'retry' | 'fatal';

export function classifyFailure(status: number, reason: string | null): FailureKind {
  if (reason && QUOTA_REASONS.has(reason)) return 'quota';
  if (status === 429 || status === 408 || (reason !== null && RATE_REASONS.has(reason))) return 'retry';
  if (status >= 500) return 'retry';
  return 'fatal';
}

/** Retry-After in milliseconds (seconds or an HTTP date), or undefined. */
export function retryAfterMs(header: string | null, now = Date.now()): number | undefined {
  if (!header) return undefined;
  const s = Number(header);
  if (Number.isFinite(s)) return Math.max(0, s * 1000);
  const t = Date.parse(header);
  return Number.isFinite(t) ? Math.max(0, t - now) : undefined;
}

export interface ClientOptions {
  key: string;
  fetch?: typeof globalThis.fetch;
  sleep?: (ms: number) => Promise<void>;
  /** Extra attempts after the first one. Default 4 (5 attempts in all). */
  retries?: number;
  /** First backoff step for a rate limit (429); doubles on each retry, at most 60 s. Default 15 s. */
  rateLimitBaseMs?: number;
  /** First backoff step; doubles on each retry. Default 1 s. */
  baseDelayMs?: number;
  maxDelayMs?: number;
  /** Per-request timeout. Default 30 s. */
  timeoutMs?: number;
  random?: () => number;
  log?: (message: string) => void;
}

export interface YouTubeClient {
  call(endpoint: string, params: Record<string, string>): Promise<any>;
  /** Requests made, retries, and an estimate of what they took from the day's two allowances (failed requests count too). */
  stats: { requests: number; retries: number; searches: number; units: number };
}

export function createYouTubeClient(opts: ClientOptions): YouTubeClient {
  if (!opts.key) throw new Error('createYouTubeClient needs an API key');
  const doFetch = opts.fetch ?? globalThis.fetch;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const retries = opts.retries ?? 4;
  const base = opts.baseDelayMs ?? 1000;
  const maxDelay = opts.maxDelayMs ?? 30_000;
  const timeoutMs = opts.timeoutMs ?? 30_000;
  const random = opts.random ?? Math.random;
  const redact = (text: string) => text.split(opts.key).join('[key]');
  const stats = { requests: 0, retries: 0, searches: 0, units: 0 };

  async function call(endpoint: string, params: Record<string, string>): Promise<any> {
    const url = new URL(endpoint, API_BASE);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    url.searchParams.set('key', opts.key);

    for (let attempt = 0; ; attempt++) {
      let kind: FailureKind;
      let status: number | null = null;
      let reason: string | null = null;
      let detail: string;
      let wait: number | undefined;
      stats.requests++;
      if (endpoint === 'search') stats.searches++;
      else stats.units += UNIT_COST[endpoint] ?? 1;
      try {
        const res = await doFetch(url, { signal: AbortSignal.timeout(timeoutMs), headers: { accept: 'application/json' } });
        const body = await res.text();
        status = res.status;
        if (res.ok) {
          try {
            return JSON.parse(body);
          } catch {
            kind = 'retry';
            reason = 'invalidJson';
            detail = 'the response was not valid JSON';
          }
        } else {
          reason = errorReason(body);
          kind = classifyFailure(res.status, reason);
          detail = redact(body.replace(/\s+/g, ' ').slice(0, 300));
          wait = retryAfterMs(res.headers.get('retry-after'));
        }
      } catch (err: any) {
        // No answer at all: connection reset, DNS failure, timeout. Retryable. The URL is not printed (it has the key).
        kind = 'retry';
        reason = err?.name === 'TimeoutError' ? 'timeout' : String(err?.cause?.code ?? err?.code ?? err?.name ?? 'network error');
        detail = `network error (${redact(reason)})`;
      }

      if (kind === 'quota') throw new QuotaExceededError(endpoint, reason ?? 'quotaExceeded');
      const what = `${endpoint}: ${status === null ? detail : `HTTP ${status}${reason ? ` ${reason}` : ''}`}`;
      if (kind === 'fatal') throw new YouTubeApiError(endpoint, status, reason, `${what}${status !== null ? ` — ${detail}` : ''}`);
      const rateLimited = status === 429 || (reason !== null && RATE_REASONS.has(reason));
      if (attempt >= retries) {
        // A rate limit that outlasts every retry is the quota running out: stop the whole run now, before more searches
        // are spent for nothing (census/run.ts exits 2 and writes nothing).
        if (rateLimited) throw new QuotaExceededError(endpoint, reason ?? 'rateLimitExceeded');
        throw new YouTubeApiError(endpoint, status, reason, `${what} (gave up after ${attempt + 1} attempts)`);
      }

      const slow = opts.rateLimitBaseMs ?? 15_000;
      const delay = rateLimited
        ? Math.min(60_000, Math.max(wait ?? 0, slow * 2 ** attempt)) + Math.floor(random() * base)
        : Math.min(maxDelay, wait ?? base * 2 ** attempt) + Math.floor(random() * base);
      stats.retries++;
      opts.log?.(`${what}; retry ${attempt + 1}/${retries} in ${(delay / 1000).toFixed(1)} s`);
      await sleep(delay);
    }
  }

  return { call, stats };
}

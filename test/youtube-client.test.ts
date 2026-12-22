// The YouTube API client: retries with backoff, quota errors stop at once, the key never leaks. No network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  QuotaExceededError,
  YouTubeApiError,
  classifyFailure,
  createYouTubeClient,
  errorReason,
  retryAfterMs,
} from '../census/youtube.ts';
import { googleError } from './helpers/fake-youtube.ts';

// Not shaped like a real Google key, so secret scanners stay quiet.
const KEY = 'fixture-key-not-real-0001';
const ok = (body: unknown = { items: [] }) => new Response(JSON.stringify(body), { status: 200 });

/** A client whose fetch answers from a script of responses (or errors to throw), recording every call and wait. */
function scripted(script: (Response | Error)[], options: { retries?: number; rateLimitBaseMs?: number } = {}) {
  const waits: number[] = [];
  const urls: string[] = [];
  const client = createYouTubeClient({
    key: KEY,
    retries: options.retries ?? 4,
    baseDelayMs: 100,
    rateLimitBaseMs: options.rateLimitBaseMs ?? 100,
    random: () => 0,
    sleep: async (ms) => void waits.push(ms),
    fetch: (async (url: URL) => {
      urls.push(String(url));
      const next = script.shift();
      if (!next) throw new Error('script exhausted');
      if (next instanceof Error) throw next;
      return next;
    }) as unknown as typeof fetch,
  });
  return { client, waits, urls };
}

test('quota errors are recognised and never retried', async () => {
  for (const reason of ['quotaExceeded', 'dailyLimitExceeded']) {
    const { client, urls } = scripted([googleError(403, reason)]);
    await assert.rejects(client.call('search', { q: 'x' }), (e: any) => e instanceof QuotaExceededError && e.reason === reason && e.endpoint === 'search');
    assert.equal(urls.length, 1);
  }
});

test('5xx answers are retried with exponential backoff, then succeed', async () => {
  const { client, waits, urls } = scripted([new Response('oops', { status: 503 }), new Response('', { status: 500 }), ok({ items: [1] })]);
  assert.deepEqual(await client.call('videos', { id: 'a' }), { items: [1] });
  assert.equal(urls.length, 3);
  assert.deepEqual(waits, [100, 200]);
  assert.equal(client.stats.retries, 2);
  assert.deepEqual([client.stats.searches, client.stats.units], [0, 3], 'a failed request counts too');
});

test('a search takes one of the day\'s searches and no units; the other methods, one unit a call', async () => {
  const { client } = scripted([ok({ items: [] }), new Response('oops', { status: 503 }), ok({ items: [] }), ok({ items: [] }), ok({ items: [] })]);
  await client.call('search', { q: 'x' });
  await client.call('search', { q: 'y' });
  await client.call('videos', { id: 'a' });
  await client.call('channels', { id: 'b' });
  assert.deepEqual([client.stats.requests, client.stats.searches, client.stats.units], [5, 3, 2]);
});

test('network errors and timeouts are retried', async () => {
  const reset = Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } });
  const timeout = new DOMException('The operation was aborted due to timeout', 'TimeoutError');
  const { client, urls } = scripted([reset, timeout, ok()]);
  assert.deepEqual(await client.call('channels', { id: 'c' }), { items: [] });
  assert.equal(urls.length, 3);
});

test('rate limits (429, rateLimitExceeded) are retried and Retry-After is honoured', async () => {
  const limited = new Response(JSON.stringify({ error: { code: 429, errors: [{ reason: 'rateLimitExceeded' }] } }), {
    status: 429,
    headers: { 'retry-after': '3' },
  });
  const { client, waits } = scripted([limited, googleError(403, 'userRateLimitExceeded'), ok()]);
  await client.call('search', { q: 'x' });
  assert.deepEqual(waits, [3000, 200]);
});

test('rate limits wait 15 s, then 30 s and 60 s by default, and a rate limit that outlasts the retries stops the run as quota', async () => {
  const limited = () => googleError(429, 'rateLimitExceeded');
  const slow = scripted([limited(), limited(), limited(), limited(), limited()], { rateLimitBaseMs: 15_000 });
  await assert.rejects(slow.client.call('search', { q: 'x' }), (e: any) => e instanceof QuotaExceededError && e.reason === 'rateLimitExceeded');
  assert.deepEqual(slow.waits, [15_000, 30_000, 60_000, 60_000]);
});

test('a broken JSON body is retried', async () => {
  const { client, urls } = scripted([new Response('{"items": [', { status: 200 }), ok()]);
  await client.call('videos', { id: 'a' });
  assert.equal(urls.length, 2);
});

test('other client errors fail at once, and retries are bounded', async () => {
  const bad = scripted([googleError(400, 'badRequest')]);
  await assert.rejects(bad.client.call('search', {}), (e: any) => e instanceof YouTubeApiError && e.status === 400);
  assert.equal(bad.urls.length, 1);

  const down = scripted(Array.from({ length: 3 }, () => new Response('', { status: 502 })), { retries: 2 });
  await assert.rejects(down.client.call('videos', {}), /gave up after 3 attempts/);
  assert.equal(down.urls.length, 3);
});

test('the API key is sent as a parameter but never appears in an error message', async () => {
  const echo = new Response(JSON.stringify({ error: { code: 400, message: `API key ${KEY} not valid`, errors: [{ reason: 'keyInvalid' }] } }), {
    status: 400,
  });
  const { client, urls } = scripted([echo]);
  const err = await client.call('search', { q: 'free robux' }).catch((e) => e);
  assert.ok(urls[0].includes(`key=${KEY}`));
  assert.ok(urls[0].startsWith('https://www.googleapis.com/youtube/v3/search?'));
  assert.ok(!String(err.message).includes(KEY));
  assert.ok(!String(err.message).includes('googleapis'));
  const net = scripted(Array.from({ length: 2 }, () => Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } })), { retries: 1 });
  const err2 = await net.client.call('search', {}).catch((e) => e);
  assert.match(err2.message, /ENOTFOUND/);
  assert.ok(!String(err2.message).includes(KEY));
});

test('error reasons and classification', () => {
  assert.equal(errorReason(JSON.stringify({ error: { errors: [{ reason: 'quotaExceeded' }] } })), 'quotaExceeded');
  assert.equal(errorReason(JSON.stringify({ error: { details: [{ reason: 'RATE_LIMIT_EXCEEDED' }] } })), 'RATE_LIMIT_EXCEEDED');
  assert.equal(errorReason('<html>bad gateway</html>'), null);
  assert.equal(classifyFailure(403, 'quotaExceeded'), 'quota');
  assert.equal(classifyFailure(403, 'forbidden'), 'fatal');
  assert.equal(classifyFailure(503, null), 'retry');
  assert.equal(classifyFailure(429, null), 'retry');
  assert.equal(classifyFailure(404, null), 'fatal');
  assert.equal(retryAfterMs('2'), 2000);
  assert.equal(retryAfterMs(null), undefined);
  assert.equal(retryAfterMs(new Date(10_000).toUTCString(), 4_000), 6000);
});

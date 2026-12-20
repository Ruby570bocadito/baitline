// /check's one pass over every byte (web/src/check/scan.js, matcher.js, indicators.js): indicator words as ASCII and
// UTF-16LE across chunk boundaries, repeated filler, entropy, fixed work on hostile files, and the time it takes on a
// 100 MB SYNTHETIC padded program (headers and zeros, no code).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { analyze, bytesReader } from '../web/src/check/analyze.js';
import { INDICATORS, INDICATOR_WORDS, indicatorsFor } from '../web/src/check/indicators.js';
import { Matcher } from '../web/src/check/matcher.js';
import { SCAN_LIMITS, scanFile } from '../web/src/check/scan.js';
import { ascii, concat, noise, paddedProgram, utf16 } from '../web/src/check/synth.js';

test('the automaton finds every word as ASCII and as UTF-16LE, in any case', () => {
  const m = new Matcher([
    { id: 'a', word: 'Login Data' },
    { id: 'b', word: 'ROBLOSECURITY' },
  ]);
  const s = m.start();
  s.feed(concat(ascii('xx LOGIN DATA yy'), utf16('.roblosecurity'), ascii('login data')), 0);
  const hits = Object.fromEntries(s.hits().map((h) => [h.id, h.count]));
  assert.deepEqual(hits, { a: 2, b: 1 });
});

test('a word cut by a chunk boundary is still found, one byte at a time if need be', () => {
  const m = new Matcher(INDICATOR_WORDS);
  const s = m.start();
  const data = concat(noise(1000, 3), utf16('Telegram Desktop\\tdata'), noise(1000, 4), ascii('discord.com/api/webhooks/0/x'));
  for (let i = 0; i < data.length; i++) s.feed(data.subarray(i, i + 1), i);
  const ids = s.hits().map((h) => h.id).sort();
  assert.deepEqual(ids, ['discord-webhook', 'telegram-session']);
});

test('overlapping words of one indicator count once per place; counts are capped', () => {
  const m = new Matcher(INDICATOR_WORDS);
  const s = m.start(5);
  s.feed(ascii('\\Network\\Cookies'), 0); // matches both "\Network\Cookies" and "\Cookies", at the same end
  assert.equal(s.hits().find((h) => h.id === 'cookies')?.count, 1);
  const t = m.start(5);
  t.feed(ascii('Login Data '.repeat(50)), 0);
  assert.equal(t.hits().find((h) => h.id === 'login-data')?.count, 5);
});

test('nothing is found in noise or in ordinary text', () => {
  const s = new Matcher(INDICATOR_WORDS).start();
  s.feed(noise(2_000_000, 99), 0);
  s.feed(ascii('GetData SetData pDataOut OutData ExitCode cookie-free Cookbook'), 0);
  assert.deepEqual(s.hits(), []);
});

test('download commands count in scripts and shortcuts, not in programs', () => {
  const hits = [
    { id: 'downloads', word: 'DownloadString', count: 1, first: 0 },
    { id: 'login-data', word: 'Login Data', count: 1, first: 0 },
  ];
  assert.deepEqual(indicatorsFor(hits, 'script').map((h) => h.id), ['login-data', 'downloads']);
  assert.deepEqual(indicatorsFor(hits, 'program').map((h) => h.id), ['login-data']);
  // Every indicator has words, and none is listed twice.
  assert.equal(new Set(INDICATORS.map((i) => i.id)).size, INDICATORS.length);
  for (const i of INDICATORS) assert.ok(i.words.length > 0 && i.words.every((w) => /^[\x20-\x7e]+$/.test(w)), i.id);
});

test('repeated filler: zeros, a repeated pattern, and none in noise', async () => {
  const zeros = await scanFile(bytesReader(new Uint8Array(40 * 1024 * 1024)));
  assert.ok(zeros.repeatedBytes >= 40 * 1024 * 1024 - 4096);
  assert.equal(zeros.zeroBlocks * 4096, 40 * 1024 * 1024);
  // A 1,000-byte pattern over and over (not a multiple of the 4 KB block): still found.
  const unit = noise(1000, 5);
  const pattern = new Uint8Array(8 * 1024 * 1024);
  for (let i = 0; i < pattern.length; i += 1000) pattern.set(unit.subarray(0, Math.min(1000, pattern.length - i)), i);
  const p = await scanFile(bytesReader(pattern));
  assert.ok(p.repeatedBytes / pattern.length > 0.9, `${p.repeatedBytes / pattern.length}`);
  assert.equal(p.zeroBlocks, 0);
  const n = await scanFile(bytesReader(noise(8 * 1024 * 1024, 6)));
  assert.equal(n.repeatedBytes, 0);
});

test('entropy of each region: 0 for zeros, near 8 for noise, in between for text', async () => {
  const data = concat(new Uint8Array(8192), noise(65536, 7), ascii('The quick brown fox jumps over the lazy dog. '.repeat(400)));
  const r = await scanFile(bytesReader(data), {
    regions: [
      { key: 'zeros', start: 0, end: 8192 },
      { key: 'noise', start: 8192, end: 8192 + 65536 },
      { key: 'text', start: 8192 + 65536, end: data.length },
    ],
  });
  assert.equal(r.entropy.zeros, 0);
  assert.ok(r.entropy.noise > 7.9);
  assert.ok(r.entropy.text > 3 && r.entropy.text < 5);
});

test('hostile regions (96 sections over the whole file) cost a fixed budget, not 96 passes', async () => {
  const size = 16 * 1024 * 1024;
  const regions = Array.from({ length: 96 }, (_, i) => ({ key: `s${i}`, start: 0, end: size }));
  const started = performance.now();
  const r = await scanFile(bytesReader(noise(size, 8)), { regions });
  const ms = performance.now() - started;
  // Chunk by chunk, every part gets its share until the budget is spent: the total, not the count, is bounded.
  assert.ok(Object.keys(r.entropy).length >= 1);
  assert.ok(r.measuredBytes <= SCAN_LIMITS.regionBudget, `${r.measuredBytes} bytes measured`);
  assert.ok(ms < 20000, `${ms} ms`);
});

test('a buffer that does not start on a 4-byte boundary is read the same', async () => {
  const backing = new Uint8Array(1 + 3 * 4096 + 10);
  backing.set(noise(4096, 1), 1);
  backing.set(noise(4096, 1), 1 + 4096);
  const view = backing.subarray(1);
  const r = await scanFile(bytesReader(view));
  assert.equal(r.blocks, 3); // noise, the same noise again, zeros (and 10 bytes that are no whole block)
  assert.equal(r.repeatedBlocks, 1);
  assert.equal(r.zeroBlocks, 1);
  assert.equal(r.sha256, createHash('sha256').update(view).digest('hex'));
});

test('100 MB padded program: fingerprint, filler and type, in bounded time', async () => {
  const { head, zeros } = paddedProgram(100 * 1024 * 1024);
  const file = new Uint8Array(head.length + zeros);
  file.set(head);
  const started = performance.now();
  const report = await analyze(bytesReader(file), { name: 'FortniteLoader.exe' });
  const seconds = (performance.now() - started) / 1000;
  console.log(`# /check: 100 MB synthetic padded program analysed in ${seconds.toFixed(2)} s (${(100 / seconds).toFixed(0)} MB/s)`);
  assert.ok(seconds < 30, `${seconds} s`);
  assert.equal(report.sha256, createHash('sha256').update(file).digest('hex'));
  assert.equal(report.type.id, 'pe');
  assert.ok(report.padding && report.padding.share > 0.99);
  assert.ok(report.padding.inOverlay > 0.99 * report.padding.repeatedBytes);
  assert.equal(report.pe?.overlay?.entropy, 0);
});

// The local preview server (dev/serve.mjs) listens on 127.0.0.1 only and never serves the raw census data, the private
// run files, .env files or .git, however the path is written. Started on a free port; requests stay on this machine.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { request } from 'node:http';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
let server: ChildProcess;
let port = 0;

before(async () => {
  server = spawn(process.execPath, [join(ROOT, 'dev', 'serve.mjs'), '0'], { stdio: ['ignore', 'pipe', 'pipe'] });
  port = await new Promise<number>((resolve, reject) => {
    let out = '';
    const timer = setTimeout(() => reject(new Error('dev/serve.mjs did not start')), 10_000);
    timer.unref();
    server.stdout!.on('data', (d) => {
      out += d;
      const m = /http:\/\/127\.0\.0\.1:(\d+)/.exec(out);
      if (m) {
        clearTimeout(timer);
        resolve(Number(m[1]));
      }
    });
    server.on('exit', (code) => reject(new Error(`dev/serve.mjs exited with ${code}`)));
  });
});

after(() => server?.kill());

/** A raw GET: the path is sent exactly as written (no client-side normalisation), with the Host header given. */
function get(path: string, host = `localhost:${port}`): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, path, method: 'GET', headers: { host } }, (res) => {
      res.resume();
      res.on('end', () => resolve(res.statusCode ?? 0));
    });
    req.on('error', reject);
    req.end();
  });
}

test('it serves the repository for previews', async () => {
  assert.equal(await get('/package.json'), 200);
  assert.equal(await get('/web/og/og.html'), 200);
  assert.equal(await get('/data/public/history.json'), 200);
  assert.equal(await get('/does/not/exist.html'), 404);
});

test('it refuses the raw census data, the private run files, .env and .git, however they are asked for', async () => {
  for (const path of [
    '/data/raw/2026-12-20T1147.jsonl',
    '/data/raw/',
    '/DATA/RAW/anything',
    '/data/Raw./anything',
    '/data/public/../raw/x',
    '/data%2fraw%2fx',
    '/data%5craw%5cx',
    '/data/runs-private/2026-12-20T1147.json',
    '/data/RUNS-PRIVATE/x.json',
    '/.env',
    '/.env.example',
    '/.git/config',
    '/.GIT/HEAD',
    '/%2e%2e/%2e%2e/etc/passwd',
    '/..%2f..%2fwindows%2fwin.ini',
    '/C:/Windows/win.ini',
    '/package.json::$DATA',
  ]) {
    const status = await get(path);
    assert.ok(status === 403 || status === 400 || status === 404, `${path} answered ${status}`);
    if (/raw|runs-private|env|git/i.test(path)) assert.equal(status, 403, path);
  }
});

test('it answers only requests addressed to localhost, and survives a malformed path', async () => {
  assert.equal(await get('/package.json', 'evil.example'), 403);
  assert.equal(await get('/package.json', `127.0.0.1:${port}`), 200);
  assert.equal(await get('/%E0%A4%A'), 400);
  assert.equal(await get('/package.json'), 200, 'still up');
});

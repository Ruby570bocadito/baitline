// A live check of /api/video against the real YouTube Data API: api/video.js's own handler, in this process (no server),
// asked about a few videos given on the command line. Every call costs 1 unit of the project's daily quota, which the
// census needs, so it takes at most 5 ids and asks each one once (a repeat is answered from the handler's memory). Pick
// honest public videos (a well-known programming tutorial) and a made-up id; never put an id in a file of this
// repository.
//
//   PowerShell: $env:YOUTUBE_API_KEY = [Environment]::GetEnvironmentVariable('YOUTUBE_API_KEY','User'); node dev/video-smoke.mjs <id> [<id>...]
//
// It prints only what a check needs: each answer's status, verdict, number of signals and time, and whether anything in
// it could be a live link. Never the key, the title or the description.
import { SITE, createHandler } from '../api/video.js';
import { findBareHosts } from '../census/lib.ts';

const ids = process.argv.slice(2);
if (!ids.length || ids.length > 5) {
  console.error('usage: node dev/video-smoke.mjs <id> [<id>...]   (1 to 5 video ids, each costs 1 quota unit)');
  process.exit(2);
}
if (!process.env.YOUTUBE_API_KEY) {
  console.error('YOUTUBE_API_KEY is not set in this shell');
  process.exit(2);
}

const logs = [];
const handler = createHandler({
  env: { VIDEO_CHECK_ENABLED: '1', YOUTUBE_API_KEY: process.env.YOUTUBE_API_KEY },
  allowLocal: false,
  trustProxy: false,
  log: (...a) => logs.push(a.join(' ')),
});

/** One request through the handler, as Vercel would hand it over (the body already read). */
async function ask(id) {
  const req = { method: 'POST', headers: { origin: SITE, 'content-type': 'application/json' }, socket: { remoteAddress: '127.0.0.1' }, body: { id } };
  const res = {
    statusCode: 0,
    headersSent: false,
    text: '',
    setHeader() {},
    end(t) {
      this.text = t ?? '';
      this.headersSent = true;
    },
  };
  const started = Date.now();
  await handler(req, res);
  return { status: res.statusCode, ms: Date.now() - started, json: JSON.parse(res.text) };
}

let failures = 0;
for (const [i, id] of [...ids, ids[0]].entries()) {
  const r = await ask(id);
  const texts = JSON.stringify(r.json);
  const live = /[a-z][a-z0-9+.-]*:\/\//i.test(texts) || findBareHosts(texts).length > 0;
  if (live) failures++;
  const what = r.status === 200 ? `${r.json.verdict}, ${r.json.signals.length} signal(s)` : r.json.error;
  console.log(`${i === ids.length ? 'repeat of the first' : `video ${i + 1}`}: ${r.status} ${what}, ${r.ms} ms${live ? ', LIVE LINK IN THE ANSWER' : ''}`);
}
console.log(`calls to YouTube: ${handler.budget.used()} (the repeat came from memory: ${handler.budget.used() === ids.length ? 'yes' : 'no'})`);
for (const line of logs) console.log(`log: ${line}`);
process.exit(failures ? 1 : 0);

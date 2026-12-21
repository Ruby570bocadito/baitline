// A live check of /api/post against the real public services of X and Bluesky: api/post.js's own handler, in this process
// (no server), asked about a few posts given on the command line. No key is needed and nothing is spent, but it is other
// people's service, so it takes at most 3 links and asks each one once (a repeat is answered from the handler's memory).
// Pick honest posts of official accounts and never put a post's link in a file of this repository.
//
//   node dev/post-smoke.mjs <link> [<link>...]        (x.com/…/status/… or bsky.app/profile/…/post/…)
//
// The links are read by the page's own code (web/src/video/link.js), so this covers the whole way but the browser. It
// prints only what a check needs: each answer's status, verdict, number of signals, length of its excerpt and time, and
// whether anything in it could be a live link or an account's name. Never the post's text, its link or its author.
import { SITE, createHandler } from '../api/post.js';
import { readTarget } from '../web/src/video/link.js';
import { findBareHosts } from '../census/lib.ts';

const links = process.argv.slice(2);
const targets = links.map(readTarget);
if (!links.length || links.length > 3 || targets.some((t) => t.kind !== 'post')) {
  console.error('usage: node dev/post-smoke.mjs <link> [<link>...]   (1 to 3 links to posts on X or Bluesky)');
  for (const [i, t] of targets.entries()) if (t.kind !== 'post') console.error(`link ${i + 1}: ${t.kind}`);
  process.exit(2);
}

const logs = [];
let calls = 0;
const handler = createHandler({
  env: { POST_CHECK_ENABLED: '1' },
  allowLocal: false,
  trustProxy: false,
  log: (...a) => logs.push(a.join(' ')),
  fetch: (url, init) => {
    calls++;
    return fetch(url, init);
  },
});

/** One request through the handler, as Vercel would hand it over (the body already read). */
async function ask(post) {
  const req = { method: 'POST', headers: { origin: SITE, 'content-type': 'application/json' }, socket: { remoteAddress: '127.0.0.1' }, body: post };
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
let first = 0;
for (const [i, t] of [...targets, targets[0]].entries()) {
  if (i === targets.length) first = calls;
  const r = await ask(t.post);
  const texts = JSON.stringify(r.json);
  const live = /[a-z][a-z0-9+.-]*:\/\//i.test(texts) || findBareHosts(texts).length > 0;
  const name = /@[\p{L}\p{N}_]/u.test(texts);
  if (r.status !== 200 || live || name) failures++;
  const what = r.status === 200 ? `${r.json.verdict}, ${r.json.signals.length} signal(s), an excerpt of ${[...r.json.excerpt].length} characters` : r.json.error;
  console.log(`${i === targets.length ? 'repeat of the first' : `post ${i + 1} (${t.post.platform}${t.post.handle ? ', by handle' : t.post.did ? ', by did' : ''})`}: ${r.status} ${what}, ${r.ms} ms${live ? ', LIVE LINK IN THE ANSWER' : ''}${name ? ', AN ACCOUNT NAME IN THE ANSWER' : ''}`);
}
console.log(`calls to X and Bluesky: ${calls} (the repeat came from memory: ${calls === first ? 'yes' : 'no'})`);
for (const line of logs) console.log(`log: ${line}`);
process.exit(failures ? 1 : 0);

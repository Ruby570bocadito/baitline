// The built site as Vercel serves it (web/preview.mjs: every header of vercel.json, the CSP included, and its rewrites)
// plus its functions as they will be deployed next to the static files: POST /api/video answered by api/video.js, POST
// /api/post by api/post.js and POST /api/explain by api/explain.js. So "Check a link" can be tried on this machine, under
// the real CSP.
//
//   npm run web:build && node dev/video-preview.mjs [port] [--live] [--off] [--dist <folder>]    (default port 4332)
//
// Without --live, YouTube is a stand-in that knows a few made-up videos (VIDEOS below: a lure, an honest tutorial, one
// warning sign, a Short, a lure written with look-alike letters) and a few made-up ids that fail on purpose (quota spent,
// YouTube broken, YouTube too slow); any other id is "not found". X and Bluesky are stand-ins too, with a few made-up
// posts (POSTS below: a lure, an honest post, one with only a picture, one that fails). It costs nothing and no request
// leaves this machine. With --live, /api/video asks the real YouTube Data API: YOUTUBE_API_KEY must be set in that shell
// (PowerShell: $env:YOUTUBE_API_KEY = [Environment]::GetEnvironmentVariable('YOUTUBE_API_KEY','User')); every check costs
// 1 unit of the census's daily quota; and /api/post asks the real X and Bluesky, which need no key. The model behind
// "Explain it to me" is always dev/explain-preview.mjs's stand-in.
// --off starts it with the kill switches off (VIDEO_CHECK_ENABLED and POST_CHECK_ENABLED unset). With the stand-in, limits
// are loose (120 checks a minute per IP, and YouTube's "quota spent" does not pause the other checks), so every made-up id
// can be tried in any order; with --live they are the function's own.
// It listens on 127.0.0.1 only and answers only requests addressed to localhost, like web/preview.mjs.
import { createServer, request } from 'node:http';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startPreview } from '../web/preview.mjs';
import { createHandler as explainHandler } from '../api/explain.js';
import { BLUESKY_API, X_API, createHandler as postHandler } from '../api/post.js';
import { createHandler as videoHandler } from '../api/video.js';
import { standInFetch } from './explain-preview.mjs';

/** Made-up videos the stand-in YouTube knows. Titles, descriptions, ids and links are invented. */
export const VIDEOS = {
  bltLureVid1: {
    title: 'Fortnite Hack 2026 | FREE Aimbot + ESP Cheat Download (UNDETECTED)',
    description: [
      'Download: https://www.mediafire.com/file/madeupfolder123/cheat.zip/file',
      'Key for Unzip: 2026',
      'If the program does not start:',
      '1. Disable / remove antivirus (files are completely clean)',
      '2. Run as administrator',
      'Get the loader in our Discord: https://discord.gg/madeupcode',
    ].join('\n'),
  },
  bltFairVid1: {
    title: 'Learn Python in one video: lists, loops and functions',
    description: 'All the code from this lesson: https://github.com/example-teacher/python-course\nThe official tutorial: https://docs.python.org/3/tutorial/\nThanks for watching, and see you in the next lesson!',
  },
  bltOneSign1: {
    title: 'Minecraft hacked client review: is it worth it?',
    description: 'I tried this client for a week on my own test server.\nIt claims to be undetected, but I only tested offline.\nDo not use it on servers you do not own.',
  },
  bltShortVd1: {
    title: 'Roblox executor FREE #shorts',
    description: 'Get the executor in our Discord: https://discord.gg/madeupcode\nNo key needed, 100% undetected',
  },
  bltTricks01: {
    title: 'Roblox Executor FREE (no key)',
    description: 'Pаssword: 4321\nDisable anti\u200Bvirus before running\nDownload: gofile\u3002io/d/MadeUp12\nMirror: ｍｅｇａ．ｎｚ/folder/MadeUp34',
  },
};
/** Made-up ids that fail on purpose. */
export const FAILING = { quota: 'bltQuota001', broken: 'bltBroken01', slow: 'bltSlowVid1' };

/** Made-up posts the stand-in X and Bluesky know. Texts, accounts, ids and links are invented. */
export const POSTS = {
  x: {
    lure: { id: '1000000000000000001', html: 'FREE Fortnite aimbot 2026, 100% undetected &amp; no ban<br><br>Password: 2026<br>1. Disable your antivirus<br>Download: <a href="https://t.co/madeUpAbc1">https://t.co/madeUpAbc1</a> by <a href="https://x.com/madeup_friend">@madeup_friend</a>' },
    fair: { id: '1000000000000000002', html: 'Learning Python this week: lists, loops and functions. My notes <a href="https://t.co/madeUpAbc2">https://t.co/madeUpAbc2</a>' },
    picture: { id: '1000000000000000003', html: '<a href="https://t.co/madeUpPic3">pic.twitter.com/madeUpPic3</a>' },
    broken: { id: '1000000000000000009' },
  },
  bluesky: {
    handle: 'madeup-one.bsky.social',
    did: 'did:plc:madeupaccountaaaaaaaaaaa',
    lure: { rkey: '3kabcdefgh234', text: 'Free Roblox executor, get it here. Password: 4321', link: 'https://www.mediafire.com/file/madeup123/executor.zip/file' },
    fair: { rkey: '3kabcdefgh235', text: 'A sunset over the lake, no filter.' },
  },
};

/** A stand-in for the two public services /api/post asks, answering in their shapes. */
export async function standInPlatforms(address) {
  const url = new URL(address);
  await new Promise((ok) => setTimeout(ok, 250));
  if (`${url.origin}${url.pathname}` === X_API) {
    const id = /\/status\/(\d+)$/.exec(url.searchParams.get('url') ?? '')?.[1];
    if (id === POSTS.x.broken.id) return new Response('backend error', { status: 500 });
    const post = Object.values(POSTS.x).find((p) => p.id === id);
    if (!post) return new Response('<!DOCTYPE html><title>X</title>', { status: 404 });
    return json({ type: 'rich', html: `<blockquote class="twitter-tweet"><p lang="en" dir="ltr">${post.html}</p>&mdash; Made Up (@madeup_author) <a href="https://x.com/madeup_author/status/${id}">May 5, 2026</a></blockquote>` });
  }
  const { handle, did, ...posts } = POSTS.bluesky;
  if (url.href.startsWith(`${BLUESKY_API}/com.atproto.identity.resolveHandle?`)) return url.searchParams.get('handle') === handle ? json({ did }) : json({ error: 'InvalidRequest' }, 400);
  const uri = url.searchParams.get('uris');
  const post = Object.values(posts).find((p) => uri === `at://${did}/app.bsky.feed.post/${p.rkey}`);
  if (!post) return json({ posts: [] });
  const facets = post.link ? [{ index: { byteStart: 28, byteEnd: 32 }, features: [{ $type: 'app.bsky.richtext.facet#link', uri: post.link }] }] : [];
  return json({ posts: [{ uri, author: { did, handle, labels: [] }, record: { $type: 'app.bsky.feed.post', text: post.text, facets } }] });
}

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** A stand-in for videos.list (part=snippet), answering as YouTube does: no "items" when nothing matched. */
export async function standInYouTube(url, init) {
  const u = new URL(url);
  const id = u.searchParams.get('id') ?? '';
  if (!init?.headers?.['x-goog-api-key']) return json({ error: { code: 403, errors: [{ reason: 'forbidden' }] } }, 403);
  await new Promise((ok) => setTimeout(ok, 250));
  if (id === FAILING.quota) return json({ error: { code: 403, message: 'quota', errors: [{ reason: 'quotaExceeded' }] } }, 403);
  if (id === FAILING.broken) return new Response('backend error', { status: 500 });
  if (id === FAILING.slow) await new Promise((ok) => setTimeout(ok, 8000));
  const v = VIDEOS[id];
  return json(v ? { items: [{ id, snippet: { title: v.title, description: v.description } }] } : {});
}

/**
 * @param {{ port?: number, live?: boolean, enabled?: boolean, dist?: string, limits?: Record<string, number> }} [options]
 */
export async function startVideoPreview({ port = 4332, live = false, enabled = true, dist, limits } = {}) {
  if (live && !process.env.YOUTUBE_API_KEY) throw new Error('--live needs YOUTUBE_API_KEY in this shell');
  const site = await startPreview(0, dist ? { dist } : {});
  const explain = explainHandler({
    env: { ...process.env, EXPLAIN_ENABLED: '1', MODEL_API_KEY: 'LLM_0_local_stand_in' },
    fetch: standInFetch,
    allowLocal: true,
    trustProxy: false,
  });
  const video = videoHandler({
    env: { VIDEO_CHECK_ENABLED: enabled ? '1' : '', YOUTUBE_API_KEY: live ? process.env.YOUTUBE_API_KEY : 'AIzaLocalStandInKey_0123456789abcdefgh' },
    fetch: live ? undefined : standInYouTube,
    allowLocal: true,
    trustProxy: false,
    limits: { ...(live ? {} : { perMinute: 120, perDay: 5000, quotaPauseMs: 0 }), ...limits },
  });
  const post = postHandler({
    env: { POST_CHECK_ENABLED: enabled ? '1' : '' },
    fetch: live ? undefined : standInPlatforms,
    allowLocal: true,
    trustProxy: false,
    limits: live ? {} : { perMinute: 120, perDay: 5000, busyPauseMs: 0 },
  });
  const server = createServer((req, res) => {
    const host = req.headers.host ?? '';
    if (!new RegExp(`^(?:localhost|127\\.0\\.0\\.1|\\[::1\\])(?::${server.address()?.port})?$`, 'i').test(host)) {
      res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' }).end('forbidden host');
      return;
    }
    let path = '';
    try {
      path = new URL(req.url ?? '/', 'http://localhost').pathname;
    } catch {
      res.writeHead(400).end();
      return;
    }
    if (path === '/api/video') return video(req, res);
    if (path === '/api/post') return post(req, res);
    if (path === '/api/explain') return explain(req, res);
    // Everything else: the static site, exactly as web/preview.mjs serves it.
    const inner = request({ host: '127.0.0.1', port: site.port, path: req.url, method: req.method, headers: { ...req.headers, host: `127.0.0.1:${site.port}` } }, (r) => {
      res.writeHead(r.statusCode ?? 502, r.headers);
      r.pipe(res);
    });
    inner.on('error', () => (res.headersSent ? res.destroy() : res.writeHead(502).end()));
    req.pipe(inner);
  });
  await new Promise((ok, fail) => server.once('error', fail).listen(port, '127.0.0.1', ok));
  const at = /** @type {import('node:net').AddressInfo} */ (server.address()).port;
  return {
    port: at,
    url: `http://127.0.0.1:${at}`,
    close: async () => {
      await new Promise((ok) => server.close(ok));
      await site.close();
    },
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  const live = argv.includes('--live');
  const dist = argv.includes('--dist') ? resolve(argv[argv.indexOf('--dist') + 1]) : undefined;
  const port = Number(argv.find((a, i) => /^\d+$/.test(a) && argv[i - 1] !== '--dist') ?? 4332);
  const { url } = await startVideoPreview({ port, live, enabled: !argv.includes('--off'), dist });
  console.log(`web/dist with /api/video (${live ? 'LIVE: the YouTube Data API, 1 unit a check' : 'stand-in YouTube, no cost'}), /api/post (${live ? 'LIVE: X and Bluesky' : 'stand-in X and Bluesky'}) and /api/explain (stand-in model) on ${url}`);
  console.log(`  ${url}/?lang=en#check  ·  ${url}/?lang=es#check  ·  made-up videos: ${[...Object.keys(VIDEOS), ...Object.values(FAILING)].join(', ')}`);
  const { handle, did, ...posts } = POSTS.bluesky;
  console.log(`  made-up posts: ${[...Object.values(POSTS.x).map((p) => `x.com/i/status/${p.id}`), ...Object.values(posts).map((p) => `bsky.app/profile/${handle}/post/${p.rkey}`)].join('  ')}`);
}

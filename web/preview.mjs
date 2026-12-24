// Local preview of the built website (web/dist) served the way Vercel serves it: every header of vercel.json (the CSP
// included), its rewrites (/demo, /week), files before rewrites, and 404.html with status 404 for anything else. So the
// pages at their real addresses (/, /demo, /week) can be checked locally before a deploy. No dependencies.
//
//   npm run web:build && node web/preview.mjs [port]      (default 4320; 0 picks a free port)
//
// It listens on 127.0.0.1 only and answers only requests addressed to localhost (no DNS rebinding), serves nothing
// outside web/dist and no dot-file (except .well-known). web/check-pages.mjs starts it on a free port.
import { createServer } from 'node:http';
import { readFile, realpath, stat } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const DIST = resolve(here, 'dist');
const VERCEL = JSON.parse(readFileSync(resolve(here, '..', 'vercel.json'), 'utf8'));
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.webm': 'video/webm',
  '.mp4': 'video/mp4',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

/** A vercel.json source ("/(.*)", "/static/(.*)", "/demo", "/blog/:slug") as an anchored regular expression. */
function pattern(source) {
  const re = source
    .split(/(\(\.\*\)|:[A-Za-z]\w*)/)
    .map((part) => (part === '(.*)' ? '(.*)' : part.startsWith(':') ? '([^/]+)' : part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
    .join('');
  return new RegExp(`^${re}$`);
}
const HEADERS = (VERCEL.headers ?? []).map((h) => ({ match: pattern(h.source), headers: h.headers }));
const REWRITES = (VERCEL.rewrites ?? []).map((r) => ({ match: pattern(r.source), destination: r.destination }));

/** Every header whose source matches the path, later rules overriding earlier ones (as Vercel merges them). */
function headersFor(path) {
  const out = {};
  for (const rule of HEADERS) if (rule.match.test(path)) for (const { key, value } of rule.headers) out[key.toLowerCase()] = value;
  return out;
}

/** The file under the built site (web/dist) for a request path, or null: no dot-files, nothing outside, symlinks checked. */
async function fileFor(path, dist = DIST) {
  const parts = path.split('/').filter(Boolean);
  if (parts.some((p) => p === '..' || (p.startsWith('.') && p !== '.well-known') || p.includes(':') || p.includes('\\'))) return null;
  const asked = resolve(dist, ...parts);
  try {
    const real = await realpath(asked);
    const inside = relative(await realpath(dist), real);
    if (!inside || inside.startsWith(`..${sep}`) || inside === '..' || isAbsolute(inside)) return null;
    return (await stat(real)).isFile() ? real : null; // a folder is not a file: Vercel needs the rewrite for /demo/
  } catch {
    return null;
  }
}

/** `dist`: another build of the site to serve instead of web/dist (dev/explain-preview.mjs builds one aside). */
export async function startPreview(port = 4320, { dist = DIST } = {}) {
  const server = createServer(async (req, res) => {
    const plain = (status, body) => res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8' }).end(body);
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD') return plain(405, 'method not allowed');
      const host = req.headers.host ?? '';
      if (!new RegExp(`^(?:localhost|127\\.0\\.0\\.1|\\[::1\\])(?::${server.address()?.port})?$`, 'i').test(host)) return plain(403, 'forbidden host');
      let path;
      try {
        path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      } catch {
        return plain(400, 'bad request');
      }
      if (path.includes('\0')) return plain(400, 'bad request');
      // Files first, then the rewrites, then the 404 page.
      let status = 200;
      let file = await fileFor(path === '/' ? '/index.html' : path, dist);
      if (!file) {
        const rewrite = REWRITES.find((r) => r.match.test(path));
        if (rewrite) file = await fileFor(rewrite.destination, dist);
      }
      if (!file) {
        status = 404;
        file = await fileFor('/404.html', dist);
        if (!file) return plain(404, 'not found');
      }
      const body = await readFile(file);
      res.writeHead(status, {
        ...headersFor(path),
        'content-type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream',
        'cache-control': 'no-store',
      });
      res.end(req.method === 'HEAD' ? undefined : body);
    } catch {
      if (!res.headersSent) plain(500, 'error');
      else res.destroy();
    }
  });
  await new Promise((ok, fail) => server.once('error', fail).listen(port, '127.0.0.1', ok));
  const at = server.address().port;
  return { port: at, url: `http://127.0.0.1:${at}`, close: () => new Promise((ok) => server.close(ok)) };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { url } = await startPreview(Number(process.argv[2] ?? 4320));
  console.log(`web/dist as Vercel serves it, on ${url} (the CSP of vercel.json applies): ${url}/ · ${url}/demo · ${url}/week`);
}

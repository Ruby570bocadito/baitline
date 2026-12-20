// Tiny static server for local previews: the website build (web/dist), the extension fixtures (dev/), web/og/og.html
// with its fonts from node_modules/@fontsource. No dependencies.
//
//   node dev/serve.mjs [port]        (default 4317; 0 picks a free port)
//
// It listens on 127.0.0.1 only and answers only requests addressed to localhost, so nothing else on the network and
// no web page (DNS rebinding) can read the repository through it. It never serves data/raw (raw census exports with
// live malicious links, labelling rounds), data/runs-private (the private run files), .env files, .git, or any other
// dot-file or dot-folder (except .well-known), whatever the case, encoding or symlink used to ask for them.
import { createServer } from 'node:http';
import { readFile, realpath } from 'node:fs/promises';
import { extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const PORT = Number(process.argv[2] ?? process.env.PORT ?? 4317);
const HOST = '127.0.0.1';
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

/** Repository paths (lower case, "/"-separated) that are never served, with everything under them. */
const DENIED = ['data/raw', 'data/runs-private'];

/** Why a repository-relative path must not be served, or null if it may be. */
function refusal(rel) {
  const parts = rel.split(/[\\/]+/).filter(Boolean).map((p) => p.toLowerCase().replace(/[. ]+$/, '')); // Windows drops trailing dots and spaces
  if (parts.some((p) => p === '..')) return 'outside the repository';
  if (parts.some((p) => p.startsWith('.') && p !== '.well-known')) return 'dot-file';
  const path = parts.join('/');
  if (DENIED.some((d) => path === d || path.startsWith(`${d}/`))) return 'private data';
  if (parts.some((p) => p.includes(':'))) return 'alternate stream'; // NTFS name:stream
  return null;
}

const allowedHost = (host) => new RegExp(`^(?:localhost|127\\.0\\.0\\.1|\\[::1\\])(?::${server.address()?.port ?? PORT})?$`, 'i').test(host ?? '');

const server = createServer(async (req, res) => {
  const send = (status, body = '') => res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8', 'x-content-type-options': 'nosniff' }).end(body);
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, 'method not allowed');
    if (!allowedHost(req.headers.host)) return send(403, 'forbidden host');
    let rel;
    try {
      rel = decodeURIComponent(new URL(req.url, 'http://localhost').pathname).replace(/^[\\/]+/, '');
    } catch {
      return send(400, 'bad request');
    }
    if (rel.includes('\0')) return send(400, 'bad request');
    rel ||= 'dev/index.html';
    if (refusal(rel)) return send(403, 'forbidden');

    // Check again where the path really leads (symlinks, junctions, case, 8.3 short names).
    const asked = resolve(ROOT, rel);
    let real;
    try {
      real = await realpath(asked);
    } catch {
      return send(404, 'not found');
    }
    const inside = relative(await realpath(ROOT), real);
    if (!inside || inside.startsWith(`..${sep}`) || inside === '..' || isAbsolute(inside) || refusal(inside)) return send(403, 'forbidden');

    const body = await readFile(real);
    res.writeHead(200, { 'content-type': TYPES[extname(real).toLowerCase()] ?? 'application/octet-stream', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch (err) {
    if (!res.headersSent) send(err?.code === 'EISDIR' ? 404 : 500, err?.code === 'EISDIR' ? 'not found' : 'error');
    else res.destroy();
  }
});

server.listen(PORT, HOST, () => console.log(`serving ${ROOT} on http://${HOST}:${server.address().port} (data/raw, data/runs-private, .env and .git are refused)`));

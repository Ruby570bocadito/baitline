// The built site as Vercel serves it (web/preview.mjs: every header of vercel.json, the CSP included, and its rewrites)
// plus POST /api/explain answered by api/explain.js, as it will be deployed next to the static files. So the "Explain it
// to me" button can be tried on this machine, under the real CSP.
//
//   npm run web:build && node dev/explain-preview.mjs [port] [--live] [--dist <folder>]    (default port 4330; 0 = free)
//
// --dist serves another build of the site instead of web/dist: `node dev/explain-preview.mjs --build` builds one into
// <temp>/baitline-explain-site (vite with the site's config, nothing in web/dist is touched) and serves it.
//
// Without --live the model's API is a stand-in that answers with a fixed text, marked as a stand-in, and costs nothing.
// With --live the handler calls Meta's Model API: MODEL_API_KEY must be set in that shell (PowerShell:
// $env:MODEL_API_KEY = [Environment]::GetEnvironmentVariable('MODEL_API_KEY','User')). It listens on 127.0.0.1 only and
// answers only requests addressed to localhost, like web/preview.mjs.
import { execFileSync } from 'node:child_process';
import { createServer, request } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startPreview } from '../web/preview.mjs';
import { createHandler } from '../api/explain.js';

/** A stand-in for Meta's API: a fixed explanation in the language of the prompt, marked as a stand-in. */
export async function standInFetch(_url, init) {
  const { messages } = JSON.parse(init.body);
  const es = messages[0].content.startsWith('Escribes');
  const content = es
    ? 'Vista previa local: texto de prueba, no escrito por la IA. Estas señales juntas son el cebo de siempre: una descarga que el antivirus no puede revisar y una promesa que nadie puede cumplir.\n\n1. No lo descargues.\n2. Deja el antivirus encendido.\n3. Denuncia el vídeo en YouTube.'
    : 'Local preview: a stand-in text, not written by the AI. Together these signs are the usual bait: a download your antivirus cannot check, and a promise nobody can keep.\n\n1. Do not download it.\n2. Keep your antivirus on.\n3. Report the video on YouTube.';
  await new Promise((ok) => setTimeout(ok, 400));
  return new Response(JSON.stringify({ model: 'stand-in', choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }], usage: {} }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
export const ASIDE = join(tmpdir(), 'baitline-explain-site');

/** Builds the site into `out` (not web/dist, which other work may be using): the data sync, then vite with the site's
 *  own config and plugins (the 404 page, /demo and /week). "Explain it to me" is in it even while the site itself does not
 *  offer it (web/explain-on.mjs), so the checks keep trying it. */
export function buildAside(out = ASIDE) {
  const run = (args) => execFileSync(process.execPath, args, { cwd: ROOT, stdio: 'inherit', env: { ...process.env, EXPLAIN_BUTTON: '1' } });
  run([join(ROOT, 'web', 'sync-data.mjs')]);
  run([join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--config', join(ROOT, 'web', 'vite.site.config.mjs'), '--outDir', out, '--emptyOutDir', '--logLevel', 'warn']);
  return out;
}

/**
 * @param {{ port?: number, live?: boolean, dist?: string, limits?: Record<string, number> }} [options]
 */
export async function startExplainPreview({ port = 4330, live = false, dist, limits } = {}) {
  if (live && !process.env.MODEL_API_KEY) throw new Error('--live needs MODEL_API_KEY in this shell');
  const site = await startPreview(0, dist ? { dist } : {});
  const handler = createHandler({
    env: { ...process.env, EXPLAIN_ENABLED: '1', MODEL_API_KEY: live ? process.env.MODEL_API_KEY : 'LLM_0_local_stand_in' },
    fetch: live ? undefined : standInFetch,
    allowLocal: true,
    trustProxy: false,
    limits,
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
    if (path === '/api/explain') {
      handler(req, res);
      return;
    }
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
  const port = Number(argv.find((a, i) => /^\d+$/.test(a) && argv[i - 1] !== '--dist') ?? 4330);
  const dist = argv.includes('--build') ? buildAside() : argv.includes('--dist') ? resolve(argv[argv.indexOf('--dist') + 1]) : undefined;
  const { url } = await startExplainPreview({ port, live, dist });
  console.log(`web/dist with /api/explain (${live ? 'LIVE: Meta Model API' : 'stand-in model, no cost'}) on ${url}  ·  ${url}/?lang=en#check  ·  ${url}/?lang=es#check`);
}

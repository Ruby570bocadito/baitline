// A live check of /api/explain through its own handler, on a local port, the way the site calls it: three fixed
// requests (a video lure in English, a file that ran in Spanish, a video with one sign in English), and for each only the
// status, the time it took and the text. LIVE: it calls Meta's Model API and costs money, so it is not part of npm test.
//
//   PowerShell:  $env:MODEL_API_KEY = [Environment]::GetEnvironmentVariable('MODEL_API_KEY','User'); node dev/explain-smoke.mjs
//
// The key is read from the environment and only ever goes into the upstream request's Authorization header: never
// printed. The kill switch is turned on for this process only.
import { createServer, request } from 'node:http';
import { SITE, createHandler } from '../api/explain.js';

const CASES = [
  { lang: 'en', context: 'video', ageBand: '13to17', signals: ['archive_password', 'disable_antivirus', 'file_host'], offersDownload: true },
  { lang: 'es', context: 'file', ageBand: '13to17', signals: [], fileIndicators: ['program', 'packed', 'discord-token', 'login-data'], ranIt: 'yes', device: 'own', accounts: ['discord', 'roblox'], since: 'minutes' },
  { lang: 'en', context: 'video', ageBand: 'under13', signals: ['undetected_claim'], offersDownload: false },
];

if (!process.env.MODEL_API_KEY) {
  console.error("MODEL_API_KEY is not set in this shell. In PowerShell: $env:MODEL_API_KEY = [Environment]::GetEnvironmentVariable('MODEL_API_KEY','User')");
  process.exit(1);
}
const handler = createHandler({ env: { ...process.env, EXPLAIN_ENABLED: '1' }, allowLocal: false, trustProxy: false });
const server = createServer(handler);
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const { port } = /** @type {import('node:net').AddressInfo} */ (server.address());

const post = (body) =>
  new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const req = request(
      { host: '127.0.0.1', port, path: '/api/explain', method: 'POST', headers: { origin: SITE, 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) } },
      (res) => {
        let text = '';
        res.setEncoding('utf8');
        res.on('data', (d) => (text += d));
        res.on('end', () => resolve({ status: res.statusCode, text }));
      },
    );
    req.on('error', reject);
    req.end(data);
  });

let failed = 0;
for (const facts of CASES) {
  const started = Date.now();
  const { status, text } = await post(facts);
  const ms = Date.now() - started;
  let shown = text;
  try {
    const j = JSON.parse(text);
    if (j.paragraphs) shown = [...j.paragraphs, ...j.steps.map((s, i) => `${i + 1}. ${s}`)].join('\n');
  } catch {
    /* shown as it came */
  }
  if (status !== 200) failed++;
  console.log(`\nstatus ${status} · ${ms} ms\n${shown}`);
}
server.close();
process.exit(failed ? 1 : 0);

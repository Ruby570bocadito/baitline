// Blocklist baseline: would today's reputation services have flagged each sampled video's download link?
// LOOKUPS ONLY, against URLhaus (abuse.ch) and VirusTotal. No link is ever visited, resolved or downloaded.
//
//   node analysis/reputation.ts data/raw/<run>.jsonl data/raw/labeling/key.json
//
// Needs ABUSECH_AUTH_KEY and VT_API_KEY. VirusTotal's free tier allows 4 lookups a minute, so this is slow; results
// are cached in data/raw/reputation-cache.json (raw links: git-ignored) and summarised per video in
// data/public/reputation.json (no links). For a later labelling round (a key.json in data/raw/labeling/round-<n>/)
// the summary goes to data/public/reputation-round-<n>.json instead, so round 1's file is never overwritten.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { hostOf } from '../src/defang.ts';
import { roundOf } from './sample-lib.ts';
import { reputationFile } from './evaluate-lib.ts';

const [rawPath, keyPath] = process.argv.slice(2);
const ABUSE = process.env.ABUSECH_AUTH_KEY;
const VT = process.env.VT_API_KEY;
if (!rawPath || !keyPath || !ABUSE || !VT) throw new Error('usage: node analysis/reputation.ts <raw.jsonl> <key.json> (with ABUSECH_AUTH_KEY, VT_API_KEY)');

// For links on these hosts the host says nothing (MediaFire is not malicious); the exact link is looked up instead.
const GENERIC = /^(mediafire\.com|app\.mediafire\.com|mega\.nz|mega\.io|drive\.google\.com|docs\.google\.com|sites\.google\.com|share\.google|dropbox\.com|github\.com|gofile\.io|pixeldrain\.com|1drv\.ms|cutt\.ly|tinyurl\.com|bit\.ly|is\.gd|rb\.gy|goo\.gl|t\.co|linkvertise\.com|link-target\.net|pastebin\.com|fex\.net|sendspace\.com|upload\.ee|krakenfiles\.com|direct-link\.net|work\.ink|lootlabs\.gg|loot-link\.com|lootdest\.org)$/;

const CACHE = join('data', 'raw', 'reputation-cache.json');
const cache: Record<string, any> = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, 'utf8')) : {};
const save = () => writeFileSync(CACHE, JSON.stringify(cache, null, 1));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function urlhaus(kind: 'url' | 'host', value: string) {
  const r = await fetch(`https://urlhaus-api.abuse.ch/v1/${kind}/`, {
    method: 'POST',
    headers: { 'Auth-Key': ABUSE!, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ [kind]: value }),
  });
  const j = await r.json();
  if (j.query_status !== 'ok') return { listed: false };
  return kind === 'url' ? { listed: true, threat: j.threat, status: j.url_status } : { listed: Number(j.url_count) > 0, urls: Number(j.url_count) };
}

let vtCalls = 0;
async function virustotal(kind: 'url' | 'domain', value: string) {
  if (vtCalls++ > 0) await sleep(15500); // free tier: 4 per minute
  const path = kind === 'domain' ? `domains/${value}` : `urls/${Buffer.from(value).toString('base64url')}`;
  const r = await fetch(`https://www.virustotal.com/api/v3/${path}`, { headers: { 'x-apikey': VT! } });
  if (r.status === 404) return { seen: false, malicious: 0 };
  if (r.status === 429) throw new Error('VirusTotal quota reached; run again later (cache keeps progress)');
  if (!r.ok) return { error: r.status };
  const s = (await r.json()).data?.attributes?.last_analysis_stats ?? {};
  return { seen: true, malicious: s.malicious ?? 0, suspicious: s.suspicious ?? 0 };
}

const keyFile = JSON.parse(readFileSync(keyPath, 'utf8'));
const key = keyFile.key as Record<string, unknown>;
const OUT = join('data', 'public', reputationFile(keyFile.round ?? roundOf(dirname(keyPath))));
const items = readFileSync(rawPath, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((x) => key[x.id]);

// What to look up: the exact link for generic hosts, the host for everything else.
const targets = new Map<string, { kind: 'url' | 'host'; value: string }>();
for (const it of items) {
  for (const link of it.links as string[]) {
    const host = hostOf(link);
    if (!host) continue;
    if (GENERIC.test(host)) targets.set(`url:${link}`, { kind: 'url', value: link });
    else targets.set(`host:${host}`, { kind: 'host', value: host });
  }
}
const todo = [...targets.entries()].filter(([k]) => !cache[k]);
console.log(`sampled videos ${items.length} · lookups needed ${targets.size} · cached ${targets.size - todo.length} · ~${Math.ceil((todo.length * 15.5) / 60)} min`);

for (const [k, t] of todo) {
  const uh = await urlhaus(t.kind, t.value);
  const vt = await virustotal(t.kind === 'host' ? 'domain' : 'url', t.value);
  cache[k] = { checkedAt: new Date().toISOString(), urlhaus: uh, virustotal: vt };
  save();
}

const flagged = (k: string) => {
  const c = cache[k];
  return Boolean(c && (c.urlhaus?.listed || (c.virustotal?.malicious ?? 0) >= 2));
};
const perVideo: Record<string, { links: number; flagged: boolean; unseenByVirusTotal: number }> = {};
for (const it of items) {
  const ks = (it.links as string[])
    .map((l) => {
      const h = hostOf(l);
      return h ? (GENERIC.test(h) ? `url:${l}` : `host:${h}`) : null;
    })
    .filter((k): k is string => k !== null);
  perVideo[it.id] = {
    links: ks.length,
    flagged: ks.some(flagged),
    unseenByVirusTotal: ks.filter((k) => cache[k]?.virustotal?.seen === false).length,
  };
}
const generic = [...targets.entries()].filter(([, t]) => t.kind === 'url').map(([k]) => cache[k]).filter(Boolean);
writeFileSync(
  OUT,
  JSON.stringify(
    {
      checkedAt: new Date().toISOString(),
      rule: 'URLhaus listed, or 2+ VirusTotal engines',
      genericHostLinks: {
        checked: generic.length,
        flagged: generic.filter((c) => c.urlhaus?.listed || (c.virustotal?.malicious ?? 0) >= 2).length,
        neverSeenByVirusTotal: generic.filter((c) => c.virustotal?.seen === false).length,
      },
      perVideo,
    },
    null,
    1,
  ),
);
const vids = Object.values(perVideo);
console.log(`videos with links ${vids.filter((v) => v.links).length} · flagged by blocklists ${vids.filter((v) => v.flagged).length}`);

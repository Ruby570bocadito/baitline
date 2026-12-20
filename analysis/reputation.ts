// Blocklist baseline: would today's reputation services have flagged each sampled video's download link?
// LOOKUPS ONLY, against URLhaus (abuse.ch) and VirusTotal. No link is ever visited, resolved or downloaded. Google Safe
// Browsing is not queried.
//
//   node analysis/reputation.ts data/raw/<run>.jsonl data/raw/labeling/key.json
//
// Lookups missing from the cache need ABUSECH_AUTH_KEY and VT_API_KEY (VirusTotal's free tier allows 4 lookups a
// minute, so this is slow). Results are cached in data/raw/reputation-cache.json (raw links: git-ignored) and
// summarised per video in data/public/reputation.json (no links). When every lookup is cached already, the summary is
// rebuilt from the cache alone: no key is needed and no request is made. For a later labelling round (a key.json in
// data/raw/labeling/round-<n>/) the summary goes to data/public/reputation-round-<n>.json instead, so round 1's file
// is never overwritten.
//
// What is looked up, and at what grain:
// - a link on a generic host (file hosts, shorteners and link lockers, GitHub, Pastebin…): that exact URL, because the
//   host says nothing (MediaFire is not malicious);
// - any other link: its domain. URLhaus answers "ever listed" (any URL on the domain, at any time), VirusTotal gives
//   the domain's current verdict;
// - Discord and Telegram links, like every social host, are not kept as download links (census/lib.ts), so they are
//   never looked up; neither is anything in a pinned comment (comments are not read).

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { writeFileAtomic } from '../census/files.ts';
import { dirname, join } from 'node:path';
import { hostOf } from '../src/defang.ts';
import { SIGNALS, isFileHost, isShortener } from '../src/signals.ts';
import { roundOf } from './sample-lib.ts';
import { reputationFile } from './evaluate-lib.ts';
import { writeClaims } from './claims.ts';

// For links on these hosts the host says nothing (MediaFire is not malicious); the exact link is looked up instead.
export const GENERIC = /^(mediafire\.com|app\.mediafire\.com|mega\.nz|mega\.io|drive\.google\.com|docs\.google\.com|sites\.google\.com|share\.google|dropbox\.com|github\.com|gofile\.io|pixeldrain\.com|1drv\.ms|cutt\.ly|tinyurl\.com|bit\.ly|is\.gd|rb\.gy|goo\.gl|t\.co|linkvertise\.com|link-target\.net|pastebin\.com|fex\.net|sendspace\.com|upload\.ee|krakenfiles\.com|direct-link\.net|work\.ink|lootlabs\.gg|loot-link\.com|lootdest\.org)$/;

/** Discord and Telegram invites as they appear in a defanged description (hxxps://discord[.]gg/…) or bare. */
const CHAT_LINK = /\b(?:discord(?:\[\.\]|\.)(?:gg|me|com\/invite)|discordapp(?:\[\.\]|\.)com\/invite|t(?:\[\.\]|\.)me|telegram(?:\[\.\]|\.)(?:me|dog))\/[^\s)\]]+/gi;

export interface CacheEntry {
  checkedAt: string;
  urlhaus?: { listed?: boolean; urls?: number; threat?: string; status?: string };
  virustotal?: { seen?: boolean; malicious?: number; suspicious?: number; error?: number };
}

export interface RawItem {
  id: string;
  links: string[];
  description?: string;
}

/** Cache key of a link: the exact URL on a generic host, the domain otherwise (null if it does not parse). */
export function lookupKey(link: string): string | null {
  const host = hostOf(link);
  return host ? (GENERIC.test(host) ? `url:${link}` : `host:${host}`) : null;
}

export const isFlagged = (c: CacheEntry | undefined): boolean => Boolean(c && (c.urlhaus?.listed || (c.virustotal?.malicious ?? 0) >= 2));

/** How many Discord or Telegram invites a description carries (never looked up). */
export const chatLinkCount = (description = ''): number => description.match(CHAT_LINK)?.length ?? 0;

const PINNED = SIGNALS.find((s) => s.id === 'link_in_pinned_comment')!.marks;
/** True if the description sends the reader to a pinned or first comment for the link (the patterns of the
 *  link_in_pinned_comment signal, whatever the title): a comment is never read, so its link is never looked up. */
export const pointsToComment = (description = ''): boolean => PINNED.some((re) => new RegExp(re.source, re.flags).test(description));

/** A generic host is a file host, a shortener or link locker, or something else (GitHub, Pastebin, Google Sites). */
export const hostKind = (host: string): 'fileHost' | 'shortener' | 'other' => (isFileHost(host) ? 'fileHost' : isShortener(host) ? 'shortener' : 'other');

const minutesBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 60000);

/** The published summary (no link): per sampled video, and for the generic-host links and the domains looked up. */
export function summarise(items: RawItem[], cache: Record<string, CacheEntry>, collectedAt: string | null) {
  const keysOf = (it: RawItem) => it.links.map(lookupKey).filter((k): k is string => k !== null);
  const used = [...new Set(items.flatMap(keysOf))];
  const times = used.map((k) => cache[k]?.checkedAt).filter((t): t is string => Boolean(t)).sort();
  const perVideo: Record<
    string,
    {
      links: number;
      flagged: boolean;
      unseenByVirusTotal: number;
      lookups: { domains: number; exactUrls: number };
      flaggedBy: { ownDomain: boolean; exactUrl: boolean };
      notLookedUp: { chatLinks: number; pointsToComment: boolean };
    }
  > = {};
  for (const it of items) {
    const ks = keysOf(it);
    const domains = [...new Set(ks.filter((k) => k.startsWith('host:')))];
    const urls = [...new Set(ks.filter((k) => k.startsWith('url:')))];
    perVideo[it.id] = {
      links: ks.length,
      flagged: ks.some((k) => isFlagged(cache[k])),
      unseenByVirusTotal: ks.filter((k) => cache[k]?.virustotal?.seen === false).length,
      lookups: { domains: domains.length, exactUrls: urls.length },
      flaggedBy: { ownDomain: domains.some((k) => isFlagged(cache[k])), exactUrl: urls.some((k) => isFlagged(cache[k])) },
      notLookedUp: { chatLinks: chatLinkCount(it.description), pointsToComment: pointsToComment(it.description) },
    };
  }
  const tally = (ks: string[]) => {
    const entries = ks.map((k) => cache[k]).filter(Boolean);
    return {
      checked: entries.length,
      flagged: entries.filter(isFlagged).length,
      neverSeenByVirusTotal: entries.filter((c) => c.virustotal?.seen === false).length,
    };
  };
  const genericKeys = used.filter((k) => k.startsWith('url:'));
  const byKind = { fileHost: 0, shortener: 0, other: 0 };
  for (const k of genericKeys) if (cache[k]) byKind[hostKind(hostOf(k.slice(4))!)]++;
  return {
    checkedAt: times.at(-1) ?? null,
    rule: 'URLhaus listed, or 2+ VirusTotal engines',
    genericHostLinks: { ...tally(genericKeys), byKind },
    perVideo,
    collectedAt,
    lookupsFrom: times[0] ?? null,
    lookupsTo: times.at(-1) ?? null,
    minutesAfterCollection: collectedAt && times.length ? [minutesBetween(collectedAt, times[0]), minutesBetween(collectedAt, times.at(-1)!)] : null,
    queried: ['URLhaus', 'VirusTotal'],
    notQueried: ['Google Safe Browsing'],
    domains: tally(used.filter((k) => k.startsWith('host:'))),
    grain: {
      exactUrl: 'links on generic hosts (file hosts, shorteners and link lockers, GitHub, Pastebin): the exact URL',
      domain: 'every other link: its domain (URLhaus: ever listed, any URL at any time; VirusTotal: current domain verdict)',
      neverLookedUp: 'Discord and Telegram links (social hosts are not kept as download links) and anything in comments',
    },
  };
}

async function main() {
  const [rawPath, keyPath] = process.argv.slice(2);
  if (!rawPath || !keyPath) throw new Error('usage: node analysis/reputation.ts <raw.jsonl> <key.json> (ABUSECH_AUTH_KEY, VT_API_KEY for lookups not cached)');
  // The raw export and the labelling key are private (data/raw is git-ignored): a fresh clone has neither.
  const missingPrivate = [rawPath, keyPath].filter((p) => !existsSync(p));
  if (missingPrivate.length) {
    console.log(`no private data on this machine (${missingPrivate.join(', ')}): data/raw is git-ignored; nothing to look up`);
    return;
  }
  const ABUSE = process.env.ABUSECH_AUTH_KEY;
  const VT = process.env.VT_API_KEY;

  const CACHE = join('data', 'raw', 'reputation-cache.json');
  const cache: Record<string, CacheEntry> = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, 'utf8')) : {};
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
  const items: RawItem[] = readFileSync(rawPath, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((x) => key[x.id]);

  // What to look up: the exact link for generic hosts, the host for everything else.
  const targets = new Map<string, { kind: 'url' | 'host'; value: string }>();
  for (const it of items) {
    for (const link of it.links) {
      const k = lookupKey(link);
      if (k) targets.set(k, k.startsWith('url:') ? { kind: 'url', value: link } : { kind: 'host', value: k.slice(5) });
    }
  }
  const todo = [...targets.entries()].filter(([k]) => !cache[k]);
  console.log(`sampled videos ${items.length} · lookups needed ${targets.size} · cached ${targets.size - todo.length} · ~${Math.ceil((todo.length * 15.5) / 60)} min`);
  if (todo.length && (!ABUSE || !VT)) throw new Error(`${todo.length} lookups are not cached: set ABUSECH_AUTH_KEY and VT_API_KEY`);

  for (const [k, t] of todo) {
    const uh = await urlhaus(t.kind, t.value);
    const vt = await virustotal(t.kind === 'host' ? 'domain' : 'url', t.value);
    cache[k] = { checkedAt: new Date().toISOString(), urlhaus: uh, virustotal: vt };
    save();
  }

  // When the run collected the descriptions: the lookups are dated against it.
  const verdicts = join(dirname(keyPath), 'verdicts.json');
  const collectedAt: string | null = existsSync(verdicts)
    ? JSON.parse(readFileSync(verdicts, 'utf8')).generatedAt
    : existsSync(keyFile.run)
      ? JSON.parse(readFileSync(keyFile.run, 'utf8')).generatedAt
      : null;
  const out = summarise(items, cache, collectedAt);
  // The per-video lookups are keyed by video id, so they stay private, next to the round's labels; the public file
  // keeps the totals only (no list of lure ids).
  const { perVideo, ...summary } = out;
  writeFileAtomic(join(dirname(keyPath), 'reputation-per-video.json'), JSON.stringify(perVideo, null, 1));
  writeFileAtomic(OUT, JSON.stringify(summary, null, 1));
  writeClaims();
  const vids = Object.values(out.perVideo);
  console.log(
    `videos with links ${vids.filter((v) => v.links).length} · flagged by blocklists ${vids.filter((v) => v.flagged).length}` +
      ` · generic-host links ${out.genericHostLinks.checked} (flagged ${out.genericHostLinks.flagged}, never seen by VirusTotal ${out.genericHostLinks.neverSeenByVirusTotal})` +
      ` · lookups ${out.minutesAfterCollection?.join('–') ?? '?'} min after the run`,
  );
}

if (import.meta.main) await main();

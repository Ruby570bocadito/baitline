// "Lure of the week", the logic behind analysis/week.ts: the census lure first seen in the 7 days before the last
// census with the most views, described for a class: what game it targets, what it promises, which signals give it
// away, and whether its download link is shared by other channels. Only published data is used (tracker and runs):
// a defanged title, never a description or a link.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SIGNALS } from '../src/signals.ts';
import { writeFileAtomic } from '../census/files.ts';

export const WEEK_DAYS = 7;
const DAY = 864e5;

interface Rule {
  name: string;
  re: RegExp;
}

/** Game named in a title. First match in the title wins for `game`; `games` lists every game named. */
export const GAMES: Rule[] = [
  { name: 'Roblox', re: /\b(roblox|robux|rbx|blox ?fruits?|da hood|brookhaven|adopt me|murder mystery ?2|mm2|grow a garden|pet simulator|blade ball|dead rails|99 nights in the forest|steal a brainrot|king legacy|fisch)\b/i },
  { name: 'Fortnite', re: /\b(fortnite|fornite|v-?bucks)\b/i },
  { name: 'Minecraft', re: /\b(minecraft|mcpe|meteor client|wurst|liquidbounce|aristois|hypixel|\w*smp)\b/i },
  { name: 'Valorant', re: /\b(valorant|valo)\b/i },
  { name: 'CS2', re: /\b(cs ?2|cs:?go|counter[- ]?strike|faceit)\b/i },
  { name: 'GTA', re: /\b(gta|grand theft auto|fivem|kiddions)\b/i },
  { name: 'Apex Legends', re: /\bapex legends\b|\bapex (hack|cheat|aimbot|esp)/i },
  { name: 'Call of Duty', re: /\b(call of duty|warzone|black ops|bo6|bo7|mw3|cod)\b/i },
  { name: 'Rust', re: /\brust (hack|cheat|esp|aimbot|script)/i },
  { name: 'PUBG', re: /\bpubg\b/i },
  { name: 'Rainbow Six Siege', re: /\b(rainbow six|r6s?)\b/i },
  { name: 'Overwatch', re: /\boverwatch\b/i },
  { name: 'Escape from Tarkov', re: /\btarkov\b/i },
  { name: 'Free Fire', re: /\bfree ?fire\b/i },
  { name: 'Marvel Rivals', re: /\bmarvel rivals\b/i },
  { name: 'Rocket League', re: /\brocket league\b/i },
  { name: 'Dead by Daylight', re: /\b(dead by daylight|dbd)\b/i },
  { name: 'Delta Force', re: /\bdelta force\b/i },
  { name: 'Arc Raiders', re: /\barc raiders\b/i },
  { name: 'Battlefield', re: /\bbattlefield\b/i },
  { name: 'Among Us', re: /\bamong us\b/i },
  { name: 'Brawl Stars', re: /\bbrawl stars\b/i },
  { name: 'Genshin Impact', re: /\bgenshin\b/i },
];

/** Words that only make sense for Roblox: an "executor" runs Roblox scripts. Used when no game is named. */
const ROBLOX_HINT = /\b(executors?|exploits?|script ?hub|keyless|krnl|xeno|solara|fluxus|arceus|delta x|jjsploit|synapse)\b/i;

/** What the title promises, most specific first: `promise` is the first rule that matches, `promises` all of them. */
export const PROMISES: Rule[] = [
  { name: 'Robux generator', re: /\b(free robux|robux (generator|gen|hack|glitch)|unlimited robux|get robux)\b|\brobux ?generator/i },
  { name: 'V-Bucks generator', re: /\b(free v-?bucks|v-?bucks (generator|hack|glitch)|unlimited v-?bucks)\b/i },
  { name: 'free skins', re: /\b(free skins?|skins? (generator|hack|unlocker)|unlock all|skin ?changer)\b/i },
  { name: 'executor', re: /\b(executors?|exploits?|injectors?)\b/i },
  { name: 'script hub', re: /\b(script ?hubs?|scripts?|keyless)\b/i },
  { name: 'aimbot', re: /\b(aim ?bots?|aim ?lock|silent ?aim|soft ?aim|smooth ?aim|aim ?assist|trigger ?bot|color ?bot)\b/i },
  { name: 'ESP / wallhack', re: /\b(esp|wall ?hacks?|wall ?peek|wall ?trace|radar hack|chams|enemy (outline|box))\b/i },
  { name: 'mod menu', re: /\b(mod ?menus?|modest menu|cheat menu|hack menu)\b/i },
  { name: 'hack client', re: /\b(hack(ed)?|cheat) client\b/i },
  { name: 'money hack', re: /\b(money (hack|glitch|drop|recovery)|unlimited money)\b/i },
  { name: 'mod APK', re: /\b(mod ?apk|apk)\b/i },
  { name: 'HWID spoofer', re: /\bspoofer\b/i },
  { name: 'auto farm', re: /\bauto ?farm\b/i },
  { name: 'cheat', re: /\b(cheats?|hacks?|hacking|hacked)\b/i },
];

export function gamesIn(title: string): string[] {
  const hits = GAMES.map((g) => ({ name: g.name, at: title.search(g.re) })).filter((h) => h.at >= 0);
  if (hits.length === 0) return ROBLOX_HINT.test(title) ? ['Roblox'] : [];
  return hits.sort((a, b) => a.at - b.at).map((h) => h.name);
}

export const promisesIn = (title: string): string[] => PROMISES.filter((p) => p.re.test(title)).map((p) => p.name);

interface Tracked {
  firstSeen: string;
  removedAt: string | null;
  views: number;
  channelId: string;
  signals: string[];
  published?: string;
}

interface Row {
  id: string;
  title?: string;
  group?: string;
  verdict: string;
  views: number;
  channelId: string;
  published?: string;
  signals: string[];
  destinations?: { host: string; key: string }[];
}

export interface RunInput {
  run: string;
  generatedAt: string;
  videos: Row[];
}

export interface WeekLure {
  id: string;
  title: string | null;
  views: number;
  published: string | null;
  firstSeen: string | null;
  stillUp: boolean;
  signals: string[];
  /** Plain-English label of each signal, as the extension shows them. */
  signalLabels: string[];
  game: string | null;
  games: string[];
  promise: string | null;
  promises: string[];
  downloadLink: {
    /** The description had a download link (a file host, a shortener or a site; social profiles do not count). */
    present: boolean;
    hosts: string[];
    /** The same link was handed out by other channels' lure videos. */
    sharedWithOtherChannels: boolean;
    otherChannels: number;
  };
}

export interface Week {
  generatedAt: string;
  windowDays: number;
  weekFrom: string;
  weekTo: string;
  rule: string;
  /** True when no lure was first seen in the window and the most viewed lure of the latest run is shown instead. */
  fallback: boolean;
  candidates: number;
  lure: WeekLure | null;
}

const LABEL = new Map<string, string>(SIGNALS.map((s) => [s.id, s.label]));

/** Picks and describes the lure of the week. `now` defaults to the last census (tracker.updatedAt). */
export function buildWeek(input: { tracker: { updatedAt?: string; videos: Record<string, Tracked> }; runs: RunInput[]; now?: number; days?: number }): Week {
  const days = input.days ?? WEEK_DAYS;
  const runs = [...input.runs].sort((a, b) => a.run.localeCompare(b.run));
  const lastRun = runs.at(-1);
  const ref = input.now ?? (Date.parse(input.tracker.updatedAt ?? '') || (lastRun ? Date.parse(lastRun.generatedAt) : Date.now()));
  const from = ref - days * DAY;

  // Newest row and newest title of every video in the runs still on disk (the last 30 days).
  const row = new Map<string, Row>();
  const title = new Map<string, string>();
  for (const r of runs) {
    for (const v of r.videos) {
      row.set(v.id, v);
      if (typeof v.title === 'string') title.set(v.id, v.title);
    }
  }
  // Every channel that used each download link in a census lure.
  const channelsByLink = new Map<string, Set<string>>();
  for (const r of runs) {
    for (const v of r.videos) {
      if (v.group === 'control' || v.verdict !== 'lure') continue;
      for (const d of v.destinations ?? []) channelsByLink.set(d.key, (channelsByLink.get(d.key) ?? new Set()).add(v.channelId));
    }
  }

  const tracked = input.tracker.videos;
  const byViews = (a: { id: string; views: number; firstSeen: string }, b: typeof a) =>
    b.views - a.views || a.firstSeen.localeCompare(b.firstSeen) || a.id.localeCompare(b.id);
  const candidates = Object.entries(tracked)
    .filter(([id, t]) => row.has(id) && Date.parse(t.firstSeen) > from && Date.parse(t.firstSeen) <= ref)
    .map(([id, t]) => ({ id, views: t.views, firstSeen: t.firstSeen }))
    .sort(byViews);

  let pick = candidates[0]?.id;
  let fallback = false;
  if (!pick && lastRun) {
    const best = lastRun.videos
      .filter((v) => v.group !== 'control' && v.verdict === 'lure')
      .map((v) => ({ id: v.id, views: v.views, firstSeen: tracked[v.id]?.firstSeen ?? '' }))
      .sort(byViews)[0];
    pick = best?.id;
    fallback = Boolean(pick);
  }

  const describe = (id: string): WeekLure => {
    const v = row.get(id)!;
    const t = tracked[id];
    const name = title.get(id) ?? null;
    const signals = v.signals ?? t?.signals ?? [];
    const games = name ? gamesIn(name) : [];
    const promises = name ? promisesIn(name) : [];
    const links = v.destinations ?? [];
    const others = new Set<string>();
    for (const d of links) for (const c of channelsByLink.get(d.key) ?? []) if (c !== v.channelId) others.add(c);
    return {
      id,
      title: name,
      views: t?.views ?? v.views,
      published: v.published ?? t?.published ?? null,
      firstSeen: t?.firstSeen ?? null,
      stillUp: t ? !t.removedAt : true,
      signals,
      signalLabels: signals.map((s) => LABEL.get(s) ?? s),
      game: games[0] ?? null,
      games,
      promise: promises[0] ?? null,
      promises,
      downloadLink: {
        present: links.length > 0,
        hosts: [...new Set(links.map((d) => d.host))],
        sharedWithOtherChannels: others.size > 0,
        otherChannels: others.size,
      },
    };
  };

  return {
    generatedAt: new Date(ref).toISOString(),
    windowDays: days,
    weekFrom: new Date(from).toISOString(),
    weekTo: new Date(ref).toISOString(),
    rule: `The census lure first seen in the ${days} days before the last census with the most views; if there is none, the most viewed lure of the last census.`,
    fallback,
    candidates: candidates.length,
    lure: pick ? describe(pick) : null,
  };
}

/** Reads <dir>/tracker.json and <dir>/runs/*.json, writes <dir>/week.json. */
export function writeWeek(opts: { dir: string; now?: number }): Week {
  const trackerPath = join(opts.dir, 'tracker.json');
  const tracker = existsSync(trackerPath) ? JSON.parse(readFileSync(trackerPath, 'utf8')) : { videos: {} };
  const runsDir = join(opts.dir, 'runs');
  const runs: RunInput[] = (existsSync(runsDir) ? readdirSync(runsDir).filter((f) => /^[^.].*\.json$/.test(f)) : []).map((f) => {
    const content = JSON.parse(readFileSync(join(runsDir, f), 'utf8'));
    return { run: f.replace(/\.json$/, ''), generatedAt: content.generatedAt, videos: content.videos };
  });
  const week = buildWeek({ tracker, runs, now: opts.now });
  writeFileAtomic(join(opts.dir, 'week.json'), `${JSON.stringify(week, null, 1)}\n`);
  return week;
}

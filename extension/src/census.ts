// The census list of live lure videos as the extension carries it: not the video ids, but the first 16 hex characters of
// the SHA-256 of each id (data/public/latest.json, liveLureHashes). The content script hashes the id of the open video
// the same way and looks it up, so the bundled list names no video. extension/build.mjs builds the list with
// censusFrom(); the content script calls censusKey(). Pure functions, run by test/extension.test.ts in Node.

/** Hex characters kept from the SHA-256 of a video id. 64 bits: a few hundred lures never collide by chance. */
export const KEY_LENGTH = 16;

/**
 * A made-up video id that every build puts on the list, so dev/watch.html and the end-to-end check can test the census
 * path offline without naming a real lure. It has the shape of a YouTube id (11 characters).
 */
export const TEST_VIDEO_ID = 'bltTestLure';

/**
 * More made-up ids that every build puts on the list, the same way: the videos the offline lists (dev/lists.html, and
 * "up next" in dev/watch.html) must tag, next to made-up ids that are not on the list and must stay untagged.
 */
export const TEST_TAG_IDS: readonly string[] = ['bltTagLure1', 'bltTagLure2', 'bltTagLure3'];

const KEY = new RegExp(`^[0-9a-f]{${KEY_LENGTH}}$`);

/** The census key of a video id: the first 16 hex characters of the SHA-256 of the id in UTF-8. */
export async function censusKey(id: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(id)));
  return [...digest.subarray(0, KEY_LENGTH / 2)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** What build.mjs bundles into the content script (hashes) and the popup (generatedAt). */
export interface Census {
  /** When the census run that made the list ended (ISO 8601), or '' if latest.json did not say. */
  generatedAt: string;
  /** Sorted, without repeats. */
  hashes: string[];
}

/**
 * The bundled list, from data/public/latest.json in either form: liveLureHashes (keys, as published from December 2026)
 * or liveLureIds (plain ids, the older form, hashed here). Both at once are merged. extraIds are hashed and added.
 * Throws when the file has neither list or a key is malformed: a build must never ship a silently empty list.
 */
export async function censusFrom(latest: unknown, extraIds: readonly string[] = []): Promise<Census> {
  const data = (latest ?? {}) as { generatedAt?: unknown; liveLureHashes?: unknown; liveLureIds?: unknown };
  const { liveLureHashes: hashes, liveLureIds: ids } = data;
  if (!Array.isArray(hashes) && !Array.isArray(ids)) throw new Error('latest.json has neither liveLureHashes nor liveLureIds');
  const keys = new Set<string>();
  for (const h of Array.isArray(hashes) ? hashes : []) {
    const key = typeof h === 'string' ? h.toLowerCase() : '';
    if (!KEY.test(key)) throw new Error(`latest.json: ${JSON.stringify(h)} is not a ${KEY_LENGTH}-character hex key`);
    keys.add(key);
  }
  for (const id of [...(Array.isArray(ids) ? ids : []), ...extraIds]) {
    if (typeof id !== 'string' || !id) throw new Error(`latest.json: ${JSON.stringify(id)} is not a video id`);
    keys.add(await censusKey(id));
  }
  const at = typeof data.generatedAt === 'string' && !Number.isNaN(Date.parse(data.generatedAt)) ? data.generatedAt : '';
  return { generatedAt: at, hashes: [...keys].sort() };
}

/** The census date as the popup shows it ("Dec 20, 2026", "20 dic 2026"), or null if there is none. */
export function censusDate(generatedAt: string, locale: string): string | null {
  const date = new Date(generatedAt);
  if (!generatedAt || Number.isNaN(date.getTime())) return null;
  try {
    return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(date);
  } catch {
    return date.toISOString().slice(0, 10); // an unknown locale tag
  }
}

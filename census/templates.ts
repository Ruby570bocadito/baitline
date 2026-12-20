// Description templates. Lure campaigns reuse one description (the same "Features" block, the same "link in the pinned
// comment" line) on many channels, often with no download link in the description at all, so grouping by shared link
// cannot see them. A template fingerprint lets the census group those videos without keeping their text.
//
// The fingerprint is a MinHash of the description's 5-word shingles, after removing what differs from one copy of a
// template to the next: links and hosts (also defanged ones), @handles, the value after "password:", "clave:" and the
// like, numbers, emoji and punctuation. Two descriptions agree in about as many of the 64 positions as the Jaccard
// similarity of their shingle sets; lures whose estimated similarity is at least 0.5 belong to one template cluster.
//
// Privacy: the fingerprint is 64 numbers derived from hashed word sequences. It is kept in the private run file only
// (data/runs-private), where it lets the analysis compare videos; public files get cluster numbers and sizes, never a
// fingerprint, a word or a description. Descriptions too short to be a template (under 10 words) get no fingerprint.

export const TEMPLATE_HASHES = 64;
export const SHINGLE_WORDS = 5;
export const MIN_TEMPLATE_WORDS = 10;
/** Estimated Jaccard similarity of 5-word shingles at or above which two descriptions share a template. */
export const TEMPLATE_THRESHOLD = 0.5;
/** How the fingerprint is made, in words, for the published files. */
export const TEMPLATE_METHOD =
  `MinHash (${TEMPLATE_HASHES} hashes) of ${SHINGLE_WORDS}-word shingles of the description with links, hosts, handles, ` +
  `password values, numbers and punctuation removed; one template = estimated Jaccard similarity of at least ${TEMPLATE_THRESHOLD}`;

/** murmur3's 32-bit finaliser: a bijection with good avalanche. */
function fmix32(h: number): number {
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** FNV-1a over the UTF-16 code units, then fmix32. */
function hash32(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return fmix32(h);
}

// One fixed seed per position: the fingerprints of every run are comparable.
const SEEDS = Uint32Array.from({ length: TEMPLATE_HASHES }, (_, i) => hash32(`baitline-template-${i}`));

// What changes between copies of one template, removed before shingling.
const PASSWORD_VALUE = /(pass(?:word|code)?|pwd|key|clave|contrase(?:ñ|n)a|c[oó]digo|code)(\s*[:：=]\s*)\S+/giu;
const LINKY = /:\/\/|\[\.\]|^www\.|[\p{L}\p{N}-][.\u3002\uFF0E\uFF61]\p{L}{2,}/u;

/** The words of a description that a template keeps: lower case, letters only, links, hosts, @handles, password
 *  values and numbers removed. */
export function templateWords(description: string): string[] {
  const text = description.normalize('NFKC').toLowerCase().replace(PASSWORD_VALUE, '$1$2');
  const words: string[] = [];
  for (const token of text.split(/\s+/)) {
    if (!token || token.startsWith('@') || LINKY.test(token)) continue;
    for (const w of token.match(/\p{L}+/gu) ?? []) words.push(w);
  }
  return words;
}

/** The fingerprint of a description's template (base64url of 64 big-endian 32-bit values), or null when it has fewer
 *  than 10 words once links and numbers are gone. */
export function templateFingerprint(description: string): string | null {
  const words = templateWords(description);
  if (words.length < MIN_TEMPLATE_WORDS) return null;
  const mins = new Uint32Array(TEMPLATE_HASHES).fill(0xffffffff);
  const seen = new Set<string>();
  for (let i = 0; i + SHINGLE_WORDS <= words.length; i++) {
    const shingle = words.slice(i, i + SHINGLE_WORDS).join(' ');
    if (seen.has(shingle)) continue;
    seen.add(shingle);
    const base = hash32(shingle);
    for (let k = 0; k < TEMPLATE_HASHES; k++) {
      const v = fmix32((base ^ SEEDS[k]) >>> 0);
      if (v < mins[k]) mins[k] = v;
    }
  }
  const bytes = Buffer.alloc(TEMPLATE_HASHES * 4);
  for (let k = 0; k < TEMPLATE_HASHES; k++) bytes.writeUInt32BE(mins[k], k * 4);
  return bytes.toString('base64url');
}

function decode(fingerprint: string): Uint32Array | null {
  const bytes = Buffer.from(fingerprint, 'base64url');
  if (bytes.length !== TEMPLATE_HASHES * 4) return null;
  const out = new Uint32Array(TEMPLATE_HASHES);
  for (let k = 0; k < TEMPLATE_HASHES; k++) out[k] = bytes.readUInt32BE(k * 4);
  return out;
}

/** Estimated Jaccard similarity of the two templates' shingles (0 to 1); 0 if either fingerprint is unreadable. */
export function templateSimilarity(a: string, b: string): number {
  const x = decode(a);
  const y = decode(b);
  if (!x || !y) return 0;
  let same = 0;
  for (let k = 0; k < TEMPLATE_HASHES; k++) if (x[k] === y[k]) same++;
  return same / TEMPLATE_HASHES;
}

/** Groups items by template: any two whose similarity reaches the threshold are joined, and so is everything joined to
 *  them (single linkage). Returns the groups of 2 or more items, as lists of the items' keys, biggest first. */
export function templateGroups(items: { key: string; template?: string | null }[], threshold = TEMPLATE_THRESHOLD): string[][] {
  const withPrint = items.flatMap((it) => {
    const sig = it.template ? decode(it.template) : null;
    return sig ? [{ key: it.key, sig }] : [];
  });
  const parent = withPrint.map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  for (let i = 0; i < withPrint.length; i++) {
    for (let j = i + 1; j < withPrint.length; j++) {
      let same = 0;
      const a = withPrint[i].sig;
      const b = withPrint[j].sig;
      for (let k = 0; k < TEMPLATE_HASHES; k++) if (a[k] === b[k]) same++;
      if (same / TEMPLATE_HASHES >= threshold) parent[find(i)] = find(j);
    }
  }
  const groups = new Map<number, string[]>();
  for (let i = 0; i < withPrint.length; i++) {
    const r = find(i);
    groups.set(r, [...(groups.get(r) ?? []), withPrint[i].key]);
  }
  return [...groups.values()].filter((g) => g.length >= 2).sort((a, b) => b.length - a.length || a[0].localeCompare(b[0]));
}

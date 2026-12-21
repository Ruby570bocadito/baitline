// Archives inside archives (/check): a ZIP holding a ZIP, a RAR or a 7z that is stored as it is (no compression), listed
// from ITS OWN central directory or headers by reading at the right place of the outer file. Nothing is decompressed
// or decrypted: an archive inside that was compressed (or locked) by the outer one is named, never opened. Bounded:
// a few levels, a few archives, a few names each.
import { startsWith, u16, u32 } from './bytes.js';
import { baseName } from './names.js';
import { read7z } from './sevenzip.js';
import { readRar } from './rar.js';
import { readZip } from './zip.js';

export const NEST_LIMITS = {
  /** How many archives inside archives are followed down. */
  depth: 3,
  /** How many are listed in all, whatever the shape. */
  archives: 12,
  /** How many names are kept of each. */
  kept: 40,
};

/** A reader over part of another: `length` bytes from `at`, as if they were a file of their own. */
function slice(/** @type {{ read: (o: number, n: number) => Promise<Uint8Array> }} */ reader, /** @type {number} */ at, /** @type {number} */ length) {
  return {
    size: length,
    read: async (/** @type {number} */ o, /** @type {number} */ n) => {
      const from = Math.max(0, Math.min(o, length));
      const to = Math.min(length, from + Math.max(0, n));
      return to > from ? reader.read(at + from, to - from) : new Uint8Array(0);
    },
  };
}

/** The family of archive a file starts as, from its first bytes; null if it is none of those this page lists. */
function archiveAt(/** @type {Uint8Array} */ head) {
  if (startsWith(head, [0x50, 0x4b, 0x03, 0x04]) || startsWith(head, [0x50, 0x4b, 0x05, 0x06])) return 'zip';
  if (startsWith(head, [0x52, 0x61, 0x72, 0x21, 0x1a, 0x07])) return 'rar';
  if (startsWith(head, [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c])) return '7z';
  return null;
}

/**
 * Lists the archives held inside a ZIP's entries, and those inside them.
 * @param {{ size: number, read: (offset: number, length: number) => Promise<Uint8Array> }} reader the file the ZIP is read from
 * @param {{ entries: any[] }} archive what readZip returned for it
 * @param {{ depth?: number, budget?: { left: number } }} [options]
 * @returns {Promise<any[]>}
 */
export async function readNested(reader, archive, { depth = 1, budget = { left: NEST_LIMITS.archives } } = {}) {
  const out = [];
  for (const e of archive.entries) {
    if (e.family !== 'archive' || typeof e.at !== 'number') continue;
    if (budget.left <= 0) break;
    budget.left--;
    const item = { name: e.name, via: /** @type {string} */ ('listed'), format: '', ok: false, locked: false, namesHidden: false, problem: /** @type {string | null} */ (null), counts: null, entries: /** @type {any[]} */ ([]), nested: /** @type {any[]} */ ([]) };
    out.push(item);
    // The outer ZIP locked it, or compressed it: the bytes in the file are not the archive's own.
    if (e.encrypted) {
      item.via = 'locked';
      item.locked = true;
      continue;
    }
    if (e.method !== 'stored') {
      item.via = 'packed';
      continue;
    }
    const local = await reader.read(e.at, 30);
    if (u32(local, 0) !== 0x04034b50) {
      item.via = 'cut';
      continue;
    }
    const dataAt = e.at + 30 + (u16(local, 26) ?? 0) + (u16(local, 28) ?? 0);
    if (!Number.isFinite(e.packed) || dataAt + e.packed > reader.size || e.packed < 8) {
      item.via = 'cut';
      continue;
    }
    const inner = slice(reader, dataAt, e.packed);
    const format = archiveAt(await inner.read(0, 8));
    if (!format) {
      // Not an archive after all (a .gz, a .tar, a renamed file): left as the name says.
      item.via = 'other';
      continue;
    }
    item.format = format;
    /** @type {any} */
    let list = null;
    try {
      list = await (format === 'zip' ? readZip(inner) : format === 'rar' ? readRar(inner, 0) : read7z(inner, 0));
    } catch {}
    if (!list) {
      item.via = 'cut';
      continue;
    }
    item.ok = list.ok;
    item.problem = list.problem ?? null;
    item.namesHidden = !!list.namesHidden;
    item.locked = !!(list.namesHidden || list.counts?.encrypted > 0 || list.encrypted === true);
    item.counts = list.counts ?? null;
    item.entries = (list.entries ?? []).slice(0, NEST_LIMITS.kept).map((/** @type {any} */ x) => ({ name: x.name, size: x.size ?? null, encrypted: !!x.encrypted, family: x.family, signs: x.signs ?? [] }));
    if (format === 'zip' && depth < NEST_LIMITS.depth) item.nested = await readNested(inner, list, { depth: depth + 1, budget });
  }
  return out;
}

/** Every archive of the tree, with the path of names that leads to it ("a.zip › b.zip"). */
export function flatten(/** @type {any[]} */ list, /** @type {string} */ path = '') {
  /** @type {any[]} */
  const out = [];
  for (const n of list) {
    const here = path ? `${path} › ${baseName(n.name)}` : baseName(n.name);
    out.push({ ...n, path: here, nested: undefined });
    out.push(...flatten(n.nested ?? [], here));
  }
  return out;
}

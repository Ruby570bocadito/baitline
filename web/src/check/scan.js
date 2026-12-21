// One pass over every byte of the file, in chunks, so a file of hundreds of MB never sits in memory whole (/check):
//   - its SHA-256 (sha256.js), the fingerprint to look up;
//   - repeated filler: the file is cut into 4 KB blocks and each block is compared (by a hash) with all the blocks
//     before it, so zeros and any pattern repeated over and over count, wherever they are;
//   - the entropy of each part of a program (its sections and the overlay: pe.js says where they are);
//   - the indicator words (indicators.js), with one automaton (matcher.js).
// Every step is linear in the size of the file, with fixed memory per chunk.
import { entropy } from './bytes.js';
import { BUILD_WORDS } from './build.js';
import { INDICATOR_WORDS } from './indicators.js';
import { Matcher } from './matcher.js';
import { Sha256 } from './sha256.js';

export const SCAN_LIMITS = {
  /** Bytes read at a time. */
  chunk: 4 * 1024 * 1024,
  /** The size of a block for the repeated-filler count. */
  block: 4096,
  /** The entropy of a part is measured on its first 64 MB at most, and on 256 MB at most in all. */
  regionBytes: 64 * 1024 * 1024,
  regionBudget: 256 * 1024 * 1024,
};

let MATCHER;
/** The automaton for the indicator words, built once (a few milliseconds). */
export const indicatorMatcher = () => (MATCHER ??= new Matcher([...INDICATOR_WORDS, ...BUILD_WORDS]));

let lastWasZero = false;
/** A 31-bit hash of a 4 KB block (1024 words from w[k]); sets lastWasZero when the block is all zeros. */
function hashBlock(/** @type {Int32Array} */ w, /** @type {number} */ k) {
  let h = 0x2545f491;
  let any = 0;
  for (let j = k, end = k + 1024; j < end; j++) {
    const v = w[j];
    any |= v;
    h = Math.imul(h ^ v, 0x85ebca6b);
    h ^= h >>> 13;
  }
  h = Math.imul(h ^ (h >>> 16), 0xc2b2ae35);
  lastWasZero = any === 0;
  return (h ^ (h >>> 15)) >>> 1;
}

/**
 * @param {{ size: number, read: (offset: number, length: number) => Promise<Uint8Array> }} reader
 * @param {{ regions?: { key: string, start: number, end: number }[], onProgress?: (done: number, total: number) => void, overlayAt?: number }} [options]
 */
export async function scanFile(reader, { regions = [], onProgress, overlayAt = Infinity } = {}) {
  const size = reader.size;
  const { chunk, block } = SCAN_LIMITS;
  const hash = new Sha256();
  const search = indicatorMatcher().start();
  /** @type {Set<number>} */
  const seen = new Set();
  let blocks = 0;
  let repeated = 0;
  let zeros = 0;
  let repeatedInOverlay = 0;
  let budget = SCAN_LIMITS.regionBudget;
  const parts = regions.map((r) => ({ ...r, hist: new Uint32Array(256), left: Math.min(r.end - r.start, SCAN_LIMITS.regionBytes), measured: 0 }));

  let pending = size > 0 ? reader.read(0, Math.min(chunk, size)) : null;
  for (let at = 0; at < size; ) {
    const length = Math.min(chunk, size - at);
    let bytes = /** @type {Uint8Array} */ (await pending);
    if (bytes.length !== length) throw new Error('short read');
    // Ask for the next chunk before working on this one, so reading and working overlap.
    pending = at + length < size ? reader.read(at + length, Math.min(chunk, size - at - length)) : null;

    hash.update(bytes);
    search.feed(bytes, at);

    // Repeated blocks. Chunks are whole blocks (but the last), so blocks start at multiples of 4 KB in the file.
    const whole = Math.floor(length / block);
    if (whole > 0) {
      const aligned = bytes.byteOffset % 4 === 0 ? bytes : bytes.slice(0, whole * block);
      const words = new Int32Array(aligned.buffer, aligned.byteOffset, (whole * block) >> 2);
      for (let b = 0; b < whole; b++) {
        const key = hashBlock(words, b * 1024);
        blocks++;
        if (lastWasZero) zeros++;
        if (seen.has(key)) {
          repeated++;
          if (at + b * block >= overlayAt) repeatedInOverlay++;
        } else seen.add(key);
      }
    }

    // Entropy: the bytes of each part that fall in this chunk, within the limits.
    for (const part of parts) {
      if (part.left <= 0 || budget <= 0) continue;
      const from = Math.max(part.start + part.measured, at);
      const to = Math.min(part.start + part.measured + part.left, at + length, part.end);
      if (to <= from) continue;
      const n = Math.min(to - from, budget);
      const h = part.hist;
      for (let i = from - at, end = from - at + n; i < end; i++) h[bytes[i]]++;
      part.measured += n;
      part.left -= n;
      budget -= n;
    }

    at += length;
    onProgress?.(at, size);
  }

  return {
    sha256: hash.hex(),
    blocks,
    repeatedBlocks: repeated,
    zeroBlocks: zeros,
    repeatedBytes: repeated * block,
    repeatedInOverlay: repeatedInOverlay * block,
    entropy: Object.fromEntries(parts.filter((p) => p.measured > 0).map((p) => [p.key, Math.round(entropy(p.hist) * 100) / 100])),
    /** Bytes counted for the entropies, all parts together: never more than SCAN_LIMITS.regionBudget. */
    measuredBytes: SCAN_LIMITS.regionBudget - budget,
    hits: search.hits(),
  };
}

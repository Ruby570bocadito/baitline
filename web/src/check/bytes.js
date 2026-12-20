// Small readers over bytes for the parsers of /check. Every read is bounds-checked: a field past the end reads as
// undefined (or the parser's own default), never as garbage, so a cut or hostile file cannot make a parser run off.

/** @param {Uint8Array} b @param {number} o */
export const u8 = (b, o) => (o >= 0 && o < b.length ? b[o] : undefined);
/** @param {Uint8Array} b @param {number} o */
export const u16 = (b, o) => (o >= 0 && o + 2 <= b.length ? b[o] | (b[o + 1] << 8) : undefined);
/** @param {Uint8Array} b @param {number} o */
export const u32 = (b, o) => (o >= 0 && o + 4 <= b.length ? (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0 : undefined);
/** A little-endian 64-bit number, exact up to 2^53 (more than any file this page reads); larger reads as Infinity. */
export function u64(/** @type {Uint8Array} */ b, /** @type {number} */ o) {
  const lo = u32(b, o);
  const hi = u32(b, o + 4);
  if (lo === undefined || hi === undefined) return undefined;
  return hi >= 0x200000 ? Infinity : hi * 0x100000000 + lo;
}

/** Whether the bytes at `o` are exactly `sig` (an array of byte values). */
export function startsWith(/** @type {Uint8Array} */ b, /** @type {number[]} */ sig, o = 0) {
  if (o < 0 || o + sig.length > b.length) return false;
  for (let i = 0; i < sig.length; i++) if (b[o + i] !== sig[i]) return false;
  return true;
}

/** Bytes as text where every byte is one character (ASCII, and Latin-1 above it). */
export function latin1(/** @type {Uint8Array} */ b, start = 0, end = b.length) {
  let s = '';
  const stop = Math.min(end, b.length);
  for (let i = Math.max(0, start); i < stop; i += 8192) s += String.fromCharCode(...b.subarray(i, Math.min(stop, i + 8192)));
  return s;
}

/** A NUL-terminated (or length-bounded) ASCII string. */
export function cstr(/** @type {Uint8Array} */ b, /** @type {number} */ o, max = 1024) {
  let end = o;
  const stop = Math.min(b.length, o + max);
  while (end < stop && b[end] !== 0) end++;
  return latin1(b, o, end);
}

const UTF8 = new TextDecoder('utf-8', { fatal: false });
const UTF16 = new TextDecoder('utf-16le', { fatal: false });
/** @param {Uint8Array} b */
export const utf8 = (b) => UTF8.decode(b);
/** @param {Uint8Array} b */
export const utf16le = (b) => UTF16.decode(b.length % 2 ? b.subarray(0, b.length - 1) : b);

// Code page 437, the default for ZIP names written without the UTF-8 flag: the characters for bytes 0x80 to 0xFF.
const CP437 =
  'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■\u00a0';
/** @param {Uint8Array} b */
export function cp437(b) {
  let s = '';
  for (const c of b) s += c < 0x80 ? String.fromCharCode(c) : CP437[c - 0x80];
  return s;
}

/** A GUID as Windows writes it (mixed-endian), lowercase: 00021401-0000-0000-c000-000000000046. */
export function guid(/** @type {Uint8Array} */ b, /** @type {number} */ o) {
  if (o < 0 || o + 16 > b.length) return '';
  const hex = (i) => b[o + i].toString(16).padStart(2, '0');
  const part = (idx) => idx.map(hex).join('');
  return `${part([3, 2, 1, 0])}-${part([5, 4])}-${part([7, 6])}-${part([8, 9])}-${part([10, 11, 12, 13, 14, 15])}`;
}

/** Shannon entropy in bits per byte (0 to 8) of a 256-bin histogram. */
export function entropy(/** @type {ArrayLike<number>} */ hist) {
  let total = 0;
  for (let i = 0; i < 256; i++) total += hist[i];
  if (!total) return 0;
  let e = 0;
  for (let i = 0; i < 256; i++) {
    const c = hist[i];
    if (c) {
      const p = c / total;
      e -= p * Math.log2(p);
    }
  }
  return e;
}

// CRC-32 (IEEE), as ZIP and RAR use it. Here for the synthetic files of the tests (synth.js) and for checks.
let CRC_TABLE;
export function crc32(/** @type {Uint8Array} */ b, crc = 0) {
  if (!CRC_TABLE) {
    CRC_TABLE = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      CRC_TABLE[n] = c;
    }
  }
  let c = ~crc;
  for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return ~c >>> 0;
}

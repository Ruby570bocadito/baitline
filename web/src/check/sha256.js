// SHA-256 fed piece by piece (FIPS 180-4), so a file of a few hundred MB is hashed in chunks without ever being held in
// memory whole: crypto.subtle.digest() only takes the whole buffer at once. Plain JavaScript, no imports, so the page's
// worker and the tests in Node run the same code (test/check-sha256.test.ts compares it with node:crypto).

const K = new Int32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01,
  0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc,
  0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08,
  0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

const W = new Int32Array(64);

/** Runs the compression function over every whole 64-byte block of d from `from`; returns where it stopped. */
function blocks(h, d, from, end) {
  let p = from;
  while (p + 64 <= end) {
    for (let t = 0; t < 16; t++, p += 4) W[t] = (d[p] << 24) | (d[p + 1] << 16) | (d[p + 2] << 8) | d[p + 3];
    for (let t = 16; t < 64; t++) {
      const x = W[t - 15];
      const y = W[t - 2];
      const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
      const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
      W[t] = (((W[t - 16] + s0) | 0) + ((W[t - 7] + s1) | 0)) | 0;
    }
    let a = h[0], b = h[1], c = h[2], e4 = h[3], e = h[4], f = h[5], g = h[6], k = h[7];
    for (let t = 0; t < 64; t++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const t1 = (((k + S1) | 0) + ((((g ^ (e & (f ^ g))) + K[t]) | 0) + W[t] | 0)) | 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const t2 = (S0 + ((a & b) | (c & (a | b)))) | 0;
      k = g;
      g = f;
      f = e;
      e = (e4 + t1) | 0;
      e4 = c;
      c = b;
      b = a;
      a = (t1 + t2) | 0;
    }
    h[0] = (h[0] + a) | 0;
    h[1] = (h[1] + b) | 0;
    h[2] = (h[2] + c) | 0;
    h[3] = (h[3] + e4) | 0;
    h[4] = (h[4] + e) | 0;
    h[5] = (h[5] + f) | 0;
    h[6] = (h[6] + g) | 0;
    h[7] = (h[7] + k) | 0;
  }
  return p;
}

export class Sha256 {
  constructor() {
    this.h = new Int32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
    this.buf = new Uint8Array(64);
    this.used = 0;
    this.length = 0;
    this.done = false;
  }

  /** @param {Uint8Array} data */
  update(data) {
    if (this.done) throw new Error('sha256: update after digest');
    const n = data.length;
    this.length += n;
    let p = 0;
    if (this.used > 0) {
      const take = Math.min(64 - this.used, n);
      this.buf.set(data.subarray(0, take), this.used);
      this.used += take;
      p = take;
      if (this.used < 64) return this;
      blocks(this.h, this.buf, 0, 64);
      this.used = 0;
    }
    p = blocks(this.h, data, p, n);
    if (p < n) {
      this.buf.set(data.subarray(p, n), 0);
      this.used = n - p;
    }
    return this;
  }

  /** The digest as 64 lowercase hex characters. The hash cannot be fed after this. */
  hex() {
    if (!this.done) {
      const bits = this.length * 8;
      const tail = new Uint8Array(this.used < 56 ? 64 : 128);
      tail.set(this.buf.subarray(0, this.used));
      tail[this.used] = 0x80;
      const end = tail.length;
      // The message length in bits, big-endian over 8 bytes (exact up to 2^53 bits).
      const hi = Math.floor(bits / 0x100000000);
      const lo = bits >>> 0;
      tail[end - 8] = hi >>> 24;
      tail[end - 7] = hi >>> 16;
      tail[end - 6] = hi >>> 8;
      tail[end - 5] = hi;
      tail[end - 4] = lo >>> 24;
      tail[end - 3] = lo >>> 16;
      tail[end - 2] = lo >>> 8;
      tail[end - 1] = lo;
      blocks(this.h, tail, 0, end);
      this.done = true;
    }
    let out = '';
    for (const v of this.h) out += (v >>> 0).toString(16).padStart(8, '0');
    return out;
  }
}

/** The SHA-256 of a whole buffer, as hex. */
export const sha256Hex = (/** @type {Uint8Array} */ data) => new Sha256().update(data).hex();

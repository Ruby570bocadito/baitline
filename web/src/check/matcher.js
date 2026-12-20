// Finds many words at once in a stream of bytes (/check): an Aho-Corasick automaton turned into a full table, so each
// byte costs one lookup whatever the number of words, and the search carries on across chunk boundaries. Each word is
// looked for as ASCII and as UTF-16LE (how .NET programs store their strings), ignoring the case of A to Z.

const fold = (/** @type {number} */ c) => (c >= 65 && c <= 90 ? c + 32 : c);

export class Matcher {
  /** @param {{ id: string, word: string }[]} words ASCII words */
  constructor(words) {
    /** @type {{ id: string, word: string }[]} */
    this.words = [];
    const patterns = [];
    for (const w of words) {
      const ascii = [...w.word].map((ch) => fold(ch.charCodeAt(0) & 0xff));
      patterns.push(ascii, ascii.flatMap((c) => [c, 0]));
      this.words.push(w, w);
    }
    // The trie of every pattern.
    const next = [new Int32Array(256).fill(-1)];
    /** @type {number[][]} */
    const out = [[]];
    patterns.forEach((bytes, i) => {
      let s = 0;
      for (const c of bytes) {
        if (next[s][c] < 0) {
          next[s][c] = next.length;
          next.push(new Int32Array(256).fill(-1));
          out.push([]);
        }
        s = next[s][c];
      }
      out[s].push(i);
    });
    // Breadth first: each state's failure link, its words (with those of its failure state), and every transition.
    const n = next.length;
    const T = n < 0x10000 ? new Uint16Array(n * 256) : new Uint32Array(n * 256);
    const fail = new Int32Array(n);
    const queue = [];
    for (let c = 0; c < 256; c++) {
      const t = next[0][c];
      T[c] = t > 0 ? t : 0;
      if (t > 0) queue.push(t);
    }
    for (let q = 0; q < queue.length; q++) {
      const s = queue[q];
      if (out[fail[s]].length) out[s] = out[s].concat(out[fail[s]]);
      for (let c = 0; c < 256; c++) {
        const t = next[s][c];
        if (t > 0) {
          fail[t] = T[fail[s] * 256 + c];
          T[s * 256 + c] = t;
          queue.push(t);
        } else T[s * 256 + c] = T[fail[s] * 256 + c];
      }
    }
    // Upper case A to Z moves like lower case (the patterns are stored folded).
    for (let s = 0; s < n; s++) for (let c = 65; c <= 90; c++) T[s * 256 + c] = T[s * 256 + c + 32];
    this.T = T;
    this.out = out;
    this.has = new Uint8Array(n);
    for (let s = 0; s < n; s++) this.has[s] = out[s].length ? 1 : 0;
    this.states = n;
  }

  /** A new search over one stream. `limit` caps how many times each word is counted. */
  start(limit = 999) {
    const { T, has, out, words } = this;
    let s = 0;
    /** @type {Map<string, { id: string, word: string, count: number, first: number, last: number }>} */
    const hits = new Map();
    return {
      /** @param {Uint8Array} bytes @param {number} base the offset of bytes[0] in the file */
      feed(bytes, base) {
        for (let i = 0, n = bytes.length; i < n; i++) {
          s = T[(s << 8) | bytes[i]];
          if (has[s] === 0) continue;
          for (const p of out[s]) {
            const { id, word } = words[p];
            const at = base + i;
            const h = hits.get(id);
            if (!h) hits.set(id, { id, word, count: 1, first: at, last: at });
            else if (h.last !== at && h.count < limit) {
              h.count++;
              h.last = at;
            }
          }
        }
      },
      hits: () => [...hits.values()].map(({ id, word, count, first }) => ({ id, word, count, first })),
    };
  }
}

// /check's streaming SHA-256 (web/src/check/sha256.js): the FIPS 180-4 test vectors, every length around the block
// and padding boundaries, any way of cutting the input into chunks, and a stream past 512 MB, where the message length
// in bits no longer fits in 32 bits (inflated stealers are 600 to 800 MB).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { Sha256, sha256Hex } from '../web/src/check/sha256.js';

const enc = new TextEncoder();
const nodeSha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
const random = (n: number) => new Uint8Array(randomBytes(n));

test('the FIPS 180-4 vectors', () => {
  assert.equal(sha256Hex(enc.encode('')), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  assert.equal(sha256Hex(enc.encode('abc')), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(sha256Hex(enc.encode('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq')), '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1');
  const million = new Sha256();
  const a = new Uint8Array(1000).fill(0x61);
  for (let i = 0; i < 1000; i++) million.update(a);
  assert.equal(million.hex(), 'cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0');
});

test('every length from 0 to 300 bytes, across the 55/56/64-byte padding edges', () => {
  for (let n = 0; n <= 300; n++) {
    const b = random(n);
    assert.equal(sha256Hex(b), nodeSha(b), `length ${n}`);
  }
});

test('the same digest however the input is cut into chunks', () => {
  const data = random(300_000);
  const want = nodeSha(data);
  for (const sizes of [[1], [63], [64], [65], [4096], [1, 2, 3, 61, 64, 127, 1000], [65536 * 3 + 5]]) {
    const h = new Sha256();
    let at = 0;
    let i = 0;
    while (at < data.length) {
      const n = sizes[i++ % sizes.length];
      h.update(data.subarray(at, at + n));
      at += n;
    }
    assert.equal(h.hex(), want, `chunks of ${sizes.join(', ')}`);
  }
});

test('a digest is final: asking again gives the same, feeding more throws', () => {
  const h = new Sha256().update(enc.encode('a'));
  const d = h.hex();
  assert.equal(h.hex(), d);
  assert.throws(() => h.update(enc.encode('b')));
});

test('a stream longer than 512 MB (length in bits above 2^32) hashes as node:crypto does', () => {
  const chunk = new Uint8Array(8 * 1024 * 1024);
  chunk[0] = 1;
  chunk[chunk.length - 1] = 2;
  const mine = new Sha256();
  const node = createHash('sha256');
  const total = 520 * 1024 * 1024 + 3; // over 512 MB, and not a whole number of blocks
  for (let done = 0; done < total; ) {
    const part = chunk.subarray(0, Math.min(chunk.length, total - done));
    mine.update(part);
    node.update(part);
    done += part.length;
  }
  assert.equal(mine.hex(), node.digest('hex'));
});

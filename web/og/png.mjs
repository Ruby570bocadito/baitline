// PNG in and out, for the pictures of the site: web/og/make.mjs (share image and icons) and dev/app-shots.mjs (the pictures
// a phone shows before it installs Baitline). Flat drawings, so one palette of 256 colours is a third of the size with no
// difference to the eye.
import { crc32, deflateSync, inflateSync } from 'node:zlib';
import gifenc from 'gifenc';

/** The pixels of a PNG as Chrome writes it: 8 bits, colour type 2 or 6, no interlace. */
export function decode(png) {
  let at = 8, w = 0, h = 0, channels = 0;
  const data = [];
  while (at < png.length) {
    const size = png.readUInt32BE(at), type = png.toString('ascii', at + 4, at + 8), body = png.subarray(at + 8, at + 8 + size);
    if (type === 'IHDR') { w = body.readUInt32BE(0); h = body.readUInt32BE(4); channels = { 2: 3, 6: 4 }[body[9]]; }
    if (type === 'IDAT') data.push(body);
    at += size + 12;
  }
  const raw = inflateSync(Buffer.concat(data)), row = w * channels, out = new Uint8Array(w * h * 4);
  let prev = new Uint8Array(row);
  for (let y = 0; y < h; y++) {
    const filter = raw[y * (row + 1)], line = Uint8Array.from(raw.subarray(y * (row + 1) + 1, (y + 1) * (row + 1)));
    for (let i = 0; i < row; i++) {
      const a = i >= channels ? line[i - channels] : 0, b = prev[i], c = i >= channels ? prev[i - channels] : 0;
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      line[i] += [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][filter];
    }
    for (let x = 0; x < w; x++) for (let k = 0; k < 4; k++) out[(y * w + x) * 4 + k] = k < channels ? line[x * channels + k] : 255;
    prev = line;
  }
  return { w, h, rgba: out };
}

/** A PNG file: its colour type, its rows of bytes and, for type 3, its palette. */
function encode(w, h, type, bytes, perPixel, palette) {
  const rows = Buffer.alloc((w * perPixel + 1) * h);
  for (let y = 0; y < h; y++) rows.set(bytes.subarray(y * w * perPixel, (y + 1) * w * perPixel), y * (w * perPixel + 1) + 1);
  const chunk = (name, body) => {
    const head = Buffer.from(name, 'ascii'), out = Buffer.alloc(body.length + 12);
    out.writeUInt32BE(body.length, 0); head.copy(out, 4); body.copy(out, 8); out.writeUInt32BE(crc32(Buffer.concat([head, body])), body.length + 8);
    return out;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr.set([8, type, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', ihdr), ...(palette ? [chunk('PLTE', Buffer.from(palette.flat()))] : []), chunk('IDAT', deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
/** One byte per pixel and one palette. */
export function indexed({ w, h, rgba }) {
  const palette = gifenc.quantize(rgba, 256, { format: 'rgb565' });
  return encode(w, h, 3, gifenc.applyPalette(rgba, palette, 'rgb565'), 1, palette);
}
/** A square cut out of a picture, as a PNG with its transparency. */
export function cut({ w, rgba }, x, y, size) {
  const out = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) out.set(rgba.subarray(((y + j) * w + x) * 4, ((y + j) * w + x + size) * 4), j * size * 4);
  return encode(size, size, 6, out, 4);
}

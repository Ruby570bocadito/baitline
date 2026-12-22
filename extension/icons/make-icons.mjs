// Draws the extension icons (16, 32, 48 and 128 px): Baitline's hook, white with its lamp lit in yellow, on a rounded tile
// of deep water, so it stands out on light and dark toolbars alike. The hook is the one the extension draws on the page
// (HOOK in ../src/mark.ts, the one source of its shape). Plain Node (shapes by distance, 8×8 samples per pixel, PNG
// through node:zlib), so the icons come out the same on every machine.
//   node extension/icons/make-icons.mjs
//
// A small icon is not the big one shrunk: at 16 and 32 px the line and the lamp are thicker for their size, the barb is
// simpler, and the shank and the lamp sit on whole pixels, so they stay sharp.
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';
import { HOOK } from '../src/mark.ts';

const here = dirname(fileURLToPath(import.meta.url));
const TILE = [27, 90, 107]; // #1B5A6B
const LINE = [242, 246, 247]; // #F2F6F7
const LAMP = [255, 207, 63]; // #FFCF3F

// Per size: the tile's inset and corner (px), px per drawing unit across and down, the width of the line and the radius of
// the lamp (px), how much of the barb is drawn, and where the centre of the lamp goes (px, the shank hangs from it).
// Without `at` the drawing is simply centred. The store icon keeps 8 px of air around the tile, as the store asks; the
// toolbar sizes use the whole square.
export const SIZES = [
  { size: 16, inset: 0, radius: 4, scale: [0.3, 0.238], line: 2, lamp: 3, barb: 0.6, at: [10, 4] },
  { size: 32, inset: 0, radius: 8, scale: [0.6, 0.503], line: 4, lamp: 5, barb: 0.75, at: [21, 8] },
  { size: 48, inset: 0, radius: 12, scale: [0.85, 0.768], line: 6, lamp: 7, barb: 0.85, at: [31, 12] },
  { size: 128, inset: 8, radius: 28, scale: [1.78, 1.74], line: 12, lamp: 14, barb: 1 },
];

/** The hook's line as points, in drawing units, with `length` of its barb (0 to 1). */
function linePoints(length) {
  const [from, foot] = HOOK.shank;
  const [h1, h2, end] = HOOK.bend;
  const points = [from, foot];
  for (let i = 1; i <= 48; i++) {
    const t = i / 48;
    const u = 1 - t;
    points.push([0, 1].map((k) => u * u * u * foot[k] + 3 * u * u * t * h1[k] + 3 * u * t * t * h2[k] + t * t * t * end[k]));
  }
  const [root, tip] = HOOK.barb;
  return [...points, root, [0, 1].map((k) => root[k] + (tip[k] - root[k]) * length)];
}

function segmentDistance(px, py, [ax, ay], [bx, by]) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

function inTile(x, y, { size, inset, radius }) {
  const [a, b] = [inset, size - inset];
  if (x < a || x > b || y < a || y > b) return false;
  const cx = Math.max(a + radius, Math.min(b - radius, x));
  const cy = Math.max(a + radius, Math.min(b - radius, y));
  return Math.hypot(x - cx, y - cy) <= radius;
}

/** The pixels of one icon, as RGBA. */
export function render(spec) {
  const { size, scale, line, lamp } = spec;
  const points = linePoints(spec.barb).map(([x, y]) => [x * scale[0], y * scale[1]]);
  const eye = [HOOK.lamp.x * scale[0], HOOK.lamp.y * scale[1]];
  const xs = [...points.map((p) => p[0] - line / 2), ...points.map((p) => p[0] + line / 2), eye[0] - lamp, eye[0] + lamp];
  const ys = [...points.map((p) => p[1] - line / 2), ...points.map((p) => p[1] + line / 2), eye[1] - lamp, eye[1] + lamp];
  const middle = (list) => size / 2 - (Math.min(...list) + Math.max(...list)) / 2;
  const move = spec.at ? [spec.at[0] - eye[0], spec.at[1] - eye[1]] : [middle(xs), middle(ys)];
  const at = ([x, y]) => [x + move[0], y + move[1]];
  const path = points.map(at);
  const [lx, ly] = at(eye);

  const N = 8;
  const rgba = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const sum = [0, 0, 0];
      let inside = 0;
      for (let s = 0; s < N * N; s++) {
        const x = px + ((s % N) + 0.5) / N;
        const y = py + (Math.floor(s / N) + 0.5) / N;
        if (!inTile(x, y, spec)) continue;
        inside++;
        let colour = TILE;
        if (Math.hypot(x - lx, y - ly) <= lamp) colour = LAMP;
        else for (let i = 1; i < path.length; i++) if (segmentDistance(x, y, path[i - 1], path[i]) <= line / 2) { colour = LINE; break; }
        for (let k = 0; k < 3; k++) sum[k] += colour[k];
      }
      if (!inside) continue;
      const o = (py * size + px) * 4;
      for (let k = 0; k < 3; k++) rgba[o + k] = Math.round(sum[k] / inside);
      rgba[o + 3] = Math.round((inside / (N * N)) * 255);
    }
  }
  return rgba;
}

export function png(size, rgba) {
  const row = size * 4 + 1;
  const raw = Buffer.alloc(row * size);
  for (let y = 0; y < size; y++) rgba.copy(raw, y * row + 1, y * size * 4, (y + 1) * size * 4); // filter 0 per row
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8; // bit depth
  header[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  for (const spec of SIZES) {
    writeFileSync(join(here, `icon${spec.size}.png`), png(spec.size, render(spec)));
    console.log(`wrote extension/icons/icon${spec.size}.png`);
  }
}

// Draws the extension icons (16, 32, 48 and 128 px): the Baitline hook of web/public/favicon.svg in orange #FF5A1F on
// a #0F0F0F rounded tile. Plain Node (shapes by distance, 8×8 samples per pixel, PNG through node:zlib), so the icons
// come out the same on every machine. Small sizes get a bolder stroke, a wider eye and a stroke snapped to the pixel
// grid, so the hook still reads at 16 px.
//   node extension/icons/make-icons.mjs
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';

const here = dirname(fileURLToPath(import.meta.url));
const TILE = [15, 15, 15]; // #0F0F0F
const HOOK = [255, 90, 31]; // #FF5A1F

// Per size: tile inset and corner radius (px), px per drawing unit, stroke (px), eye radius (drawing units).
// The store icon keeps 8 px of air around the tile; the toolbar sizes use the whole square.
const SIZES = [
  { size: 16, inset: 0, radius: 3.5, scale: 2 / 9, stroke: 2, eye: 6.5 },
  { size: 32, inset: 0, radius: 7, scale: 4 / 9, stroke: 3, eye: 6 },
  { size: 48, inset: 2, radius: 9, scale: 0.6, stroke: 4, eye: 5.6 },
  { size: 128, inset: 8, radius: 24, scale: 1.5, stroke: 8.5, eye: 5.4 },
];

// The hook in favicon units: an eye on top of a shank that curves into a barb (M40 17 v24 c0 12 -18 12 -18 0 v-6 l7 6).
function hookPath() {
  const pts = [[40, 17], [40, 41]];
  const [p0, p1, p2, p3] = [[40, 41], [40, 53], [22, 53], [22, 41]];
  for (let i = 1; i <= 48; i++) {
    const t = i / 48, u = 1 - t;
    pts.push([
      u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
      u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
    ]);
  }
  pts.push([22, 35], [29, 41]);
  return pts;
}

function segmentDistance(px, py, [ax, ay], [bx, by]) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

function roundedRectInside(x, y, x0, y0, x1, y1, r) {
  const cx = Math.max(x0 + r, Math.min(x1 - r, x));
  const cy = Math.max(y0 + r, Math.min(y1 - r, y));
  return Math.hypot(x - cx, y - cy) <= r && x >= x0 && x <= x1 && y >= y0 && y <= y1;
}

function render({ size, inset, radius, scale, stroke, eye }) {
  const half = stroke / scale / 2; // half the stroke, in drawing units
  const eyeY = 17 - eye; // the eye sits on top of the shank
  const path = hookPath();
  // Centre the drawing (with its stroke) in the tile, then nudge it so the shank lands on the pixel grid.
  const minX = 22 - half, maxX = 40 + eye + half, minY = eyeY - eye - half, maxY = 50 + half;
  let ox = size / 2 - ((minX + maxX) / 2) * scale;
  const oy = size / 2 - ((minY + maxY) / 2) * scale;
  const shank = 40 * scale + ox;
  const target = Math.round(stroke) % 2 === 0 ? Math.round(shank) : Math.floor(shank) + 0.5;
  ox += target - shank;

  const N = 8;
  const rgba = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < N; sy++) {
        for (let sx = 0; sx < N; sx++) {
          const x = px + (sx + 0.5) / N, y = py + (sy + 0.5) / N;
          if (!roundedRectInside(x, y, inset, inset, size - inset, size - inset, radius)) continue;
          const ux = (x - ox) / scale, uy = (y - oy) / scale;
          let inHook = Math.abs(Math.hypot(ux - 40, uy - eyeY) - eye) <= half;
          for (let i = 1; !inHook && i < path.length; i++) inHook = segmentDistance(ux, uy, path[i - 1], path[i]) <= half;
          const [cr, cg, cb] = inHook ? HOOK : TILE;
          r += cr; g += cg; b += cb; a += 1;
        }
      }
      const o = (py * size + px) * 4;
      if (a > 0) {
        rgba[o] = Math.round(r / a);
        rgba[o + 1] = Math.round(g / a);
        rgba[o + 2] = Math.round(b / a);
        rgba[o + 3] = Math.round((a / (N * N)) * 255);
      }
    }
  }
  return rgba;
}

function png(size, rgba) {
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

for (const spec of SIZES) {
  const file = join(here, `icon${spec.size}.png`);
  writeFileSync(file, png(spec.size, render(spec)));
  console.log(`wrote extension/icons/icon${spec.size}.png`);
}

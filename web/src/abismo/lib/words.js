// Turns the anglerfish's drawing into a grid of characters. The same paths are painted small on a hidden canvas, one flat
// value per colour class, and every cell that falls on the fish takes the next letter of the lure's text, so the lines
// can be read. No images and no data: addresses: only Path2D.
import { ANGLER, ROD_ROOT } from '../art/angler.js';

/** Colour groups, and what each looks like in the light. 0 is empty: the water, the dark of the mouth, the pupils. */
const GROUP = { k1: 1, k2: 2, k3: 3, k4: 4, k5: 5, k6: 6, rim: 5, tongue: 7, 'tongue-s': 8, tooth: 9, white: 9, 'tooth-s': 10, shade: 10, mouth: 0, black: 0 };
export const LIT = ['', '#1F6374', '#348699', '#4FA3B3', '#7CC4CE', '#A9DFE7', '#D6F0F3', '#FFB3AA', '#FF8E81', '#06141B', '#0F3A47', '#FFCF3F'];
export const LIT_BG = ['', '#0C2B37', '#0F3542', '#15495A', '#1E6072', '#2F8294', '#4A9DAE', '#C24A40', '#96332C', '#F2F6F7', '#B5D3DA', '#06141B'];
export const DIM = ['', '#14343F', '#174450', '#1D5260', '#25616F', '#2F7181', '#3D8292', '#8C4B45', '#743E39', '#0A1E28', '#0A1E28', '#FFCF3F'];
export const DIM_BG = ['', '#081C25', '#0A212B', '#0B2833', '#0E303D', '#123A48', '#184757', '#3A1D20', '#30191C', '#4F7C87', '#3E6671', '#06141B'];

const group = (el) => { for (const c of el.classList) if (c in GROUP) return GROUP[c]; return null; };

function paint(ctx, node, inherited) {
  for (const el of node.children) {
    ctx.save();
    for (const [, f, v] of (el.getAttribute('transform') ?? '').matchAll(/(\w+)\(([^)]+)\)/g)) {
      const n = v.split(/[ ,]+/).map(Number);
      if (f === 'translate') ctx.translate(n[0], n[1] ?? 0);
      else if (f === 'rotate') ctx.rotate((n[0] * Math.PI) / 180);
      else if (f === 'scale') ctx.scale(n[0], n[1] ?? n[0]);
    }
    const g = group(el) ?? inherited;
    if (el.tagName === 'g') paint(ctx, el, g);
    else if (g !== null) {
      ctx.fillStyle = `rgb(${g * 20},0,0)`;
      const a = (k) => +el.getAttribute(k);
      const p = new Path2D(el.tagName === 'path' ? el.getAttribute('d') : undefined);
      if (el.tagName === 'circle') p.arc(a('cx'), a('cy'), a('r'), 0, 7);
      if (el.tagName === 'rect') p.roundRect(a('x'), a('y'), a('width'), a('height'), a('rx') || 0);
      ctx.fill(p, el.getAttribute('fill-rule') ?? 'nonzero');
    }
    ctx.restore();
  }
}

/**
 * @param {number} cols @param {number} rows size of the grid
 * @param {number} ratio height of a character for a width of 1
 * @param {{ x: number, y: number, w: number }} at where the drawing goes, in cells (w: its 1200 units)
 * @param {{ x: number, y: number }} lamp the end of the rod, in cells
 */
export function wordGrid(cols, rows, ratio, at, lamp, text, sign) {
  const Q = 6;
  const cv = document.createElement('canvas');
  cv.width = cols * Q; cv.height = Math.round(rows * Q * ratio);
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  const k = (at.w * Q) / 1200;
  ctx.setTransform(k, 0, 0, k, at.x * Q, at.y * Q * ratio);
  const svg = new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg">${ANGLER}</svg>`, 'image/svg+xml').documentElement;
  // the rod first, then the fish over its root
  const L = { x: ((lamp.x - at.x) * Q) / k, y: ((lamp.y - at.y) * Q * ratio) / k };
  ctx.strokeStyle = 'rgb(80,0,0)'; ctx.lineWidth = 17;
  ctx.stroke(new Path2D(`M${ROD_ROOT[0]} ${ROD_ROOT[1]}C${ROD_ROOT[0] - 44} ${ROD_ROOT[1] - 226} ${L.x + 150} ${L.y - 150} ${L.x} ${L.y}`));
  paint(ctx, svg, null);
  const d = ctx.getImageData(0, 0, cv.width, cv.height).data;
  const at2 = (x, y) => { const i = (Math.min(cv.height - 1, Math.round(y)) * cv.width + Math.min(cv.width - 1, Math.round(x))) * 4; return d[i + 3] < 128 ? 0 : d[i] / 20; };
  const grid = [];
  let n = 0;
  for (let y = 0; y < rows; y++) {
    const row = [];
    for (let x = 0; x < cols; x++) {
      // The cell's middle decides; on the soft edge between two colours, a neighbour does.
      let g = 0;
      for (const [ox, oy] of [[0.5, 0.5], [0.3, 0.4], [0.7, 0.6], [0.4, 0.75]]) { const v = at2((x + ox) * Q, (y + oy) * Q * ratio); if (Number.isInteger(v)) { g = v; break; } }
      row.push(g ? { g, c: text[n++ % text.length] } : null);
    }
    grid.push(row);
  }
  // the button, in the old way of drawing with characters
  const w = sign.length + 4, x0 = Math.round(lamp.x - w / 2), y0 = Math.round(lamp.y);
  const put = (s, dy) => [...s].forEach((c, i) => { const x = x0 + i; if (grid[y0 + dy]?.[x] !== undefined) grid[y0 + dy][x] = c === ' ' ? null : { g: 11, c }; });
  put(` .${'-'.repeat(w - 4)}. `, 0); put(`( ${sign} )`, 1); put(` '${'-'.repeat(w - 4)}' `, 2);
  return grid;
}

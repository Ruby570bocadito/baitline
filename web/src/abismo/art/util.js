// Small drawing helpers shared by every creature. They only return SVG path strings; no DOM, no style attributes
// (the site's policy forbids them), so the same drawings work in React, in the art bench and in Node.

export const r1 = (n) => Math.round(n * 10) / 10;

/** Point and direction at t of a cubic Bézier given as [x0,y0,x1,y1,x2,y2,x3,y3]. */
export function on(b, t) {
  const u = 1 - t;
  const p = (i) => u * u * u * b[i] + 3 * u * u * t * b[i + 2] + 3 * u * t * t * b[i + 4] + t * t * t * b[i + 6];
  const d = (i) => 3 * u * u * (b[i + 2] - b[i]) + 6 * u * t * (b[i + 4] - b[i + 2]) + 3 * t * t * (b[i + 6] - b[i + 4]);
  const x = p(0), y = p(1), dx = d(0), dy = d(1);
  const l = Math.hypot(dx, dy) || 1;
  return { x, y, tx: dx / l, ty: dy / l };
}

/**
 * One tooth growing from (x, y): a curved blade with a soft tip.
 * angle: where it points (degrees, 0 = right, -90 = up) · len · base (half width at the root) · bend (sideways curl).
 * Returns { body, shade }: the tooth and the darker facet on one of its sides.
 */
export function tooth(x, y, angle, len, base, bend = 0, side = 1) {
  const a = (angle * Math.PI) / 180;
  const ux = Math.cos(a), uy = Math.sin(a), nx = -uy, ny = ux;
  const P = (along, across) => [r1(x + ux * along + nx * across), r1(y + uy * along + ny * across)];
  const tip = P(len, bend);
  const tipL = P(len * 0.955, bend - 2.4), tipR = P(len * 0.955, bend + 2.4);
  const root = -base * 0.7;
  const body = `M${P(root, -base)}C${P(len * 0.32, -base * 0.98)} ${P(len * 0.68, bend * 0.55 - base * 0.52)} ${tipL}Q${tip} ${tipR}C${P(len * 0.68, bend * 0.55 + base * 0.52)} ${P(len * 0.32, base * 0.98)} ${P(root, base)}Z`;
  const s = side;
  const shade = `M${P(root, base * s)}C${P(len * 0.32, base * 0.98 * s)} ${P(len * 0.68, bend * 0.55 + base * 0.52 * s)} ${s > 0 ? tipR : tipL}C${P(len * 0.62, bend * 0.5 + base * 0.12 * s)} ${P(len * 0.3, base * 0.34 * s)} ${P(root, base * 0.3 * s)}Z`;
  return { body, shade };
}

/** A soft blob through points (closed Catmull–Rom), for skin patches, sand and rocks. */
export function blob(pts, k = 0.5) {
  const n = pts.length;
  let d = `M${r1(pts[0][0])} ${r1(pts[0][1])}`;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    const c = k / 3 * 2;
    d += `C${r1(p1[0] + (p2[0] - p0[0]) * c * 0.5)} ${r1(p1[1] + (p2[1] - p0[1]) * c * 0.5)} ${r1(p2[0] - (p3[0] - p1[0]) * c * 0.5)} ${r1(p2[1] - (p3[1] - p1[1]) * c * 0.5)} ${r1(p2[0])} ${r1(p2[1])}`;
  }
  return d + 'Z';
}

/** Deterministic pseudo-random numbers, so a drawing is the same on every visit. */
export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Puts the contents of the named groups in an inner <g class="in">, so a part can loop (inner) and react (outer) at the
 *  same time without the two transforms fighting. */
export function nest(svg, names) {
  let out = svg;
  for (const name of names) {
    const open = `<g class="${name}">`;
    const at = out.indexOf(open);
    if (at < 0) continue;
    let i = at + open.length, depth = 1;
    const tag = /<g\b[^>]*>|<\/g>/g;
    tag.lastIndex = i;
    for (let m = tag.exec(out); m; m = tag.exec(out)) {
      depth += m[0] === '</g>' ? -1 : 1;
      if (!depth) { out = `${out.slice(0, i)}<g class="in">${out.slice(i, m.index)}</g>${out.slice(m.index)}`; break; }
    }
  }
  return out;
}

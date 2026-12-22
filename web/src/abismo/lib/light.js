// The torch as flat shapes: a cone from the headlamp to a disc, one outline for clip-path and for svg.
const f = (n) => Math.round(n * 10) / 10;

/** A disc of radius r at c, or, given the lamp l, the disc and the cone of light that reaches it. */
export function beam(c, r, l) {
  if (r <= 0.5) return 'M0 0Z';
  const circle = `M${f(c.x - r)} ${f(c.y)}A${f(r)} ${f(r)} 0 1 1 ${f(c.x + r)} ${f(c.y)}A${f(r)} ${f(r)} 0 1 1 ${f(c.x - r)} ${f(c.y)}Z`;
  if (!l) return circle;
  const dx = c.x - l.x, dy = c.y - l.y, d = Math.hypot(dx, dy);
  if (d <= r + 6) return circle;
  const a = Math.atan2(dy, dx) + Math.PI, b = Math.acos(r / d);
  const p = (t) => `${f(c.x + Math.cos(t) * r)} ${f(c.y + Math.sin(t) * r)}`;
  return `M${f(l.x)} ${f(l.y)}L${p(a + b)}A${f(r)} ${f(r)} 0 1 1 ${p(a - b)}Z`;
}
export const clamp = (n, a, b) => Math.min(b, Math.max(a, n));

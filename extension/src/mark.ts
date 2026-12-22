// Baitline's hook: a white hook whose eye is a lit lamp, the bait of an anglerfish. One set of numbers draws it
// everywhere: here on YouTube's pages and in the popup (hookIcon), in the toolbar and store icons
// (extension/icons/make-icons.mjs) and in the store's pictures (dev/store-shots.mjs). It is the hook of the website.

type Point = readonly [x: number, y: number];

export const HOOK = {
  /** The shank, from under the lamp to where the bend starts. */
  shank: [[39, 20], [39, 42]] as readonly [Point, Point],
  /** The bend: a cubic from the foot of the shank (its two handles and its end). */
  bend: [[39, 55], [19, 55], [19, 42]] as readonly [Point, Point, Point],
  /** The barb: straight up from the bend, then back down to its tip. */
  barb: [[19, 36], [27, 43]] as readonly [Point, Point],
  stroke: 6.5,
  lamp: { x: 39, y: 14, r: 7.5 },
  /** A square around the drawing, centred on it. */
  box: [3, 3, 56, 56] as const,
} as const;

/** The hook's line as an SVG path. */
export function hookPath(): string {
  const { shank, bend, barb } = HOOK;
  const at = (points: readonly Point[]) => points.map((p) => p.join(' ')).join(' ');
  return `M${at([shank[0]])}L${at([shank[1]])}C${at(bend)}L${at([barb[0]])}L${at([barb[1]])}`;
}

const SVG = 'http://www.w3.org/2000/svg';

/** The hook, in the colour of the text around it. Its lamp takes that colour too, unless the styles light it
 *  (.baitline-lamp): on yellow the whole hook is dark. */
export function hookIcon(doc: Document = document): SVGSVGElement {
  const svg = doc.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', HOOK.box.join(' '));
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const line = doc.createElementNS(SVG, 'path');
  line.setAttribute('d', hookPath());
  line.setAttribute('fill', 'none');
  line.setAttribute('stroke', 'currentColor');
  line.setAttribute('stroke-width', String(HOOK.stroke));
  line.setAttribute('stroke-linecap', 'round');
  line.setAttribute('stroke-linejoin', 'round');
  const lamp = doc.createElementNS(SVG, 'circle');
  lamp.setAttribute('class', 'baitline-lamp');
  lamp.setAttribute('cx', String(HOOK.lamp.x));
  lamp.setAttribute('cy', String(HOOK.lamp.y));
  lamp.setAttribute('r', String(HOOK.lamp.r));
  lamp.setAttribute('fill', 'currentColor');
  svg.append(line, lamp);
  return svg;
}

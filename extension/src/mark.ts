// The Baitline hook from web/public/favicon.svg, drawn in currentColor so it takes the color of its container.
// The view box is centred on the drawing (the favicon draws it off-centre), so it sits straight in a square tile.

const SVG = 'http://www.w3.org/2000/svg';

export function hookIcon(doc: Document = document): SVGSVGElement {
  const svg = doc.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '3.5 -1.5 60 60');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const ring = doc.createElementNS(SVG, 'circle');
  ring.setAttribute('cx', '40');
  ring.setAttribute('cy', '12');
  ring.setAttribute('r', '5');
  const hook = doc.createElementNS(SVG, 'path');
  hook.setAttribute('d', 'M40 17v24c0 12-18 12-18 0v-6l7 6');
  for (const part of [ring, hook]) {
    part.setAttribute('fill', 'none');
    part.setAttribute('stroke', 'currentColor');
    part.setAttribute('stroke-width', '6');
    part.setAttribute('stroke-linecap', 'round');
    part.setAttribute('stroke-linejoin', 'round');
  }
  svg.append(ring, hook);
  return svg;
}

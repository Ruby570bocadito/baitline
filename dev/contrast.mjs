// The contrast of Baitline's words as the browser draws them, for dev/e2e-extension.mjs and dev/e2e-youtube.mjs: the ink of
// every text over the colours that are really behind it, see-through layers included (WCAG 2, relative luminance).

/** An expression to evaluate in a page: every text under the elements `roots` selects, with its contrast. */
export const contrastOf = (roots) => `(() => {
  const read = (c) => { const n = (c.match(/[\\d.]+/g) ?? []).map(Number); return [n[0] ?? 0, n[1] ?? 0, n[2] ?? 0, n[3] ?? 1]; };
  const over = (top, under) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3]));
  const light = (c) => { const [r, g, b] = c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const behind = (e) => {
    const layers = [];
    for (let n = e; n; n = n.parentElement) { const c = read(getComputedStyle(n).backgroundColor); if (c[3] > 0) layers.push(c); if (c[3] === 1) break; }
    return layers.reverse().reduce((under, top) => over(top, under), [255, 255, 255]);
  };
  const found = [];
  for (const root of document.querySelectorAll(${JSON.stringify(roots)})) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let t = walker.nextNode(); t; t = walker.nextNode()) {
      const e = t.parentElement;
      const style = getComputedStyle(e);
      if (!t.data.trim() || !e.getClientRects().length || parseFloat(style.fontSize) === 0) continue; // "→" is drawn, not written
      const back = behind(e);
      const [a, b] = [light(over(read(style.color), back)), light(back)].sort((x, y) => y - x);
      found.push({ text: t.data.trim().slice(0, 40), ratio: Math.round(((a + 0.05) / (b + 0.05)) * 100) / 100, button: !!e.closest('button') });
    }
  }
  return found;
})()`;

/** The one with the least contrast. */
export const lowest = (list) => list.reduce((a, b) => (b.ratio < a.ratio ? b : a), { ratio: Infinity, text: 'nothing measured', where: '' });

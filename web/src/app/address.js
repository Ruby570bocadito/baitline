// What an app shared, as it arrives: in the address of the page (`share_target` of the manifest, web/app-page.mjs). It is a
// file of its own, with no import, because the first script of the page (head.js) needs this and nothing else.
const NAMES = /** @type {const} */ (['title', 'text', 'url']);

/** What the address of the page carries when an app opened it: { title, text, url }, or null if it carries nothing. */
export function sharedIn(/** @type {string} */ search) {
  const q = new URLSearchParams(search);
  const parts = Object.fromEntries(NAMES.map((n) => [n, (q.get(n) ?? '').trim()]));
  return NAMES.some((n) => parts[n]) ? parts : null;
}

/** What the phone reads to install Baitline, in each language: its window to install shows these words and pictures. */
export const MANIFEST = { en: '/app.webmanifest', es: '/app.es.webmanifest' };

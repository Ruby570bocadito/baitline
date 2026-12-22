// The parts of the home page after the first screen, in order, and what an address with a #hash points at. No imports, so
// the tests read it in Node.
export const PARTS = ['game', 'hook', 'check', 'extension', 'downloaded', 'census', 'class', 'words', 'close'];

/** The addresses the page had before this one, and where each part is now. #help is printed on the sheet for class, and
 *  /check, /week and /demo link to #help and #extension. */
export const MOVED = { try: 'check', help: 'downloaded', schools: 'class', how: 'hook', who: 'hook', blocklists: 'census', method: 'census', faq: 'extension' };

/** Where a #hash is: the element's id, and the place of the part it is in (-1 when it is none of the page's). A kind of
 *  fake download (#free-cheats) is inside "What's on the hook"; `kinds` are their ids. */
export function placeOf(hash, kinds = []) {
  let id = String(hash ?? '').replace(/^#/, '');
  try {
    id = decodeURIComponent(id);
  } catch {
    /* not an address of this page */
  }
  if (kinds.includes(id)) return { id, at: PARTS.indexOf('hook') };
  const part = Object.hasOwn(MOVED, id) ? MOVED[id] : id;
  return { id: part, at: PARTS.indexOf(part) };
}

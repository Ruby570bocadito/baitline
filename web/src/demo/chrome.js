// The one chrome.* API the content script calls on a page, chrome.storage (the language chosen in the extension's
// popup), for the test page at /demo. web/pages.mjs bundles extension/src/content.ts with this file injected as its
// `chrome` (esbuild's inject), so the extension's code runs unchanged, and the page's own window.chrome is left alone.
// There is no chrome.runtime: the content script then knows it is not inside the extension and skips the toolbar badge.
//
// The extension's words are bundled into its content script (English from extension/_locales/en, Spanish from
// extension/i18n/es.json), and it shows the language saved with chrome.storage.local. Here that saved language is the
// page's: the one its first script chose (page-head.js), so the warning always speaks the language of the page around
// it. The page's EN | ES switch loads the page again, so the choice never changes while the page is open.
import { pickLang } from '../lang-pick.js';

const lang = document.documentElement.dataset.lang === 'es' || document.documentElement.dataset.lang === 'en' ? document.documentElement.dataset.lang : pickLang();

/** The answer chrome.storage.local.get gives the extension: only the keys asked for that are set. */
function get(keys) {
  const saved = { lang };
  if (keys == null) return Promise.resolve({ ...saved });
  const list = typeof keys === 'string' ? [keys] : Array.isArray(keys) ? keys : Object.keys(keys);
  return Promise.resolve(Object.fromEntries(list.filter((k) => k in saved).map((k) => [k, saved[k]])));
}

export const chrome = {
  storage: {
    local: { get, set: () => Promise.resolve() },
    onChanged: { addListener() {}, removeListener() {} },
  },
};

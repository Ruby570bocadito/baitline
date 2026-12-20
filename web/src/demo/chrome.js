// The one chrome.* API the content script calls on a page, chrome.i18n.getMessage, for the test page at /demo.
// web/pages.mjs bundles extension/src/content.ts with this file injected as its `chrome` (esbuild's inject), so the
// extension's code runs unchanged, and the page's own window.chrome is left alone. There is no chrome.runtime: the
// content script then knows it is not inside the extension and skips the toolbar badge.
//
// The words are the extension's own (extension/_locales, as web/sync-data.mjs copies them), filled in the way Chrome
// fills them (ext-fill.js). The language is the page's: the one its first script chose (page-head.js).
import LOCALES from '../data/ext-messages.json';
import { fillMessage } from '../ext-fill.js';
import { pickLang } from '../lang-pick.js';

const lang = document.documentElement.dataset.lang === 'es' || document.documentElement.dataset.lang === 'en' ? document.documentElement.dataset.lang : pickLang();

function getMessage(key, subs = []) {
  if (!LOCALES.en[key]) return ''; // as Chrome: an unknown key gives an empty string
  return fillMessage(LOCALES, lang, key, ...(Array.isArray(subs) ? subs : [subs]).map(String));
}

export const chrome = { i18n: { getMessage, getUILanguage: () => lang } };

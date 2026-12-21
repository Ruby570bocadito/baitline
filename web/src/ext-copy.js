// The extension's own words (extension/_locales/en and extension/i18n/es.json, copied by web/sync-data.mjs without the notes for translators), so
// the warning drawn on this site says exactly what the extension says on YouTube and the two can never drift apart.
import LOCALES from './data/ext-messages.json';
import { fillMessage } from './ext-fill.js';

/** A message of the extension in the page's language, with its $PLACEHOLDERS$ filled in as chrome.i18n does. */
export const extMsg = (lang, key, ...subs) => fillMessage(LOCALES, lang, key, ...subs);

// The extension's own words (extension/_locales, copied by web/sync-data.mjs without the notes for translators), so
// the warning drawn on this site says exactly what the extension says on YouTube and the two can never drift apart.
import LOCALES from './data/ext-messages.json';

const { en } = LOCALES;

/** A message of the extension in the page's language, with its $PLACEHOLDERS$ filled in as chrome.i18n does. */
export function extMsg(lang, key, ...subs) {
  const m = (LOCALES[lang] ?? en)[key] ?? en[key];
  if (!m) return key;
  return m.message.replace(/\$([A-Z0-9_]+)\$/g, (_, name) => {
    const content = m.placeholders?.[name.toLowerCase()]?.content ?? '';
    const i = /^\$(\d)$/.exec(content);
    return i ? (subs[Number(i[1]) - 1] ?? '') : content;
  });
}

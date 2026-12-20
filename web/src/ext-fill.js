// The extension's message lookup, as chrome.i18n does it, for any messages table ({ en: {...}, es: {...} }). No imports,
// so web/sync-data.mjs runs it at build time (for the first screen) and ext-copy.js in the page.

/** A message of the extension in `lang` (English if missing), with its $PLACEHOLDERS$ filled in. */
export function fillMessage(locales, lang, key, ...subs) {
  const { en } = locales;
  const m = (locales[lang] ?? en)[key] ?? en[key];
  if (!m) return key;
  return m.message.replace(/\$([A-Z0-9_]+)\$/g, (_, name) => {
    const content = m.placeholders?.[name.toLowerCase()]?.content ?? '';
    const i = /^\$(\d)$/.exec(content);
    return i ? (subs[Number(i[1]) - 1] ?? '') : content;
  });
}

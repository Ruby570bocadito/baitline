// The extension's message lookup, as chrome.i18n does it, for any messages table ({ en: {...}, es: {...} }). No imports:
// web/src/abismo/facts.mjs runs it when the site is built, for the pieces of the extension on the home page.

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

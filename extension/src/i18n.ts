// Every visible string comes from extension/_locales/<lang>/messages.json through chrome.i18n (English by default,
// Spanish when the browser is in Spanish). test/extension.test.ts checks that both files have the same keys.

declare const chrome: any;

export type Translate = (key: string, subs?: readonly string[]) => string;

export const t: Translate = (key, subs = []) => {
  try {
    const message = chrome.i18n.getMessage(key, [...subs]);
    if (message) return message;
  } catch {
    /* not inside the extension, or the extension was reloaded under this page */
  }
  return key;
};

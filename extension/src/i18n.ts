// Every visible string of the extension, in English (the default, whatever the browser's language) or in Spanish when
// the person chooses "Español" in the toolbar popup. The words are bundled into each script: English from
// _locales/en/messages.json (the only locale Chrome sees, so the extension's name, description and default tooltip are
// English for everyone) and Spanish from i18n/es.json (the same keys and placeholders: test/extension.test.ts checks
// it). t() fills them by Chrome's own rules (messages.ts) from the bundle of the language saved with
// chrome.storage.local (the "storage" permission, which shows no install warning). Nothing else is stored, nothing is
// sent, and a change applies at once in every script that listens (chrome.storage.onChanged): the open YouTube tabs,
// the popup and the toolbar tooltip.

import EN from '../_locales/en/messages.json' with { type: 'json' };
import ES from '../i18n/es.json' with { type: 'json' };
import { compileBundle, formatMessage, type Bundle } from './messages.ts';

declare const chrome: any;

export type Lang = 'en' | 'es';
export type Translate = (key: string, subs?: readonly string[]) => string;

export const LANGUAGES: readonly Lang[] = ['en', 'es'];
export const DEFAULT_LANGUAGE: Lang = 'en';
/** Each language's name in its own words, for the choice in the popup ("English / Español") in either language. */
export const LANGUAGE_NAMES: Readonly<Record<Lang, string>> = { en: 'English', es: 'Español' };
/** The chrome.storage.local key of the choice: the one thing Baitline stores. */
export const LANGUAGE_KEY = 'lang';
/** The longest a script waits for the saved choice before it shows anything, in English then. chrome.storage answers in
 *  a few milliseconds: this only matters if it does not answer. */
export const LANGUAGE_WAIT_MS = 1000;

const BUNDLES: Record<Lang, Bundle> = { en: compileBundle(EN), es: compileBundle(ES) };

let current: Lang = DEFAULT_LANGUAGE;
const listeners = new Set<(lang: Lang) => void>();
/** Counts the choices made or heard of here, so a slow first reading never overrides a newer choice. */
let edits = 0;

export const isLanguage = (value: unknown): value is Lang => value === 'en' || value === 'es';

/** The language t() uses now. */
export const language = (): Lang => current;

/** A message in `lang`, filled as chrome.i18n.getMessage fills it (English if it were missing, the key if it does not
 *  exist at all). */
export function translate(lang: Lang, key: string, subs: readonly string[] = []): string {
  return formatMessage(BUNDLES[lang] ?? BUNDLES.en, key, subs) ?? formatMessage(BUNDLES.en, key, subs) ?? key;
}

/** A message in the language chosen. */
export const t: Translate = (key, subs = []) => translate(current, key, subs);

/** Uses `lang` from now on (English for anything that is not a language Baitline speaks) and tells the listeners if
 *  that changed the language. Returns whether it did. */
export function setLanguage(lang: unknown): boolean {
  const next = isLanguage(lang) ? lang : DEFAULT_LANGUAGE;
  if (next === current) return false;
  current = next;
  for (const fn of listeners) {
    try {
      fn(next);
    } catch {
      /* one listener's failure must not stop the others */
    }
  }
  return true;
}

function onStorageChanged(changes: Record<string, { newValue?: unknown }> | undefined, area: string) {
  if (area !== 'local' || !changes || !(LANGUAGE_KEY in changes)) return;
  edits++;
  setLanguage(changes[LANGUAGE_KEY]?.newValue);
}

let listening = false;
/** Follows the choice made anywhere else (the popup). Registered at once, so a waiting service worker is woken for it. */
function listen() {
  if (listening) return;
  listening = true;
  try {
    chrome.storage.onChanged.addListener(onStorageChanged);
  } catch {
    /* outside the extension (a test page): nothing to follow */
  }
}

async function readSaved(): Promise<unknown> {
  const items = await chrome.storage.local.get(LANGUAGE_KEY);
  return items?.[LANGUAGE_KEY];
}

/**
 * Reads the saved choice and uses it (English when there is none, or when it cannot be read). Resolves as soon as it is
 * known, or after LANGUAGE_WAIT_MS at most; an answer that comes later than that still applies, unless a newer choice
 * was made meanwhile. From then on, every change of the choice is followed.
 */
export function loadLanguage(): Promise<Lang> {
  listen();
  const asOf = edits;
  return new Promise<Lang>((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(current);
    };
    const timer = setTimeout(finish, LANGUAGE_WAIT_MS);
    readSaved().then(
      (saved) => {
        if (edits === asOf) setLanguage(saved);
        finish();
      },
      finish, // no storage here (outside the extension, or the extension was reloaded under this page)
    );
  });
}

/** Calls fn(lang) each time the language changes in this script, from any cause. Returns a function that stops it. */
export function onLanguageChange(fn: (lang: Lang) => void): () => void {
  listeners.add(fn);
  listen();
  return () => {
    listeners.delete(fn);
  };
}

/** Uses `lang` here at once and saves it, so every other part of Baitline follows. */
export async function saveLanguage(lang: Lang): Promise<void> {
  edits++;
  setLanguage(lang);
  try {
    await chrome.storage.local.set({ [LANGUAGE_KEY]: lang });
  } catch {
    /* outside the extension: only this page changes */
  }
}

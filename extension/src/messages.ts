// Chrome's rules for an extension's messages (the format of _locales/<lang>/messages.json), for the strings Baitline
// bundles itself: extension/_locales/en/messages.json (also Chrome's own, for the manifest) and extension/i18n/es.json.
// They are filled exactly as chrome.i18n.getMessage fills them, in two steps:
//   1. when the file is loaded, each $name$ in a message becomes the "content" of its placeholder "name" (any case),
//      and a placeholder used but not defined is an error (Chrome then refuses to load the extension);
//   2. when a message is asked for, $1…$9 become the substitutions (nothing when there are fewer), $$ becomes $, and any
//      other "$x" is dropped.
// It follows extensions/common/message_bundle.cc (ReplaceVariables) and base::ReplaceStringPlaceholders in Chromium.
// Pure functions, no chrome.* API: test/extension-i18n.test.ts runs them in Node.

export interface MessageEntry {
  message: string;
  description?: string;
  placeholders?: Record<string, { content: string; example?: string }>;
}

/** A messages file: message name → entry. */
export type MessageFile = Record<string, MessageEntry>;

/** A file's messages as Chrome keeps them once loaded: names in lower case, $placeholders$ already replaced. */
export type Bundle = ReadonlyMap<string, string>;

/** Message and placeholder names: ASCII letters, digits, "_" and "@" (Chromium's IsValidName). */
const NAME = /^[A-Za-z0-9_@]+$/;

/** Chrome takes at most this many substitutions; with more, getMessage gives nothing. */
export const MAX_SUBSTITUTIONS = 9;

/**
 * Step 1, when the file is loaded: every $name$ becomes the content of the placeholder of that name (names in any case).
 * What sits between two "$" counts only when it is a valid name, so "$1 and $2" or "$$" stay as they are for step 2.
 * The inserted content is not scanned again. Throws where Chrome would refuse to load the file.
 */
export function expandPlaceholders(message: string, placeholders: MessageEntry['placeholders'] = {}): string {
  const values = new Map<string, string>();
  for (const [name, p] of Object.entries(placeholders ?? {})) {
    if (!p || typeof p !== 'object' || typeof p.content !== 'string') throw new Error(`placeholder "${name}" has no "content"`);
    values.set(name.toLowerCase(), p.content);
  }
  let text = message;
  let at = 0;
  for (;;) {
    at = text.indexOf('$', at);
    if (at < 0) return text;
    at += 1; // at the start of a possible name
    if (at >= text.length) return text;
    const end = text.indexOf('$', at);
    if (end < 0) return text;
    const name = text.slice(at, end);
    if (!NAME.test(name)) continue; // not a name: look again from just after this "$"
    const value = values.get(name.toLowerCase());
    if (value === undefined) throw new Error(`variable $${name}$ used but not defined`);
    text = text.slice(0, at - 1) + value + text.slice(end + 1);
    at += value.length - 1; // just after the inserted value
  }
}

/**
 * Step 2, when the message is asked for: "$1"…"$9" become the substitutions (nothing for a missing one), "$" followed by
 * n more "$" becomes n "$" (so "$$" is one "$"), and "$" followed by anything else is dropped with that character, as is
 * a "$" at the very end.
 */
export function substitute(text: string, subs: readonly string[]): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c !== '$') {
      out += c;
      continue;
    }
    if (i + 1 >= text.length) continue; // a lone "$" at the end
    i++;
    if (text[i] === '$') {
      while (i < text.length && text[i] === '$') {
        out += '$';
        i++;
      }
      i--;
      continue;
    }
    const n = text.charCodeAt(i) - 49; // "1" is the first substitution
    if (n < 0 || n > 8) continue; // "$x": both dropped
    if (n < subs.length) out += subs[n];
  }
  return out;
}

/** What is wrong with a messages file by Chrome's rules, or [] when Chrome would load it. */
export function fileProblems(file: unknown): string[] {
  if (!file || typeof file !== 'object' || Array.isArray(file)) return ['not an object of messages'];
  const problems: string[] = [];
  for (const [key, entry] of Object.entries(file as Record<string, unknown>)) {
    if (!NAME.test(key)) problems.push(`"${key}" is not a valid message name (ASCII letters, digits and "_")`);
    else if (key.startsWith('@@')) problems.push(`"${key}" is reserved for Chrome's own messages`);
    const m = entry as MessageEntry | null;
    if (!m || typeof m !== 'object' || typeof m.message !== 'string') {
      problems.push(`"${key}" has no "message"`);
      continue;
    }
    try {
      expandPlaceholders(m.message, m.placeholders);
    } catch (e) {
      problems.push(`"${key}": ${(e as Error).message}`);
    }
  }
  return problems;
}

/** A messages file loaded as Chrome loads it (step 1). Throws where Chrome would refuse to load it. */
export function compileBundle(file: MessageFile): Bundle {
  const problems = fileProblems(file);
  if (problems.length > 0) throw new Error(problems.join('; '));
  const bundle = new Map<string, string>();
  for (const [key, m] of Object.entries(file)) bundle.set(key.toLowerCase(), expandPlaceholders(m.message, m.placeholders));
  return bundle;
}

/**
 * A message with its substitutions (step 2), as chrome.i18n.getMessage gives it: names in any case; null for a message
 * the bundle does not have (Chrome gives "") or for more than nine substitutions (Chrome gives undefined).
 */
export function formatMessage(bundle: Bundle, key: string, subs: readonly string[] = []): string | null {
  const text = bundle.get(key.toLowerCase());
  if (text === undefined || subs.length > MAX_SUBSTITUTIONS) return null;
  return substitute(text, subs);
}

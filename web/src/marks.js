// Splits a description into plain text and the stretches that set off a signal, for the page to mark.
// The rules live in src/signals.ts (signalSpans), shared with the census and the extension.
import { signalSpans } from '../../src/signals.ts';

/** Returns [{ text, signal|null }] pieces covering the whole text. */
export function marks(text, signals) {
  const out = [];
  let at = 0;
  for (const s of signalSpans(text, signals)) {
    if (s.start > at) out.push({ text: text.slice(at, s.start), signal: null });
    out.push({ text: text.slice(s.start, s.end), signal: s.signal });
    at = s.end;
  }
  if (at < text.length) out.push({ text: text.slice(at), signal: null });
  return out;
}

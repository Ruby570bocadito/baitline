// The check of a pasted text, in the page and never sent: the same code as the census and the extension. The signs come
// from src/signals.ts; the words behind each one are found in the text as it was pasted, and the reason beside them is the
// one the extension would give (extension/src/logic.ts). A command is read by src/command.ts, which says in words what it
// would do (src/command-text.ts): nothing here runs, opens or looks up anything.
import { offersDownload, orderSignals, reasonKey } from '../../../../extension/src/logic.ts';
import { stepText } from '../../../../src/command-text.ts';
import { findCommands, quoteCommand } from '../../../../src/command.ts';
import { commandsIn, offerSpan, scoreVideo, signalSpans } from '../../../../src/signals.ts';

/** The longest text read: twice what a YouTube description holds. */
export const MAX_TEXT = 10_000;
/** The longest quote shown beside a reason; the box above has the whole of it, lit. */
const QUOTE = 64;

// Samples are written defanged (hxxp, [.]); the signals read them as a person would, with every place in the text kept.
const refang = (s) => s.replace(/hxxp/gi, (m) => (m[0] === 'H' ? 'HTTP' : 'http')).replace(/\[\.\]/g, '\u2060.\u2060');
const inWords = (step) => ({ en: stepText(step, 'en'), es: stepText(step, 'es') });

/**
 * What Baitline says about a text, or null for an empty one:
 *   verdict   'lure' | 'suspicious' | 'clean', of its title (the first line) and the whole of it, as in a pasted post
 *   ids       its signs, in the census's order; `signs`, each with the first words behind it and the key of its reason
 *   marks     every stretch of the text to light up
 *   command   the first command in it: { quote, steps: [{ en, es }], known }; a well-known one is no sign by itself
 *   facts     what the optional explanation may be told: the signs found, never the text
 */
export function readText(raw) {
  const text = refang(raw);
  if (!text.trim()) return null;
  const title = text.split('\n').find((l) => l.trim()) ?? '';
  const { signals, verdict } = scoreVideo(title, text);
  const ids = orderSignals(signals);
  const spans = signalSpans(text, signals);
  // The words of the title that offer it, where nothing else is lit already.
  const offer = ids.includes('bait_title') ? offerSpan(title) : null;
  if (offer) {
    const at = text.indexOf(title);
    const own = { ...offer, start: at + offer.start, end: at + offer.end };
    if (!spans.some((x) => x.start < own.end && x.end > own.start)) spans.push(own);
    spans.sort((a, b) => a.start - b.start);
  }
  // The commands that are a sign (the one the text shows before an instruction to paste one), or else a well-known one.
  const asked = ids.includes('run_command') ? commandsIn(text) : [];
  const c = asked.find((x) => x.kind === 'command') ?? asked[0] ?? findCommands(text).find((x) => x.known);
  const signs = ids.map((id) => {
    const s = spans.find((x) => x.signal === id);
    const quote = s ? raw.slice(s.start, s.end).replace(/\s+/g, ' ').trim() : '';
    return { id, quote: quote.length > QUOTE ? `${quote.slice(0, QUOTE - 1).trimEnd()}…` : quote || null, reason: quote ? reasonKey(id, quote, ids) : `signal_${id}` };
  });
  return {
    verdict,
    ids,
    signs,
    marks: spans.map(({ start, end }) => ({ start, end })),
    command: c ? { known: c.known, quote: quoteCommand(raw.slice(c.start, c.end), 140), steps: c.steps.map(inWords) } : null,
    facts: ids.length ? { context: 'video', signals: ids, offersDownload: offersDownload(ids) } : null,
  };
}

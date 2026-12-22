// The check of a pasted text: Baitline's own signals (the repo's src/signals.ts, the same code as the census and the
// extension) plus the command reader. Everything runs here, in the page.
import { scoreVideo, signalSpans } from '@baitline/src/signals.ts';
import { readCommand } from './command.js';

// Samples are written defanged (hxxp, [.]); the signals read them as a person would, with every place in the text kept.
const refang = (s) => s.replace(/hxxp/gi, (m) => (m[0] === 'H' ? 'HTTP' : 'http')).replace(/\[\.\]/g, '\u2060.\u2060');

export function readText(raw) {
  const text = refang(raw);
  if (!text.trim()) return null;
  // A pasted text is a title and a description in one: the first line stands for the title, the whole for the rest.
  const title = text.split('\n').find((l) => l.trim()) ?? '';
  const { signals, verdict } = scoreVideo(title, text);
  const command = readCommand(raw);
  const spans = signalSpans(text, signals).map((s) => ({ start: s.start, end: s.end, id: s.signal }));
  const marks = [...spans, ...(command?.marks ?? [])].sort((a, b) => a.start - b.start || b.end - a.end);
  const clean = [];
  for (const m of marks) if (!clean.length || m.start >= clean.at(-1).end) clean.push(m);
  const quote = (id) => {
    const s = spans.find((x) => x.id === id);
    return s ? raw.slice(s.start, s.end).replace(/\s+/g, ' ').trim().slice(0, 64) : null;
  };
  return { verdict, command, marks: clean, signs: signals.map((id) => ({ id, quote: quote(id) })) };
}

// The lure-of-the-week card as words, in one language: the card on the site (sections.jsx, Schools) and the printable
// sheet at /week (written at build time by web/pages.mjs) both draw this, so the two always say the same thing.
// No React and no DOM: Node runs it at build time.
import { C, SIGNAL_LABELS } from '../content.js';

const S = C.schools;

/**
 * @param {'en' | 'es'} lang
 * @param {object | null} week the week of data.json (web/sync-data.mjs): the lure, weekFrom, weekTo; null when the
 *   census has no lure of the week
 * @param {{ title: string }} example the specimen the card shows when there is none
 */
export function lureCard(lang, week, example) {
  const tr = (v) => (v == null ? '' : typeof v === 'string' ? v : (v[lang] ?? v.en));
  const numbers = new Intl.NumberFormat(lang === 'es' ? 'es-ES' : 'en-US');
  const num = (n) => (n == null ? '–' : numbers.format(n));
  const locale = lang === 'es' ? 'es-ES' : 'en-GB';
  const fmt = (iso, opts) => new Date(iso).toLocaleDateString(locale, { ...opts, timeZone: 'UTC' });
  // When the lure was published, only as precisely as week.json allows (a week, a month or a year: see its traceability).
  const when = (p) => {
    if (!p?.from) return null;
    if (p.unit === 'week') return S.publishedWeek[lang](`${fmt(p.from, { day: 'numeric', month: 'long' })}–${fmt(p.to, { day: 'numeric', month: 'long', year: 'numeric' })}`);
    if (p.unit === 'month') return S.publishedMonth[lang](fmt(p.from, { month: 'long', year: 'numeric' }));
    return S.publishedYear[lang](p.from.slice(0, 4));
  };
  const w = week?.redactedTitle ? week : null;
  const labels = { title: tr(S.titleLabel), promised: tr(S.promised), hook: tr(S.hook), say: tr(S.say), questions: tr(S.questionsTitle), glossary: tr(S.glossaryTitle) };
  const questions = S.questions.map(tr);
  if (!w) {
    return {
      heading: tr(S.cardTitle),
      example: true,
      title: example.title,
      note: null,
      promised: tr(S.examplePromised),
      hookLead: null,
      signs: [],
      hookText: tr(S.exampleHook),
      say: tr(S.sayText),
      questions,
      glossary: [tr(S.glossary.infostealer)],
      labels,
    };
  }
  const promise = S.promiseWords[w.promise] ? tr(S.promiseWords[w.promise]) : w.promise;
  const tells = (w.signals ?? []).map((id) => S.tells[id]).filter(Boolean).slice(0, 2).map(tr);
  return {
    heading: tr(S.cardTitle),
    example: false,
    title: w.redactedTitle,
    note: tr(S.titleNote),
    promised: S.promiseText[lang](promise, w.game ?? tr(S.anyGame), w.viewsBand && S.viewsBands[w.viewsBand] ? tr(S.viewsBands[w.viewsBand]) : null, when(w.publishedIn)),
    hookLead: tr(S.hookLead),
    signs: (w.signals ?? []).map((id, i) => (SIGNAL_LABELS[id] ? tr(SIGNAL_LABELS[id]) : (w.signalLabels?.[i] ?? id))),
    hookText: null,
    say: tells.length ? S.sayFor[lang](promise, tells.join(` ${tr(S.and)} `)) : tr(S.sayText),
    questions,
    glossary: [S.glossary.infostealer, S.glossary[w.promise]].filter(Boolean).map(tr),
    labels,
  };
}

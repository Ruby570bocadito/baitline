// What was found wrong in a census run after its numbers were published.
//
// A published line is not rewritten: its counts are what that day's rules said. The correction goes beside it, for good in
// history.json and, while that run is the last of its family, in claims.json, where the numbers it takes back become null,
// so neither the README nor the website can quote them. Counts only: no video is named and no video's views are given
// (docs/DATA.md, "Rules for every published file").

export interface Correction {
  run: string;
  /** The day it was found. */
  foundOn: string;
  /** How many of the run's flagged videos could be read again, null when it is not known; and how many of those were flagged
   *  by mistake: at least so many of the run, when the first is null. */
  readAgain: number | null;
  wrong: number;
  /** The claims of the run's section (analysis/claims.ts) that no longer hold. */
  takesBack: readonly string[];
  text: string;
}

/** What rests on the views of all the flagged videos together: one much watched video flagged by mistake undoes them all. */
const SUMS_OF_VIEWS = ['viewsOnLures', 'top7ShareOfViews', 'luresHoldingHalfOfViews', 'mostViewedTemplateShareOfViews'] as const;

export const CORRECTIONS: readonly Correction[] = [
  {
    run: '2026-12-22T2133',
    foundOn: '2026-12-23',
    readAgain: 33,
    wrong: 2,
    takesBack: SUMS_OF_VIEWS,
    text:
      'Two of the 33 flagged videos of this run that could be read again were honest videos, flagged by mistake, and they held most of its views: the views of this run must not be quoted. ' +
      'The other 31 do hand out a download with warning signs. Signal set v3.1 no longer warns on the two (docs/DATA.md, "Changes of 23 Dec 2026").',
  },
  {
    run: '2026-12-24T0029',
    foundOn: '2026-12-24',
    readAgain: null,
    wrong: 1,
    takesBack: [],
    text:
      'At least one of the flagged videos of this run is an honest video, flagged by mistake: a photo lesson about removing a crack. It holds less than 1 % of the views of the run, so its sums stay. ' +
      'Signal set v3.2 no longer warns on it (docs/DATA.md, "Changes of 24 Dec 2026").',
  },
];

export const correctionOf = (run: unknown): Correction | null => CORRECTIONS.find((c) => c.run === run) ?? null;

/** A section of claims.json with its run's correction, if it has one, and without the numbers that one takes back. */
export function corrected<T extends Record<string, any>>(section: T): T {
  const fix = correctionOf(section.run);
  if (!fix) return section;
  const { run: _run, ...correction } = fix;
  const gone = { value: null, scope: `taken back on ${fix.foundOn}: see correction` };
  return { ...section, ...Object.fromEntries(fix.takesBack.filter((k) => section[k] != null).map((k) => [k, gone])), correction };
}

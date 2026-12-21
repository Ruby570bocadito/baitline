// What the extension's warning says about a video, in one language: the extension's own choice of signals and quotes
// (src/signals.ts, extension/src/logic.ts) in its own words (extension/_locales/en, extension/i18n/es.json). No imports: web/sync-data.mjs runs it
// at build time for the first screen's YouTube page, and sections.jsx runs it in the page for the extension section,
// so the picture on this site is always what a student sees on YouTube.

/**
 * @param {{ scoreVideo: Function, evidence: Function, lureTitleKey: Function, refang: (s: string) => string, msg: (key: string, ...subs: string[]) => string }} lib
 * @param {{ id: string, title: string, description: string }} s a specimen (defanged; refang turns its links back for the scorer)
 * @param {boolean} lead whether the warning opens with the extension's longer lead
 */
export function warningModel({ scoreVideo, evidence, lureTitleKey, refang, msg }, s, lead = false) {
  const title = refang(s.title);
  const description = refang(s.description);
  const { signals } = scoreVideo(title, description);
  return {
    title: msg(lureTitleKey(signals, 'banner')),
    lead: lead ? { text: msg('bannerLead'), spread: msg('bannerSpread') } : null,
    evidence: msg('bannerEvidence'),
    lines: evidence({ id: s.id, title, description }, signals)
      .slice(0, 3)
      .map((e) => ({ signal: e.signal, quote: e.quote ? msg('quote', e.quote) : null, reason: msg(e.text) })),
    dismiss: msg('bannerDismiss'),
    privacy: msg('bannerPrivacy'),
  };
}

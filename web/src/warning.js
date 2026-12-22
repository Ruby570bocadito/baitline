// What the extension's warning says about a video, in one language: the extension's own choice of signals and quotes
// (src/signals.ts, extension/src/logic.ts) in its own words (extension/_locales/en, extension/i18n/es.json). No imports:
// web/src/abismo/facts.mjs runs it when the site is built, so the warning on the home page is always what a student sees on
// YouTube.

/**
 * @param {{ scoreVideo: Function, evidence: Function, lureTitleKey: Function, refang: (s: string) => string, msg: (key: string, ...subs: string[]) => string }} lib
 * @param {{ id: string, title: string, description: string }} s a specimen (defanged; refang turns its links back for the scorer)
 */
export function warningModel({ scoreVideo, evidence, lureTitleKey, refang, msg }, s) {
  const title = refang(s.title);
  const description = refang(s.description);
  const { signals } = scoreVideo(title, description);
  return {
    title: msg(lureTitleKey(signals, 'banner')),
    lead: { text: msg('bannerLead'), spread: msg('bannerSpread') },
    evidence: msg('bannerEvidence'),
    lines: evidence({ id: s.id, title, description }, signals)
      .slice(0, 3)
      .map((e) => ({ signal: e.signal, quote: e.quote ? msg('quote', e.quote) : null, reason: msg(e.text) })),
    dismiss: msg('bannerDismiss'),
    privacy: msg('bannerPrivacy'),
  };
}

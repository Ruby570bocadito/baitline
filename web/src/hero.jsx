// What the first screen needs, and nothing else: the extension's warning on a YouTube page and the census tile. The
// rest of the page (sections.jsx) is a separate chunk that loads after this one has painted (see lazy.jsx).
import { useT } from './i18n.jsx';
import { C } from './content.js';
import { Photo } from './ui.jsx';
// Written by web/sync-data.mjs: a few census figures, the first specimen, and the extension's warning about it in both
// languages, worked out at build time with the extension's own code and words (warning.js), so this chunk carries
// neither the signal rules nor the extension's messages. sections.jsx reads the full data.json.
import hero from './data/hero.json';

export const HD = hero;

// The hero photo of the YouTube mock: on a phone it spans the page minus the margins and the mock's padding, so a
// 640px copy is enough there (the old "100vw" made phones fetch the 1024px one); on a wide screen it is half the page.
const YT_PHOTO = { src: 'img/bluefox-vibrotail-jig-fishing-lure-29-gr.jpg', w: '1920', h: '767', sizes: '(max-width: 1000px) calc(100vw - 56px), min(51vw, 780px)' };

/* The extension's warning, as warning.js describes it (the extension's own signals, quotes and words), drawn as the
   extension draws it on YouTube. */
export function Banner({ w }) {
  return (
    <section className="baitline-banner">
      <div className="baitline-head">
        <img className="baitline-mark" src="favicon.svg" alt="" width="26" height="26" />
        <strong className="baitline-title">{w.title}</strong>
      </div>
      {w.lead && (
        <p className="baitline-lead">
          {w.lead.text} <strong>{w.lead.spread}</strong>
        </p>
      )}
      <p className="baitline-count">{w.evidence}</p>
      <ul className="baitline-evidence">
        {w.lines.map((e) => (
          <li key={e.signal}>
            {e.quote ? (
              <>
                <span className="baitline-quote">{e.quote}</span>
                <span className="baitline-reason"><span className="baitline-arrow" aria-hidden="true">→</span>{e.reason}</span>
              </>
            ) : (
              <span className="baitline-reason">{e.reason}</span>
            )}
          </li>
        ))}
      </ul>
      <div className="baitline-actions">
        <span className="baitline-dismiss">{w.dismiss}</span>
        <span className="baitline-privacy">{w.privacy}</span>
      </div>
    </section>
  );
}

export function YouTubeMock() {
  const { tr, lang } = useT();
  const s = HD.specimen;
  return (
    <figure className="yt" data-ui aria-label={tr(C.hero.mockLabel)} role="img">
      <div className="yt-video">
        <Photo {...YT_PHOTO} alt="" eager />
        <span className="yt-progress" aria-hidden="true" />
      </div>
      <p className="yt-title">{s.title}</p>
      <div className="yt-channel">
        <span className="yt-avatar" aria-hidden="true" />
        <span>{tr(C.hero.mockChannel)}</span>
        <span className="yt-views">{tr(C.hero.mockViews)}</span>
      </div>
      <Banner w={HD.warning[lang] ?? HD.warning.en} />
      <p className="yt-desc">{s.description}</p>
    </figure>
  );
}

export function CensusTile({ children }) {
  const { tr, num, lang } = useT();
  const k = HD.claims?.census;
  const t = k?.mostViewedTemplateShareOfViews;
  if (!k) return null;
  const when = new Date(k.date).toLocaleDateString(lang === 'es' ? 'es-ES' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  return (
    <div className="tile">
      <div className="tile-field">{children}</div>
      <ul className="tile-stats">
        <li><b>{num(k.lures.value)}</b> {C.hero.tileLures[lang](num(k.lures.of))}</li>
        <li><b>{num(k.viewsOnLures.value)}</b> {C.hero.tileViews[lang](num(k.luresHoldingHalfOfViews?.value))}</li>
        {t && <li><b>{Math.round(t.value * 100)}%</b> {C.hero.tileTemplate[lang](num(t.channels), t.topTwoChannels ? `${Math.round(t.topTwoChannels.share * 100)}%` : null)}</li>}
      </ul>
      <p className="tile-when">{tr(C.hero.tileTitle)}: {when}</p>
    </div>
  );
}

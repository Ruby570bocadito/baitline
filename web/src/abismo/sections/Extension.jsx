// The extension, shown as pieces of its real interface, because a visitor installs it right after seeing them: the same
// elements as extension/src/content.ts and tags.ts, its styles (styles/ext-look.css, copied from extension/content.css),
// its hook and its fish, and its words (extension/_locales and its warning, worked out at build time on a made-up video).
// Then the honest part: it is installed by hand, so it is for whoever can look at what they install, and the checker is
// for everyone.
import KINDS from 'virtual:kinds';
import FACTS from 'virtual:repo';
import { useRef, useState } from 'react';
import { pal } from '../art/pal.js';
import { REPO, T } from '../copy.js';
import { useLang } from '../i18n.jsx';
import { Art, Fold, Linked, Out, Whole } from '../ui.jsx';
import { Perch } from './Swimmer.jsx';

const E = T.ext;
/** Where "fake extensions are spread the same way" comes from: Check Point, 4 December 2026. */
const FAKES = KINDS.kinds.find((k) => k.id === 'fake-mods-extensions')?.evidence[0].source.url ?? `${REPO}#readme`;
const TO = { store: FAKES, code: `${REPO}/tree/main/extension`, check: '#check', zip: `${REPO}/releases/latest` };

const THUMBS = {
  a: <><rect width="320" height="180" fill="#16384A" /><path d="M0 138C60 118 120 132 180 120S290 122 320 108V180H0Z" fill="#0E2733" /><path d="M96 150c0-34 16-52 40-52s40 18 40 52v30H96Z" fill="#57A9B8" /><circle cx="136" cy="76" r="26" fill="#8FD0DA" /><circle cx="214" cy="78" r="44" fill="none" stroke="#FFCF3F" strokeWidth="9" /><path d="M214 20v34M214 102v34M156 78h34M238 78h34" stroke="#FFCF3F" strokeWidth="9" strokeLinecap="round" /></>,
  b: <><rect width="320" height="180" fill="#1B5A6B" /><path d="M0 150h320v30H0Z" fill="#0F3A47" /><path d="M70 90h56v60H70ZM126 120h56v30h-56ZM182 60h56v90h-56Z" fill="#8FD0DA" /><path d="M70 90h56v12H70ZM126 120h56v10h-56ZM182 60h56v12h-56Z" fill="#E0F5F8" /><path d="M92 72l6-22 6 22Z" fill="#F2F6F7" /></>,
  c: <><rect width="320" height="180" fill="#0F3A47" /><path d="M118 40h84v34c0 28-18 46-42 46s-42-18-42-46Z" fill="#C9ECF0" /><path d="M118 52H92c0 28 12 40 32 42M202 52h26c0 28-12 40-32 42" fill="none" stroke="#C9ECF0" strokeWidth="10" /><path d="M150 118h20v20h-20ZM128 138h64v14h-64Z" fill="#8FD0DA" /></>,
};

/** The extension's hook (extension/src/mark.ts): this page's, in a square; the styles light its lamp on the teal tile. */
const Mark = ({ className }) => (
  <span className={className}>
    <svg viewBox="3 3 56 56" aria-hidden="true" focusable="false">
      <path d="M39 20L39 42C39 55 19 55 19 42L19 36L27 43" fill="none" stroke="currentColor" strokeWidth="6.5" strokeLinecap="round" strokeLinejoin="round" />
      <circle className="baitline-lamp" cx="39" cy="14" r="7.5" fill="currentColor" />
    </svg>
  </span>
);
/** The companion in the corner of the warning: still and alarmed, in the box of extension/src/fish.ts. */
const FISH = pal('alarmed');

/** The search results, with the tag on a video of the census list. */
function Results() {
  const { lang, tr } = useLang();
  const x = FACTS.ext[lang];
  return (
    <div className="yt" data-ui role="img" aria-label={`${tr(E.mockLabel)}: ${tr(E.results[0].t)}. ${x.tagText}`}>
      <div className="yt-search"><span>{tr(E.search)}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10.500 4a6.500 6.500 0 1 1 0 13 6.500 6.500 0 0 1 0-13ZM15.400 15.400L20 20" /></svg></div>
      {E.results.map((r) => (
        <div className={`yt-row${r.more ? ' yt-more' : ''}`} key={r.c}>
          <div className="yt-thumb"><svg viewBox="0 0 320 180" aria-hidden="true">{THUMBS[r.c]}</svg><span className="yt-time">{r.d}</span>{r.tag && <span className="baitline-tag"><Mark className="baitline-tag-mark" /><span className="baitline-tag-text">{x.tagTextShort}</span></span>}</div>
          <div><p className="yt-title">{tr(r.t)}</p><p className="yt-meta">{tr(r.m)}</p></div>
        </div>
      ))}
    </div>
  );
}

/** The page of that video: the warning over its description, and the link it holds. As in the extension, the warning
 *  folds into one line and opens again (on a phone it starts folded) and the link stays held until one of its two
 *  buttons is pressed; it leads nowhere, and says so. */
function Watch() {
  const { lang, tr } = useLang();
  const [open, setOpen] = useState(() => matchMedia('(min-width: 600px)').matches);
  const [held, setHeld] = useState(true);
  const [said, setSaid] = useState(null);
  const box = useRef(null), link = useRef(null);
  const w = FACTS.warning[lang], x = FACTS.ext[lang];
  /** The button that was pressed is gone: the focus goes to the other one. */
  const turn = (to) => { setOpen(to); requestAnimationFrame(() => box.current?.querySelector('.baitline-button')?.focus({ preventScroll: true })); };
  const choose = (then) => () => { setHeld(false); setSaid(then); link.current.focus({ preventScroll: true }); };
  return (
    <div className="yt" data-ui ref={box}>
      <p className="yt-title big">{tr(E.results[0].t)}</p>
      <p className="yt-meta">{tr(E.results[0].m)}</p>
      {open ? (
        <div className="baitline-banner">
          <div className="baitline-head">
            <Mark className="baitline-mark baitline-mark-large" />
            <div className="baitline-titles"><span className="baitline-eyebrow">Baitline</span><strong className="baitline-title">{w.title}</strong></div>{/* taste-skill-ignore: the extension’s own piece */}
            <span className="baitline-pal"><Art box={[0, 6, 240, 162]} svg={FISH} /><Perch mood="alarmed" className="perch-ext" dock /></span>
          </div>
          <p className="baitline-lead"><Whole text={w.lead.text} /> <strong className="baitline-spread">{w.lead.spread}</strong></p>
          <p className="baitline-evidence-head">{w.evidence}</p>
          <ul className="baitline-signals">
            {w.lines.map((l) => <li className="baitline-evidence" key={l.signal}><span className="baitline-quote">{l.quote}</span><span className="baitline-reason"><span className="baitline-arrow" aria-hidden="true">→</span>{l.reason}</span></li>)}
          </ul>
          <div className="baitline-actions"><button type="button" className="baitline-button" onClick={() => turn(false)}>{w.dismiss}</button><span className="baitline-privacy">{w.privacy}</span></div>
        </div>
      ) : (
        <div className="baitline-banner baitline-collapsed"><Mark className="baitline-mark baitline-mark-small" /><span className="baitline-collapsed-text">{x.bannerCollapsed}</span><button type="button" className="baitline-button" onClick={() => turn(true)}>{x.bannerShow}</button></div>
      )}
      <div className="yt-desc">
        <p>{tr(E.dl)} <button type="button" ref={link} className={`yt-link${held ? ' baitline-held' : ''}`} onClick={() => { setHeld(true); setSaid(null); }}>mediafire.com/folder/…</button></p>
        {held && (
          <div className="baitline-choice" role="group" aria-label={x.choiceTitle}>
            <Mark className="baitline-mark baitline-mark-small" />
            <div className="baitline-choice-body">
              <span className="baitline-choice-text"><strong className="baitline-choice-title">{x.choiceTitle}</strong> {x.choiceFileHost}</span>
              <div className="baitline-choice-actions">
                <button type="button" className="baitline-choice-back" onClick={choose(E.safe)}>{x.choiceBack}</button>
                <button type="button" className="baitline-choice-open" onClick={choose(E.opened)}>{x.choiceOpen}</button>
              </div>
            </div>
          </div>
        )}
        <p className="yt-safe" aria-live="polite">{said && tr(said)}</p>
      </div>
    </div>
  );
}

const Move = ({ m, children, className }) => {
  const { tr } = useLang();
  return <div className={`move ${className}`}><div className="move-say" data-rise><h3>{tr(m.h)}</h3><p>{tr(m.p)}</p></div><div data-rise style={{ '--i': 1 }}>{children}</div></div>;
};

export function Extension() {
  const { lang, tr } = useLang();
  const a = KINDS.audience[lang === 'es' ? 'spain' : 'us'];
  return (
    <section className="section ext" id="extension" aria-labelledby="ext-h">
      <div className="wrap ext-grid">
        <div className="ext-top">
          <h2 id="ext-h" data-rise>{tr(E.h)}</h2>
          <p className="lead" data-rise style={{ '--i': 1 }}>{tr(E.lead)}</p>
        </div>
        <Move m={E.moves[0]} className="m0"><Results /></Move>
        <Move m={E.moves[1]} className="m1"><Watch /></Move>
        <div className="install" data-rise>
          <p>{<Linked parts={tr(E.honest)} to={TO} />}</p>
          <div className="actions"><a className="btn" href="/demo">{tr(E.demo)}</a><a className="link" href="/app">{tr(E.phone)}</a></div>
          <Fold label={tr(E.install)}><ol>{E.steps.map((s) => <li key={s.en[0]}><Linked parts={tr(s)} to={TO} /></li>)}</ol></Fold>
          <Fold label={tr(E.why)}><p>{tr(a.fact)} <Out href={a.source.url}>{a.source.publisher}</Out></p><p>{tr(a.scope)}</p></Fold>
        </div>
      </div>
    </section>
  );
}

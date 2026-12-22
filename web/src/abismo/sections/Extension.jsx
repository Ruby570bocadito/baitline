// The extension, shown as pieces of its real interface. The structure, sizes and words are the extension's own
// (extension/content.css, extension/_locales and its warning model, run at build time on a made-up video); only its
// colours are this variant's, set in one block of tokens in styles/extension.css.
import KINDS from 'virtual:kinds';
import REPO_DATA from 'virtual:repo';
import { useRef, useState } from 'react';
import { REPO, SITE, T } from '../copy.js';
import { useLang } from '../i18n.jsx';
import { Hook } from '../ui.jsx';
import { Perch } from './Swimmer.jsx';

const E = T.ext;

const THUMBS = {
  a: <><rect width="320" height="180" fill="#16384A" /><path d="M0 138C60 118 120 132 180 120S290 122 320 108V180H0Z" fill="#0E2733" /><path d="M96 150c0-34 16-52 40-52s40 18 40 52v30H96Z" fill="#57A9B8" /><circle cx="136" cy="76" r="26" fill="#8FD0DA" /><circle cx="214" cy="78" r="44" fill="none" stroke="#FFCF3F" strokeWidth="9" /><path d="M214 20v34M214 102v34M156 78h34M238 78h34" stroke="#FFCF3F" strokeWidth="9" strokeLinecap="round" /></>,
  b: <><rect width="320" height="180" fill="#1B5A6B" /><path d="M0 150h320v30H0Z" fill="#0F3A47" /><path d="M70 90h56v60H70ZM126 120h56v30h-56ZM182 60h56v90h-56Z" fill="#8FD0DA" /><path d="M70 90h56v12H70ZM126 120h56v10h-56ZM182 60h56v12h-56Z" fill="#E0F5F8" /><path d="M92 72l6-22 6 22Z" fill="#F2F6F7" /></>,
  c: <><rect width="320" height="180" fill="#0F3A47" /><path d="M118 40h84v34c0 28-18 46-42 46s-42-18-42-46Z" fill="#C9ECF0" /><path d="M118 52H92c0 28 12 40 32 42M202 52h26c0 28-12 40-32 42" fill="none" stroke="#C9ECF0" strokeWidth="10" /><path d="M150 118h20v20h-20ZM128 138h64v14h-64Z" fill="#8FD0DA" /></>,
};

function Mark({ size }) {
  return <span className={`baitline-mark baitline-mark-${size}`}><Hook /></span>;
}

function Results() {
  const { lang, tr } = useLang();
  return (
    <div className="yt" data-ui role="img" aria-label={`${tr(E.mockLabel)}: ${tr(E.results[0].t)}. ${REPO_DATA.ext[lang].tagText}`}>
      <div className="yt-search"><span>{tr(E.search)}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10.500 4a6.500 6.500 0 1 1 0 13 6.500 6.500 0 0 1 0-13ZM15.400 15.400L20 20" /></svg></div>
      {E.results.map((r) => (
        <div className="yt-row" key={r.c}>
          <div className="yt-thumb"><svg viewBox="0 0 320 180" aria-hidden="true">{THUMBS[r.c]}</svg><span className="yt-time">{r.d}</span>{r.tag && <span className="baitline-tag"><Hook /><span className="long">{REPO_DATA.ext[lang].tagText}</span><span className="short">{REPO_DATA.ext[lang].tagTextShort}</span></span>}</div>
          <div><p className="yt-title">{tr(r.t)}</p><p className="yt-meta">{tr(r.m)}</p></div>
        </div>
      ))}
    </div>
  );
}

function Warning() {
  const { lang, tr } = useLang();
  const w = REPO_DATA.warning[lang];
  return (
    <div className="yt" data-ui>
      <p className="yt-title big">{tr(E.results[0].t)}</p>
      <p className="yt-meta">{tr(E.results[0].m)}</p>
      <div className="baitline-banner">
        <div className="baitline-head"><Mark size="large" /><div className="baitline-titles"><span className="baitline-name">Baitline</span><strong className="baitline-title">{w.title}</strong></div></div>
        <p className="baitline-lead">{w.lead.text} <strong>{w.lead.spread}</strong></p>
        <p className="baitline-evidence-head">{w.evidence}</p>
        <ul className="baitline-signals">
          {w.lines.map((l) => <li className="baitline-evidence" key={l.signal}><span className="baitline-quote">{l.quote}</span><span className="baitline-reason">{l.reason}</span></li>)}
        </ul>
        <div className="baitline-actions"><span className="baitline-button">{w.dismiss}</span><span className="baitline-privacy">{w.privacy}</span></div>
      </div>
    </div>
  );
}

function Held() {
  const { lang, tr } = useLang();
  const [held, setHeld] = useState(true);
  const [safe, setSafe] = useState(false);
  const link = useRef(null);
  const x = REPO_DATA.ext[lang];
  return (
    <div className="yt" data-ui>
      <div className="yt-desc">
        <p className="yt-meta">{tr(E.desc)}</p>
        <p>{tr(E.dl)} <button type="button" ref={link} className={`yt-link${held ? ' baitline-held' : ''}`} onClick={() => { setHeld(true); setSafe(false); }}>mediafire.com/folder/…</button></p>
        {held && (
          <div className="baitline-choice" role="group" aria-label={x.choiceTitle}>
            <Mark size="small" />
            <div className="baitline-choice-body">
              <p><strong>{x.choiceTitle}</strong> {x.choiceFileHost}</p>
              <div className="baitline-choice-actions">
                <button type="button" className="baitline-choice-back" onClick={() => { setHeld(false); setSafe(true); link.current.focus({ preventScroll: true }); }}>{x.choiceBack}</button>
                <span className="baitline-choice-open">{x.choiceOpen}</span>
              </div>
            </div>
          </div>
        )}
        <p className="yt-safe" aria-live="polite">{safe && tr(E.safe)}</p>
      </div>
    </div>
  );
}

export function Extension() {
  const { lang, tr } = useLang();
  const a = KINDS.audience[lang === 'es' ? 'spain' : 'us'];
  const t = REPO_DATA.texts;
  const Pieces = [Results, Warning, Held];
  return (
    <section className="section ext" id="extension" aria-labelledby="ext-h">
      <div className="wrap">
        <div className="ext-top">
          <h2 id="ext-h" data-rise>{tr(E.h)}</h2>
          <p className="lead" data-rise style={{ '--i': 1 }}>{tr(E.lead)}</p>
        </div>
        <div className="moves">
          {E.moves.map((m, i) => {
            const Piece = Pieces[i];
            return (
              <div className={`move m${i}`} key={i}>
                <div className="move-say" data-rise><h3>{tr(m.h)}</h3><p>{tr(m.p)}</p></div>
                <div data-rise style={{ '--i': 1 }}><Piece /></div>
                {i === 1 && <Perch mood="happy" face="left" className="perch-ext" />}
              </div>
            );
          })}
          <div className="move install" data-rise>
            <h3>{tr(t.install)}</h3>
            <ol>{t.steps.map((s) => <li key={s.en}>{tr(s)}</li>)}</ol>
            <div className="actions">
              <a className="btn" href={`${REPO}/releases/latest`} target="_blank" rel="noreferrer">{tr(E.get)}</a>
              <a className="link" href={`${SITE}/demo`}>{tr(E.demo)}</a>
            </div>
            <p className="small">{tr(t.noDev)}</p>
          </div>
        </div>
        <div className="why" data-rise>
          <h3>{tr(E.why)}</h3>
          <p>{tr(a.fact)} <a href={a.source.url} target="_blank" rel="noreferrer">{a.source.publisher}</a></p>
          <p className="small">{tr(a.scope)}</p>
        </div>
      </div>
    </section>
  );
}

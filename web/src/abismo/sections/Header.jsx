import { useEffect, useRef, useState } from 'react';
import { T } from '../copy.js';
import { useLang } from '../i18n.jsx';
import { Hook } from '../ui.jsx';

const LINKS = [['#hook', 'hook'], ['#check', 'check'], ['#census', 'census'], ['#class', 'class']];

export function Langs() {
  const { lang, setLang, tr } = useLang();
  return (
    <div className="langs" role="group" aria-label={tr(T.nav.lang)}>
      {['en', 'es'].map((l) => (
        <button key={l} type="button" lang={l} aria-pressed={lang === l} aria-label={l === 'en' ? 'English' : 'Español'} onClick={() => setLang(l)}>{l.toUpperCase()}</button>
      ))}
    </div>
  );
}

export function Header() {
  const { tr } = useLang();
  const [open, setOpen] = useState(false);
  const sheet = useRef(null);
  useEffect(() => {
    const d = sheet.current;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  const links = LINKS.map(([href, k]) => <li key={k}><a href={href} onClick={() => setOpen(false)}>{tr(T.nav[k])}</a></li>);
  return (
    <header className="top">
      <a className="btn skip" href="#hook">{tr(T.nav.skip)}</a>
      <div className="wrap">
        <a className="brand" href="#top"><Hook />Baitline</a>
        <nav aria-label={tr(T.nav.label)}><ul>{links}</ul></nav>
        <Langs />
        <a className="btn small-btn" href="#check">{tr(T.hero.check)}</a>
        <button type="button" className="menu-btn" aria-haspopup="dialog" onClick={() => setOpen(true)}>{tr(T.nav.menu)}</button>
      </div>
      <dialog className="menu" ref={sheet} aria-label={tr(T.nav.label)} onClose={() => setOpen(false)}>
        <button type="button" className="menu-btn" onClick={() => setOpen(false)}>{tr(T.nav.close)}</button>
        <ul>{links}</ul>
        <a className="btn" href="#check" onClick={() => setOpen(false)}>{tr(T.hero.check)}</a>
      </dialog>
    </header>
  );
}

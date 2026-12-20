import { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { useT } from './i18n.jsx';
import { C } from './content.js';
import credits from '../public/img/credits.json';

export const REPO = 'https://github.com/Ruby570bocadito/baitline';

export function LangToggle() {
  const { lang, setLang, tr } = useT();
  return (
    <div className="lang" role="group" aria-label={tr(C.nav.lang)}>
      {['en', 'es'].map((l) => (
        <button key={l} type="button" aria-pressed={lang === l} onClick={() => setLang(l)}>
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  );
}

export function Header() {
  const { tr } = useT();
  return (
    <header className="hdr">
      <div className="hdr-in">
        <a className="brand" href="#top">Baitline</a>
        <nav className="nav" aria-label={tr(C.nav.label)}>
          <a href="#how">{tr(C.nav.how)}</a>
          <a href="#try">{tr(C.nav.try)}</a>
          <a href="#census">{tr(C.nav.census)}</a>
          <a href="#extension">{tr(C.nav.extension)}</a>
          <a href="#help">{tr(C.nav.help)}</a>
          <a href="#method">{tr(C.nav.method)}</a>
        </nav>
        <div className="hdr-end">
          <LangToggle />
          <a className="btn btn-small" href={REPO} target="_blank" rel="noreferrer">{tr(C.nav.github)}</a>
        </div>
      </div>
    </header>
  );
}

// Entrance for each part of a section: rises 24px and fades in once, staggered by i. Visible without script/motion.
export function Reveal({ as = 'div', i = 0, className, children, ...rest }) {
  const reduce = useReducedMotion();
  const Tag = motion[as];
  return (
    <Tag
      className={className}
      initial={reduce ? false : { opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '0px 0px -4% 0px' }}
      transition={{ duration: 0.7, delay: i * 0.08, ease: [0.22, 1, 0.36, 1] }}
      {...rest}
    >
      {children}
    </Tag>
  );
}

export function useVisible(ref, margin = '200px') {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { rootMargin: margin });
    io.observe(el);
    return () => io.disconnect();
  }, [ref, margin]);
  return visible;
}

export function Footer() {
  const { tr } = useT();
  const photos = Object.values(credits.assets ?? credits).filter((c) => c && c.credit);
  return (
    <footer className="foot">
      <div className="wrap">
        <p className="foot-name">Baitline</p>
        <div className="foot-grid">
          <p>{tr(C.footer.made)}</p>
          <p>{tr(C.footer.ai)}</p>
          <p>
            <a href={REPO} target="_blank" rel="noreferrer">github.com/Ruby570bocadito/baitline</a>
            {' · '}
            <a href={`${REPO}/blob/main/LICENSE`} target="_blank" rel="noreferrer">{tr(C.footer.license)}</a>
          </p>
        </div>
        <p className="foot-credits">
          {tr(C.footer.photos)}:{' '}
          {photos.map((c, i) => (
            <span key={c.page ?? i}>
              {i > 0 && ' · '}
              <a href={c.page} target="_blank" rel="noreferrer">{c.credit}</a>
            </span>
          ))}
        </p>
      </div>
    </footer>
  );
}

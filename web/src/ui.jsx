import { useEffect, useRef, useState } from 'react';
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

export function useReducedMotion() {
  const query = '(prefers-reduced-motion: reduce)';
  const [reduce, setReduce] = useState(() => typeof matchMedia === 'function' && matchMedia(query).matches);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return undefined;
    const m = matchMedia(query);
    const on = () => setReduce(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return reduce;
}

// Entrance for each part of a section: rises 24px and fades in once when it enters the screen, staggered by i.
// Pure CSS transitions (see .reveal in base.css); with reduced motion everything is simply visible.
export function Reveal({ as = 'div', i = 0, className = '', style, children, ...rest }) {
  const ref = useRef(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver !== 'function') {
      setShown(true);
      return undefined;
    }
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setShown(true);
          io.disconnect();
        }
      },
      { rootMargin: '0px 0px -4% 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const Tag = as;
  return (
    <Tag ref={ref} className={`reveal${shown ? ' in' : ''}${className ? ` ${className}` : ''}`} style={{ ...style, '--d': `${i * 80}ms` }} {...rest}>
      {children}
    </Tag>
  );
}

const SIZES = [640, 1024, 1600];
// A photo from web/public/img served at the right size (copies made by web/scripts/resize-images.ps1).
export function Photo({ src, alt, w, h, sizes = '(max-width: 1000px) 100vw, 50vw', eager = false, className }) {
  const base = src.replace(/\.jpg$/, '');
  const set = SIZES.filter((s) => s <= Number(w)).map((s) => `${base}-${s}.jpg ${s}w`);
  return (
    <img
      className={className}
      src={Number(w) >= 1024 ? `${base}-1024.jpg` : Number(w) >= 640 ? `${base}-640.jpg` : src}
      srcSet={set.length ? [...set, `${src} ${w}w`].join(', ') : undefined}
      sizes={set.length ? sizes : undefined}
      alt={alt}
      width={w}
      height={h}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
    />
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

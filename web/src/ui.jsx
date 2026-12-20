import { useEffect, useRef, useState } from 'react';
import { useT } from './i18n.jsx';
import { C } from './content.js';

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

// The same entrance for the first screen, which is on screen by definition: a CSS animation (.rise in base.css) that
// starts with the first paint, without waiting for an observer and a second render. Same rise, fade, curve and stagger.
export function Rise({ as = 'div', i = 0, className = '', style, children, ...rest }) {
  const Tag = as;
  return (
    <Tag className={`rise${className ? ` ${className}` : ''}`} style={{ ...style, '--d': `${i * 80}ms` }} {...rest}>
      {children}
    </Tag>
  );
}

const SIZES = [640, 1024, 1600];
// A photo from web/public/img served at the right size (copies made by web/scripts/resize-images.ps1). The eager one
// (the first screen's) is also fetched first; every other photo waits until it is near the screen.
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
      fetchPriority={eager ? 'high' : undefined}
      decoding="async"
    />
  );
}

export function useVisible(ref, margin = '200px') {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    if (typeof IntersectionObserver !== 'function') {
      setVisible(true);
      return undefined;
    }
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { rootMargin: margin });
    io.observe(el);
    return () => io.disconnect();
  }, [ref, margin]);
  return visible;
}

/** Runs fn when the main thread is idle (or after `timeout` ms at the latest); returns a cancel function. */
export function whenIdle(fn, timeout = 1500) {
  if (typeof requestIdleCallback === 'function') {
    const id = requestIdleCallback(fn, { timeout });
    return () => cancelIdleCallback(id);
  }
  const id = setTimeout(fn, 1);
  return () => clearTimeout(id);
}

// The first screen's entrance (Rise, i = 0 to 4) is over 4 × 80 + 700 ms after the first paint. Work the first screen
// does not need waits for it and then for an idle moment, so it takes neither frames nor bandwidth from the entrance.
// With reduced motion there is no entrance to wait for. Returns a cancel function.
const ENTRANCE_MS = 4 * 80 + 700;
export function afterEntrance(fn) {
  let cancel = () => {};
  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const raf = requestAnimationFrame(() => {
    const t = setTimeout(() => {
      cancel = whenIdle(fn);
    }, reduce ? 0 : ENTRANCE_MS);
    cancel = () => clearTimeout(t);
  });
  return () => {
    cancelAnimationFrame(raf);
    cancel();
  };
}

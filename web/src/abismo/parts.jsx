// Everything after the first screen. Each part is its own file, so the first script carries only the first screen. Once
// that has been painted, the parts are fetched and drawn one by one, top to bottom, whenever the browser has a moment, or
// at once when the reader gets near or a link points at one. Until then a placeholder of about its height holds its place
// (.later in styles/base.css), so the page keeps its length, nothing on screen moves and Back lands where it was.
import { memo, startTransition, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { T } from './copy.js';
import { useLang } from './i18n.jsx';
import { PARTS as ORDER, placeOf } from './places.js';

const LOAD = {
  game: () => import('./game/Game.jsx').then((m) => m.Game),
  hook: () => import('./sections/Hook.jsx').then((m) => m.HookSection),
  check: () => import('./sections/Check.jsx').then((m) => m.CheckSection),
  extension: () => import('./sections/Extension.jsx').then((m) => m.Extension),
  downloaded: () => import('./sections/Downloaded.jsx').then((m) => m.Downloaded),
  census: () => import('./sections/Census.jsx').then((m) => m.Census),
  class: () => import('./sections/ForClass.jsx').then((m) => m.ForClass),
  words: () => import('./sections/Words.jsx').then((m) => m.Words),
  close: () => import('./sections/Close.jsx').then((m) => m.Close),
};
const PARTS = ORDER.map((id) => ({ id, load: LOAD[id], Part: null, ready: null }));
const place = (hash) => placeOf(hash, Object.keys(T.hook.shout));

/** In the place of a part whose file did not arrive, or which this browser is too old to read. */
function Lost({ id }) {
  const { tr } = useLang();
  return (
    <section id={id} className="lost">
      <p className="lead">{tr(T.lost.say)}</p>
      <button type="button" className="btn" onClick={() => location.reload()}>{tr(T.lost.again)}</button>
    </section>
  );
}

/** A file that fails is asked for once more. If it fails again its place says so, and the parts after it are drawn all
 *  the same: Safari before 16.4 cannot read the checker's rules (they look behind a word), and the rest needs none. */
const fetchPart = (p) =>
  (p.ready ??= p.load()
    .catch(() => new Promise((ok) => { setTimeout(ok, 1500); }).then(p.load))
    .then((C) => { p.Part = memo(C); }, () => { p.Part = () => <Lost id={p.id} />; }));
const whenIdle = (f) => {
  if (typeof requestIdleCallback === 'function') { const id = requestIdleCallback(f, { timeout: 900 }); return () => cancelIdleCallback(id); }
  const id = setTimeout(f, 60);
  return () => clearTimeout(id);
};

export function useParts() {
  const [drawn, setDrawn] = useState(0); // how many parts, from the top
  const now = useRef(0);
  now.current = drawn;
  const holders = useRef(new Map());

  const upTo = useMemo(() => async (at, sync) => {
    if (now.current > at) return;
    await Promise.all(PARTS.slice(0, at + 1).map(fetchPart));
    const set = () => setDrawn((n) => Math.max(n, at + 1));
    if (sync) flushSync(set); else startTransition(set);
  }, []);

  // The next part, once the first screen has been painted and whenever there is a moment.
  useEffect(() => {
    if (drawn >= PARTS.length) return undefined;
    let cancel = () => {};
    const raf = requestAnimationFrame(() => { cancel = whenIdle(() => upTo(drawn, false)); });
    return () => { cancelAnimationFrame(raf); cancel(); };
  }, [drawn, upTo]);

  // The parts the reader is about to reach.
  useEffect(() => {
    const io = new IntersectionObserver((list) => {
      const near = list.filter((e) => e.isIntersecting).map((e) => Number(e.target.dataset.at));
      if (near.length) upTo(Math.max(...near), false);
    }, { rootMargin: '100% 0px' });
    for (const el of holders.current.values()) io.observe(el);
    return () => io.disconnect();
  }, [drawn, upTo]);

  // A link to a part, an address that arrives with a #hash, and printing: what they need is drawn first, so the browser
  // goes to where the part really is.
  useEffect(() => {
    const go = (hash, instant) => {
      const { id, at } = place(hash);
      if (at < 0) return false;
      const target = () => document.getElementById(id) ?? document.getElementById(PARTS[at].id);
      // The keyboard goes on from the part, as it does when the browser itself follows the link.
      const jump = () => {
        const el = target();
        if (!el) return;
        el.scrollIntoView(instant ? { behavior: 'instant' } : undefined);
        if (el.hasAttribute('tabindex')) return;
        el.tabIndex = -1;
        el.addEventListener('blur', () => el.removeAttribute('tabindex'), { once: true });
        el.focus({ preventScroll: true });
      };
      if (now.current > at) jump();
      else upTo(at, true).then(jump);
      return true;
    };
    const onClick = (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target instanceof Element ? e.target.closest('a[href^="#"]') : null;
      const hash = a?.getAttribute('href') ?? '';
      const { at } = place(hash);
      if (at < 0 || now.current > at) return; // it is there: the browser does it
      e.preventDefault();
      history.pushState(history.state, '', hash);
      go(hash, false);
    };
    const onHash = () => { if (!document.getElementById(location.hash.slice(1))) go(location.hash, false); };
    const onPrint = () => { if (PARTS.every((p) => p.Part)) flushSync(() => setDrawn(PARTS.length)); };
    if (location.hash.length > 1) go(location.hash, true);
    document.addEventListener('click', onClick);
    addEventListener('hashchange', onHash);
    addEventListener('beforeprint', onPrint);
    return () => {
      document.removeEventListener('click', onClick);
      removeEventListener('hashchange', onHash);
      removeEventListener('beforeprint', onPrint);
    };
  }, [upTo]);

  const hold = (el, id) => { if (el) holders.current.set(id, el); else holders.current.delete(id); };
  const all = PARTS.map((p, i) =>
    i < drawn && p.Part ? <p.Part key={p.id} /> : <div key={`later-${p.id}`} id={p.id} className={`later later-${p.id}`} data-at={i} aria-hidden="true" ref={(el) => hold(el, p.id)} />,
  );
  return { main: all.slice(0, -1), foot: all.at(-1), drawn };
}

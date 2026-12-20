// Below the first screen. The sections and the footer are a separate chunk (sections.jsx), so the first screen is
// drawn with a smaller script and without them. A part is rendered as soon as it comes within half a screen of the
// visitor; once the first screen's entrance is over, the rest are also rendered one by one whenever the main thread is
// idle, top to bottom, so a moment later the whole page is there for the keyboard (Tab), screen readers and
// find-in-page. Until a part is rendered a placeholder of about its height holds its place (.lazy-ph in base.css), so
// the page keeps its length and nothing on screen moves. A header link (#census), a link that arrives with a #hash, and
// printing render what they need at once, so the anchors land where they should and the printed lure card is there.
// Without IntersectionObserver everything renders as soon as the chunk arrives; without JavaScript, index.html's
// <noscript> says where the code and data are.
import { memo, startTransition, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { afterEntrance, whenIdle } from './ui.jsx';

// The parts after the first screen, in page order (keys of PARTS in sections.jsx), and the ids links point at.
const ORDER = ['how', 'band', 'try', 'blocklists', 'census', 'extension', 'help', 'schools', 'method', 'faq', 'foot'];
const ID = { how: 'how', try: 'try', blocklists: 'blocklists', census: 'census', extension: 'extension', help: 'help', schools: 'schools', method: 'method', faq: 'faq' };
const AT = Object.fromEntries(Object.entries(ID).map(([k, id]) => [id, ORDER.indexOf(k)]));
// A part starts rendering when its placeholder is within half a screen above or below the visible one (the code is
// fetched long before, so drawing it takes a frame or two).
const AHEAD = '50% 0px';

let PARTS = null;
let pending = null;
function load() {
  pending ??= import('./sections.jsx').then(
    (m) => {
      PARTS = Object.fromEntries(Object.entries(m.PARTS).map(([k, C]) => [k, memo(C)]));
      return PARTS;
    },
    (err) => {
      pending = null; // try again next time a part is needed
      throw err;
    },
  );
  return pending;
}

const adding = (keys) => (prev) => {
  let next = null;
  for (const k of keys) if (!prev.has(k)) (next ??= new Set(prev)).add(k);
  return next ?? prev;
};
const upTo = (id) => ORDER.slice(0, AT[id] + 1);

/** The rendered parts or their placeholders: { main: [...] (inside <main>), foot: the footer }. */
export function useLazyParts() {
  const [parts, setParts] = useState(PARTS);
  const [shown, setShown] = useState(() => new Set());
  const [filling, setFilling] = useState(false); // rendering the rest in idle time
  const now = useRef(shown);
  now.current = shown;
  const io = useRef(null);
  const holders = useRef(new Map());
  const refs = useRef({});

  useEffect(() => {
    // Renders the given parts: in a transition (interruptible, in small slices) as the visitor scrolls, or at once
    // (sync) when a link or the printer needs them in the page before the browser goes on.
    const show = (keys, sync = false) => {
      if (!PARTS) {
        load().then(() => show(keys, sync), () => {});
        return;
      }
      const apply = () => {
        setParts(PARTS);
        setShown(adding(keys));
      };
      if (sync) flushSync(apply);
      else startTransition(apply);
    };
    const ready = (id) => upTo(id).every((k) => now.current.has(k)) && PARTS;

    let obs = null;
    if (typeof IntersectionObserver === 'function') {
      obs = new IntersectionObserver(
        (entries) => {
          const keys = entries.filter((e) => e.isIntersecting).map((e) => e.target.dataset.part);
          if (keys.length) show(keys);
        },
        { rootMargin: AHEAD },
      );
      for (const el of holders.current.values()) obs.observe(el);
      io.current = obs;
    } else {
      show(ORDER);
    }
    // Once the first screen has arrived: fetch the code (scrolling or a link before then fetches it at once) and start
    // filling in the rest of the page.
    const cancelIdle = afterEntrance(() =>
      load().then(
        () =>
          startTransition(() => {
            setParts(PARTS);
            setFilling(true);
          }),
        () => {},
      ),
    );

    // A link to a section further down (the header's, the hero's): everything above it is rendered first, so the
    // browser scrolls to where the section really is.
    const onClick = (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target instanceof Element ? e.target.closest('a[href^="#"]') : null;
      const id = a ? decodeURIComponent(a.getAttribute('href').slice(1)) : '';
      if (AT[id] == null || ready(id)) return;
      if (PARTS) {
        show(upTo(id), true); // the browser follows the link right after this handler
        return;
      }
      e.preventDefault();
      load().then(
        () => {
          show(upTo(id), true);
          if (location.hash === `#${id}`) document.getElementById(id)?.scrollIntoView();
          else location.hash = id;
        },
        () => {
          location.hash = id;
        },
      );
    };
    // A page opened at #census, or a hash typed or reached with Back.
    const onHash = (first) => {
      const id = decodeURIComponent(location.hash.slice(1));
      if (AT[id] == null || ready(id)) return;
      load().then(() => {
        show(upTo(id), true);
        document.getElementById(id)?.scrollIntoView(first === true ? { behavior: 'instant' } : undefined);
      }, () => {});
    };
    const onHashChange = () => onHash(false);
    // Printing (the lure card's button, or the browser's menu): the whole page, so the print rules in base.css find the
    // lure card they print.
    const onPrint = () => {
      if (PARTS) show(ORDER, true);
    };
    document.addEventListener('click', onClick);
    addEventListener('hashchange', onHashChange);
    addEventListener('beforeprint', onPrint);
    onHash(true);
    return () => {
      obs?.disconnect();
      io.current = null;
      cancelIdle();
      document.removeEventListener('click', onClick);
      removeEventListener('hashchange', onHashChange);
      removeEventListener('beforeprint', onPrint);
    };
  }, []);

  // The fill: after each part lands, the next one still missing, at the next idle moment, one part per task.
  useEffect(() => {
    if (!filling || !parts) return undefined;
    const next = ORDER.find((k) => !shown.has(k));
    if (!next) return undefined;
    return whenIdle(() => startTransition(() => setShown(adding([next]))), 1000);
  }, [filling, parts, shown]);

  // One stable callback ref per placeholder, so it is observed once and unobserved when its part replaces it.
  const holder = (k) =>
    (refs.current[k] ??= (el) => {
      if (!el) return undefined;
      holders.current.set(k, el);
      io.current?.observe(el);
      return () => {
        io.current?.unobserve(el);
        holders.current.delete(k);
      };
    });

  const part = (k) => {
    if (parts && shown.has(k)) {
      const P = parts[k];
      return <P key={k} />;
    }
    return <div key={`ph-${k}`} ref={holder(k)} id={ID[k]} className={`lazy-ph ph-${k}`} data-part={k} aria-hidden="true" />;
  };
  return { main: ORDER.slice(0, -1).map(part), foot: part('foot') };
}

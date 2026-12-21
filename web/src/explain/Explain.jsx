// The optional explanation on a React page (the home page's "Try it" result): the plain-DOM widget of widget.js, mounted
// once and told when the language or the facts change.
import { useEffect, useRef } from 'react';
import { mountExplain } from './widget.js';
import './explain.css';

/** @param {{ lang: string, facts: Record<string, any> | null }} props */
export function Explain({ lang, facts }) {
  const host = useRef(/** @type {HTMLDivElement | null} */ (null));
  const ui = useRef(/** @type {ReturnType<typeof mountExplain> | null} */ (null));
  const first = useRef({ lang, facts });
  useEffect(() => {
    if (!host.current) return undefined;
    ui.current = mountExplain(host.current, first.current);
    return () => {
      ui.current?.destroy();
      ui.current = null;
    };
  }, []);
  useEffect(() => {
    ui.current?.update({ lang, facts });
  }, [lang, facts]);
  return <div ref={host} />;
}

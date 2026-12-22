import { useMemo } from 'react';

/** A drawing from src/art as inline SVG. The markup carries classes only (no style attributes), so the site's policy holds. */
export function Art({ box, svg, tone = 'lit', className = '', label, ...rest }) {
  const html = useMemo(() => ({ __html: svg }), [svg]);
  return (
    <svg className={`art ${tone} ${className}`} viewBox={box.join(' ')} {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })} focusable="false" dangerouslySetInnerHTML={html} {...rest} />
  );
}

/** Baitline's hook. Its eye is the anglerfish's lamp. */
export function Hook({ className = '' }) {
  return (
    <svg className={`hook ${className}`} viewBox="8 2 44 56" aria-hidden="true" focusable="false">
      <path d="M39 20v22c0 13-20 13-20 0v-6l8 7" fill="none" stroke="currentColor" strokeWidth="6.5" strokeLinecap="round" strokeLinejoin="round" />
      <circle className="hook-eye" cx="39" cy="14" r="7.5" />
    </svg>
  );
}

/** Text whose hyphenated words ("V-Bucks") never break at the hyphen. */
export function Whole({ text }) {
  return text.split(/(\S+-\S+)/).map((t, i) => (i % 2 ? <span className="nb" key={i}>{t}</span> : t));
}

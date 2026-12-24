import { Fragment, useMemo } from 'react';
import { T } from './copy.js';
import { useLang } from './i18n.jsx';

/** A drawing from art/ as inline SVG. The markup carries classes only (no style attributes), so the site's policy holds. */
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

/** Text with a link in it, which may break after each slash and not in the middle of a word. */
export function Breaks({ text }) {
  return text.split('/').map((t, i) => <Fragment key={i}>{i > 0 && '/'}{i > 0 && t && <wbr />}{t}</Fragment>);
}

/** Something secondary, folded away: a line that opens it, and its content. */
export function Fold({ label, className = '', children }) {
  return (
    <details className={`fold ${className}`}>
      <summary><svg className="fold-i" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M10 4v12M4 10h12" /></svg><span>{label}</span></summary>
      <div className="fold-in">{children}</div>
    </details>
  );
}

/** The way to have Baitline at hand: the extension or, on a phone, where there is none, the page to share videos with. The
 *  stylesheet shows the one this device can use. */
export function GetIt() {
  const { tr } = useLang();
  return <><a className="link for-computer" href="#extension">{tr(T.hero.get)}</a><a className="link for-phone" href="/app">{tr(T.hero.phone)}</a></>;
}

/** A link to a source or to the code, in a new tab and without saying where the reader comes from. */
export const Out = ({ href, children, ...rest }) => <a href={href} target="_blank" rel="noreferrer" {...rest}>{children}</a>;

/** A sentence with links in it, written as a list: words, and { name: 'words of the link' }. `to` has each name's link. */
export const Linked = ({ parts, to }) => parts.map((p, i) => {
  if (typeof p === 'string') return p;
  const [[name, text]] = Object.entries(p);
  const href = to[name];
  return href.startsWith('#') || href.startsWith('/') ? <a key={i} href={href}>{text}</a> : <Out key={i} href={href}>{text}</Out>;
});

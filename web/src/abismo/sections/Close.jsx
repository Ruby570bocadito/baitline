import KINDS from 'virtual:kinds';
import DATA from 'virtual:repo';
import { useEffect, useRef } from 'react';
import { PICTURES, REPO, SITE, T } from '../copy.js';
import { useLang } from '../i18n.jsx';
import { beam } from '../lib/light.js';
import { useCalm } from '../lib/motion.js';
import mp4 from '../pics/curious-fish.mp4';
import poster from '../pics/curious-fish.webp';
import webm from '../pics/curious-fish.webm';
import { Langs } from './Header.jsx';
import { Perch } from './Swimmer.jsx';

const F = T.foot;

/** The first screen again, with a real fish in the light: the companion's beam ends in a round window with a clip. The
 *  clip is fetched when the reader is near, plays only in view, and without motion stays a still picture. */
function Porthole() {
  const { tr } = useLang();
  const ref = useRef(null);
  const cone = useRef(null);
  const still = useCalm();
  useEffect(() => {
    const path = cone.current, fig = path.closest('.porthole'), glass = fig.querySelector('.glass'), perch = fig.querySelector('.perch');
    const draw = () => {
      const f = fig.getBoundingClientRect(), g = glass.getBoundingClientRect(), p = perch.getBoundingClientRect();
      const r = g.width / 2;
      path.setAttribute('d', beam({ x: g.left - f.left + r, y: g.top - f.top + r }, r * 1.07, { x: p.left - f.left + p.width * 0.8, y: p.top - f.top + p.height * 0.21 }));
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(fig);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const v = ref.current;
    if (still) return undefined;
    const near = new IntersectionObserver(([e]) => { if (e.isIntersecting) { v.preload = 'auto'; near.disconnect(); } }, { rootMargin: '900px' });
    const view = new IntersectionObserver(([e]) => { if (e.isIntersecting) v.play().catch(() => {}); else v.pause(); }, { threshold: 0.15 });
    near.observe(v); view.observe(v);
    return () => { near.disconnect(); view.disconnect(); };
  }, [still]);
  return (
    <figure className="porthole" data-rise>
      <svg className="last-beam" aria-hidden="true" focusable="false"><path ref={cone} /></svg>
      <div className="glass"><video ref={ref} muted loop playsInline preload="none" poster={poster} width="480" height="480" aria-hidden="true"><source src={webm} type="video/webm" /><source src={mp4} type="video/mp4" /></video></div>
      <figcaption className="small">{tr(T.last.cap)}</figcaption>
      <Perch mood="curious" face="right" className="perch-close" />
    </figure>
  );
}
/** Every page this site quotes, once, gathered by who published it. */
const PAGES = [...new Map([...KINDS.kinds.flatMap((k) => k.evidence.slice(0, 1)), { source: KINDS.audience.us.source }, { source: KINDS.audience.spain.source }].map((e) => [e.source.url, e.source])).values()];
const SOURCES = [...Map.groupBy(PAGES, (s) => s.publisher)];

export function Close() {
  const { tr, day } = useLang();
  return (
    <footer className="close">
      <div className="wrap">
        <h2 className="last" data-rise>{tr(T.hero.h).join(' ')}</h2>
        <div className="close-do">
          <div className="actions" data-rise style={{ '--i': 1 }}>
            <a className="btn" href="#check">{tr(T.hero.check)}</a>
            <a className="link" href={`${REPO}/releases/latest`} target="_blank" rel="noreferrer">{tr(T.hero.get)}</a>
          </div>
          <p className="lead curious" data-rise style={{ '--i': 2 }}>{tr(T.last.line)[0]}<br />{tr(T.last.line)[1]}</p>
          <Porthole />
        </div>
        <div className="foot">
          <div>
            <p>{tr(F.made)}</p>
            <p>{tr(DATA.texts.ai)}</p>
            <p className="foot-links"><a href={REPO} target="_blank" rel="noreferrer">{tr(F.code)}</a> <a href={`${SITE}/privacy.html`}>{tr(F.privacy)}</a></p>
            <Langs />
          </div>
          <div>
            <h3>{tr(F.sources)}</h3>
            <ul className="sources">{SOURCES.map(([who, list]) => <li key={who}>{who}: {list.map((s, i) => <span key={s.url}>{i > 0 && ', '}<a href={s.url} target="_blank" rel="noreferrer">{s.title}</a></span>)}</li>)}</ul>
            <p>{tr(F.checked)(day(KINDS.checkedOn))}</p>
          </div>
          <div>
            <h3>{tr(F.credits)}</h3>
            <p>{tr(F.creditsText)}<a href={PICTURES.xray.url} target="_blank" rel="noreferrer">“{PICTURES.xray.title}”</a>, {PICTURES.xray.by}, {tr({ en: 'public domain', es: 'dominio público' })}. {tr({ en: 'Clip', es: 'Vídeo' })}: <a href={PICTURES.clip.url} target="_blank" rel="noreferrer">“{PICTURES.clip.title}”</a>, {PICTURES.clip.by}, CC0. {tr({ en: 'Both via Wikimedia Commons.', es: 'Los dos, vía Wikimedia Commons.' })} {tr(F.type)}</p>
          </div>
        </div>
      </div>
    </footer>
  );
}

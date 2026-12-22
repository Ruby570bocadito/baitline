// The end: the tagline again, the two ways to go on, and the first screen once more with a real fish in the light. Then who
// made it, where the facts come from, and whose pictures and letters these are.
import KINDS from 'virtual:kinds';
import { useEffect, useRef } from 'react';
import { PICTURES, REPO, T } from '../copy.js';
import oflCode from '../fonts/OFL-google-sans-code.txt?url';
import oflFlex from '../fonts/OFL-google-sans-flex.txt?url';
import { useLang } from '../i18n.jsx';
import { beam } from '../lib/light.js';
import { useCalm } from '../lib/motion.js';
import mp4 from '../pics/curious-fish.mp4';
import poster from '../pics/curious-fish.webp';
import webm from '../pics/curious-fish.webm';
import { Fold, Out } from '../ui.jsx';
import { Langs } from './Header.jsx';
import { Perch } from './Swimmer.jsx';

const F = T.foot;

/** The companion's beam ends in a round window with a clip. The clip is fetched when the reader is near, plays only in
 *  view, and without motion stays a still picture. */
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
const SOURCES = (() => {
  const all = [...KINDS.kinds.flatMap((k) => k.evidence), KINDS.audience.us, KINDS.audience.spain].map((e) => e.source);
  const by = new Map();
  for (const s of new Map(all.map((x) => [x.url, x])).values()) by.set(s.publisher, [...(by.get(s.publisher) ?? []), s]);
  return [...by];
})();

export function Close() {
  const { lang, tr, day } = useLang();
  const line = tr(T.last.line);
  return (
    <footer className="close" id="close">
      <div className="wrap">
        <div className="close-grid">
          <div className="close-say">
            <h2 className="last" data-rise>{tr(T.hero.h)[0]} <br />{tr(T.hero.h)[1]}</h2>
            <div className="actions" data-rise style={{ '--i': 1 }}>
              <a className="btn" href="#check">{tr(T.hero.check)}</a>
              <a className="link" href="#extension">{tr(T.hero.get)}</a>
            </div>
            <p className="curious" data-rise style={{ '--i': 2 }}>{line[0]} <br />{line[1]}</p>
          </div>
          <Porthole />
        </div>
        <div className="foot">
          <div>
            <p><b>{tr(F.made)}</b></p>
            <p>{tr(F.ai)}</p>
          </div>
          <div>
            <Fold label={tr(F.sources)}>
              <ul className="sources">{SOURCES.map(([who, list]) => <li key={who}>{who}: {list.map((s, i) => <span key={s.url}>{i > 0 && ', '}<Out href={s.url}>{s.title}</Out></span>)}</li>)}</ul>
              <p>{tr(F.checked)(day(KINDS.checkedOn))}</p>
            </Fold>
            <Fold label={tr(F.credits)}>
              <p>{tr(F.drawn)} {tr(F.xray)}: <Out href={PICTURES.xray.url}>“{PICTURES.xray.title}”</Out>, {PICTURES.xray.by}, {tr(F.public)}. {tr(F.clip)}: <Out href={PICTURES.clip.url}>“{PICTURES.clip.title}”</Out>, {PICTURES.clip.by}, CC0. {tr(F.commons)}</p>
              <p>{tr(F.type)} {tr(F.ofl)} (<a href={oflFlex}>Flex</a>, <a href={oflCode}>Code</a>).</p>
            </Fold>
          </div>
          <div className="foot-end">
            <p className="foot-links"><Out href={REPO}>{tr(F.code)}</Out><a href={`/privacy.html#${lang}`}>{tr(F.privacy)}</a></p>
            <Langs />
          </div>
        </div>
      </div>
    </footer>
  );
}

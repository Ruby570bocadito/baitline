// Already downloaded it? /check looks inside a file without opening it, which is what an X-ray does: the picture is a real
// one, of a real deep-sea anglerfish. Then the way up, one step of lighter water per move, for someone who opened it.
import { useEffect, useState } from 'react';
import { SITE, T } from '../copy.js';
import { useLang } from '../i18n.jsx';
import small from '../pics/xray-anglerfish-820.webp';
import big from '../pics/xray-anglerfish-1500.webp';
import { Perch } from './Swimmer.jsx';

const D = T.done;

export function Downloaded() {
  const { tr } = useLang();
  // The picture waits for the first screen to be ready, then comes by itself, long before the reader gets here.
  const [load, setLoad] = useState('lazy');
  useEffect(() => { const t = setTimeout(() => setLoad('eager'), 2000); return () => clearTimeout(t); }, []);
  return (
    <section className="done" id="downloaded" aria-labelledby="done-h">
      <div className="section done-look">
        <div className="wrap done-grid">
          <div className="done-say">
            <h2 id="done-h" data-rise>{tr(D.h)}</h2>
            <p className="lead" data-rise style={{ '--i': 1 }}>{tr(D.lead)}</p>
            <p data-rise style={{ '--i': 2 }}>{tr(D.p)}</p>
            <div className="actions" data-rise style={{ '--i': 3 }}><a className="btn" href={`${SITE}/check`}>{tr(D.go)}</a></div>
            <p className="limit" data-rise style={{ '--i': 4 }}>{tr(D.limit)}</p>
          </div>
          <figure className="xray" data-rise>
            <div className="xray-in">
              <img src={big} srcSet={`${small} 820w, ${big} 1500w`} sizes="(max-width: 899px) 118vw, 66vw" width="1500" height="864" loading={load} decoding="async" alt={tr(D.alt)} />
              <span className="scan" aria-hidden="true"><img src={big} srcSet={`${small} 820w, ${big} 1500w`} sizes="(max-width: 899px) 118vw, 66vw" width="1500" height="864" loading={load} decoding="async" alt="" /></span>
              <svg className="leads" viewBox="0 0 1500 864" aria-hidden="true" focusable="false"><path d="M152 -20V6M92 566L150 420M700 846V640" /><circle cx="152" cy="14" r="9" /><circle cx="154" cy="410" r="9" /><circle cx="700" cy="630" r="9" /></svg>
              <ul>{D.sees.map((s, i) => <li key={s.en} className={`see s${i}`}>{tr(s)}</li>)}</ul>
            </div>
            <figcaption>{tr(D.cap)}</figcaption>
          </figure>
        </div>
      </div>
      <div className="up">
        <div className="wrap up-top">
          <h3 data-rise>{tr(D.up)}</h3>
          <div data-rise style={{ '--i': 1 }}><p>{tr(D.help)}</p><a className="link" href={`${SITE}/check#part2`}>{tr(D.all)}</a></div>
        </div>
        <ol className="stairs">
          {D.steps.map((s, i) => (
            <li key={s.h.en} className={`stair st${i}`} data-rise style={{ '--i': i }}>
              {i === 4 && <Perch mood="happy" face="left" className="perch-up" />}
              <h4>{tr(s.h)}</h4><p>{tr(s.p)}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

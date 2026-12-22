// For class: this week's sheet, with the real card of the last census (web/src/week/card.js writes the same words on /week).
import DATA from 'virtual:repo';
import { CHEST, CHEST_BOX } from '../art/chest.js';
import { SITE, T } from '../copy.js';
import { useLang } from '../i18n.jsx';
import { Art, Hook } from '../ui.jsx';
import { Perch } from './Swimmer.jsx';

const C = T.class;

export function ForClass() {
  const { lang, tr } = useLang();
  const c = DATA.card[lang];
  return (
    <section className="class on-light" id="class" aria-labelledby="class-h">
      <div className="wrap class-grid">
        <div className="class-say">
          <h2 id="class-h" data-rise>{tr(C.h)}</h2>
          <p className="lead" data-rise style={{ '--i': 1 }}>{tr(C.lead)}</p>
          <p data-rise style={{ '--i': 2 }}>{tr(C.p)}</p>
          <div className="actions" data-rise style={{ '--i': 3 }}><a className="btn dark" href={`${SITE}/week`}>{tr(C.go)}</a></div>
          <Perch mood="focus" face="right" className="perch-class" />
        </div>
        <div className="sheet-wrap" data-rise>
          <div className="sheet" data-ui role="group" aria-label={tr(C.sheet)}>
            <div className="sheet-top"><p className="sheet-brand"><Hook />Baitline</p><Art box={CHEST_BOX} svg={CHEST} tone="on-bright" /></div>
            <p className="sheet-h">{c.heading}</p>
            <p className="sheet-t"><mark>{c.title}</mark></p>
            <div className="sheet-cols">
              <div><p className="sheet-l">{c.labels.promised}</p><p>{c.promised}</p></div>
              <div><p className="sheet-l">{c.labels.hook}</p>{c.signs.length ? <ul>{c.signs.map((s) => <li key={s}>{s}</li>)}</ul> : <p>{c.hookText}</p>}</div>
            </div>
            <div className="sheet-say"><p className="sheet-l">{c.labels.say}</p><p>{c.say}</p></div>
            <p className="sheet-l">{c.labels.questions}</p>
            <ol>{c.questions.map((q) => <li key={q}>{q}</li>)}</ol>
          </div>
        </div>
      </div>
    </section>
  );
}

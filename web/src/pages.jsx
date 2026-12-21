import { memo } from 'react';
import { useT } from './i18n.jsx';
import { C } from './content.js';
import { Header, Reveal, Rise, REPO } from './ui.jsx';
import { TextField } from './ascii.jsx';
import { CensusTile, HD, YouTubeMock } from './hero.jsx';
import { useLazyParts } from './lazy.jsx';

function Actions() {
  const { tr } = useT();
  return (
    <div className="hero-actions">
      <a className="btn" href="/demo">{tr(C.hero.demo)}</a>
      <a className="btn-ghost" href="#extension">{tr(C.hero.get)}</a>
      <a className="btn-ghost" href="/check">{tr(C.hero.downloaded)}</a>
      <p className="hero-note">{tr(C.hero.chromeNote)}</p>
    </div>
  );
}

// The first screen. It does not depend on the parts below, so it is not drawn again each time one of them arrives.
const Hero = memo(function Hero() {
  const { tr, lang } = useT();
  const n = String(HD.census?.lures ?? '');
  return (
    <section className="hero" aria-labelledby="hero-h">
      <div className="wrap">
        <Rise as="h1" id="hero-h">{tr(C.hero.title)}</Rise>
        <div className="hero-row">
          <Rise as="p" i={1} className="hero-sub">{tr(C.hero.sub)}</Rise>
          <Rise i={2}><Actions /></Rise>
        </div>
        <div className="hero-stage">
          <Rise i={3} className="hero-product">
            <YouTubeMock />
          </Rise>
          <Rise i={4} className="hero-census">
            <CensusTile>
              <TextField word={n} ink="#4a4744" accent="#FF5A1F" font='"Space Mono", monospace' maskFont="'Archivo Variable', Archivo, sans-serif" label={C.hero.fieldLabel[lang](n)} />
            </CensusTile>
          </Rise>
        </div>
      </div>
    </section>
  );
});

// Who it is for: four lines right under the first screen, each pointing at the part of Baitline that fits its reader
// (the extension, the sheet at /week, the checker, the census data). Small and static, so it travels with the first
// screen instead of waiting for the lazy parts.
const WHERE = { DATA: `${REPO}/blob/main/docs/DATA.md` };
const Who = memo(function Who() {
  const { tr } = useT();
  return (
    <section className="sec who" id="who" aria-labelledby="who-h">
      <div className="wrap who-grid">
        <Reveal as="h2" id="who-h">{tr(C.who.title)}</Reveal>
        <ul className="who-list">
          {C.who.items.map((it, i) => {
            const href = WHERE[it.href] ?? it.href;
            const away = /^https?:/.test(href);
            return (
              <Reveal as="li" i={i} key={it.href}>
                <h3>{tr(it.who)}</h3>
                <p>
                  {tr(it.before)}
                  <a href={href} {...(away ? { target: '_blank', rel: 'noreferrer' } : {})}>{tr(it.link)}</a>
                  {tr(it.after)}
                </p>
              </Reveal>
            );
          })}
        </ul>
      </div>
    </section>
  );
});

const Top = memo(Header);

/* A · Buoy (the published site): the headline, then the product at work on a YouTube page next to the live census.
   Everything after the first screen and "Who it is for" comes from sections.jsx, part by part, as the visitor nears it
   (lazy.jsx). */
export function Buoy() {
  const rest = useLazyParts();
  return (
    <div className="page v-buoy" id="top">
      <Top />
      <main>
        <Hero />
        <Who />
        {rest.main}
      </main>
      {rest.foot}
    </div>
  );
}

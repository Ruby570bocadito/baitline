import { memo } from 'react';
import { useT } from './i18n.jsx';
import { C } from './content.js';
import { Header, Rise } from './ui.jsx';
import { TextField } from './ascii.jsx';
import { CensusTile, HD, YouTubeMock } from './hero.jsx';
import { useLazyParts } from './lazy.jsx';

function Actions() {
  const { tr } = useT();
  return (
    <div className="hero-actions">
      <a className="btn" href="#extension">{tr(C.hero.get)}</a>
      <a className="btn-ghost" href="#help">{tr(C.hero.downloaded)}</a>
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

const Top = memo(Header);

/* A · Buoy (the published site): the headline, then the product at work on a YouTube page next to the live census.
   Everything after the first screen comes from sections.jsx, part by part, as the visitor nears it (lazy.jsx). */
export function Buoy() {
  const rest = useLazyParts();
  return (
    <div className="page v-buoy" id="top">
      <Top />
      <main>
        <Hero />
        {rest.main}
      </main>
      {rest.foot}
    </div>
  );
}

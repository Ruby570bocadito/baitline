// What's on the hook. First the surface, where every promise floats and shines; then the way down, one step of darker
// water per kind of fake download, each with the creature that was holding it. The kinds, how to tell, what to do and the
// sourced facts come from the lab's tipos.json; the drawings are chosen by id, and a kind without its own drawing gets
// the anglerfish, so a longer list never breaks the page.
import DATA from 'virtual:kinds';
import { useEffect, useRef } from 'react';
import { ANGLER, ANGLER_BOX } from '../art/angler.js';
import { CHEST, CHEST_BOX } from '../art/chest.js';
import { CLAM, CLAM_BOX } from '../art/clam.js';
import { CRAB, CRAB_BOX } from '../art/crab.js';
import { EEL_HEAD, EEL_HEAD_BOX, EEL_TAIL, EEL_TAIL_BOX } from '../art/eel.js';
import { JELLY, JELLY_BOX } from '../art/jelly.js';
import { OCTOPUS } from '../art/octopus.js';
import { PUZZLE, PUZZLE_BOX } from '../art/puzzle.js';
import { SIX, SIX_BOX } from '../art/six.js';
import { nest } from '../art/util.js';
import { T } from '../copy.js';
import { useLang } from '../i18n.jsx';
import { Art, Whole } from '../ui.jsx';
import { Perch } from './Swimmer.jsx';

const H = T.hook;
const ART = {
  'free-cheats': { box: CHEST_BOX, svg: nest(CHEST, ['c-lid', 'c-tongue', 'c-lock']), tone: 'on-bright', mood: 'alarmed' },
  'cracked-programs': { box: CLAM_BOX, svg: nest(CLAM, ['m-top', 'm-eyes', 'm-pearl']), tone: 'on-bright' },
  'gta-6-fake-versions': { box: SIX_BOX, svg: SIX, tone: 'on-mid', dark: true, mood: 'doubt' },
  'premium-apps': { box: CRAB_BOX, svg: nest(CRAB, ['r-eyes', 'r-claw', 'r-shell', 'r-claw-small']), tone: 'on-deep', dark: true },
  'fake-ai-apps': { box: [0, -60, 900, 780], svg: nest(OCTOPUS, ['o-mask', 'o-back', 'o-front', 'o-head', 'o-grip']), tone: 'on-deep', mood: 'curious' },
  'paste-this-command': { tone: 'on-deep', mood: 'focus' },
  'free-robux-nitro': { box: JELLY_BOX, svg: nest(JELLY, ['j-arms-b', 'j-arms', 'j-bell', 'j-loot-1', 'j-loot-2', 'j-loot-3']), tone: 'on-deep' },
  'fake-mods-extensions': { box: PUZZLE_BOX, svg: nest(PUZZLE, ['z-tail', 'z-fin', 'z-fin-t', 'z-eye']), tone: 'on-deep', mood: 'alarmed' },
};
const OTHER = { box: ANGLER_BOX, svg: ANGLER, tone: 'lit' };
const HEAD = nest(EEL_HEAD, ['e-jaw']);
const COMMAND = ['powershell ', ['-w hidden'], ' "', ['irm'], ' unlock[.]example | ', ['iex'], '"'];

/** The three bright steps, then as many dark ones as the list needs, down to the floor. */
const step = (i, n) => (i < 3 ? `w${i + 1}` : `w${Math.min(8, 4 + Math.round(((i - 3) * 4) / Math.max(1, n - 4)))}`);

const SWELLS = ['M0 40C240 4 420 0 700 22C980 46 1180 52 1440 14V60H0Z', 'M0 16C200 44 460 58 760 30C1040 4 1230 2 1440 34V60H0Z', 'M0 34C320 60 560 16 820 12C1090 8 1260 40 1440 28V60H0Z'];

function useList() {
  const { lang, tr } = useLang();
  return (ids) => new Intl.ListFormat(lang === 'es' ? 'es-ES' : 'en-GB', { type: 'conjunction' }).format(ids.map((p) => tr(H.platforms[p] ?? p)));
}

function Fact({ e }) {
  const { tr, day } = useLang();
  return (
    <p className="fact">
      {tr(e.fact)}{' '}
      <a href={e.source.url} target="_blank" rel="noreferrer">{e.source.publisher}{e.source.date ? `, ${day(e.source.date, { month: 'long', year: 'numeric' })}` : ''}</a>
    </p>
  );
}

function Eel() {
  const { tr } = useLang();
  return (
    <div className="eel-row" role="img" aria-label={tr(H.art['paste-this-command'])}>
      <Art box={EEL_TAIL_BOX} svg={EEL_TAIL} tone="on-deep" className="eel-tail" />
      <code className="eel-body wide" aria-hidden="true">{COMMAND.map((p, i) => (Array.isArray(p) ? <mark key={i}>{p[0]}</mark> : <span key={i}>{p}</span>))}</code>
      <code className="eel-body narrow" aria-hidden="true"><mark>irm</mark> … | <mark>iex</mark></code>
      <Art box={EEL_HEAD_BOX} svg={HEAD} tone="on-deep" className="eel-head" />
    </div>
  );
}

function Kind({ k, i, n }) {
  const { tr } = useLang();
  const list = useList();
  const a = ART[k.id] ?? OTHER;
  const shout = H.shout[k.id];
  const eel = k.id === 'paste-this-command';
  const w = step(i, n);
  return (
    <article className={`kind k-${ART[k.id] ? k.id : 'other'} ${w}${i < 3 ? ' on-light' : ''}`} id={k.id}>
      <svg className="swell" viewBox="0 0 1440 60" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path d={SWELLS[i % 3]} /></svg>
      <div className="wrap grid kind-grid">
        {eel ? <Eel /> : (
          <div className="k-art" data-rise>
            <div className="k-in">
              <Art box={a.box} svg={a.svg} tone={a.tone} label={tr(H.art[k.id] ?? T.words.label)} />
              {shout && <p className={`shout${a.dark ? ' inv' : ''}`} aria-hidden="true">{tr(shout)}</p>}
            </div>
          </div>
        )}
        <div className="k-name">
          <h3 data-rise><Whole text={tr(k.name)} /></h3>
          <p className="k-looks" data-rise style={{ '--i': 1 }}>{tr(k.looksLike)}</p>
          {a.mood && <Perch mood={a.mood} />}
        </div>
        {eel && (
          <div className="k-parts" data-rise>
            <p>{tr(H.command.note)}</p>
            <dl>{H.command.parts.map((p) => <div key={p.code}><dt><code>{p.code}</code></dt><dd>{tr(p)}</dd></div>)}</dl>
          </div>
        )}
        <div className="k-tell" data-rise style={{ '--i': 1 }}><p><b>{tr(H.tell)}</b> {tr(k.tell)}</p></div>
        <div className="k-do" data-rise style={{ '--i': 2 }}><p><b>{tr(H.do)}</b> {tr(k.do)}</p></div>
        <div className="k-fact" data-rise style={{ '--i': 3 }}>
          {k.evidence.slice(0, 1).map((e) => <Fact key={e.source.url} e={e} />)}
          {k.platforms?.length > 0 && <p className="seen">{tr(H.seen)} {list(k.platforms)}.</p>}
        </div>
      </div>
    </article>
  );
}

export function HookSection() {
  const { tr } = useLang();
  const { kinds } = DATA;
  const ref = useRef(null);
  // Only the creatures on screen move.
  useEffect(() => {
    const io = new IntersectionObserver((list) => { for (const e of list) e.target.classList.toggle('awake', e.isIntersecting); }, { rootMargin: '-6% 0px' });
    for (const k of ref.current.querySelectorAll('.kind')) io.observe(k);
    return () => io.disconnect();
  }, []);
  return (
    <section className="hooked" id="hook" ref={ref} aria-labelledby="hook-h">
      <div className="surface on-light">
        <div className="wrap surface-top">
          <h2 id="hook-h" data-rise>{tr(H.h)}</h2>
          <div className="surface-text">
            <p className="lead" data-rise style={{ '--i': 1 }}>{tr(H.lead)}</p>
            <p className="rule" data-rise style={{ '--i': 2 }}>{tr(H.rule)}</p>
          </div>
          <Perch mood="happy" className="perch-surface" />
        </div>
        <div className="water">
          <svg className="waterline" viewBox="0 0 1440 90" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path d="M0 34C120 6 260 6 400 28C560 54 700 56 860 32C1010 10 1150 8 1280 30C1340 40 1400 42 1440 36V90H0Z" /></svg>
          <ul className="wrap floats">
            {kinds.map((k, i) => (
              <li key={k.id} className={`float f${i % 8}`}>
                <a href={`#${k.id}`} aria-label={`${tr(H.shout[k.id] ?? k.name)} ${tr(k.name)}`}>
                  <svg viewBox="0 0 200 236" aria-hidden="true" focusable="false"><path className="stem" d="M100 40V8" /><circle className="ball" cx="100" cy="134" r="98" /><path className="wet" d="M5 158C30 146 58 146 84 156C116 168 150 166 195 154A98 98 0 0 1 5 158Z" /><path className="shine" d="M34 104C40 76 60 56 86 50C70 64 58 82 54 106C48 118 32 116 34 104Z" /></svg>
                  <span>{tr(H.shout[k.id] ?? k.name)}</span>
                </a>
                <svg className="line" viewBox="0 0 44 300" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false"><path d="M30 -900V262C30 296 4 296 4 264V250L16 262" /></svg>
              </li>
            ))}
          </ul>
        </div>
      </div>
      {kinds.map((k, i) => <Kind key={k.id} k={k} i={i} n={kinds.length} />)}
    </section>
  );
}

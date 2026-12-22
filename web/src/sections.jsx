// Everything below the first screen: its own chunk, fetched once the first screen has arrived and rendered part by part
// as the visitor nears it or the main thread is idle (lazy.jsx). The first screen's parts live in hero.jsx.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useT } from './i18n.jsx';
import { C, METHOD_NAMES, SIGNAL_LABELS } from './content.js';
import { extMsg } from './ext-copy.js';
import { choiceMessage, evidence, lureTitleKey, offersDownload } from '../../extension/src/logic.ts';
import { Photo, Reveal, REPO, useReducedMotion } from './ui.jsx';
import { LinkForm, LinkResult, needsAsks, useAnswerFacts, useLinkCheck } from './video/LinkCheck.jsx';
import { onlyTarget } from './video/link.js';
import { AskAnswer, AskChoices, AskPicker, useAsks, useSeeAnswer } from './AskPicker.jsx';
import { Banner } from './hero.jsx';
import { Footer } from './footer.jsx';
import { warningModel } from './warning.js';
import { refang } from './specimens.js';
import { marks } from './marks.js';
import { Explain } from './explain/Explain.jsx';
import { lureCard } from './week/card.js';
import { SIGNALS, scoreVideo } from '../../src/signals.ts';
import data from './data/data.json';
// specimens.js without emoji (web/sync-data.mjs), so the page never compiles the emoji pattern.
import SPECIMENS from './data/specimens.json';

export const D = data;
const LABEL = new Map(SIGNALS.map((s) => [s.id, s.label]));
const useLabel = () => {
  const { tr } = useT();
  return (id) => (SIGNAL_LABELS[id] ? tr(SIGNAL_LABELS[id]) : LABEL.get(id) ?? id);
};
const pct = (x) => (x == null || Number.isNaN(x) ? '–' : `${Math.round(x * 100)}%`);

/* ------------------------------------------------------------------ a lure description with its signals marked */

export function Specimen({ s, className = '' }) {
  const { lang } = useT();
  const label = useLabel();
  const { signals } = scoreVideo(refang(s.title), refang(s.description));
  const pieces = marks(s.description, signals);
  return (
    <figure className={`specimen ${className}`} data-ui>
      <figcaption className="spec-bar">
        <span>{s.game}</span>
        <span>{C.tryit.signsShort[lang](signals.length)}</span>
      </figcaption>
      <p className="spec-title">{s.title}</p>
      <pre className="spec-body">
        {pieces.map((p, i) =>
          p.signal ? (
            <mark key={i} data-signal={p.signal} title={label(p.signal)}>
              {p.text}
            </mark>
          ) : (
            <span key={i}>{p.text}</span>
          ),
        )}
      </pre>
    </figure>
  );
}

/* ------------------------------------------------------------------ the extension's held-link box */

/* The box the extension opens next to a held link: the real host, what kind of place it is, and the two choices. */
function Choice({ href }) {
  const { lang } = useT();
  const m = choiceMessage(href);
  return (
    <div className="baitline-choice">
      <img className="baitline-mark" src="favicon.svg" alt="" width="20" height="20" />
      <div className="baitline-choice-body">
        <p><strong>{extMsg(lang, 'choiceTitle')}</strong> {extMsg(lang, m.key, ...m.subs)}</p>
        <div className="baitline-choice-actions">
          <span className="baitline-choice-back">{extMsg(lang, 'choiceBack')}</span>
          <span className="baitline-choice-open">{extMsg(lang, 'choiceOpen')}</span>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ how a lure takes an account */

export function Chain() {
  const { tr } = useT();
  return (
    <section className="sec chain" id="how" aria-labelledby="how-h">
      <div className="wrap">
        <div className="sec-head">
          <Reveal as="h2" id="how-h">{tr(C.chain.title)}</Reveal>
          <Reveal as="p" i={1} className="lead">{tr(C.chain.lead)}</Reveal>
        </div>
        <div className="chain-grid">
          <ol className="chain-steps">
            {C.chain.steps.map((st, i) => (
              <Reveal as="li" i={i} key={i}>
                <h3>{tr(st.h)}</h3>
                <p>{tr(st.p)}</p>
              </Reveal>
            ))}
          </ol>
          <Reveal i={2} className="chain-side">
            <Specimen s={SPECIMENS[0]} />
            <p className="caption">{tr(C.chain.specimenCaption)}</p>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ a picture across the page */

export function Band({ src, alt, w, h, caption }) {
  return (
    <Reveal as="figure" className="band wrap">
      <Photo src={src} alt={alt} w={w} h={h} sizes="100vw" />
      {caption && <figcaption>{caption}</figcaption>}
    </Reveal>
  );
}

// The band between "how it works" and "try it" (it was written out in pages.jsx).
function IceBand() {
  const { lang } = useT();
  return (
    <Band
      src="img/horisontally-balanced-ice-fishing-lure-made-in.jpg"
      alt={lang === 'es' ? 'Un señuelo de pesca en el hielo, colgado en horizontal de su sedal, con un anzuelo en cada punta' : 'An ice-fishing lure hanging level from its line, with a hook at each end'}
      w="1920"
      h="891"
    />
  );
}

/* ------------------------------------------------------------------ the live thing: score any description */

/** YouTube's own limits: 100 characters for a title (200 here, for pasted text), 5,000 for a description (10,000 here). */
const TITLE_MAX = 200;
const DESC_MAX = 10_000;
/** Scoring waits until the person stops typing for this long. */
const TYPING_PAUSE_MS = 250;

/** The value as it was TYPING_PAUSE_MS ago: it only changes once the person pauses, so a long paste is scored once. */
function useSettled(value) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setSettled(value), TYPING_PAUSE_MS);
    return () => clearTimeout(id);
  }, [value]);
  return settled;
}

export function TryIt() {
  const { tr, lang } = useT();
  const label = useLabel();
  const reduce = useReducedMotion();
  // Three ways in: a description, checked in this page and never sent (as before); a link, of which only the id of the
  // video or post is sent (web/src/video/); or what it asks you to do, said by hand and never sent (AskPicker.jsx). The
  // description comes first, as it always did.
  const [mode, setMode] = useState('text');
  const [pick, setPick] = useState(SPECIMENS[0].id);
  const [title, setTitle] = useState(SPECIMENS[0].title);
  const [desc, setDesc] = useState(SPECIMENS[0].description);
  const typed = useMemo(() => ({ title, desc }), [title, desc]);
  const { title: scoredTitle, desc: scoredDesc } = useSettled(typed);
  const result = useMemo(() => scoreVideo(refang(scoredTitle), refang(scoredDesc)), [scoredTitle, scoredDesc]);
  const pieces = useMemo(() => marks(scoredDesc, result.signals), [scoredDesc, result.signals]);
  // The optional AI explanation gets only these enumerated facts, never the title or the description (web/src/explain).
  const explainFacts = useMemo(() => ({ context: 'video', signals: result.signals, offersDownload: offersDownload(result.signals) }), [result.signals]);
  // A link pasted into the description box: offered as a link check, and nothing is sent until it is pressed.
  const foundLink = useMemo(() => onlyTarget(scoredDesc), [scoredDesc]);
  const [link, setLink] = useState('');
  const { state: linkState, run: runLink } = useLinkCheck();
  const { ids: linkIds, facts: linkFacts } = useAnswerFacts(linkState);
  const asks = useAsks();
  // A link nobody can read: the choices open in its card, under the message.
  const pickHere = mode === 'link' && needsAsks(linkState);
  const linkInput = useRef(null);
  const linkMode = useRef(null);
  const asksMode = useRef(null);
  const ways = useRef(null);
  const descInput = useRef(null);
  const card = useRef(null);
  const choose = (s) => {
    setPick(s.id);
    setTitle(s.title);
    setDesc(s.description);
  };
  const toLink = () => {
    setMode('link');
    requestAnimationFrame(() => linkInput.current?.focus());
  };
  const checkLink = (value) => {
    // On a touch screen the keyboard closes, so the answer below the form can be seen.
    if (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) linkInput.current?.blur();
    asks.clear(); // another link, other asks
    runLink(value);
  };
  // From the answer about a link with no warning signs: the choices take the form's place, so the switch gets the focus.
  const toAsks = () => {
    setMode('asks');
    requestAnimationFrame(() => {
      asksMode.current?.focus({ preventScroll: true });
      ways.current?.scrollIntoView({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' });
    });
  };
  const checkFound = () => {
    const value = scoredDesc.trim();
    setLink(value);
    setMode('link');
    runLink(value);
    // The button goes with the description's card: the focus moves to the switch, now on "Link" (not to the box, which
    // would open a phone's keyboard over the answer).
    requestAnimationFrame(() => linkMode.current?.focus({ preventScroll: true }));
  };
  const pasteInstead = () => {
    setTitle('');
    setDesc('');
    setPick('');
    setMode('text');
    requestAnimationFrame(() => descInput.current?.focus());
  };
  // An answer that lands below the screen (on a phone the card sits under the form) is brought into view.
  useEffect(() => {
    if (mode !== 'link' || linkState.status === 'idle' || !card.current) return;
    if (card.current.getBoundingClientRect().top > innerHeight - 96) card.current.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
  }, [mode, linkState.status, reduce]);
  const seeAnswer = useSeeAnswer(card);
  const tone =
    mode === 'asks'
      ? asks.answer?.level ?? 'idle'
      : mode === 'link'
        ? linkState.status === 'done' ? linkState.answer.verdict : linkState.status
        : foundLink ? 'link' : result.verdict;
  return (
    <section className="sec tryit" id="try" aria-labelledby="try-h">
      <div className="wrap">
        <div className="sec-head">
          <Reveal as="h2" id="try-h">{tr(C.tryit.title)}</Reveal>
          <Reveal as="p" i={1} className="lead">{tr(C.tryit.lead)}</Reveal>
        </div>
        <div className="try-grid">
          <Reveal className="try-input">
            <p className="try-label" id="try-mode" ref={ways}>{tr(C.tryit.modes.label)}</p>
            <div className="try-picks try-modes" role="group" aria-labelledby="try-mode">
              <button type="button" aria-pressed={mode === 'text'} onClick={() => setMode('text')}>{tr(C.tryit.modes.text)}</button>
              <button ref={linkMode} type="button" aria-pressed={mode === 'link'} onClick={toLink}>{tr(C.tryit.modes.link)}</button>
              <button ref={asksMode} type="button" aria-pressed={mode === 'asks'} onClick={() => setMode('asks')}>{tr(C.tryit.modes.asks)}</button>
            </div>
            {mode === 'link' ? (
              <LinkForm value={link} onChange={setLink} onCheck={checkLink} busy={linkState.status === 'checking'} inputRef={linkInput} />
            ) : mode === 'asks' ? (
              <AskChoices asks={asks} onSee={seeAnswer} />
            ) : (
              <>
                <p className="try-label" id="try-pick">{tr(C.tryit.pick)}</p>
                <div className="try-picks" role="group" aria-labelledby="try-pick">
                  {SPECIMENS.map((s) => (
                    <button key={s.id} type="button" aria-pressed={pick === s.id} onClick={() => choose(s)}>
                      {s.game}
                    </button>
                  ))}
                </div>
                <p className="try-label">{tr(C.tryit.yours)}</p>
                <label className="field">
                  <span>{tr(C.tryit.titleField)}</span>
                  <input value={title} maxLength={TITLE_MAX} onChange={(e) => { setTitle(e.target.value); setPick(''); }} />
                </label>
                <label className="field">
                  <span>{tr(C.tryit.descField)}</span>
                  <textarea ref={descInput} rows={9} value={desc} maxLength={DESC_MAX} onChange={(e) => { setDesc(e.target.value); setPick(''); }} />
                </label>
                <button type="button" className="btn-ghost" onClick={() => { setTitle(''); setDesc(''); setPick(''); }}>
                  {tr(C.tryit.clear)}
                </button>
              </>
            )}
          </Reveal>
          <Reveal i={1} className={`try-result is-${tone}`}>
            {/* The asks bring their own live region, around their answer only. */}
            {mode === 'asks' ? (
              <AskAnswer asks={asks} ref={card} />
            ) : (
              <div aria-live="polite" ref={card}>
                {mode === 'link' ? (
                  <LinkResult state={linkState} ids={linkIds} onUseText={pasteInstead} onUseAsks={toAsks} />
                ) : foundLink ? (
                  <>
                    <p className="try-verdict">{tr(C.tryit.link.found.title)}</p>
                    <p className="try-message">{tr(C.tryit.link.found.body)}</p>
                    <button type="button" className="btn try-found" onClick={checkFound}>{tr(C.tryit.link.found.button)}</button>
                  </>
                ) : (
                  <>
                    <p className="try-verdict">{tr(C.tryit.verdict[result.verdict])}</p>
                    <p className="try-count">{C.tryit.found[lang](result.signals.length, result.verdict)}</p>
                    {result.signals.length ? (
                      <ul className="try-signals">
                        {result.signals.map((id) => (
                          <li key={id} data-signal={id}>{label(id)}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="try-none">{tr(C.tryit.none)}</p>
                    )}
                    {scoredDesc && (
                      <pre className="try-preview" data-ui>
                        {pieces.map((p, i) => (p.signal ? <mark key={i} data-signal={p.signal}>{p.text}</mark> : <span key={i}>{p.text}</span>))}
                      </pre>
                    )}
                  </>
                )}
              </div>
            )}
            {/* Outside the live region: fourteen choices would be read out one after another. */}
            {pickHere && <AskPicker asks={asks} />}
            {/* Outside it too: the explanation has its own status line and takes the focus when it arrives. It gets the
                same facts from a link as from a description: the signals found, never the text. */}
            {mode === 'link' && linkFacts && <Explain key="link" lang={lang} facts={linkFacts} />}
            {mode === 'text' && !foundLink && result.signals.length > 0 && <Explain key="text" lang={lang} facts={explainFacts} />}
          </Reveal>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ the network of channels sharing one link */

function layoutNetwork(net) {
  if (!net) return null;
  const dests = net.nodes.filter((n) => n.kind === 'destination').sort((a, b) => b.channels - a.channels);
  const placed = new Map();
  const W = 640;
  const pos = [];
  const cols = 3;
  let x = 0;
  let y = 0;
  let rowH = 0;
  const cellW = W / cols;
  dests.forEach((d, i) => {
    const chans = net.links.filter((l) => l.target === d.id).map((l) => l.source).filter((c) => !placed.has(c));
    const r = Math.max(46, 22 + chans.length * 9);
    const big = i === 0;
    const cx = big ? W / 2 : x * cellW + cellW / 2;
    const cy = big ? r + 18 : y + r + 18;
    if (big) {
      y = cy + r + 26;
    } else {
      rowH = Math.max(rowH, 2 * r + 36);
      x++;
      if (x === cols) {
        x = 0;
        y += rowH;
        rowH = 0;
      }
    }
    pos.push({ id: d.id, x: cx, y: cy, r: 7, kind: 'destination', channels: d.channels });
    chans.forEach((c, j) => {
      const a = (j / chans.length) * Math.PI * 2 - Math.PI / 2;
      const p = { id: c, x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r, r: 5, kind: 'channel' };
      placed.set(c, p);
      pos.push(p);
    });
  });
  const H = Math.max(y + rowH, 200) + 10;
  const byId = new Map(pos.map((p) => [p.id, p]));
  const info = new Map(net.nodes.map((n) => [n.id, n]));
  // A channel sits in the cluster of its first shared link; a link to another cluster is drawn as a dashed curve.
  const home = new Map();
  for (const p of pos.filter((p) => p.kind === 'channel')) {
    const first = net.links.find((l) => l.source === p.id);
    if (first) home.set(p.id, first.target);
  }
  const edges = net.links
    .map((l) => ({ a: byId.get(l.source), b: byId.get(l.target), cross: home.get(l.source) !== l.target }))
    .filter((e) => e.a && e.b);
  return { W, H, pos, edges, info };
}

export function NetworkGraph() {
  const { tr, lang } = useT();
  const net = D.network;
  const g = useMemo(() => layoutNetwork(net), [net]);
  if (!g) return null;
  return (
    <figure className="network" data-ui>
      <svg viewBox={`0 0 ${g.W} ${g.H}`} role="img" aria-label={C.blocklists.graphLabel[lang](net.channelsInSharedClusters, net.sharedDestinations)}>
        {g.edges.map(({ a, b, cross }, i) =>
          cross ? (
            <path key={i} d={`M ${a.x} ${a.y} Q ${(a.x + b.x) / 2} ${Math.min(a.y, b.y) - 40} ${b.x} ${b.y}`} className="net-edge net-cross" />
          ) : (
            <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="net-edge" />
          ),
        )}
        {g.pos.map((p) =>
          p.kind === 'destination' ? (
            <circle key={p.id} cx={p.x} cy={p.y} r={p.r} className="net-dest" />
          ) : (
            <g key={p.id}>
              <circle cx={p.x} cy={p.y} r={p.r} className="net-chan" />
            </g>
          ),
        )}
      </svg>
    </figure>
  );
}

function Bars({ title, rows }) {
  return (
    <div className="bars">
      <p className="bars-title">{title}</p>
      <dl>
        {rows.map(([name, m]) => (
          <div key={name} className="bar-row">
            <dt>{name}</dt>
            <dd>
              <span className="bar-track">
                <span className="bar" style={{ '--w': `${Math.round((m?.value || 0) * 100)}%` }} />
                {m?.ci95 && <span className="bar-ci" style={{ '--lo': `${m.ci95[0] * 100}%`, '--hi': `${m.ci95[1] * 100}%` }} aria-hidden="true" />}
              </span>
              <b>{pct(m?.value)}</b>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export function Blocklists() {
  const { tr, lang, num } = useT();
  const biggest = D.network?.clusters?.[0];
  const tpl = D.claims?.census?.mostViewedTemplateShareOfViews;
  const shared = D.claims?.census?.sharedTemplates;
  const coord = D.claims?.census?.coordination;
  const bl = D.claims?.evaluation?.blocklists;
  const rep = D.reputation;
  return (
    <section className="sec blocklists" id="blocklists" aria-labelledby="bl-h">
      <div className="wrap">
        <div className="sec-head">
          <Reveal as="h2" id="bl-h">{tr(C.blocklists.title)}</Reveal>
          <Reveal as="p" i={1} className="lead">{tr(C.blocklists.lead)}</Reveal>
        </div>
        <div className="bl-grid">
          <Reveal className="bl-copy">
            {biggest && <h3>{C.blocklists.clusterTitle[lang](biggest.channels)}</h3>}
            <p>{tr(C.blocklists.clusterText)}</p>
            {tpl && coord && (
              <>
                <h3>{C.blocklists.templateTitle[lang](tpl.channels, pct(tpl.value), tpl.topTwoChannels ? pct(tpl.topTwoChannels.share) : null)}</h3>
                <p>{C.blocklists.templateText[lang](num(shared?.value), num(shared?.channels), coord)}</p>
              </>
            )}
            {bl && (
              <div className="bl-compare">
                <h3>{tr(C.blocklists.compareTitle)}</h3>
                <p className="bl-how">{tr(C.blocklists.compareHow)}</p>
                <Bars title={tr(C.blocklists.groupAll)} rows={[
                  [tr(METHOD_NAMES.baitline), bl.allLures.baitline],
                  [tr(METHOD_NAMES.blocklists), bl.allLures.blocklists],
                  [tr(METHOD_NAMES.either), bl.allLures.either],
                ]} />
                <Bars title={C.blocklists.groupLinked[lang](pct(bl.luresWithLookedUpLink.share.value))} rows={[
                  [tr(METHOD_NAMES.baitline), bl.luresWithLookedUpLink.baitline],
                  [tr(METHOD_NAMES.blocklists), bl.luresWithLookedUpLink.blocklists],
                  [tr(METHOD_NAMES.either), bl.luresWithLookedUpLink.either],
                ]} />
                <p className="bl-note">{C.blocklists.unlinkedNote[lang](pct(bl.luresWithoutLookedUpLink.share), pct(bl.luresWithoutLookedUpLink.pinnedComment), pct(bl.luresWithoutLookedUpLink.chatLink))}</p>
                {rep?.genericHostLinks && (
                  <p className="bl-note">{C.blocklists.compareNote[lang](num(rep.genericHostLinks.checked), num(rep.genericHostLinks.flagged), num(rep.genericHostLinks.neverSeenByVirusTotal))}</p>
                )}
              </div>
            )}
          </Reveal>
          <Reveal i={1} className="bl-graph">
            <NetworkGraph />
          </Reveal>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ the census */

function SurvivalChart({ steps }) {
  const W = 560;
  const H = 220;
  const maxDay = Math.max(1, ...steps.map((s) => s.day));
  const pts = [[0, 1], ...steps.map((s) => [s.day, s.survival])];
  let d = `M 0 ${H * (1 - pts[0][1])}`;
  for (let i = 1; i < pts.length; i++) d += ` H ${(pts[i][0] / maxDay) * W} V ${H * (1 - pts[i][1])}`;
  return (
    <svg viewBox={`0 -8 ${W} ${H + 16}`} className="survival" role="img" aria-label="Kaplan–Meier curve of lure videos still up by days since publication">
      <path d={d} className="surv-line" />
    </svg>
  );
}

function HistoryChart({ runs }) {
  const { tr, lang, num } = useT();
  const shown = runs.slice(-28);
  const max = Math.max(...shown.map((r) => r.lures));
  const changes = shown.some((r, i) => i > 0 && ((r.signalSet && shown[i - 1].signalSet && r.signalSet !== shown[i - 1].signalSet) || (r.querySet && shown[i - 1].querySet && r.querySet !== shown[i - 1].querySet)));
  return (
    <div className="history">
      <h3>{tr(C.census.historyTitle)}</h3>
      <ol className="history-bars">
        {shown.map((r, i) => {
          const changed = i > 0 && ((r.signalSet && shown[i - 1].signalSet && r.signalSet !== shown[i - 1].signalSet) || (r.querySet && shown[i - 1].querySet && r.querySet !== shown[i - 1].querySet));
          return (
            <li key={r.run} className={changed ? 'set-change' : undefined} style={{ '--h': `${Math.max(4, (r.lures / max) * 100)}%` }} title={`${new Date(r.date).toLocaleString(lang === 'es' ? 'es-ES' : 'en-GB', { dateStyle: 'short', timeStyle: 'short', timeZone: 'UTC' })} UTC · ${num(r.lures)}${r.signalSet ? ` · ${r.signalSet}` : ''}`}>
              {changed && <span className="history-set">{r.signalSet !== shown[i - 1].signalSet ? r.signalSet : r.querySet}</span>}
              <span className="history-n">{num(r.lures)}</span>
            </li>
          );
        })}
      </ol>
      {changes && <p className="history-note">{tr(C.census.historyChange)}</p>}
    </div>
  );
}

export function Census({ photo = 'img/selection-of-mormyshka-fishing-lures-for-ice.jpg' }) {
  const { tr, lang, num } = useT();
  const c = D.census;
  const s = D.survival;
  if (!c) return null;
  const stats = [
    [num(c.videosSeen), C.census.seen],
    [num(c.lures), C.census.lures],
    [num(c.viewsOnLures), C.census.views],
    [num(c.lureChannels), C.census.channels],
    [num(s?.tracked ?? c.tracked), C.census.tracked],
    [num(s?.removed ?? c.trackedRemoved), C.census.removed],
  ];
  const when = new Date(c.generatedAt).toLocaleString(lang === 'es' ? 'es-ES' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });
  return (
    <section className="sec census" id="census" aria-labelledby="census-h">
      <div className="wrap">
        <div className="sec-head">
          <Reveal as="h2" id="census-h">{tr(C.census.title)}</Reveal>
          <Reveal as="p" i={1} className="lead">{tr(C.census.lead)}</Reveal>
        </div>
        <div className="census-grid">
          <Reveal className="census-panel" data-ui>
            <dl className="census-stats">
              {stats.map(([v, label], i) => (
                <div key={i}>
                  <dt>{v}</dt>
                  <dd>{tr(label)}</dd>
                </div>
              ))}
            </dl>
            <div className="census-surv">
              <h3>{tr(C.census.survivalTitle)}</h3>
              {s?.steps?.length ? (
                <>
                  <SurvivalChart steps={s.steps} />
                  {s.medianDaysUp != null && <p>{C.census.survivalMedian[lang](s.medianDaysUp)}</p>}
                </>
              ) : (
                <p>{C.census.survivalEmpty[lang](num(s?.tracked ?? c.tracked), Math.round(s?.observedDays ?? 0))}</p>
              )}
            </div>
            {D.history?.length > 1 && new Set(D.history.map((r) => r.date.slice(0, 10))).size > 1 && <HistoryChart runs={D.history} />}
            <p className="census-when">{tr(C.census.updated)}: {when} UTC</p>
            {s?.trackingSince && (
              <p className="census-when">
                {C.census.trackingSince[lang](new Date(s.trackingSince).toLocaleDateString(lang === 'es' ? 'es-ES' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }))}
              </p>
            )}
          </Reveal>
          <Reveal i={1} as="figure" className="census-photo">
            <Photo src={photo} alt={tr(C.census.photoAlt)} w="1920" h="1698" sizes="(max-width: 1000px) 100vw, 40vw" />
          </Reveal>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ the extension */

export function BannerMock({ signals = SPECIMENS[0] }) {
  const { tr, lang } = useT();
  const first = refang(signals.description).match(/https?:\/\/\S+/)?.[0];
  const warning = useMemo(
    () => warningModel({ scoreVideo, evidence, lureTitleKey, refang, msg: (key, ...subs) => extMsg(lang, key, ...subs) }, signals, true),
    [signals, lang],
  );
  return (
    <div className="mock" data-ui role="img" aria-label={tr(C.extension.mockLabel)}>
      <p className="mock-title">{signals.title}</p>
      <Banner w={warning} />
      <div className="mock-desc">
        <p>{signals.description.split('\n').slice(0, 2).join(' ')}</p>
        {first && <Choice href={first} />}
      </div>
    </div>
  );
}

export function Extension() {
  const { tr } = useT();
  return (
    <section className="sec extension" id="extension" aria-labelledby="ext-h">
      <div className="wrap">
        <div className="sec-head">
          <Reveal as="h2" id="ext-h">{tr(C.extension.title)}</Reveal>
          <Reveal as="p" i={1} className="lead">{tr(C.extension.lead)}</Reveal>
        </div>
        <div className="ext-grid">
          <Reveal className="ext-mock">
            <BannerMock />
          </Reveal>
          <div className="ext-copy">
            <Reveal as="ul" i={1} className="ext-promises">
              {C.extension.promises.map((p, i) => <li key={i}>{tr(p)}</li>)}
            </Reveal>
            <Reveal as="h3" i={2}>{tr(C.extension.install)}</Reveal>
            <Reveal as="ol" i={3} className="ext-steps">
              {C.extension.steps.map((p, i) => <li key={i}>{tr(p)}</li>)}
            </Reveal>
            <Reveal as="p" i={4} className="ext-nodev">{tr(C.extension.noDev)}</Reveal>
            <Reveal i={4} className="ext-actions">
              <a className="btn" href={`${REPO}/releases/latest`} target="_blank" rel="noreferrer">{tr(C.hero.get)}</a>
              <a className="btn-ghost" href="/demo">{tr(C.extension.demo)}</a>
            </Reveal>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ schools */

export function Schools() {
  const { tr, lang } = useT();
  // The same words as the printable sheet at /week (web/src/week/card.js).
  const card = useMemo(() => lureCard(lang, D.week, SPECIMENS[0]), [lang]);
  return (
    <section className="sec schools" id="schools" aria-labelledby="sch-h">
      <div className="wrap">
        <Reveal as="h2" id="sch-h" className="schools-h">{tr(C.schools.title)}</Reveal>
        <div className="schools-grid">
          <div>
            <Reveal as="p" i={1} className="lead">{tr(C.schools.lead)}</Reveal>
            <Reveal i={2} className="schools-actions">
              <button type="button" className="btn" onClick={() => window.print()}>{tr(C.schools.print)}</button>
              <a className="btn-ghost" href="/week">{tr(C.schools.weekLink)}</a>
            </Reveal>
            <Reveal i={3} as="figure" className="schools-photo">
              <Photo src="img/4-hooked-fishing-bait-lures-viz-jig.jpg" alt={tr(C.hero.photoAlt)} w="1920" h="780" />
            </Reveal>
          </div>
          <Reveal i={1} as="article" className="lure-card" data-ui>
            <h3>{card.heading}</h3>
            <p className="lc-label">{card.labels.title}</p>
            <p className="lc-title">{card.title}</p>
            {card.note && <p className="lc-note">{card.note}</p>}
            <dl>
              <dt>{card.labels.promised}</dt>
              <dd>{card.promised}</dd>
              <dt>{card.labels.hook}</dt>
              <dd>
                {card.hookLead ? (
                  <>
                    {card.hookLead}
                    <ul className="lc-signals">{card.signs.map((s) => <li key={s}>{s}</li>)}</ul>
                  </>
                ) : (
                  card.hookText
                )}
              </dd>
              <dt>{card.labels.say}</dt>
              <dd>{card.say}</dd>
              <dt>{card.labels.questions}</dt>
              <dd><ul className="lc-questions">{card.questions.map((q) => <li key={q}>{q}</li>)}</ul></dd>
              <dt>{card.labels.glossary}</dt>
              <dd><ul className="lc-glossary">{card.glossary.map((g) => <li key={g}>{g}</li>)}</ul></dd>
            </dl>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ already clicked? */

export function Help() {
  const { tr } = useT();
  return (
    <section className="sec help" id="help" aria-labelledby="help-h">
      <div className="wrap help-grid">
        <div className="help-copy">
          <Reveal as="h2" id="help-h">{tr(C.help.title)}</Reveal>
          <Reveal as="p" i={1} className="lead">{tr(C.help.lead)}</Reveal>
          <Reveal as="p" i={2}><a className="arrow" href="/check">{tr(C.help.checkLink)}</a></Reveal>
          <Reveal as="p" i={3} className="help-note">{tr(C.help.note)}</Reveal>
        </div>
        <ol className="help-steps">
          {C.help.steps.map((st, i) => (
            <Reveal as="li" i={i} key={i}>
              <h3>{tr(st.h)}</h3>
              <p>{tr(st.p)}</p>
            </Reveal>
          ))}
        </ol>
      </div>
    </section>
  );
}

export function Faq() {
  const { tr } = useT();
  return (
    <section className="sec faq" id="faq" aria-labelledby="faq-h">
      <div className="wrap faq-grid">
        <Reveal as="h2" id="faq-h">{tr(C.faq.title)}</Reveal>
        <div className="faq-list">
          {C.faq.items.map((it, i) => (
            <Reveal as="details" i={i} key={i}>
              <summary>{tr(it.q)}</summary>
              <p>{tr(it.a)}</p>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ method */

export function Method() {
  const { tr, lang } = useT();
  const ev = D.evaluation;
  const k = D.claims?.evaluation;
  const f = D.findings;
  const range = (ci) => (ci && !Number.isNaN(ci[0]) ? `${pct(ci[0])}–${pct(ci[1])}` : '');
  const rows = ev
    ? [
        ...(k?.baseline ? [{ name: 'baseline', precision: k.baseline.precision.value, recall: 1, ci: { precision: k.baseline.precision.ci95 } }] : []),
        ...ev.methods,
      ]
    : [];
  return (
    <section className="sec method" id="method" aria-labelledby="method-h">
      <div className="wrap">
        <div className="sec-head">
          <Reveal as="h2" id="method-h">{tr(C.method.title)}</Reveal>
          <Reveal as="p" i={1} className="lead">{tr(C.method.lead)}</Reveal>
        </div>
        <div className="method-grid">
          <Reveal className="method-eval">
            <h3>{tr(C.method.evalTitle)}</h3>
            {ev ? (
              <>
                <p>{C.method.evalText[lang](ev.sample, k?.labels?.humanLabelled ?? 0)}</p>
                <table>
                  <thead>
                    <tr><th scope="col">{tr(C.method.method)}</th><th scope="col">{tr(C.method.precision)}</th><th scope="col">{tr(C.method.recall)}</th></tr>
                  </thead>
                  <tbody>
                    {rows.map((m) => (
                      <tr key={m.name}>
                        <th scope="row">{METHOD_NAMES[m.name] ? tr(METHOD_NAMES[m.name]) : m.name}</th>
                        <td>{pct(m.precision)} <span className="ci">{range(m.ci?.precision)}</span></td>
                        <td>
                          {pct(m.recall)} <span className="ci">{range(m.ci?.recall)}</span>
                          {m.bounds?.recall && m.bounds.recall[0] !== m.bounds.recall[1] && <span className="ci">{C.method.bounds[lang](range(m.bounds.recall))}</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {k?.baseline && <p>{C.method.baselineNote[lang](pct(k.prevalence?.value ?? k.baseline.precision.value))}</p>}
                <p>{C.method.agreement[lang](pct(ev.agreement.percent), ev.agreement.kappa3.toFixed(2))}</p>
                <p>{C.method.control[lang](ev.control.flaggedByBaitline, ev.control.legitLabelled, pct(ev.control.falseAlarms?.ci?.[1]))}</p>
              </>
            ) : (
              <p>{tr(C.method.pending)}</p>
            )}
            {f && <p className="method-finding">{C.method.finding[lang](f)}</p>}
            <a className="arrow" href={`${REPO}/blob/main/docs/EVALUATION.md`} target="_blank" rel="noreferrer">{tr(C.method.docs)}</a>
          </Reveal>
          <Reveal i={1} className="method-rules">
            <h3>{tr(C.method.rulesTitle)}</h3>
            <ul>{C.method.rules.map((r, i) => <li key={i}>{tr(r)}</li>)}</ul>
            <h3>{tr(C.method.limitsTitle)}</h3>
            <ul>{C.method.limits.map((r, i) => <li key={i}>{tr(r)}</li>)}</ul>
            <figure className="method-photo">
              <Photo src="img/two-vertically-hung-ice-fishing-lures-elit.jpg" alt={lang === 'es' ? 'Dos pequeños señuelos metálicos colgados de su sedal' : 'Two small metal lures hanging from their lines'} w="1272" h="2494" />
            </figure>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ the parts lazy.jsx renders, by key */

// lazy.jsx keeps the order (it lays out a placeholder for each part before this chunk arrives).
export const PARTS = {
  how: Chain,
  band: IceBand,
  try: TryIt,
  blocklists: Blocklists,
  census: Census,
  extension: Extension,
  help: Help,
  schools: Schools,
  method: Method,
  faq: Faq,
  foot: Footer,
};

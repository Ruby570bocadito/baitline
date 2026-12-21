// The optional "Explain it to me": who it is for (three choices), a button, and the box with the explanation and the
// line that says an AI wrote it. Plain DOM, so the React home page (Explain.jsx) and the plain /check page share it; text
// is only ever set as text (no innerHTML), and nothing is styled inline, so the site's CSP holds. Styles: explain.css.
//
//   const ui = mountExplain(element, { lang: 'en', facts: { context: 'video', signals, offersDownload } });
//   ui.update({ lang: 'es' });             // the language changed: the words change, an explanation already shown goes
//   ui.update({ facts: newFacts });        // other facts: whatever was shown or asked for goes
//   ui.destroy();
//
// The request goes out only when the button is pressed, with the facts of facts.js (client.js).
import { COPY, ERROR_MESSAGE } from './copy.js';
import { LISTS, cleanFacts } from './facts.js';
import { requestExplanation } from './client.js';

let count = 0;

/** @param {string} tag @param {Record<string, string | boolean | undefined>} [attrs] @param {(Node | string | null)[]} kids */
function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false) continue;
    if (k === 'class') e.className = String(v);
    else e.setAttribute(k, v === true ? '' : String(v));
  }
  for (const k of kids) if (k != null) e.append(k);
  return e;
}

/**
 * @param {HTMLElement} root where it is drawn (its content is replaced)
 * @param {{ lang?: string, facts?: Record<string, any> | null, ageBand?: string, privacyHref?: string,
 *   request?: typeof requestExplanation }} [options]
 */
export function mountExplain(root, options = {}) {
  const id = `explain-${++count}`;
  const request = options.request ?? requestExplanation;
  const privacyHref = options.privacyHref ?? '/privacy.html';
  const state = {
    lang: options.lang === 'es' ? 'es' : 'en',
    facts: options.facts ?? null,
    ageBand: LISTS.ageBand.includes(options.ageBand ?? '') ? /** @type {string} */ (options.ageBand) : '13to17',
    /** @type {'idle' | 'busy' | 'done' | 'error'} */
    status: 'idle',
    /** @type {{ paragraphs: string[], steps: string[] } | null} */
    result: null,
    error: '',
    /** True after "switched off": asking again cannot help until the page is loaded again. */
    blocked: false,
  };
  /** @type {AbortController | null} */
  let pending = null;

  const legend = el('span', { class: 'explain-legend', id: `${id}-for` });
  const chips = LISTS.ageBand.map((band) => {
    const input = /** @type {HTMLInputElement} */ (el('input', { type: 'radio', class: 'explain-radio', name: `${id}-for`, value: band }));
    const text = el('span', { class: 'explain-chip-text' });
    input.addEventListener('change', () => {
      if (!input.checked || state.ageBand === band) return;
      state.ageBand = band;
      reset();
    });
    return { band, input, text, label: el('label', { class: 'explain-chip' }, input, text) };
  });
  const group = el('div', { class: 'explain-for', role: 'radiogroup', 'aria-labelledby': `${id}-for` }, legend, el('div', { class: 'explain-chips' }, ...chips.map((c) => c.label)));
  const button = /** @type {HTMLButtonElement} */ (el('button', { type: 'button', class: 'explain-go' }));
  const noteText = document.createTextNode('');
  const link = /** @type {HTMLAnchorElement} */ (el('a', { class: 'explain-privacy' }));
  const note = el('p', { class: 'explain-note' }, noteText, ' ', link);
  const status = el('p', { class: 'explain-status', role: 'status' });
  const out = el('div', { class: 'explain-out', role: 'region', tabindex: '-1', hidden: true });
  const box = el('div', { class: 'explain', 'data-state': 'idle' }, group, button, note, status, out);
  root.replaceChildren(box);

  const current = () => cleanFacts({ ...(state.facts ?? {}), lang: state.lang, ageBand: state.ageBand });
  const keyOf = () => JSON.stringify(current());

  function render(focusResult = false) {
    const c = COPY[/** @type {'en' | 'es'} */ (state.lang)];
    const facts = current();
    box.dataset.state = state.status;
    legend.textContent = c.ageLabel;
    for (const chip of chips) {
      chip.text.textContent = c.ages[/** @type {'under13' | '13to17' | 'adult'} */ (chip.band)];
      chip.input.checked = chip.band === state.ageBand;
    }
    const busy = state.status === 'busy';
    button.textContent = busy ? c.busy : c.button;
    // While it writes, the button keeps the focus (a disabled button would drop it): it only says it can't be pressed.
    button.disabled = state.blocked || !facts;
    if (busy) button.setAttribute('aria-disabled', 'true');
    else button.removeAttribute('aria-disabled');
    const answered = facts && ['ranIt', 'device', 'accounts', 'since'].some((k) => k in facts);
    noteText.data = facts?.context === 'file' ? (answered ? c.note.fileAnswers : c.note.file) : c.note.video;
    link.textContent = c.privacy;
    link.href = `${privacyHref}#${state.lang}-explain`;
    status.textContent = busy ? c.writing : state.status === 'error' ? c.errors[ERROR_MESSAGE[state.error] ?? 'generic'] : '';
    out.setAttribute('aria-label', c.outLabel);
    if (state.status === 'done' && state.result) {
      const parts = state.result.paragraphs.map((p) => el('p', {}, p));
      if (state.result.steps.length) parts.push(el('ol', { class: 'explain-steps' }, ...state.result.steps.map((s) => el('li', {}, s))));
      parts.push(el('p', { class: 'explain-by' }, c.by));
      out.replaceChildren(...parts);
      out.hidden = false;
      if (focusResult) out.focus();
    } else {
      out.hidden = true;
      out.replaceChildren();
    }
  }

  /** Forgets what was shown or asked for: the facts, the language or who it is for changed. */
  function reset() {
    pending?.abort();
    pending = null;
    state.status = 'idle';
    state.result = null;
    state.error = '';
    render();
  }

  async function ask() {
    const facts = current();
    if (!facts || state.status === 'busy' || state.blocked) return;
    pending?.abort();
    const mine = (pending = new AbortController());
    state.status = 'busy';
    state.result = null;
    state.error = '';
    render();
    const r = await request(facts, { signal: mine.signal });
    if (pending !== mine) return; // something changed meanwhile: this answer is for other facts
    pending = null;
    const hadFocus = document.activeElement === button;
    if (r.ok) {
      state.status = 'done';
      state.result = { paragraphs: r.paragraphs, steps: r.steps };
    } else {
      state.status = 'error';
      state.error = r.error;
      if (r.error === 'disabled') state.blocked = true;
    }
    render(r.ok && hadFocus);
  }
  button.addEventListener('click', ask);
  render();

  return {
    /** @param {{ lang?: string, facts?: Record<string, any> | null }} next */
    update(next = {}) {
      const before = keyOf();
      if (next.lang === 'en' || next.lang === 'es') state.lang = next.lang;
      if ('facts' in next) state.facts = next.facts ?? null;
      if (keyOf() !== before) reset();
    },
    destroy() {
      pending?.abort();
      pending = null;
      button.removeEventListener('click', ask);
      box.remove();
    },
  };
}

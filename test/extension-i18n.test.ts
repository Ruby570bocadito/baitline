// The extension's two languages: Chrome's rules for filling a message (extension/src/messages.ts), and the choice of
// language (extension/src/i18n.ts): English by default, Spanish when saved, followed at once when it changes. The rules
// are also compared with Chrome's own chrome.i18n.getMessage, case by case, in dev/e2e-extension.mjs.
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { compileBundle, expandPlaceholders, fileProblems, formatMessage, substitute, type MessageFile } from '../extension/src/messages.ts';

const EXT = join(import.meta.dirname, '..', 'extension');
const en = JSON.parse(readFileSync(join(EXT, '_locales', 'en', 'messages.json'), 'utf8'));
const es = JSON.parse(readFileSync(join(EXT, 'i18n', 'es.json'), 'utf8'));

// --- Chrome's rules -----------------------------------------------------------------------------------------------------

/** One message, loaded and asked for the way chrome.i18n.getMessage does it. */
const fill = (message: string, placeholders: MessageFile[string]['placeholders'] = undefined, subs: string[] = []) =>
  formatMessage(compileBundle({ m: { message, ...(placeholders ? { placeholders } : {}) } }), 'm', subs);

test('a named placeholder takes its content, and a $1 content takes the substitution', () => {
  assert.equal(fill('It goes through $HOST$.', { host: { content: '$1' } }, ['cutt.ly']), 'It goes through cutt.ly.');
  assert.equal(fill('A $Thing$ and a $thing$', { THING: { content: 'hook' } }), 'A hook and a hook', 'names in any case');
  assert.equal(fill('$SECOND$ then $FIRST$', { first: { content: '$1' }, second: { content: '$2' } }, ['a', 'b']), 'b then a', 'order changed');
  assert.equal(fill('Hello $1, $1 again', undefined, ['you']), 'Hello you, you again', '$1 straight in the message');
});

test('$$ is a dollar sign; $ before anything but a digit 1–9 or another $ is dropped with it; missing substitutions are empty', () => {
  assert.equal(fill('Costs $$5'), 'Costs $5');
  assert.equal(fill('$$$'), '$$', 'a $ followed by n more $ gives n');
  assert.equal(fill('$$1', undefined, ['x']), '$1', '$$1 is a dollar sign and a 1');
  assert.equal(fill('50$'), '50', 'a lone $ at the end');
  assert.equal(fill('a$0b c$x'), 'ab c', '$0 and $x');
  assert.throws(() => fill('a$0b$xc'), /\$0b\$ used but not defined/, 'but "$0b$" is a placeholder name');
  assert.equal(fill('$1 and $2', undefined, ['one']), 'one and ', 'no second substitution');
  assert.equal(fill('$9', undefined, ['1', '2', '3', '4', '5', '6', '7', '8', '9']), '9');
  assert.equal(fill('Hello $1', undefined, ['$2 $$']), 'Hello $2 $$', 'a substitution is put in as it is');
  assert.equal(fill('Price: $P$', { p: { content: 'US$$9' } }), 'Price: US$9', "a placeholder's content follows the same rules");
});

test('what Chrome refuses to load, and what it leaves alone', () => {
  assert.throws(() => expandPlaceholders('Hi $NAME$'), /\$NAME\$ used but not defined/);
  assert.throws(() => expandPlaceholders('$1$2'), /\$1\$ used but not defined/, 'between two $ is a name: "1"');
  assert.equal(expandPlaceholders('$1 and $2'), '$1 and $2', 'not a name (a space): left for the substitutions');
  assert.equal(expandPlaceholders('$a$b$', { a: { content: '[$b$]' } }), '[$b$]b$', 'the content put in is not scanned again');
  assert.deepEqual(fileProblems({ 'bad-name': { message: 'x' } }), ['"bad-name" is not a valid message name (ASCII letters, digits and "_")']);
  assert.deepEqual(fileProblems({ '@@ui_locale': { message: 'x' } }), [`"@@ui_locale" is reserved for Chrome's own messages`]);
  assert.deepEqual(fileProblems({ 'a@b': { message: 'An @ in a name: $P@Q$', placeholders: { 'p@q': { content: '$1' } } } }), [], 'Chrome loads an "@" inside a name');
  assert.equal(formatMessage(compileBundle({ 'a@b': { message: 'An @ in a name: $P@Q$', placeholders: { 'p@q': { content: '$1' } } } }), 'A@B', ['x']), 'An @ in a name: x');
  assert.deepEqual(fileProblems({ a: { description: 'no message' } }), ['"a" has no "message"']);
  assert.deepEqual(fileProblems({ a: { message: '$X$', placeholders: { x: { example: 'no content' } } } }), ['"a": placeholder "x" has no "content"']);
  assert.deepEqual(fileProblems([]), ['not an object of messages']);
  assert.throws(() => compileBundle({ a: { message: '$NOPE$' } }), /used but not defined/);
});

test('names of messages in any case, at most nine substitutions, nothing for an unknown message', () => {
  const bundle = compileBundle({ Greeting: { message: 'Hi $1' } });
  assert.equal(formatMessage(bundle, 'GREETING', ['you']), 'Hi you');
  assert.equal(formatMessage(bundle, 'greeting', Array(10).fill('x')), null, 'Chrome gives undefined for ten');
  assert.equal(formatMessage(bundle, 'nothing'), null, 'Chrome gives ""');
  assert.equal(substitute('$1$2$3', ['a', 'b']), 'ab');
});

test("both of Baitline's files load by Chrome's rules, and fill the same way in both languages", () => {
  assert.deepEqual(fileProblems(en), []);
  assert.deepEqual(fileProblems(es), []);
  const EN = compileBundle(en);
  const ES = compileBundle(es);
  assert.equal(formatMessage(EN, 'choiceFileHost', ['mediafire.com']), 'It downloads a file from mediafire.com, a file-sharing site where nobody checks what gets uploaded.');
  assert.equal(formatMessage(ES, 'choiceFileHost', ['mediafire.com']), 'Descarga un archivo de mediafire.com, una web para compartir archivos donde nadie revisa lo que se sube.');
  assert.equal(formatMessage(EN, 'quote', ['Password: …']), '“Password: …”');
  assert.equal(formatMessage(ES, 'quote', ['Password: …']), '«Password: …»');
  assert.equal(formatMessage(ES, 'popupCensus', ['21 dic 2026']), 'Lista del censo del 21 dic 2026');
  // The list joins two families of searches, each from its own last run: the popup gives both dates.
  assert.equal(formatMessage(EN, 'popupCensusBoth', ['Dec 22, 2026', 'Dec 23, 2026']), 'Census lists: free cheats Dec 22, 2026, other fake downloads Dec 23, 2026');
  assert.equal(formatMessage(ES, 'popupCensusBoth', ['22 dic 2026', '23 dic 2026']), 'Listas del censo: cheats gratis 22 dic 2026, otras descargas falsas 23 dic 2026');
});

// --- the choice of language -----------------------------------------------------------------------------------------------

/** chrome.storage as Chrome gives it to an extension: local storage and its onChanged event. */
const fake = {
  saved: {} as Record<string, unknown>,
  /** How the next reads behave. */
  read: 'normal' as 'normal' | 'fail' | 'hang',
  /** Reads that were held ('hang'), to answer later. */
  held: [] as ((items: Record<string, unknown>) => void)[],
  sets: 0,
  changed: new Set<(changes: Record<string, { oldValue?: unknown; newValue?: unknown }>, area: string) => void>(),
};
(globalThis as any).chrome = {
  storage: {
    local: {
      get: (key: string) => {
        if (fake.read === 'fail') return Promise.reject(new Error('Extension context invalidated.'));
        const items = key in fake.saved ? { [key]: fake.saved[key] } : {};
        if (fake.read === 'hang') return new Promise((resolve) => fake.held.push(() => resolve(items)));
        return Promise.resolve(items);
      },
      set: async (items: Record<string, unknown>) => {
        fake.sets++;
        const changes: Record<string, { oldValue?: unknown; newValue?: unknown }> = {};
        for (const [k, v] of Object.entries(items)) {
          changes[k] = { oldValue: fake.saved[k], newValue: v };
          fake.saved[k] = v;
        }
        for (const fn of fake.changed) fn(changes, 'local');
      },
    },
    onChanged: { addListener: (fn: any) => fake.changed.add(fn) },
  },
};
/** Another part of Baitline (the popup) saved a language: the event every script gets. */
const savedElsewhere = (lang: unknown, area = 'local') => {
  const changes = { lang: { oldValue: fake.saved.lang, newValue: lang } };
  fake.saved.lang = lang;
  for (const fn of fake.changed) fn(changes, area);
};
const i18n = await import('../extension/src/i18n.ts');
const { DEFAULT_LANGUAGE, LANGUAGE_KEY, LANGUAGE_NAMES, LANGUAGE_WAIT_MS, language, loadLanguage, onLanguageChange, saveLanguage, setLanguage, t, translate } = i18n;

function reset() {
  fake.saved = {};
  fake.read = 'normal';
  fake.held = [];
  fake.sets = 0;
  setLanguage('en');
}

test('English by default: nothing saved, or anything that is not a language Baitline speaks', async () => {
  reset();
  assert.equal(DEFAULT_LANGUAGE, 'en');
  assert.equal(LANGUAGE_KEY, 'lang');
  assert.equal(await loadLanguage(), 'en');
  assert.equal(t('bannerTitle'), 'Careful: this download can steal your accounts');
  for (const odd of ['fr', 'ES', 42, null, { lang: 'es' }]) {
    setLanguage('es');
    fake.saved.lang = odd;
    assert.equal(await loadLanguage(), 'en', JSON.stringify(odd));
  }
  assert.deepEqual(LANGUAGE_NAMES, { en: 'English', es: 'Español' }, 'each name in its own language');
});

test('a saved "es" turns every string to Spanish; translate() still gives either language', async () => {
  reset();
  fake.saved.lang = 'es';
  assert.equal(await loadLanguage(), 'es');
  assert.equal(language(), 'es');
  assert.equal(t('bannerTitle'), '¡Ojo! Esta descarga puede robarte las cuentas');
  assert.equal(t('lang'), 'es');
  assert.equal(t('choiceShortener', ['cutt.ly']), 'Pasa por cutt.ly, un acortador que esconde adónde lleva de verdad.');
  assert.equal(translate('en', 'popupLanguage'), 'Language');
  assert.equal(translate('es', 'popupLanguage'), 'Idioma');
  assert.equal(t('noSuchMessage'), 'noSuchMessage', 'an unknown key shows itself, as before');
});

test('no storage (outside the extension, or the extension was reloaded under the page): English at once', async () => {
  reset();
  fake.read = 'fail';
  const started = Date.now();
  assert.equal(await loadLanguage(), 'en');
  assert.ok(Date.now() - started < 200, 'no wait');
});

test('storage that does not answer: English after LANGUAGE_WAIT_MS; a late answer still applies, unless a newer choice came', async (ctx: TestContext) => {
  reset();
  assert.ok(LANGUAGE_WAIT_MS <= 1000, 'a delay nobody notices when storage works, and a short one when it does not');
  ctx.mock.timers.enable({ apis: ['setTimeout'] });
  fake.saved.lang = 'es';
  fake.read = 'hang';
  const heard: string[] = [];
  const stop = onLanguageChange((l) => heard.push(l));
  let loaded = loadLanguage();
  ctx.mock.timers.tick(LANGUAGE_WAIT_MS);
  assert.equal(await loaded, 'en', 'gives up waiting');
  fake.held.shift()?.({});
  await new Promise((r) => setImmediate(r));
  assert.equal(language(), 'es', 'the late answer is used');
  assert.deepEqual(heard, ['es'], 'and the scripts redraw');

  // The same, but the person chose English in the popup before the slow answer came: the choice wins.
  setLanguage('en');
  heard.length = 0;
  loaded = loadLanguage();
  ctx.mock.timers.tick(LANGUAGE_WAIT_MS);
  await loaded;
  savedElsewhere('en');
  fake.held.shift()?.({});
  await new Promise((r) => setImmediate(r));
  assert.equal(language(), 'en');
  assert.deepEqual(heard, []);
  stop();
});

test('a choice made in the popup reaches every script at once; nothing happens when nothing changes', async () => {
  reset();
  await loadLanguage();
  const heard: string[] = [];
  const stop = onLanguageChange((l) => heard.push(l));
  savedElsewhere('es');
  assert.equal(language(), 'es');
  assert.equal(t('choiceBack'), 'Volver al vídeo');
  savedElsewhere('es');
  savedElsewhere('fr', 'sync'); // another storage area: not Baitline's
  savedElsewhere('en');
  assert.deepEqual(heard, ['es', 'en']);
  delete fake.saved.lang;
  setLanguage('es');
  heard.length = 0;
  for (const fn of fake.changed) fn({ lang: { oldValue: 'es' } }, 'local'); // the setting removed: back to English
  assert.deepEqual(heard, ['en']);
  stop();
  savedElsewhere('es');
  assert.deepEqual(heard, ['en'], 'a stopped listener hears nothing more');
});

test('saveLanguage: this script changes at once, the choice is saved, and its own echo is not heard twice', async () => {
  reset();
  await loadLanguage();
  const heard: string[] = [];
  const stop = onLanguageChange((l) => heard.push(l));
  await saveLanguage('es');
  assert.equal(fake.saved.lang, 'es');
  assert.equal(fake.sets, 1);
  assert.deepEqual(heard, ['es']);
  await saveLanguage('en');
  assert.equal(fake.saved.lang, 'en');
  assert.deepEqual(heard, ['es', 'en']);
  stop();
});

test('a listener that throws does not stop the others', async () => {
  reset();
  const heard: string[] = [];
  const a = onLanguageChange(() => {
    throw new Error('boom');
  });
  const b = onLanguageChange((l) => heard.push(l));
  assert.equal(setLanguage('es'), true);
  assert.equal(setLanguage('es'), false, 'no change');
  assert.deepEqual(heard, ['es']);
  a();
  b();
});

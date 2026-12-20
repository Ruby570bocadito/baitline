// The first script of /demo, run in <head> before the page is drawn: it picks the language (lang-pick.js) and marks
// <html> with it, so the stylesheet shows the words of that language from the first paint (each text of the page is
// written in both, tagged data-l="en" or data-l="es"), and the page's other scripts, the extension's included, read
// the same choice. The title of each language waits in data-title-en and data-title-es.
import { pickLang, rememberLang } from './lang-pick.js';

const html = document.documentElement;
const lang = pickLang();
html.lang = lang;
html.dataset.lang = lang;
const title = html.dataset[lang === 'es' ? 'titleEs' : 'titleEn'];
if (title) document.title = title;
rememberLang(lang);

// The first script of the home page, run in <head> before anything is painted (as page-head.js is for /check, /demo and
// /week): it picks the language (../lang-pick.js) and marks <html> with it, so the stylesheet shows the words of that
// language from the first paint. The first screen is written in the HTML in both (first/html.mjs), each text tagged
// data-l="en" or data-l="es". The title, the description and the social tags follow; their Spanish waits on <html>.
import { pickLang, rememberLang } from '../lang-pick.js';

const html = document.documentElement;
const lang = pickLang();
html.lang = lang;
html.dataset.lang = lang;
html.classList.remove('no-js');
if (lang === 'es') {
  document.title = html.dataset.titleEs;
  const say = (selector, text) => document.querySelector(selector)?.setAttribute('content', text);
  say('meta[name="description"]', html.dataset.descriptionEs);
  say('meta[property="og:title"]', html.dataset.titleEs);
  say('meta[property="og:description"]', html.dataset.descriptionEs);
  say('meta[property="og:locale"]', 'es_ES');
}
rememberLang(lang);

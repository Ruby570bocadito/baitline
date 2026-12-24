// The first script of /app, run in <head> before the page is drawn: the language, as on every page (../page-head.js), and
// three marks on <html> that the stylesheet reads, so nothing jumps when page.js arrives:
//   data-at   answer   an app shared something with it, or the address asks for the questions (#asks): the answer's place
//             start    anything else
//   data-on   android, iphone or computer: how Baitline is put on it, or how it gets to the phone
//   data-as   app      opened from its icon or from the Share menu; page: a page of the browser
// And it names the manifest, the one in the page's language: written in the HTML, the browser would read the English one first.
import '../page-head.js';
import { MANIFEST, sharedIn } from './address.js';

const html = document.documentElement;
const link = document.createElement('link');
link.rel = 'manifest';
link.href = MANIFEST[html.lang === 'es' ? 'es' : 'en'];
document.head.append(link);
html.dataset.at = sharedIn(location.search) || location.hash === '#asks' ? 'answer' : 'start';
const touch = matchMedia('(hover: none) and (pointer: coarse)').matches;
// An iPad says it is a Mac; no Mac has a touch screen.
const apple = /iP(?:hone|ad|od)/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
html.dataset.on = apple ? 'iphone' : touch ? 'android' : 'computer';
html.dataset.as = matchMedia('(display-mode: standalone)').matches || /** @type {any} */ (navigator).standalone ? 'app' : 'page';

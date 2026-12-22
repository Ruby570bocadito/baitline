// The one script of /week, run in <head> before the sheet is drawn: it picks the language (each sheet is written in
// English and in Spanish, and the stylesheet shows the one marked on <html>), then wires the EN | ES switch and the
// print button. Without JavaScript the English sheet shows and prints, and the two buttons stay hidden.
import { pickLang, rememberLang } from '../lang-pick.js';

const html = document.documentElement;

function show(lang) {
  html.lang = lang;
  html.dataset.lang = lang;
  const title = html.dataset[lang === 'es' ? 'titleEs' : 'titleEn'];
  if (title) document.title = title;
  for (const b of document.querySelectorAll('[data-set-lang]')) b.setAttribute('aria-pressed', String(b.dataset.setLang === lang));
  // The sheet that shows is also the first in the page, for anything that reads it in order.
  const other = document.querySelector(`.sheet:not([data-l='${lang}'])`);
  other?.parentElement?.append(other);
}

const first = pickLang();
show(first);
rememberLang(first);

document.addEventListener('DOMContentLoaded', () => {
  show(html.dataset.lang);
  for (const b of document.querySelectorAll('[data-set-lang]')) {
    b.closest('[hidden]')?.removeAttribute('hidden');
    b.addEventListener('click', () => {
      rememberLang(b.dataset.setLang);
      show(b.dataset.setLang);
    });
  }
  for (const b of document.querySelectorAll('[data-print]')) {
    b.hidden = false;
    b.addEventListener('click', () => print());
  }
});

// The footer, with the photo credits. It sits at the very end of the page, so it travels in the lazy chunk with
// sections.jsx (which re-exports it) instead of in the first one.
import { useT } from './i18n.jsx';
import { C } from './content.js';
import { REPO } from './ui.jsx';
import credits from '../public/img/credits.json';

export function Footer() {
  const { tr } = useT();
  const photos = Object.values(credits.assets ?? credits).filter((c) => c && c.credit);
  return (
    <footer className="foot">
      <div className="wrap">
        <p className="foot-name">Baitline</p>
        <div className="foot-grid">
          <p>{tr(C.footer.made)}</p>
          <p>{tr(C.footer.ai)}</p>
          <p>
            <a href={REPO} target="_blank" rel="noreferrer">github.com/Ruby570bocadito/baitline</a>
            {' · '}
            <a href={`${REPO}/blob/main/LICENSE`} target="_blank" rel="noreferrer">{tr(C.footer.license)}</a>
            {' · '}
            <a href="privacy.html">{tr(C.footer.privacy)}</a>
          </p>
        </div>
        <p className="foot-credits">
          {tr(C.footer.photos)}:{' '}
          {photos.map((c, i) => (
            <span key={c.page ?? i}>
              {i > 0 && ' · '}
              <a href={c.page} target="_blank" rel="noreferrer">{c.credit}</a>
            </span>
          ))}
        </p>
      </div>
    </footer>
  );
}

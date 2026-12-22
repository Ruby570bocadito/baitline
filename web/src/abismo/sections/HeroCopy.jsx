// The words of the first screen. Also written into the HTML at build time, in both languages (first/screen.jsx), so they are
// painted before the script arrives and stay where they are when it does.
import { T } from '../copy.js';
import { useLang } from '../i18n.jsx';

const H = T.hero;

export function HeroCopy(props) {
  const { tr } = useLang();
  const h = tr(H.h);
  return (
    <div className="wrap hero-wrap" {...props}>
      <div className="hero-copy">
        <h1>{h[0]} <br />{h[1]}</h1>
        <p className="hero-sub">{tr(H.sub)}</p>
        <div className="actions">
          <a className="btn" href="#check">{tr(H.check)}</a>
          <a className="link" href="#extension">{tr(H.get)}</a>
        </div>
      </div>
    </div>
  );
}

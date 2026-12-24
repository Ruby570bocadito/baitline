import { iconPath } from '../../ask-icons.js';

/** The small picture of an ask, by its name in the repo's src/asks.ts. */
export function AskIcon({ name }) {
  return <svg className="ask-i" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d={iconPath(name)} /></svg>;
}

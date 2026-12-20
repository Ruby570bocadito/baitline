// Runs in the page's own world (manifest "world": "MAIN"), because the full description only exists in YouTube's
// player data: the description box on the page holds a truncated snippet until the user expands it.
// It reads the current video's id, title and description and hands them to the isolated content script as a string
// (objects do not cross between the two worlds). It makes no network requests and touches nothing else.

import { watchVideoId } from './youtube.ts';

const EVENT = 'baitline:video';

function readPlayer(): { id: string; title: string; description: string } | null {
  try {
    const player = document.querySelector('#movie_player') as (Element & { getPlayerResponse?: () => any }) | null;
    const details = player?.getPlayerResponse?.()?.videoDetails ?? (window as any).ytInitialPlayerResponse?.videoDetails;
    if (typeof details?.videoId !== 'string') return null;
    return { id: details.videoId, title: String(details.title ?? ''), description: String(details.shortDescription ?? '') };
  } catch {
    return null;
  }
}

// Each navigation starts a new round; a round still retrying for the previous video stops when the next one starts.
let round = 0;

function publish() {
  const mine = ++round;
  let tries = 0;
  const attempt = () => {
    if (mine !== round) return;
    const id = watchVideoId(location.href);
    if (!id) return;
    const data = readPlayer();
    // Right after a navigation the player can still hold the previous video: wait until the ids match (up to 10 s).
    if (!data || data.id !== id) {
      if (tries++ < 40) setTimeout(attempt, 250);
      return;
    }
    window.dispatchEvent(new CustomEvent(EVENT, { detail: JSON.stringify(data) }));
  };
  attempt();
}

document.addEventListener('yt-navigate-finish', publish);
// The content script asks again if it started after us.
window.addEventListener('baitline:ask', publish);
publish();

// Runs in the page's own world (manifest "world": "MAIN"), because the full description only exists in YouTube's
// player data: the description box on the page holds a truncated snippet until the user expands it.
// It reads the current video's id, title and description and hands them to the isolated content script as a string.
// It makes no network requests and touches nothing else.

const EVENT = 'baitline:video';

function currentId(): string | null {
  return new URL(location.href).searchParams.get('v');
}

function readPlayer(): { id: string; title: string; description: string } | null {
  const player = document.querySelector('#movie_player') as (Element & { getPlayerResponse?: () => any }) | null;
  const details = player?.getPlayerResponse?.()?.videoDetails ?? (window as any).ytInitialPlayerResponse?.videoDetails;
  if (!details?.videoId) return null;
  return { id: details.videoId, title: details.title ?? '', description: details.shortDescription ?? '' };
}

let sent = '';
let tries = 0;

function publish() {
  const id = currentId();
  if (!id) return;
  const data = readPlayer();
  // Right after a navigation the player can still hold the previous video: wait until the ids match.
  if (!data || data.id !== id) {
    if (tries++ < 25) setTimeout(publish, 200);
    return;
  }
  tries = 0;
  const payload = JSON.stringify(data);
  if (payload === sent) return;
  sent = payload;
  window.dispatchEvent(new CustomEvent(EVENT, { detail: payload }));
}

document.addEventListener('yt-navigate-finish', () => {
  tries = 0;
  publish();
});
// The content script asks again if it loaded after us.
window.addEventListener('baitline:ask', () => {
  sent = '';
  tries = 0;
  publish();
});
publish();

# Baitline for Chrome

Warns students on YouTube before they download a "free cheat", executor or Robux tool that is really malware that steals
accounts, right before the click. It scores the video's title and description on the device with the same eight signals
as the census (`src/signals.ts`), and it also knows the census list of live lures (`data/public/latest.json`, bundled at
build time as hashes: see below).

On a video with **two or more warning signs, or on the census list** (even when its title and description cannot be
read), it:

- shows a warning above the description: "Careful: this download can steal your accounts", what can be lost (Discord,
  Roblox, Epic and Steam accounts and items, passwords and cards saved in the browser, and the friends who get the
  same link), and up to three **quotes of this video's own lines** with why each one gives it away
  ("“Password: …” → the password is there so your antivirus can’t look inside"). No score, no "3 of 8". Esc or
  "I understand" folds it into one line;
- puts a note above the **pinned comment**, where lure videos often move the download link;
- **holds every click** (and middle click) on a link that leaves YouTube from the description or the pinned comment,
  folded warning or not, and shows a choice right by the link: where it really goes ("It downloads a file from
  mediafire.com, a file-sharing site…"), a big **Take me back** (it only closes the choice) and a small **Open anyway**,
  the only way through;
- shows a "!" badge on its toolbar button.

On a video with **exactly one warning sign** it shows a smaller amber note instead ("One warning sign. Be careful with
downloads here.", with the line that set it off) and holds nothing. The popup tells the state of the current tab, and
never calls a video safe: with no sign it says "No typical warning signs. That doesn’t make it safe."

Everything visible is in English and Spanish from Spain (`_locales/`), following the browser's language.

### Where the video's text comes from, and why a page script cannot hide a warning

`src/bridge.ts` reads YouTube's player data in the page's own world and hands the title and full description to the
content script; after 3 seconds without it, the content script reads them from the page. Any script on the page could
send a payload the same way, so for each visit to a video the first reading is kept, and a later payload (or the page's
own text) only replaces it when it finds **more** warning signs: a verdict once reached is never lowered, and a fake
clean payload sent before the real one is overruled by it. The census list is checked first and needs no text at all.

### The census list ships as hashes

`build.mjs` bundles `{ generatedAt, hashes }`: for each live lure, the first 16 hex characters of the SHA-256 of its
video id (`censusFrom()` in `src/census.ts`, which accepts `latest.json` with `liveLureHashes` or the older
`liveLureIds`). The content script hashes the open video's id the same way (`crypto.subtle`) and looks it up, so the
package names no video. The list also carries the hash of one made-up id, `bltTestLure`, which the offline fixture uses
for its census video (`dev/watch.html` names no real one). The popup shows the date of the list.

## Privacy and permissions

The extension makes **no network requests**, loads no remote code and collects nothing. `test/extension.test.ts`
fails if the code mentions `fetch`, `XMLHttpRequest`, `WebSocket`, `eval` or an unexpected address, or if the manifest
gains any permission.

It asks for **no extra permissions**, but it is not permission-free: Chrome lists its content scripts as "Read and change
your data on www.youtube.com". The popup says so: "No extra permissions: it only runs on youtube.com and sends nothing
anywhere."

| Asks for | Why |
|---|---|
| Content scripts on `https://www.youtube.com/*` (Chrome shows "Read and change your data on www.youtube.com") | Read the open video's title and description and show the warning on that page. |
| Nothing else | The popup asks the tab's own content script for its state, which needs no permission (no `tabs`, no `activeTab`, no `storage`, no host permissions). |

Store form, in short. **Single purpose:** warn about YouTube videos that look like malware lures before the student
clicks their download links. **Data use:** none collected, none transmitted. **Remote code:** none.

## Files

| Path | What it is |
|---|---|
| `src/bridge.ts` | Runs in the page's world and reads YouTube's player data (the full description), handing it over as a string. |
| `src/content.ts` | The warning, the caution note, the pinned-comment note and the choice by a held link. Selectors are listed at the top and all optional. |
| `src/logic.ts`, `src/census.ts`, `src/youtube.ts` | Pure decisions (state, readings, quotes, popup text, link targets, census hashes), unit-tested in Node. |
| `src/mark.ts` | The Baitline hook icon (the signal rules and their quoted spans live only in `src/signals.ts`). |
| `src/popup.ts`, `popup.html`, `popup.css` | The toolbar popup, in the site's palette and typefaces (bundled, OFL). |
| `src/background.ts` | Sets the per-tab badge and tooltip. |
| `icons/make-icons.mjs` | Draws `icons/icon{16,32,48,128}.png` from the hook of `web/public/favicon.svg`. |
| `build.mjs`, `pack.mjs`, `zip.mjs` | Build into `dist/`; write `dist-zip/baitline-extension-<version>.zip` for the store. |

## Build, try, test

```bash
npm run build:extension          # then chrome://extensions → Developer mode → Load unpacked → extension/
node extension/pack.mjs          # store zip in extension/dist-zip/ (checks the manifest first; same bytes every time)
node extension/icons/make-icons.mjs
npm test                         # includes test/extension.test.ts
node dev/serve.mjs               # http://localhost:4317/dev/watch.html (?lang=es), /dev/popups.html for every popup
node dev/e2e-extension.mjs       # the real extension in Chrome on the fixture, offline, English and Spanish
```

`dev/e2e-extension.mjs` loads the extension through the DevTools protocol and answers every request of the page
from this repository, so the fixture runs as `https://www.youtube.com/watch` and nothing is fetched from YouTube or any
lure (the fixture's links are made up, and the page cancels every link it is asked to open). It checks the warning and
its quotes, the held clicks and the choice (also with the warning folded), the caution note, the census video that
cannot be read, fake payloads sent before and after the real one, the badge and every popup state, in both languages.
Pass `--ext=<folder>` to check an unzipped store package instead of `extension/`.

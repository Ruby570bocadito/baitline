# Baitline for Chrome

Warns students on YouTube when a free-cheat video looks like bait for account-stealing malware, right before the click.
It scores the video's title and description on the device with the same eight signals as the census
(`src/signals.ts`), and also knows the census list of live lures (`data/public/latest.json`, bundled at build time).

On a lure video it:

- shows a warning above the description, with the signals it found (Esc or "I understand" folds it into one line);
- puts a note above the **pinned comment**, where lure videos often move the download link;
- holds the **first click** (or middle click) on any link that leaves YouTube from the description or the pinned
  comment, and says where the link really goes ("downloads from mediafire.com, a file-sharing site"); the second click
  opens it;
- shows a "!" badge on its toolbar button. The popup tells the state of the current tab.

Everything visible is in English and Spanish (`_locales/`), following the browser's language.

## Privacy and permissions

The extension makes **no network requests**, loads no remote code and collects nothing. `test/extension.test.ts`
fails if the code mentions `fetch`, `XMLHttpRequest`, `WebSocket`, `eval` or an unexpected address, or if the manifest
gains any permission.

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
| `src/content.ts` | The warning, the pinned-comment note and the held click. Selectors are listed at the top and all optional. |
| `src/logic.ts`, `src/youtube.ts` | Pure decisions (state, lists, popup text, link targets), unit-tested in Node. |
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

`dev/e2e-extension.mjs` loads the extension through the DevTools protocol and answers every request of the page from
this repository, so the fixture runs as `https://www.youtube.com/watch` and nothing is fetched from YouTube or any lure.
Pass `--ext=<folder>` to check an unzipped store package instead of `extension/`.

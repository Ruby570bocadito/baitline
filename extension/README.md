# Baitline for Chrome

Warns students on YouTube, right before the click, when a video pushes a "free cheat", executor or Robux download: the
bait commonly used to spread programs that steal accounts. It never checks a file. It scores the video's title and
description on the device with the census signals (`src/signals.ts`), and it also knows the census list of live lures,
free cheats and other fake downloads (`data/public/latest.json` and `latest-downloads.json`, bundled at build time as
hashes: see below).

On a video with **two or more warning signs, or on the census list** (even when its title and description cannot be
read), it:

- shows a warning above the description: "Careful: this download can steal your accounts" when the video offers a
  download (an archive password, a file host, a shortened link, a chat download, a link in a comment or a post, or a
  request to turn off the antivirus), and "Careful: videos like this are a common way to steal accounts" when it does not.
  The folded line, the toolbar tooltip and the popup follow the same rule. It also says what can be lost (Discord,
  Roblox, Epic and Steam accounts and items, passwords and cards saved in the browser, and the friends who get the
  same link), and up to three **quotes of this video's own lines** with why each one gives it away
  ("“Password: …” → the password is there so your antivirus can’t look inside"). No score, no "3 of 8". Esc or
  "I understand, hide this (links stay held)" folds it into one line;
- puts a note above the **pinned comment**, where lure videos often move the download link;
- **holds every click** (and middle click) on a link that leaves YouTube from the description or the pinned comment,
  folded warning or not, and shows a choice right by the link: where it really goes ("It downloads a file from
  mediafire.com, a file-sharing site…"), a big **Take me back** (it only closes the choice) and a small **Open anyway**,
  the only way through;
- shows a "!" badge on its toolbar button.

On a video with **exactly one warning sign** it shows a smaller note with a yellow edge instead ("One warning sign. Be
careful with downloads here.", with the line that set it off) and holds nothing. The popup tells the state of the current tab, and
never calls a video safe: with no sign it says "No typical warning signs. That doesn’t make it safe." On a lure it lists
three lines at most and says how many signs there are, so nothing in it needs scrolling; the warning on the page has them all.

### Tags on the lists, before a video is opened

On YouTube's search results, home feed and "up next", a video on the census list gets a small tag on its thumbnail:
"Baitline: lure in the census" (on a thumbnail too narrow for it, "Lure in the census" after Baitline's hook), named
for screen readers "Baitline: this video is on the census list of lure videos", in the language chosen. The list is
Baitline's own verdict on each video's full description, made by the census, so no new guess is made from titles: the
tag uses the same hashed keys as the open video's lookup (`src/census.ts`), and a video that is not on the list gets
nothing, whatever its title says.

`src/tags.ts` keeps it light: it runs on the content script's one MutationObserver (which also watches `href`, because
YouTube re-uses its list items for other videos), looks at the lists at most every 0.4 s while the page changes, hashes
each video id once, and touches nothing at all on a page without a listed video. The tag sits absolutely positioned on
the thumbnail's own box (its top left corner), so nothing on the page moves, and it lets every click through to
YouTube's link. Playlists, mixes and Shorts get no tag (the tag is about one video). No new permission, no network.
`dev/lists.html` (search results and home feed) and `dev/watch.html?next=on` ("up next") test it offline with made-up
ids; `dev/e2e-youtube.mjs` counts the tags on the results of a census search and on "up next" of each lure, read only.

### The look

It is the website's ("Abismo"): the prettiest light in the deep sea is a lure, and Baitline is the torch that shows what
holds it. Three colours, each with one job everywhere:

| Colour | Its job |
|---|---|
| Yellow `#FFCF3F` | **The bait**: the video's own words, the link being held, the tag, the edge of the one-sign note, the lamp of the hook |
| Coral `#FF7A6B` | **The trap**: the edge of the warning, the arrow to why each line gives it away, the "!" badge |
| White `#F2F6F7` | **Baitline**: what it says and its buttons, first of all the big "Take me back" |

- **On YouTube** (`content.css`): one panel of deep water, `#12303D`, the same on the light and dark themes, so it is
  always Baitline and never looks like a part of YouTube or an ad. YouTube's own font; nothing is loaded. The companion
  fish sits still in the corner of the warning (alarmed) and of the one-sign note (doubtful). The layout follows the width
  of the panel (container queries): reasons beside their quotes, or under them. The entrance is a fade of 0.3 s, none with
  reduced motion.
- **In the popup** (`popup.css`, `src/scene.ts`): the fish holds its light on what Baitline found in the tab. The
  anglerfish behind the bait on a lure; a bait on its line with one sign; only water without signs, where the fish keeps
  looking and never smiles, because no sign does not make a video safe; a video to open when there is none. The light
  opens with the popup and follows the pointer; with reduced motion it stands still.
- **The icons**: the hook with its lamp on a tile of water, drawn for each size from the one shape in `src/mark.ts`.
- Measured by `dev/e2e-extension.mjs` as the browser draws it, on both themes, on the lists and in every popup: the
  lowest contrast is 8.8:1 in a text and 8.3:1 in a button.

### Two languages, English by default

Everything visible is in English, whatever the browser's language, or in Spanish from Spain when the person chooses
"Español" in the toolbar popup ("English / Español", next to the name). The choice applies at once, with no reload: the
warning, the notes, an open held-link box (in place, focus kept), the popup and the toolbar tooltip of every tab follow
it. It is the one thing Baitline stores: `chrome.storage.local`, key `lang`, on the person's computer (the "storage"
permission, which shows no install warning). Nothing is sent.

- `_locales/en/messages.json` is the only locale Chrome sees, so the extension's name, description and default tooltip
  are English for everyone. `i18n/es.json` holds the Spanish, with the same keys and Chrome's placeholder format
  (`test/extension.test.ts` checks both files have exactly the same keys and placeholders).
- `build.mjs` bundles both files into the scripts (without the notes for translators) and stops if one breaks Chrome's
  rules. `src/i18n.ts` picks the bundle from the saved choice, and `src/messages.ts` fills a message exactly as
  `chrome.i18n.getMessage` does: `$name$` through its placeholder (any case), `$1`…`$9`, `$$`, the rest of `$x` dropped.
  `dev/e2e-extension.mjs` compares the two, case by case, with Chrome's own `chrome.i18n.getMessage`.
- The content script waits for the saved choice before it draws anything (a few milliseconds; at most 1 s if storage
  does not answer), so a Spanish reader never sees a flash of English; a click on a lure's link meanwhile waits too.

### Before the verdict, and while YouTube changes pages

- The content script starts with the page (`document_start`), so its click listener comes before any of the page's own.
  Until the open video's verdict is known (a fraction of a second, when the bridge answers), a click on a link that
  leaves YouTube from the description or the pinned comment **waits for it**: it goes through the moment the verdict is
  "clean" or "one sign", and gets the choice if the video is a lure, or if there is still no verdict after 4 seconds
  (Chrome lets a page open a tab for about 5 seconds after a click). A waiting link only shows the busy pointer.
- YouTube changes the address as soon as a navigation starts, but draws the next page only when its data arrives: on a
  slow connection the previous video's page, links and all, stays on screen under the new address for seconds. So both
  videos count: a click is held if either the video in the address or the one on screen (`drawnVideo()`, the video
  that `ytd-watch-flexy` shows) is a lure, waits while either verdict is unknown, and goes through only otherwise. Seen
  on youtube.com; `dev/watch.html` plays it with "Slow network".

### Where the video's text comes from, and why another script's payload cannot lower a verdict

`src/bridge.ts` reads YouTube's player data in the page's own world and hands the title and full description to the
content script; after 3 seconds without it, the content script reads them from the page. Any script on the page could
send a payload the same way, so for each visit to a video the first reading is kept, and a later payload (or the page's
own text) only replaces it when it finds **more** warning signs: a verdict once reached is never lowered, and a fake
clean payload sent before the real one is overruled by it. The census list is checked first and needs no text at all.
This protects the verdict, not the page: a hostile script on youtube.com could still hide the warning with its own CSS.

### The census list ships as hashes

`build.mjs` bundles `{ generatedAt, downloadsGeneratedAt, hashes }`: for each live lure of the last run of each family of
searches (the free cheats in `latest.json`, the other fake downloads in `latest-downloads.json` once they have run), the
first 16 hex characters of the SHA-256 of its video id, each once (`censusFrom()` in `src/census.ts`, which accepts a
file with `liveLureHashes` or the older `liveLureIds`). The content script hashes the open video's id the same way
(`crypto.subtle`) and looks it up, so the package holds no video id in the clear. It is a list of hashes, not of names: someone who reruns the same public searches
could match them to videos. The list also carries the hashes of a few made-up ids that the offline fixtures use:
`bltTestLure` for their census video (`TEST_VIDEO_ID`) and `bltTagLure1`–`3` for the videos their lists must tag
(`TEST_TAG_IDS`); `dev/watch.html` and `dev/lists.html` name no real one. The popup shows the date of the list, or both
dates once it joins the two families.

## Privacy and permissions

The extension makes **no network requests**, loads no remote code and collects nothing. `test/extension.test.ts`
fails if the code mentions `fetch`, `XMLHttpRequest`, `WebSocket`, `eval` or an unexpected address, or if the manifest
gains any permission but `storage`.

Its access to pages is its content scripts on www.youtube.com, and Chrome asks to allow them when it is installed
("Read and change your data on www.youtube.com"). So it never claims "no permissions"; the popup says: "It only runs on
youtube.com (Chrome asks you to allow that when you install it) and sends nothing anywhere."

| Asks for | Why |
|---|---|
| Content scripts on `https://www.youtube.com/*` (Chrome shows "Read and change your data on www.youtube.com") | Read the open video's title and description and show the warning on that page; read the video links of the search results, home feed and "up next" to tag the ones on the census list. |
| `storage` (no install warning) | Keep one setting on the computer, the language chosen in the popup (`chrome.storage.local`, key `lang`: `en` or `es`), so every part of Baitline shows it. Nothing else is stored and nothing is sent. |
| Nothing else | The popup asks the tab's own content script for its state, which needs no permission (no `tabs`, no `activeTab`, no host permissions). |

The privacy policy is `web/public/privacy.html` (https://baitline.vercel.app/privacy.html), in English and Spanish.

## Publishing on the Chrome Web Store

`store/` has the whole listing (`listing-en.md`: description, single purpose, permission justifications, remote code
and data-use answers), its Spanish text (`listing-es.md`), the screenshots and promo tiles (`store/images/`, made by
`node dev/store-shots.mjs` from the offline fixture, with the language chosen in the popup), and the checklist of what only the author can do in the developer
dashboard (`store/README.md`: the US$5 registration, the upload, the privacy policy URL). The store offers a listing
per locale of the package, and the package has only English, so the listing is in English and says the extension also
speaks Spanish.

## Limits

- **Right-click menu and dragging.** "Open link in new tab", "Copy link address" and the rest of the browser's
  right-click menu, and a link dragged to the tab strip or the address bar, do not pass through a click, so they are not
  held. Baitline leaves the browser's own menu alone on purpose: blocking it would be hostile.
- **Shorts.** Pages at `/shorts/<id>` get no warning. Since 31 August 2023 YouTube does not make links in Shorts
  descriptions or comments clickable; in the real-YouTube check, none of 14 census lures with links in their description
  was a Short (each `/shorts/` address turned into a watch page). A Short opened as a normal video (`/watch?v=`) gets
  the warning as usual.
- **Only the description and the pinned comment.** Links elsewhere (other comments, the channel's page, cards, end
  screens) are not held.
- **What it reads.** Only the title and description: it cannot see inside a download, and a lure that says nothing
  suspicious and is not on the census list gets no warning.
- **The census list** is as new as the installed version; it changes with the next version.
- **Other layouts.** YouTube tries layouts on some visitors. With no description under the title (it then lives in a
  side panel, seen once in December 2026), the warning goes under the channel row and the panel's links are held
  (`?layout=side` in `dev/watch.html`). Every selector is optional: if YouTube changes its markup, Baitline goes quiet
  instead of breaking the page.

## Files

| Path | What it is |
|---|---|
| `src/bridge.ts` | Runs in the page's world and reads YouTube's player data (the full description), handing it over as a string. |
| `src/content.ts` | The warning, the caution note, the pinned-comment note and the choice by a held link. Selectors are listed at the top and all optional. |
| `src/tags.ts` | The tags on the search results, home feed and "up next" for videos on the census list. |
| `src/logic.ts`, `src/census.ts`, `src/youtube.ts` | Pure decisions (state, readings, quotes, popup text, link targets, census hashes), unit-tested in Node. |
| `src/i18n.ts`, `src/messages.ts` | The language: the bundled words, the saved choice (`chrome.storage.local`), and Chrome's rules for filling a message. Unit-tested in Node (`test/extension-i18n.test.ts`). |
| `_locales/en/messages.json`, `i18n/es.json` | The words, in English (also Chrome's, for the manifest) and in Spanish. |
| `src/mark.ts` | The Baitline hook: the one set of numbers behind the mark on the page, in the popup and in the icons. |
| `src/fish.ts` | The companion fish and its five faces, as SVG elements (no markup is parsed). |
| `src/popup.ts`, `popup.html`, `popup.css` | The toolbar popup, with the choice of language. |
| `src/scene.ts`, `src/angler.ts` | The popup's picture: the fish, its light and what it finds. |
| `fonts/` | The popup's typeface, Google Sans Flex, cut to Latin (33 KB) with its licence (OFL). |
| `src/background.ts` | Sets the per-tab badge and tooltip, and the default tooltip, in the chosen language. |
| `icons/make-icons.mjs` | Draws `icons/icon{16,32,48,128}.png` from the hook of `src/mark.ts`. |
| `build.mjs`, `pack.mjs`, `zip.mjs` | Build into `dist/`; write `dist-zip/baitline-extension-<version>.zip` for the store. |
| `store/` | The Chrome Web Store listing, pictures and checklist (not part of the package). |

## Build, try, test

```bash
npm run build:extension          # then chrome://extensions → Developer mode → Load unpacked → extension/
node extension/pack.mjs          # store zip in extension/dist-zip/ (checks the manifest first; same bytes every time)
node extension/icons/make-icons.mjs
npm test                         # includes test/extension.test.ts and test/extension-i18n.test.ts
node dev/serve.mjs               # http://localhost:4317/dev/watch.html (EN | ES there, or in the popup preview), /dev/popups.html for every popup
node dev/e2e-extension.mjs       # the real extension in Chrome on the fixture, offline, English and Spanish
node dev/store-shots.mjs         # the store pictures in extension/store/images/, from the fixture, offline
node dev/e2e-youtube.mjs         # the real extension on real YouTube, read-only (your machine only, never in CI);
                                 # --lang=en,es for both languages, --theme=dark for YouTube's dark theme
```

`dev/e2e-extension.mjs` loads the extension through the DevTools protocol and answers every request of the page
from this repository, so the fixture runs as `https://www.youtube.com/watch` and nothing is fetched from YouTube or any
lure (the fixture's links are made up, and the page cancels every link it is asked to open). It checks the warning and
its quotes, the held clicks and the choice (also with the warning folded), the caution note, the census video that
cannot be read, fake payloads sent before and after the real one, the badge and every popup state, a slow navigation,
clicks made before the verdict and the side-panel layout, in both languages. Each run uses a browser in the other
language: in a Spanish Chrome the extension must be English (name, description, tooltip, page, popup) until "Español"
is chosen in the popup; then the warning, the notes, an open held-link box, the popup and the tooltips must turn Spanish
at once, with no reload, and back to English with the keyboard. In the Spanish run nothing may ever be drawn in English
first. It also measures the look: the contrast of every text and button Baitline shows (`dev/contrast.mjs`), the colours
of each box, and that the popup fits in Chrome's 600 px. The first run compares Chrome's own `chrome.i18n.getMessage` with
`src/messages.ts` on every rule and both files, through probe extensions it writes to a temporary folder. Pass `--ext=<folder>` to check an unzipped store
package instead of `extension/`.

`dev/e2e-youtube.mjs` checks the same things on **real YouTube**: a famous clean video and two live lures of the census,
picked at run time from the git-ignored `data/runs-private/` (never written down, never printed in full), plus YouTube's
own single-page navigation, in a Spanish Chrome: English by default, then "Español" chosen in the popup on a lure's page
(the warning, the note, an open held-link box and the tooltip turn Spanish with no reload), then English again. It
needs a network connection and the private census data, so it never runs in CI. It
cannot open anything from a description: every request of every tab and worker is paused before it is sent and only
YouTube's own hosts get through (never `youtube.com/redirect`, the way out of a description), other host names do not
resolve, any other connection goes to a proxy that refuses it, and downloads are denied. "Open anyway" is checked by
recording that the page tried to leave, and cancelling it there. The only clicks are YouTube's consent "Reject all", a
description's "…more", the links being held, Baitline's buttons, a related video and the YouTube logo, each one after
checking that nothing else (subscribe, like, comment, sign in) is under the pointer.

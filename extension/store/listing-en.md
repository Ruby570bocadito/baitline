# Chrome Web Store listing: English (default language)

Paste each block into the field of the developer dashboard named above it. The name and the short description are not
typed in the dashboard: Chrome reads them from the package (`extName` and `extDescription` in
`extension/_locales/en/messages.json`), and they are copied here only so the whole listing can be read in one place.
`test/extension.test.ts` checks that they match.

## Name (from the package)

```
Baitline
```

## Short description (from the package, at most 132 characters)

```
Flags YouTube videos that push free cheats, cracks or premium apps, the bait often used to steal accounts. Runs on your device.
```

## Detailed description (Store listing → Description)

```
Baitline warns you on YouTube when a video pushes a "free" cheat, executor, mod menu or Robux tool to download. Downloads like these are the bait commonly used to spread programs that steal Discord, Roblox, Epic and Steam accounts, and the passwords and cards saved in the browser.

How it works
• It reads the title and description of the YouTube video you open and looks for the warning signs the Baitline census uses: a download locked in a ZIP with a password, a request to turn off your antivirus, a link to a file-sharing site or hidden behind a link shortener, a promise that the cheat is "undetected".
• Two or more signs, or a video on the Baitline census list of lure videos: a warning above the description quotes the video's own lines and says why each one gives it away, and a note sits above the pinned comment. The warning talks about a download only when the video offers one.
• On those videos, every click on a link that leaves YouTube from the description or the pinned comment is held. A box by the link says where it really goes, with a big "Take me back" and a small "Open anyway". Hiding the warning does not release the links. You decide.
• One sign: a smaller note with a yellow edge, and nothing is held.
• Before you open anything: on search results, the home feed and "up next", a small "Baitline: lure in the census" tag marks each video that is on the Baitline census list.
• No sign: nothing on the page. The toolbar popup says "No typical warning signs. That doesn't make it safe." Baitline never calls a video safe.

What it does not do
• It never opens, downloads or checks a file: it reads what the video says about its download.
• It does not block YouTube, change what you watch or run on any other site.

Limits
• It works on YouTube video pages (youtube.com/watch). On Shorts, YouTube does not make the links in descriptions clickable.
• Links opened from the right-click menu ("Open link in new tab", "Copy link address") or dragged to another tab are not held: Baitline leaves the browser's own menu alone.
• The census list is packed into each version and is refreshed with the next one.

Privacy
• It only runs on youtube.com (Chrome asks you to allow that when you install it) and sends nothing anywhere. No account, no tracking, no analytics, no remote code.
• Everything is decided on your device. The census list ships inside the extension as short hashes of video ids. It is not a list of names, but someone who reruns the same public searches could match the hashes to videos.
• Privacy policy: https://baitline.vercel.app/privacy.html

In English, or in Spanish from Spain: choose "English" or "Español" in its toolbar popup. Free and open source (MIT license): https://github.com/Ruby570bocadito/baitline
```

## Category and language (Store listing)

- Category: **Privacy & Security** (or Tools, if that category is not offered).
- Language: **English**, the only one. The dashboard offers a listing for each locale of the package, and the package has
  only `_locales/en` (so Chrome shows the extension's name and description in English everywhere; its Spanish is chosen
  in the popup). `listing-es.md` is the same listing in Spanish, to read: it cannot be added as a second store language
  while the package has only English.

## Graphic assets (Store listing)

| Field | File |
|---|---|
| Store icon, 128×128 | `extension/icons/icon128.png` |
| Screenshots, 1280×800 (in this order) | `images/en-1-warning.png`, `images/en-2-held-link.png`, `images/en-3-popup.png` |
| Small promo tile, 440×280 | `images/en-promo-440x280.png` |

All are 24-bit PNG without transparency. `node dev/store-shots.mjs` makes them again from the offline fixture.

## Additional fields (Store listing)

- Homepage URL: `https://baitline.vercel.app`
- Support URL: `https://github.com/Ruby570bocadito/baitline/issues`
- Mature content: **No**.

## Single purpose (Privacy practices → Single purpose description)

```
Baitline warns people on YouTube video pages, before they click a download link, when the video pushes a fake download (a free cheat, a cracked program, "GTA 6 for PC", a premium app for free), the bait commonly used to spread programs that steal accounts.
```

## Permission justification (Privacy practices)

The manifest declares one permission, `storage`, and no `host_permissions`. Its access to pages is its content scripts on
`https://www.youtube.com/*`, which the dashboard lists as a host permission. One justification for each:

```
Host permission (https://www.youtube.com/*, from the content scripts): Baitline's scripts run only on www.youtube.com. On a video page they read the open video's title and description (from YouTube's player data and the page) to look for warning signs, show the warning on that page, and hold clicks on links that leave YouTube from the description or the pinned comment until the user chooses. On search results, the home feed and "up next" they read the video links to tag the videos on the census list. Nothing is read on any other site and nothing is sent anywhere. The toolbar popup asks the tab's own content script for its state, which needs no permission.
```

```
storage: Baitline saves one setting with chrome.storage.local, the language the user chooses in its toolbar popup ("English" or "Español"), so that the warning on the page, the popup and the toolbar tooltip show that language. Nothing else is stored, nothing is synced, and nothing is sent anywhere.
```

## Remote code (Privacy practices)

Choose **"No, I am not using remote code."**

```
All code is in the package. The extension makes no network requests, uses no eval, and loads no script, style or font from outside the package.
```

## Data usage (Privacy practices)

Google's user data FAQ asks extensions to disclose data they handle "even when data is processed or stored locally on a
user's device". Baitline reads one kind of data, on the device only:

- Tick **Website content** (the title and description of the YouTube video that is open, the address of a link
  clicked in its description or pinned comment, and the video links of the lists it tags). Nothing of it is stored after the tab is closed and nothing leaves the
  device. The one thing Baitline stores is a setting, the language chosen in its popup, which is none of the dashboard's
  types of user data.
- Leave every other type unticked: personally identifiable information, health, financial and payment information,
  authentication information, personal communications, location, web history, user activity.
- Tick the three certifications: no selling or transfer of user data to third parties; no use or transfer unrelated to
  the single purpose; no use or transfer to determine creditworthiness or for lending.

In short: **it collects nothing and sends nothing**; the only data it touches is the page it warns on, and only there.

## Privacy policy URL (Privacy practices)

```
https://baitline.vercel.app/privacy.html
```

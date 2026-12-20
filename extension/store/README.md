# Publishing Baitline on the Chrome Web Store

Everything the store asks for is in this folder; the steps below are the ones only the author can do, because they
need his Google account, a payment and his acceptance of Google's terms.

| File | What it is |
|---|---|
| `listing-en.md` | The listing in English (default language): name and short description (from the package), detailed description, category, assets, single purpose, permission justification, remote code, data usage, privacy policy URL. |
| `listing-es.md` | The same listing in Spanish (second language). |
| `images/{en,es}-1-warning.png`, `-2-held-link.png`, `-3-popup.png` | Screenshots, 1280×800, 24-bit PNG, three per language, in this order. |
| `images/{en,es}-promo-440x280.png` | Small promo tile, 440×280. |
| `../icons/icon128.png` | Store icon, 128×128. |
| `../dist-zip/baitline-extension-<version>.zip` | The package to upload (`node extension/pack.mjs`; not in git). |

The pictures are made from the offline fixture with the built extension: `npm run build:extension && node
dev/store-shots.mjs`. Make them again whenever the warning, the choice, the popup or their texts change.

## Checklist for the author

### Before
- [ ] The privacy policy is online: https://baitline.vercel.app/privacy.html opens and shows the English and Spanish
      text (it is `web/public/privacy.html`, published with the website).
- [ ] `npm test`, `npm run build:extension` and `node dev/e2e-extension.mjs` pass; `node dev/e2e-youtube.mjs` (on your
      machine, with the private census data) passes too.
- [ ] `node extension/pack.mjs` wrote `extension/dist-zip/baitline-extension-0.3.0.zip`. To check exactly what will
      ship: unzip it to a folder and run `node dev/e2e-extension.mjs --ext=<that folder>`.

### Developer account (once)
- [ ] Open the Chrome Web Store developer dashboard (https://chrome.google.com/webstore/devconsole) with the Google
      account that will own the listing. 2-Step Verification must be on for that account.
- [ ] Accept the developer agreement and pay the one-time **US$5 registration fee** with your own card. Nobody else can
      do this for you.
- [ ] Account tab: set the publisher name and verify the contact email (Google sends a link to it).
- [ ] Declare your trader status (an EU requirement): as a student publishing a free tool for no business, you are a
      **non-trader**; if that ever changes, the dashboard asks for the trader details.

### The item
- [ ] Items → **New item** → upload `baitline-extension-0.3.0.zip`.
- [ ] **Store listing** (English): paste the detailed description from `listing-en.md`; category; upload the store
      icon, the three English screenshots in order and the promo tile; homepage URL and support URL. Mature content: no.
- [ ] Add **Spanish** as a second language and paste `listing-es.md`, with the Spanish screenshots and tile. The name and
      the short description come from the package in each language.
- [ ] **Privacy practices**: single purpose, the host permission justification, "No, I am not using remote code", data
      usage (tick *Website content* only, and the three certifications), and the privacy policy URL — all in
      `listing-en.md`.
- [ ] **Distribution**: free; visibility *Public* (or *Unlisted* for a first private test); all regions.
- [ ] **Submit for review.** Google reviews every new item; it can take from a few days to a few weeks. You can choose to
      publish by hand after approval ("defer publishing").

### After approval
- [ ] Put the store link on the website ("Get the extension") and in the README, instead of "load unpacked".
- [ ] For each new version: raise `version` in `extension/manifest.json`, run `node extension/pack.mjs`, upload the new
      zip in the item's **Package** tab and submit it again. The census list inside the extension is as new as the last
      version you published.

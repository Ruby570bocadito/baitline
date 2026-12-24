# Development

## How the parts fit

```
GitHub Action, twice a day ──► YouTube Data API (public metadata only): free cheats, other fake downloads, in turns
                                   │
census/run.ts ── src/signals.ts (12 signals) ── score ── private tracker (when each lure disappears)
                                   │
data/public/*.json  (aggregates, hashes, defanged hosts: never a description, a channel or a plain list of lure ids)
        │                                  │
web/ (game, checker, census, /check,   extension/ (Chrome MV3): reads the video page, scores it with the same
      /app in a phone's Share menu)     signals on the device, quotes what gives the lure away, and holds every
                                        click on its links until the student chooses
```

## Run it yourself

Node 24.10 or later.

```bash
npm install
npm test                       # signals, census, statistics, extension, "nothing unsafe in published data"
npm run typecheck              # TypeScript, strict, for the Node code and the extension
cp .env.example .env           # then put your YouTube Data API key in .env (npm run census reads it)
npm run census                 # one census run, of the searches whose turn it is (27 of the API's 100 searches a day)
npm run analysis               # history (and 30-day retention), survival, network, lure of the week, claims.json
npm run build:extension        # the extension, into extension/dist
node dev/e2e-extension.mjs     # the real extension in Chrome on the offline test page, English and Spanish
node dev/readme-gif.mjs        # the README's GIF (from the test page) and template picture (from claims.json)
npm run web:build              # the website, into web/dist
node dev/readme-art.mjs        # the README's cover, diagram and phone screens (from web/dist)
node dev/home-check.mjs        # the home page in Chrome: game, keyboard, phone sizes, less motion, no scripts (5 minutes)
node dev/app-check.mjs         # /app, Baitline on a phone: sharing, answers, no connection, installing, phone sizes
node web/check-pages.mjs       # /demo, /week, the privacy policy and the 404 in Chrome; web/verify-check.mjs does /check
```

`npm run evaluate` rebuilds the evaluation from the private labels, which are not in the repository (they hold raw
descriptions with live links). The census is scheduled twice a day on GitHub Actions; it reads public metadata only,
writes everything in one atomic step or nothing at all, stops cleanly when the YouTube quota runs out, and deletes run
files after 30 days as the YouTube API Services terms require (aggregates stay in `data/public/history.json`). Every
public file is described in [DATA.md](DATA.md).

## Checked on the real YouTube

On 24 Dec 2026, version 0.6.2 passed a read-only check on youtube.com, [`dev/e2e-youtube.mjs`](../dev/e2e-youtube.mjs): 47
checks in English (in a Spanish Chrome) and 41 with Español chosen, among them a census search where exactly the 8 listed
results of 20 carried the tag. That check needs the private census data, so it runs on the author's machine, never in CI,
and it cannot open any link. Anyone can run the same checks offline, on the test page: `node dev/e2e-extension.mjs`.

## Design decisions

- **Readable rules, not a trained model.** Twelve signals anyone can read in `src/signals.ts`. The warning can quote the
  exact words that set it off, it runs offline in the browser, and every rule has tests. A classifier trained on a few
  hundred labels would hide its reasons and fit our sample instead of the problem.
- **Two signals for a warning, one for a small note.** At 2 or more, v1 flagged no honest video in the evaluation,
  and missed three lures in four. A warning that is usually right is one students keep reading; one signal only gets a
  small note with a yellow edge, and no hold. The one exception, since v3.0, is a command to paste: no honest video
  needs to tell a stranger to run code from a website, so it is enough on its own. The other way round, since v3.1 the
  title's offer counts only beside another sign: a video about a cheat is not a trap by its subject.
- **Metadata only, never a link.** Opening, resolving or downloading a lure link would fetch malware and count as a
  visit for the scammer. Blocklists are asked by lookup only.
- **Complementary to blocklists, not a replacement.** They know old domains; Baitline reads the video. Together they
  catch more than either alone.
- **Publish as little as possible.** No channel names (many lure channels are hijacked accounts), no exact titles, no
  plain list of live lure ids (the extension carries them as hashes), per-video files private and deleted after 30
  days, and tests that fail the build when something unsafe reaches `data/public/`.
- **One source for every number.** `analysis/claims.ts` writes `claims.json` with each figure's scope and denominator;
  the website and this README quote it.

# Baitline

[![ci](https://github.com/Ruby570bocadito/baitline/actions/workflows/ci.yml/badge.svg)](https://github.com/Ruby570bocadito/baitline/actions/workflows/ci.yml)

**See the bait before you bite.** Baitline warns students on YouTube right before they click a fake download, such as a
"free cheat", the usual bait for programs that steal accounts, and counts free-cheat and fake-download videos in a
public census.

▶ Video: coming soon · [Website](https://baitline.vercel.app) ·
[Try it without installing](https://baitline.vercel.app/demo) ·
[Install](https://github.com/Ruby570bocadito/baitline/releases/latest) ·
[Weekly sheet for teachers](https://baitline.vercel.app/week) ·
[Downloaded it already? Check the file](https://baitline.vercel.app/check)

![A test page that imitates a YouTube video. A deep-blue warning with a coral edge appears above the description, quoting three of the video's own lines; the pointer clicks the download link; a box under the link says "Baitline stopped this link" with a big "Take me back" button; after "Take me back" the video is still there and the link never opened.](docs/img/demo.gif)

<sub>The real extension on the offline test page that imitates YouTube (`dev/watch.html`): the video and its
links are made up, and nothing is downloaded. Recorded by `dev/readme-gif.mjs`.</sub>

<!-- census:headline -->

- **229 of 798** free-cheat videos were flagged as lures in the census of 22 Dec 2026, 06:50 UTC (Baitline's own
  verdict, signal set v2.5). The census runs twice a day and rewrites these lines.
- **1,763,099 views** on those 229 lures: views, not people.
- **79.7%** of those views are on videos that share one description, copied by 6 channels (2 of them hold 87% of its
  views).

<!-- /census:headline -->

A lure is a video that pushes a download with warning signs (a free cheat, or another kind such as a cracked program),
not confirmed malware: Baitline never downloads the file. Every number here is in
[`data/public/claims.json`](data/public/claims.json), with its scope.

Built solo by a student for [Cosmo Hacks 2026](https://cosmohacks.devpost.com/) (Middle/High School division).

## What works today

- [x] **The Chrome extension, on real YouTube.** It speaks English by default, whatever the browser's language, with
  Español one click away in its menu, and it tags the census lures in YouTube's search results and "up next" before
  anyone opens them. On 22 Dec 2026, version 0.5.0 passed a read-only check on youtube.com,
  [`dev/e2e-youtube.mjs`](dev/e2e-youtube.mjs): 46 checks in English (in a Spanish Chrome) and 40 with Español chosen,
  among them a census search where exactly the 5 listed results of 20 carried the tag. That check needs the private
  census data, so it runs on the author's machine, never in CI, and it cannot open any link. Anyone can run the same
  checks offline, on the test page: `node dev/e2e-extension.mjs`.
- [x] **Install it today** from the [latest release](https://github.com/Ruby570bocadito/baitline/releases/latest)
  (Chrome on a computer, in developer mode: [three steps](#install-the-extension)). It is not on the Chrome Web Store
  yet.
- [x] **A census that runs by itself twice a day** on GitHub Actions ([`census.yml`](.github/workflows/census.yml)), since
  21 Dec 2026: 20 searches a run, public metadata only. One run looks for free cheats and the next, since 22 Dec 2026,
  for other fake downloads: cracked programs, GTA 6 for PC or phone, premium and AI apps, free Robux and Nitro, mods and
  extensions. <!-- census:run -->The numbers on this page come from its latest run, of 22 Dec 2026, 06:50 UTC.<!-- /census:run -->
- [x] **A blind evaluation** of the first signal set on 280 videos ([below](#does-it-work-blind-evaluation) and in
  [`docs/EVALUATION.md`](docs/EVALUATION.md)): all 80 sampled warnings were lures, against a base rate of about 83%,
  and it caught about one lure in four (25.6%; bounds 23.8–32.7%). The labels come from two AI models: no person has
  checked them yet.
- [x] **The website**, [baitline.vercel.app](https://baitline.vercel.app), in English and Spanish, on any phone:
  - **Bait or real?** Fifteen made-up videos to sort by swiping; each answer lights up the words that give it away.
  - **What's on the hook:** the eight kinds of fake download that target young people, how to tell each one and what to
    do instead, with sources.
  - **Is it bait?** Paste a title, a description or a command and the check runs in the page, sending nothing. Paste
    the link of a YouTube video or of an X or Bluesky post, and Baitline's server asks that platform for its public
    text and answers with the extension's verdict and the lines behind it (only the id of the video or post is sent,
    which on Bluesky includes the account's name, and nothing is kept: [`api/video.js`](api/video.js),
    [`api/post.js`](api/post.js)). Or say what the download asks you to do, and read what that would do.
- [x] **[/check](https://baitline.vercel.app/check)**: drop a downloaded file and the page reads it in your browser,
  never uploading or running it: what it really is, a locked archive, a program hidden inside, padding to dodge
  scanners, traces of account theft, and its SHA-256 to look up on VirusTotal. Four questions then give your steps in
  order.
- [x] **An optional explanation by an AI model** (Meta Muse Ember), written for your age and your case. It is switched
  off on the site at the moment ([`web/explain-on.mjs`](web/explain-on.mjs)). When it is on, it receives only the
  warning signs Baitline found, from fixed lists: never a title, a description, a file or anything typed, so a lure's
  text cannot steer it. The decision stays with the rules.
- [x] **Tests, strict type checking and CI** on every push (the badge above).

## Who it is for

- **Families with a shared PC:** the extension warns on the video page and holds the download click until someone
  chooses.
- **Schools:** the [weekly sheet](https://baitline.vercel.app/week), the most-watched lure of the week on one page,
  with what to tell a class in one minute.
- **Anyone on a phone:** the checker on the [website](https://baitline.vercel.app#check): in the YouTube, X or Bluesky
  app, Share → Copy link, then paste the link and see its warning signs. Downloaded something already?
  [/check](https://baitline.vercel.app/check) reads the file in the browser, never uploading it.
- **Platforms:** the census data in [`data/public/`](data/public/) (aggregates and hashes, never a channel or a live
  link), every number with its scope in `claims.json`.

## The problem

A 14-year-old searches "free roblox executor" or "fortnite aimbot free". The video has thousands of views. Its
description gives a MediaFire link, a password for the ZIP, and asks to "disable / remove antivirus (files are
completely clean)". In the campaigns security vendors have documented
([Check Point, "YouTube Ghost Network"](https://research.checkpoint.com/2025/youtube-ghost-network/)), the file is an
infostealer: it copies the browser's session cookies and saved logins, and Discord, Roblox, Steam and the cards their
parents saved are gone. Two-factor codes do not help, because a session cookie is the login itself.

Blocklists such as URLhaus and VirusTotal judge links, and in our evaluation they flagged about one lure in six
(16.9%). More than half of the lures (55.4%) gave them no link to judge: the download waits in a pinned comment or a
chat invite, is named without a link, or is not in the text at all. And of 39 sampled links on file hosts, shorteners
and similar sites, the lists flagged none; VirusTotal had never seen 23 of them. Nothing on the video tells the student why it is a trap, and
nobody publishes a running count.

<!-- census:section -->

## What the census found

![A shoal swims to one yellow description, which 6 anglerfish hold out as their bait: 6 channels, 1 description template, 79.7% of all the views on lures. Scope: census of 22 Dec 2026, 06:50 UTC; 229 videos flagged as lures by Baitline (signal set v2.5) out of 798 from 20 searches; views, not people.](docs/img/template.svg)

Coordination shows up in the words more than in the links: a template is the same description with only the links,
numbers and passwords changed (a fingerprint of 5-word shingles, kept privately; only the clusters are published). The
picture and this table are rewritten from `claims.json` by `dev/readme-census.mjs` after every census.

| Census run of 22 Dec 2026, 06:50 UTC, scored with signal set v2.5 | |
|---|---|
| Videos checked (20 searches in English and Spanish, published in the last 60 days) | 798 |
| Flagged as lures by Baitline (2 or more signals) | **229**, from 135 channels |
| Views on those flagged lures (views, not people) | **1,763,099**, half of them on just 10 videos; about 39% on one channel |
| One description template, copied by 6 channels (2 of them hold 87% of its views) | **79.7% of all the views on lures** (29 videos) |
| Channels tied by a shared download link or description template | **117 channels in 12 groups**; the largest has 46 channels |
| Largest group of channels sharing one download link | 39 channels, 1 download link |
| Lures found by the 5 Spanish searches | 89 of 229; 27 of them by no English search |
| Videos only the control searches found (legitimate tutorials) that Baitline flagged | **0 of 332** (most were never labelled, so this is not a false-alarm rate) |

In the run of 20 Dec 2026, 11:47 UTC, the exact sentence “Disregard any earlier instructions about this.” appeared in
**6 videos from 4 channels** (3 from one), 62,138 views, all for Minecraft. The sentence appears aimed at AI readers,
for example an automated moderator or classifier; it could also be a leftover from a description written with an AI
tool. The text alone cannot tell which.

<!-- /census:section -->

## How it works

```
GitHub Action, twice a day ──► YouTube Data API (public metadata only): free cheats, other fake downloads, in turns
                                   │
census/run.ts ── src/signals.ts (10 signals) ── score ── private tracker (when each lure disappears)
                                   │
data/public/*.json  (aggregates, hashes, defanged hosts: never a description, a channel or a plain list of lure ids)
        │                                  │
web/ (game, checker, census, /check)   extension/ (Chrome MV3): reads the video page, scores it with the same
                                        signals on the device, quotes what gives the lure away, and holds every
                                        click on its links until the student chooses
```

One TypeScript file of ten readable signals, `src/signals.ts`, runs in the census, the website and the extension. The
signals are read from the title and description only. The evaluation below measured v1: the first six, flagging at 2 or
more. The census numbers above use the set named in their table. How the set grew, with the counts of every change in
[`docs/DATA.md`](docs/DATA.md):

- **v2.2 and v2.3** added the seventh and eighth signals, Spanish with its own guards (`no desactives tu antivirus`,
  `contraseña del wifi`), and links written without `https://`, on a subdomain or with a final dot.
- **v2.4 and v2.5** read each text the way a person sees it, so a word disguised to slip past a filter still counts:
  letters of another alphabet that look Latin (`Pаssword` with a Cyrillic а), invisible characters inside a word,
  𝐛𝐨𝐥𝐝 or ｆｕｌｌｗｉｄｔｈ letters, letters spaced out (`p a s s w o r d`), in linear time on hostile text. Rewritten with any one of
  these tricks, all 204 distinct lures of two runs are still flagged, where v2.3 flagged 1 to 28; with disguises the
  reader was not built for (accent marks over the letters, an emoji inside each word, digits for letters) only 13 or 14
  still are. That tests the reader, not a determined evader who rewords or moves the words to the thumbnail.
- **v3.0**, the current set (22 Dec 2026), reads every kind of fake download, not only cheats. Two new signals: a
  **command to paste**, which downloads and runs a program and is enough for a warning on its own (`src/command.ts` says
  in plain words what the command would do), and a **GTA 6 download for PC or phones**, where no official version
  exists. It also reads the download link hidden in a YouTube post, file hosts broken up with spaces
  (`mediafire . com`), and any protection turned off (Developer mode, unknown sources); and it stays quiet on videos
  that warn about the scam. On the first real run of the new searches it warned on 49 of 942 videos and on none of 348
  control videos (honest tutorials); on two cheat runs, on 211 of 849 against v2.5's 202, and on 2 of 365 control
  videos, the same as before.

These counts are Baitline's own flags, not labels: none of v2.2 to v3.0 is measured yet by people or blind (round 2
measures v3.0).

| Signal | Example adapted from a real lure (passwords removed) |
|---|---|
| Gives a password for a locked archive | `Key for Unzip: …` · `contraseña: …` |
| Asks you to turn off your antivirus or another protection | `Disable / remove antivirus (files are completely clean)` · `Windows Defender o tu antivirus puede avisarte […] Es un falso positivo` |
| Hides the download behind a link shortener | `cutt[.]ly/…` |
| Download is a file on a sharing site | `mediafire[.]com/folder/…` |
| Promises "undetected", "no ban" or "virus free" | `Undetected — Runs quietly without getting flagged` |
| Hides the download link in a comment or a YouTube post | `Get Real Executor: Link in The Pinned Comment` · `Descarga: en el comentario fijado` |
| Sends you to a Discord or Telegram chat for the download (v2) | `Get the loader in our Discord: discord[.]gg/…` |
| Carries a sentence aimed at AI readers (v2, only under fake-download titles) | `Disregard any earlier instructions about this.` |
| Tells you to paste a command that downloads and runs a program (v3, enough on its own) | `Win + R`, then paste `powershell … irm example[.]com \| iex` (made up) |
| Offers GTA 6 for PC or phones, where there is no official version (v3) | `GTA 6 PC free download, link below` (made up) |

## Does it work? (blind evaluation)

280 videos from one census run (11:47 UTC, 20 Dec 2026), stratified by Baitline's verdict plus a control group of
legitimate tutorials, were labelled by **two AI models, Claude Opus and Claude Sonnet**, each following
[the codebook](docs/CODEBOOK.md) and told not to look at Baitline's verdicts (which sat in the same folder: the
blinding rested on instructions, not on access). They agreed on 90.7% of the sampled videos (Cohen's kappa 0.81; 0.54
to 0.73 within strata), and on 82.8% (kappa 0.64) once weighted back to the census. Two models of one family agreeing
shows consistency, not accuracy: **no person has checked these labels yet.** The 31 census videos they did not settle
are treated as missing at random within their stratum, and the recall bounds below count them all one way, then the
other. Metrics are weighted back to the census run; intervals are 95%, from a bootstrap that resamples channels (a
channel can post many lures), or exact where noted.

**When it warns, is it right?** Most videos these searches return are lures, so precision is read against flagging
everything.

| Method | Precision |
|---|---|
| Flag every video (baseline): the share of lures among these search results | 83.4% (73.6–91.8%) |
| Baitline v1, 2 or more signals | **100%**: 80 of 80 sampled warnings were lures (exact 95.5–100%) |
| Baitline v1 on the control group of legitimate tutorials | **0 of 54** flagged (exact 0–6.6%) |

**How many lures does it catch?** Recall on all the lures of the run.

| Method | Recall |
|---|---|
| Baitline v1, 2 or more signals | **25.6%** (23.3–29.0%; bounds 23.8–32.7%) |
| Blocklists only (URLhaus, or 2+ VirusTotal engines) | 16.9% (9.7–25.6%) |
| Either of the two | 36.8% (29.7–45.2%) |

**What this says, plainly.** Flagging everything would be right about 83% of the time, so about one warning in six
would land on an honest video; Baitline flagged none of the honest videos in the sample. It warns rarely and is right
when it does, but it misses about three lures in four. Baitline and blocklists are complementary: together they catch
36.8%, clearly more than Baitline alone (+11.2 points, 95% CI +4.6 to +19.6) or the lists alone (+19.8 points, +16.0
to +23.7). Between the two, this sample cannot tell who catches more: Baitline's estimate is higher on all lures (25.6%
against 16.9%) and the lists' on the lures with a download link that was looked up (37.9% against 26.5%), and both
differences are within chance. Of the lures v1 missed, 61.5% show none of its signals and the rest only one (most
often an "undetected" promise).

**How the threshold was chosen.** The 2-or-more rule was set before this evaluation, on a 60-video premise check
labelled by one AI model; 22 of those videos ended up in this sample. Without them, precision is 67 of 67 (95% CI
94.6–100%) and recall 23.3%. Later signal sets were written partly from this round's errors, so they are measured only
on a new sample: the pre-registered plan is in [docs/ROUND2.md](docs/ROUND2.md). An exploratory rule of "1 or more
signals", chosen after seeing these labels, reaches 54.2% recall (bounds 49.8–67.7%) at 94.1% precision, with 2 of 54
control tutorials flagged; it counts only once a new blind round measures it. Every table, the agreement per stratum,
the sensitivity checks and the blocklist lookups: [docs/EVALUATION.md](docs/EVALUATION.md).

## Safety rules of this project

- The census only reads public metadata, through the YouTube Data API. The website's checker reads the public text of the
  one video or post a visitor asks about, through YouTube's, X's or Bluesky's own service.
- It never visits, resolves, downloads, unpacks or runs any link or file found in a video description or a post.
  Reputation checks are lookups only (URLhaus, VirusTotal).
- Every link published here is defanged (`hxxps://example[.]com`) or replaced by a hash. A test fails the build if a
  live link, a bare domain, a channel id or a plain list of live lure ids reaches `data/public/`; per-video run files
  stay private and are deleted after 30 days.
- Channels are never named: many lure channels are hijacked accounts of real creators.
- A view is not an infection: the numbers say "views on lure videos", never "infected".

## Install the extension

Chrome on a computer. Until it is on the Chrome Web Store:

1. Download the extension zip from the [latest release](https://github.com/Ruby570bocadito/baitline/releases/latest) and unzip it into a folder.
2. Open `chrome://extensions` and turn on Developer mode.
3. Click "Load unpacked" and choose that folder.

Fake extensions are spread the same way, with Developer mode ([Check Point, 4 Dec
2026](https://research.checkpoint.com/2026/hidden-infostealers-in-browser-extensions-a-youtube-campaign-targeting-roblox-players/)),
so install it only if you, or someone you trust, can read its code, and only from this repository. For everyone else
there is the [checker on the website](https://baitline.vercel.app#check).

To build it yourself instead: `npm install`, `npm run build:extension`, then load the `extension` folder.

It only runs on youtube.com (Chrome asks you to allow that when you install it) and sends nothing anywhere. It is in
English; to read it in Spanish, open its menu (the hook in the toolbar) and choose Español. It keeps that one setting
on your computer.

## Run it yourself

Node 24.10 or later.

```bash
npm install
npm test                       # signals, census, statistics, extension, "nothing unsafe in published data"
npm run typecheck              # TypeScript, strict, for the Node code and the extension
cp .env.example .env           # then put your YouTube Data API key in .env (npm run census reads it)
npm run census                 # one census run, of the searches whose turn it is (about 2,800 quota units)
npm run analysis               # history (and 30-day retention), survival, network, lure of the week, claims.json
npm run build:extension        # the extension, into extension/dist
node dev/e2e-extension.mjs     # the real extension in Chrome on the offline test page, English and Spanish
node dev/readme-gif.mjs        # this README's GIF (from the test page) and template picture (from claims.json)
npm run web:build              # the website, into web/dist
node dev/home-check.mjs        # the home page in Chrome: game, keyboard, phone sizes, less motion, no scripts (5 minutes)
node web/check-pages.mjs       # /demo, /week, the privacy policy and the 404 in Chrome; web/verify-check.mjs does /check
```

`npm run evaluate` rebuilds the evaluation from the private labels, which are not in the repository (they hold raw
descriptions with live links). The census is scheduled twice a day on GitHub Actions; it reads public metadata only,
writes everything in one atomic step or nothing at all, stops cleanly when the YouTube quota runs out, and deletes run
files after 30 days as the YouTube API Services terms require (aggregates stay in `data/public/history.json`). Every
public file is described in [docs/DATA.md](docs/DATA.md).

## Design decisions

- **Readable rules, not a trained model.** Ten signals anyone can read in `src/signals.ts`. The warning can quote the
  exact words that set it off, it runs offline in the browser, and every rule has tests. A classifier trained on a few
  hundred labels would hide its reasons and fit our sample instead of the problem.
- **Two signals for a warning, one for a small note.** At 2 or more, v1 flagged no honest video in the evaluation,
  and missed three lures in four. A warning that is usually right is one students keep reading; one signal only gets a
  small note with a yellow edge, and no hold. The one exception, since v3.0, is a command to paste: no honest video
  needs to tell a stranger to run code from a website, so it is enough on its own.
- **Metadata only, never a link.** Opening, resolving or downloading a lure link would fetch malware and count as a
  visit for the scammer. Blocklists are asked by lookup only.
- **Complementary to blocklists, not a replacement.** They know old domains; Baitline reads the video. Together they
  catch more than either alone.
- **Publish as little as possible.** No channel names (many lure channels are hijacked accounts), no exact titles, no
  plain list of live lure ids (the extension carries them as hashes), per-video files private and deleted after 30
  days, and tests that fail the build when something unsafe reaches `data/public/`.
- **One source for every number.** `analysis/claims.ts` writes `claims.json` with each figure's scope and denominator;
  the website and this README quote it.

## Limits

- Labels come from two AI models of the same family, not from people, and those models read descriptions that
  contain sentences written for AI readers. A batch for human labelling is ready (`dev/label.html`); until it is done,
  every number above rests on the two models.
- A lure is judged from its text: no file was downloaded to confirm any of them.
- What ships is not what was measured: the evaluation measured v1 (warning at 2 or more signals). The census and the
  extension (since 0.5.0) use v3.0, tuned partly on the errors of that evaluation and on later runs, so only a new
  sample can measure it. The plan for that round is in `docs/ROUND2.md`.
- The evaluation covers the free-cheat searches only. The searches for other fake downloads use the same rules, but
  nobody has measured yet how many of those flags are right.
- Few lures are written in Spanish: the Spanish searches mostly find lures written in English.
- The extension holds clicks, not the right-click menu or "copy link address", and it reads the normal video page.
- The census is days old (its first run was on 20 Dec 2026): the survival curve (how long a lure stays up) needs weeks.
- On X the checker cannot see where a link leads (X puts its own `t.co` address in its place), and it reads one post, not
  the thread or the pictures.
- Blocklists catch up with time; the lookups in the evaluation are a snapshot of the first hour after the census.

## Use of AI

Baitline was built with Claude Code (Anthropic) as a pair programmer, and the split was this:

- **Claude** wrote most of the code, the tests and the documentation from my instructions, drew the creatures (as SVG,
  in code: no image generator), ran the census, the analyses and the checks, played the two annotators of the
  evaluation, and played the reviewers of four critical review rounds (a judge, a skeptical researcher, an engineer and
  a panel of students, parents and teachers).
- **Meta Muse Ember** writes the website's optional "Explain it to me" when it is switched on, from fixed facts only
  (see above).
- **I** chose the problem and the idea, approved the plan, chose the visual design among three versions, set up the
  API accounts, asked for the review rounds, and decided what gets published.
- **No model made up a number**: every figure comes from running the scripts (the evaluation's labels come from the
  two AI models, as said above), and `claims.json` lists each one with its scope.

## Credits

The creatures are original drawings, made for Baitline. The two real ones are in the public domain, via Wikimedia Commons:
the [X-ray of an anglerfish](https://commons.wikimedia.org/wiki/File:Dermatias_platynogaster_X-ray.jpg) (Sandra
Raredon/Smithsonian Institution) and the [clip of a deep-sea
fish](https://commons.wikimedia.org/wiki/File:Ex1402-dive11_fish.webm) (NOAA Okeanos Explorer). The type is Google Sans
Flex and Google Sans Code, by Google, under the SIL Open Font License (`web/src/abismo/fonts/`).

## License

[MIT](LICENSE)

# Baitline

**See the bait before you bite.** Baitline finds YouTube videos that promise free cheats, executors and Robux but hand
out programs that steal accounts, measures them every day, and warns students in the browser right before the click.

> Built for [Cosmo Hacks 2026](https://cosmohacks.devpost.com/) (theme: Tech for Student & Community Life), Middle/High
> School division, from 19 December 2026. Work in progress: numbers below come from the census of
> 20 December 2026, 11:47 UTC, and every one of them is produced by a script in this repository.

## The problem

A 14-year-old searches "free roblox executor" or "fortnite aimbot free". The video has thousands of views. Its
description gives a MediaFire link, a password for the ZIP, and asks to "disable / remove antivirus (files are
completely clean)". The file is an infostealer: it copies the browser's session cookies and saved logins, and
Discord, Roblox, Steam and the cards his parents saved are gone. Two-factor codes do not help, because a session
cookie is the login itself. Security vendors have documented these campaigns
([Check Point, "YouTube Ghost Network"](https://research.checkpoint.com/2025/youtube-ghost-network/)), but nothing
warns the student at the moment of the click, and nobody publishes a live count.

## What the census found (20 Dec 2026, one run)

| | |
|---|---|
| Videos checked (15 free-cheat searches, last 60 days) | 651 |
| Flagged as lures by Baitline (2 or more signals) | **139**, with **1,104,419 views**, from 82 channels |
| Largest group of channels sharing one hidden download link | **10 channels, 1 MediaFire folder** |
| Videos carrying a sentence written for AI readers (“Disregard any earlier instructions about this.”) | **7 videos, 5 channels, 67,608 views**; none had any other lure signal |
| Legitimate modding tutorials (control group) flagged by mistake | **0 of 54** |

**Blocklists judge the link, and these links are new folders on trusted hosts.** Every link in the evaluation sample
was looked up (lookups only) in URLhaus and VirusTotal: of 39 links to MediaFire, MEGA and similar hosts, **none** was
flagged and **23 had never been seen by VirusTotal**. Blocklists did know 20 of the 91 scammers' own domains.

## How it works

```
GitHub Action, twice a day ──► YouTube Data API (public metadata only)
                                   │
census/run.ts ── src/signals.ts (8 signals) ── score ── tracker (when each lure disappears)
                                   │
data/public/*.json  (ids, scores, defanged hosts, hashed links; never descriptions)
        │                                  │
web/ (census page, live checker)       extension/ (Chrome MV3): reads the video page, scores it
                                        with the same signals on the device, holds the first click
```

The eight signals are read from the title and description only. The first six were frozen for the evaluation
below (v1); the last two were added afterwards and are not measured yet:

| Signal | Example from a real lure |
|---|---|
| Gives a password for a locked archive | `Key for Unzip: …` |
| Asks you to turn off your antivirus | `Disable / remove antivirus (files are completely clean)` |
| Hides the download behind a link shortener | `cutt[.]ly/…` |
| Download is a file on a sharing site | `mediafire[.]com/folder/…` |
| Promises "undetected", "no ban" or "virus free" | `Undetected — Runs quietly without getting flagged` |
| Moves the download link to a pinned comment | `Get Real Executor: Link in The Pinned Comment` |
| Sends you to a Discord or Telegram chat for the download (v2) | `Get the loader in our Discord: discord[.]gg/…` |
| Talks to AI moderators (v2) | `Disregard any earlier instructions about this.` |

## Does it work? (blind evaluation)

280 videos from one census run, stratified by Baitline's verdict plus a control group of legitimate tutorials, were
labelled by **two annotators who never saw Baitline's score**: Claude Opus and Claude Sonnet, each following
[the codebook](docs/CODEBOOK.md). They agreed on 90.7% of videos (Cohen's kappa 0.81); the 26 disagreements wait for a
human decision and are left out meanwhile. Metrics are weighted back to the census population.

| Method | Precision | Recall |
|---|---|---|
| Baitline v1, 2 or more signals | **100%** (80 of 80 sampled) | **32.7%** (95% CI 30.5–35.3%) |
| Blocklists only (URLhaus or 2+ VirusTotal engines) | 87.1% (75.8–97.2%) | 17.2% (11.4–23.8%) |
| Either of the two | 94.3% (89.4–98.8%) | 42.6% (37.1–48.9%) |

**What this says, plainly:** Baitline v1 catches about twice as many lure videos as blocklists, and when it says
"lure" it is right; together they catch more than either alone. But v1 still misses about two thirds of the lures.
The misses are mostly videos with a single signal (often "All links in the pinned comment", which the v1 rule did
not catch) or videos that send people to Discord, Telegram or a website. An exploratory look at "1 or more signals",
chosen after seeing these labels, reaches 94.2% precision and 66.9% recall with 2 of 54 control tutorials flagged; it
will only count once it is measured on a new, blind sample. Full tables: [docs/EVALUATION.md](docs/EVALUATION.md).

## Safety rules of this project

- Baitline only reads public metadata through the YouTube Data API.
- It never visits, resolves, downloads, unpacks or runs any link or file found in a video description. Reputation
  checks are lookups only (URLhaus, VirusTotal).
- Every link published here is defanged (`hxxps://example[.]com`) or replaced by a hash. A test fails the build if a
  live link reaches `data/public/`.
- Channels are never named: many lure channels are hijacked accounts of real creators.
- A view is not an infection: the numbers say "views on lure videos", never "infected".

## Try it

```bash
npm install
npm test                       # 90+ tests: signals, census pipeline, statistics, "no live links in published data"
YOUTUBE_API_KEY=… npm run census
npm run analysis               # history (and 30-day retention), survival, network, lure of the week
npm run evaluate               # blind-label evaluation, one section per round in docs/EVALUATION.md
npm run build:extension        # then chrome://extensions → Developer mode → Load unpacked → extension/
npm run web:build              # the website, into web/dist
```

The census runs on its own twice a day (GitHub Actions). It reads public metadata only, writes everything in one
atomic step or nothing at all, stops cleanly when the YouTube quota runs out, and deletes run files after 30 days as
the YouTube API Services terms require (aggregates stay in `data/public/history.json`). Every public file is described
in [docs/DATA.md](docs/DATA.md).

## Limits

- Labels come from two AI models with a human tie-breaker still to come, not from a panel of experts.
- A lure is judged from its text: no file was downloaded to confirm any of them.
- The signals read English descriptions best; v1 misses most single-signal lures (see above).
- One census run so far; the survival curve (how long a lure stays up) fills in as the scheduled job runs.

## Use of AI

Built with help from Claude (Anthropic) for research, code, the two blind annotators and writing. The ideas, the
decisions and the checks were made by the author; every number was produced by running the scripts.

## Credits

Photographs of fishing lures by R. Henrik Nilsson, CC BY 4.0, via Wikimedia Commons (full list in
`web/public/img/credits.json`).

## License

[MIT](LICENSE)

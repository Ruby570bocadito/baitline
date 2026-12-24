# Data

What Baitline keeps, where and for how long, and what it publishes in `data/public/`: which script writes each file,
what every field means, and what is never published. Everything here is produced by a script; nothing is typed by hand.

## Rules for every published file

- **Public metadata only**, read through the YouTube Data API. No link from a description is ever visited, resolved
  or downloaded.
- **No live link and no bare domain.** In the private run files a download link is reduced to its defanged host
  (`mediafire[.]com`) plus `key`, the first 16 hex characters of the SHA-256 of the normalised link: enough to see that
  eight channels share one folder, never enough to open it. In titles, full links and every dotted host-like token are
  defanged, whatever their ending (`krnl[.]gg`, `bait-site[.]click`, `evil[.]com` written with a look-alike dot `。`,
  bare IP addresses); a fixed list of endings would always miss the next one. The price is that `ft.Broke` also becomes
  `ft[.]Broke`.
- **No vendor, no link key.** Public files name a download host only when it is a generic one: a file host, a link
  shortener or locker, or a chat that `src/signals.ts` lists (MediaFire, MEGA, Google Drive, cutt.ly, Linkvertise,
  Discord...), and then by that host's own name (`download9999.mediafire.com` is `mediafire[.]com`). Any other host,
  such as a cheat vendor's own site, is published as `other site`, so the data never advertises one. Link keys are not
  published at all: the hash of a vendor's home page could be guessed.
- **No exact numbers for one video, channel or link.** Views that describe a single video, channel or shared link are
  rounded to two significant figures (16,008 → 16,000) and dates cut to the day; each file that does so says it
  (`rounding`). An exact count, or a publication time to the second, is unique to one video in a run. Totals over a
  whole run (`viewsOnLures`, the history) stay exact, except in a run with fewer than 5 lures, where they are rounded
  too (over one lure, the total is its exact views). The counts by topic of the downloads family need at least 5 videos,
  and their views at least 5 lures (see `latest-downloads.json`). The lure of the week goes further (an order of
  magnitude, a week or coarser: see `week.json`), and a single channel gets a share of the views to two decimals at
  most: never its views and never its number of videos. In a run with as many lures as lure channels each channel has one
  lure, so not even that share is given: with the total public, it would be the views of one video.
- **No description**, ever.
- **No channel.** No channel id and no name is published: many lure channels are hijacked accounts of real creators.
  Inside one run a channel is a key, an HMAC-SHA-256 of its id under a random salt made for that run and never stored:
  it groups the run's videos by channel (shared links, the network) but cannot be reversed or matched across runs. The
  tracker keeps no channel at all.
- **No per-video run file** in `data/public/` or in git: every video a census saw lives only in the git-ignored
  `data/runs-private/` (see "Where the data lives").
- **No title, nor its words in their order.** An exact title typed into YouTube leads a student straight to the video,
  and so did the first redacted titles (8 of 12 words kept in order, with the day and the views: a date-filtered search
  found the video). The lure of the week's `redactedTitle` is now a category line built only from fixed word lists
  ("Roblox executor · free · 2026"), never from the title's own words.
- **No video id of a census video.** Live lures appear only as hashes of their ids (`liveLureHashes` in `latest.json`
  and `latest-downloads.json`, for the browser extension), and so do the lures of the report experiment (`censusKeys` in
  `reports.json`, sorted and without their batch, so the removal cohort can leave them out). The tracker, which follows
  every lure by its video id (the census needs the ids to ask YouTube which lures are still up), is a list of where the
  live lures are: it stays in the git-ignored `data/runs-private/`, and `data/public/` gets only its aggregates
  (`latest.json`, `survival.json`).
- **What the hashes do and do not hide.** A `liveLureHashes` entry is the first 16 hex characters of the SHA-256 of a
  video id, with no secret, because the extension must check the open video offline. It keeps the list from being read
  at a glance, not from someone who reruns the census's public searches and hashes the ids they return (a reviewer
  matched 139 of 168 hashes that way). Such a person finds the same videos with the searches alone, and the scorer is
  open too. A secret salt would break the extension's offline check, and a shorter hash would make it warn on
  unrelated videos. The honest alternative is to ship no list at all and rely on the extension's own on-device scoring
  of the page.
- **Every number says which rules produced it.** Run files, tracker entries, history lines and `latest.json` record the
  signal set (`SIGNAL_SET` in `src/signals.ts`: `v1`, `v2`, `v2.1`, `v2.2`, `v2.3`, `v2.4`, `v2.5`, `v3.0`, `v3.1`, `v3.2`, `v3.3`). Data
  from before 20 Dec 2026 (runs `2026-12-20T1135` and `2026-12-20T1147`, the tracker entries of that day, and `latest.json`
  of `2026-12-20T1147`) carried no set; all of it was scored with the six v1 signals, so the scripts record it as `v1`.
- **Every number says which searches produced it.** Run files, history lines, `latest.json` and `claims.json` record
  the query set (`QUERY_SET` in `census/query-set.ts`: `q1`, `q1.1`, `q2`; see "Searches and quota"). A change of
  searches changes what the counts mean exactly like a change of rules. The two runs of 20 Dec 2026 morning carried no
  query set; the scripts name it from the lists of searches their run files hold (`q1` and `q1.1`).
- **Every number says which family of searches produced it.** Since 22 Dec 2026 the census has two (`FAMILIES` in
  `census/families.ts`), one per run, in turns: `cheats` (free cheats, executors and Robux) and `downloads` (the other
  fake downloads that target young people). Run files, tracker entries, history lines and the summaries record it as
  `family`; whatever records none is from before that day, and all of that is `cheats`. The two are never added up,
  compared as one trend or joined in one file's counts: they are what different searches return, and one video can be in
  both.
- **What was wrong is said where it was published.** When some of a run's flags turn out to be mistakes,
  `analysis/corrections.ts` records how many of how many read again, or "at least" how many when the second is not known.
  The run's line in `history.json` keeps its counts, with the correction beside it for good; `claims.json` carries it
  while that run is the last of its family, with the numbers it takes back, if any, at `null`; and the README and the
  website say it. It names no video.
- **Fields are added, not renamed.** On 20 Dec 2026 some were removed or replaced for privacy; they are listed in
  "Changes of 20 Dec 2026" below. `web/sync-data.mjs` and `extension/build.mjs` read these files.
- **Atomic writes**: each file is written to a temporary file and renamed into place, so nobody reads half a file.
  A census writes its run file, the tracker and the summary of its family (`latest.json` or `latest-downloads.json`)
  only after every API call succeeded; a failed run changes nothing, so its family goes again next.

`test/published-data.test.ts` fails the build if a file in `data/public/` holds an `http(s)://` link, a bare domain (a
dotted host-like token with any ending; the only exceptions are the repository's own file names such as
`2026-12-20T1147.json`, paths such as `docs/CODEBOOK.md`, and references to fields of its own data such as
`evaluation.precision`), a `description` or `channelId` field, anything shaped like a channel id, a run file, a
`tracker.json`, the video id of any video in the run files or the tracker of `data/runs-private/` (checked whenever that
folder is on the machine), a `videos` map keyed by video ids, a plain list of live lure ids, a host that is neither a
generic file host or shortener nor `other site` (in a `host` field, a `hosts` list or any defanged host in a text), a
shared link with a key, a lure of the week with a title (exact or redacted: only a category line from the fixed lists
passes), a video id or a hash of it, views, a day of publication, a publication period finer than the week, or a card
that fewer census videos share than its own `traceability.minimum`, a network node with an id that is not an ordinal or
a channel node with views, exact views in any cluster, or a history line without a signal set. It also checks that the
private tracker, when present, holds no channel or title and no views it could no longer refresh; that `removals.json`
and `reports.json` hold counts only (no `id`, `videos`, `items`, `title`, `url`, `link`, `channel`, `channelKey`,
`seed`, `nonce` or `observations` field anywhere, and counts that add up), with `reports.json` naming its lures only as
sorted census keys and its plan only by a SHA-256; and that no copy of the report experiment's private checklist or plan
sits in the repository and no file in it (outside `data/raw/` and `data/runs-private/`) links to a census video. The
same checks also run on what the real pipeline and analysis publish for a made-up census of both families
(`test/helpers/made-up-census.ts`), so the files of the downloads family were held to them before its first run.
`test/query-set.test.ts` fails if a history line has no query set or a change of query set is missing from
`querySetChanges`, and `test/workflow.test.ts` if the census workflow loses one of its safety rules (pinned actions, no
git credentials, `main` only, private files cached and backed up only as gpg files, the backup restored only from this
workflow's own runs).

## Where the data lives

| Place | In git | Published | Holds | Kept |
|---|---|---|---|---|
| `data/public/` | yes | yes (repository and website) | aggregates and the other files below; no video id of a census video | for good |
| `data/runs-private/` | no (git-ignored) | no | one run file per census (every video it saw), `tracker.json` (every lure followed, of both families, by video id) and `removal-cohort.json` (one run's videos followed 28 days, by video id, with that run's salted channel key) | run files 30 days after the run; the tracker as long as the cache lives, its views dropped after 30 days without refresh; the cohort until 30 days after its last refresh |
| GitHub Actions cache `runs-private-gpg-<run id>-<attempt>` | no | no | `data/runs-private/` as a tarball encrypted with gpg (AES-256) under the `RUNS_CACHE_PASSPHRASE` secret, carried from one census to the next | replaced after every census, older caches deleted; evicted by GitHub after 7 days without a census |
| GitHub Actions artifact `runs-private-backup` | no | no | the same, encrypted the same way, without run files older than 16 days: the backup for an evicted cache | 14 days; older backups deleted after each upload |
| `data/raw/` | no (git-ignored) | no | raw exports (`BAITLINE_RAW=1`) with defanged descriptions and the raw links; the labelling rounds; `reports/plan.json`, the report experiment's list (by video id, with each channel's salted key from the plan run, never a channel id), its seed, nonce and committed document, and its checks | see Retention |
| `../entrega/privado/denuncias.md`, outside the repository | no | no | the report experiment's printable checklist, with the links the author opens to report each lure | deleted with `data/raw/reports/` |

`data/public/runs/` held the run files before 20 Dec 2026. It is git-ignored now so that no run file can be committed
again, and the files and their history were removed from the repository; the two runs of 20 Dec 2026 were moved,
unchanged, to `data/runs-private/` on the author's machine.

`data/public/tracker.json` was published until 20 Dec 2026; it moved to `data/runs-private/tracker.json` because its
ids, with `removedAt: null`, listed where the live lures were.

A cache is not published, but it is not secret either: any workflow of this repository can restore it, including one
added by a pull request from a fork once its workflows run. An artifact of a public repository is even less private:
any signed-in GitHub user can download it. So the Action only ever caches or uploads the private files encrypted (see
"The GitHub Action and its cache"): whoever downloads the tarball never receives the `RUNS_CACHE_PASSPHRASE` secret
that opens it. Run files, the tracker and the removal cohort also hold no description, no raw link and no channel id,
only what the analysis needs: defanged titles, signals and scores, views and dates, channel keys salted per run, and
hashed links (the cohort: ids, groups, dates, the drawing run's channel key and the report experiment's marks).

## Who writes what

| File | Written by | When |
|---|---|---|
| `data/runs-private/<stamp>.json` | `census/run.ts` | every census (GitHub Action, about twice a day) |
| `data/runs-private/tracker.json` (private) | `census/run.ts`; `analysis/history.ts` applies the retention | every census |
| `latest.json` (the cheats family), `latest-downloads.json` (the downloads family) | `census/run.ts`; `analysis/history.ts` brings an older `latest.json` to the current form | every census, the summary of the family it searched; the other one stays as its own last run left it |
| `data/runs-private/removal-cohort.json` (private) | `census/run.ts` (the first cheats census that finds none draws it; every census of either family in the next 28 days refreshes it); `analysis/history.ts` deletes it 30 days after its last refresh | every census |
| `survival.json`, `removals.json` | `analysis/survival.ts` (both families in `survival.json`; `removals.json` only when there is a removal cohort) | after every census |
| `reports.json` (and `claims.json`, rebuilt by `analysis/claims.ts` right after) | `analysis/reports.ts`, from the private plan in `data/raw/reports/` | by hand: when the plan is drawn, a batch is recorded or a check is made |
| `network.json`, `network-downloads.json` | `analysis/network.ts`, each from the newest run of its family (the second once the downloads family has run) | after every census |
| `history.json` (+ retention of run files, of the tracker's views and first-flag views, and of the removal cohort; fills missing `published` and `firstViews` in the tracker) | `analysis/history.ts` | after every census, also when the census is skipped |
| `week.json` | `analysis/week.ts`, from the cheats runs and lures only | after every census |
| `evaluation.json`, `evaluation-round-<n>.json` | `analysis/evaluate.ts` | by hand, after a labelling round |
| `reputation.json`, `reputation-round-<n>.json` | `analysis/reputation.ts` | by hand (URLhaus and VirusTotal lookups) |
| `findings.json` | `analysis/findings.ts` | by hand |
| `claims.json` | `analysis/claims.ts` (see below), and nothing else: the census Action, an evaluation and `analysis/reports.ts` run it (commit `reports.json` and `claims.json` together, never while a census is running) | after every census (last step of the analysis), and after an evaluation |

`census/run.ts` exits with **0** when done, **1** when it failed and wrote nothing, and **2** when the YouTube API
quota ran out (nothing written; the quota resets at midnight Pacific time). Network errors, timeouts, rate limits and
5xx answers are retried with exponential backoff first. Without `YOUTUBE_API_KEY` the Action skips the census with a
warning; it still runs the analysis and the tests, but commits nothing and leaves the private cache alone.

## The GitHub Action and its cache

`.github/workflows/census.yml`, twice a day, never two at once (`concurrency`), on `main` only (a manual run on another
branch would push data there and save a cache that deletes `main`'s). GitHub delays and drops scheduled runs, so a light
job looks every two hours and a census runs only when the newest run of either family (`generatedAt` of `latest.json` and
`latest-downloads.json`) is 11 hours old or more:

**Two secrets, created by the author** (Settings → Secrets and variables → Actions; nobody else can, and no file in the
repository holds them):

- `YOUTUBE_API_KEY`: a YouTube Data API v3 key, restricted to that API.
- `RUNS_CACHE_PASSPHRASE`: a long random passphrase that encrypts the private files in the cache, for example
  `openssl rand -base64 48 | gh secret set RUNS_CACHE_PASSPHRASE`. Without it the Action never restores or saves a
  cache (a warning says so) and every census starts a new tracker. Changing it makes the cached files unreadable: the
  next census starts a new tracker, as after a lost cache.

Each run:

1. If both secrets exist, restores the newest cache whose key starts with `runs-private-gpg-` (none on the first run),
   decrypts it with gpg and unpacks `data/runs-private/` (run files, tracker, removal cohort). A cache that does not
   decrypt (wrong passphrase, damaged file) is never unpacked. When there is no usable cache (missing or not
   decryptable), it restores the newest backup instead (step 6), and only one uploaded by a scheduled or manual run of
   this workflow on `main` of this repository (at most 3 are tried): a pull request's workflow can upload an artifact
   under any name, and such an artifact is never even downloaded. A backup that does not decrypt is never unpacked
   either. With neither, the census starts a new tracker and a new removal cohort.
2. Runs the census (skipped without the API key), of the family whose last run is older (see "Searches and quota"), then
   `history.ts` (history lines and the 30-day retention first), `survival.ts`, `network.ts`, `week.ts`, and last
   `claims.ts`, which rebuilds `claims.json` from the files the others just wrote. Each copes with an empty or missing
   `data/runs-private/` and with missing files.
3. `npm test`. Nothing is installed: the census, the analysis and the tests use only Node's standard library and the
   repository's own files.
4. Commits `data/public/` only, and only after a census: an analysis on no fresh data never overwrites the published
   numbers. The checkout keeps no credentials; the token reaches git in this step only.
5. After a census whose commit succeeded, packs `data/runs-private/` into a tarball, encrypts it with
   `gpg --symmetric --cipher-algo AES256` under `RUNS_CACHE_PASSPHRASE` and saves it under a new key,
   `runs-private-gpg-<run id>-<attempt>` (cache keys cannot be overwritten), then deletes every older `runs-private-`
   cache (encrypted or of the older, unencrypted form), so no copy of an expired run file outlives the retention. This
   needs `actions: write`. A cache that no census refreshes is evicted by GitHub after 7 days.
6. In the same step it packs a second tarball, the backup: the same files without the run files older than 16 days
   (by the run's own name), encrypted the same way, uploaded as the workflow artifact `runs-private-backup` with a
   retention of 14 days (`actions/upload-artifact`, stored as is), and every older backup is deleted once the new one
   exists. Kept 14 days at most, no run file in it outlives its 30 days, and no plain tarball ever leaves the runner.
   The backup only matters if the census stops for more than 7 days (the cache is evicted) and starts again within 14.

The actions it uses are pinned to full commit SHAs. `.github/workflows/ci.yml` runs the tests, the type check and the
builds on every push to `main` and every pull request, with a read-only token and no secrets.

**If the cache is lost** (evicted after 7 days without a census, deleted by hand, or no longer decryptable) and no
backup is left (none from the last 14 days, or none that decrypts), the run files, the tracker and the removal cohort
are gone:

- The next census starts a new tracker and records when (`startedAt`). Every lure it finds is first seen again then,
  and lures removed meanwhile are never known. `latest.json`, `latest-downloads.json` and `survival.json` say since when
  the lures behind their numbers have been followed (`trackingSince`, each family since its own first run in the new
  tracker); the survival curves start again from those dates.
- The next cheats census also draws a new removal cohort; `removals.json` keeps the last summary of the lost one under
  `earlier`.
- `history.json` keeps every line: it holds only aggregates and lives in git.
- Until a census runs again, the Action commits nothing, so every published file stays as it is. Run by hand without
  the private files, the scripts keep `survival.json`, and `network.json` and `week.json` while less than 30 days old
  (then the last two are emptied), and rebuild `claims.json` from what is there.

## Searches and quota

There are two families of searches, and each census run does one: the one whose last run is older, read from
`latest.json` and `latest-downloads.json` (`nextFamily` in `census/families.ts`). So they take turns, about one run a day
each; a family that never ran goes first, a run that GitHub delays or drops is simply made next, and a failed run wrote
nothing, so its family goes again. Every run, of either family, scores its videos with the same rules, searches the last
60 days, and refreshes the lures of both families and the removal cohort.

| Family | Searches for | Census searches | Control searches |
|---|---|---|---|
| `cheats` | free cheats, executors and Robux | `census/queries.json` | `census/control-queries.json` |
| `downloads` | other fake downloads, by topic | `census/downloads-queries.json` | `census/downloads-control-queries.json` |

The control searches are honest videos that share words and subjects with the lures (tutorials, reviews, official
features); their videos are scored but never counted in the census. `census/query-set.ts` names every pair of lists each
family has used, with the reason and the first run:

| Query set | Family | First run | Census searches | Control searches | Why |
|---|---|---|---|---|---|
| `q1` | `cheats` | `2026-12-20T1135` | 15 English | none | the first census |
| `q1.1` | `cheats` | `2026-12-20T1147` | the same 15 | 5 English | the control group began |
| `q2` | `cheats` | `2026-12-20T1529` | the 15 + 5 Spanish | the 5 + 2 Spanish | Spanish premise check of 20 Dec 2026 |
| `d1` | `downloads` | `2026-12-22T2133` | 15 English + 5 Spanish | 5 English + 2 Spanish | the downloads family begins, 22 Dec 2026 |

The Spanish census searches of `q2` are `executor roblox gratis`, `hack fortnite gratis descargar`,
`mod menu gta 5 gratis pc`, `cheat valorant gratis` and `hack minecraft descargar gratis`; the Spanish control searches
are `como instalar mods en minecraft` and `tutorial roblox studio español`. Of the 8 Spanish searches tried that day,
these five found lures the English searches had not found; `descargar executor roblox`, `script blox fruits gratis` and
`robux gratis generador` found none (the last one returns honest warnings and official offers). On the first `q2` run,
120 of the 766 census videos and 30 of the 189 lures were found only by a Spanish search; 27 of those 30 lures are
written in English (the same templates, reached by a Spanish search).

The searches of `d1` are worded as the documented offers of six kinds of fake download that reach young people. A search
has a topic, the kind's id:

| Topic | Census searches | Control searches | Documented by (checked on 22 Dec 2026) |
|---|---|---|---|
| `cracked-programs` | `photoshop crack free download`, `fl studio crack free download`, `windows 11 activator free`, `descargar photoshop gratis crack` | `photoshop tutorial for beginners`, `tutorial fl studio español` | [Check Point, 23 Oct 2025](https://research.checkpoint.com/2025/youtube-ghost-network/) (Photoshop and FL Studio, its most-watched malicious videos); [INCIBE-CERT, 15 Jan 2026](https://www.incibe.es/en/incibe-cert/publications/cybersecurity-highlights/international-cooperation-halts-global-malware-campaign-distributed-kmsauto) (a Windows and Office activator) |
| `gta-6-fake-versions` | `gta 6 pc free download`, `gta 6 apk download android`, `gta 6 beta download`, `descargar gta 6 para movil gratis` | `gta 6 review ps5` | [Huntress, 10 Dec 2026](https://www.huntress.com/blog/gta-vi-malware) (PC versions on YouTube); [ESET, 13 Nov 2026](https://www.eset.com/blog/en/home-topics/cybersecurity-protection/gta-vi-isnt-out-yet-scams-full-swing/) (an APK). The game is out on PS5 and Xbox Series only |
| `premium-apps` | `spotify premium apk free`, `capcut pro free download`, `netflix premium apk free`, `capcut pro gratis descargar` | `capcut tutorial for beginners` | [Kaspersky, 23 Sep 2024](https://www.kaspersky.com/blog/necro-infects-android-users/52201/) (a modified Spotify); [McAfee, 7 Oct 2026](https://www.mcafee.com/blogs/other-blogs/mcafee-labs/malicious-apps-google-play-store-adware-campaign/) (apps that copy CapCut or Netflix) |
| `fake-ai-apps` | `free ai video generator download`, `ai photo to video app free` | `how to use chatgpt for school` | [Mandiant, 27 May 2025](https://cloud.google.com/blog/topics/threat-intelligence/cybercriminals-weaponize-fake-ai-websites) and [Morphisec, 8 May 2025](https://www.morphisec.com/blog/new-noodlophile-stealer-fake-ai-video-generation-platforms/) (mostly on Facebook) |
| `free-robux-nitro` | `free robux giveaway`, `free discord nitro generator`, `free v bucks generator`, `pavos gratis generador` | `como canjear tarjeta regalo roblox` | [ESET, 22 Sep 2026](https://www.eset.com/blog/en/home-topics/family-safety-online/looking-for-free-robux-heres-whats-real-whats-scam/) (giveaways and generators); [Discord](https://discord.com/safety/securing-your-discord-account) (free Nitro) |
| `fake-mods-extensions` | `roblox chrome extension free`, `mods minecraft descargar gratis` | `how to install minecraft mods curseforge` | [Check Point, 4 Dec 2026](https://research.checkpoint.com/2026/hidden-infostealers-in-browser-extensions-a-youtube-campaign-targeting-roblox-players/) (extensions for Roblox players on YouTube) and [18 Jun 2025](https://research.checkpoint.com/2025/minecraft-mod-malware-stargazers/) (Minecraft mods) |

None is a search of the cheats family, so the two families stay apart, but one video can answer searches of both. Free
Robux is searched as a giveaway: `q2` already has the Robux generator, and `robux gratis generador` had found no lure on
20 Dec 2026. Nobody has labelled what these searches return: the evaluation covers the free-cheat searches only.

**To change a list**, edit the JSON file and add a new set at the end of its family's in `QUERY_SETS` of
`census/query-set.ts`, and name it in `CURRENT_SET`: a new number before the dot when the census searches change (or one
moves to another topic), after the dot when only the control searches change. `test/query-set.test.ts` fails while the
lists and the newest set of their family disagree, and when a day's runs would not fit in the day's searches (below). A
run made with lists that no set names records `x-<fingerprint>`, never a borrowed name.

**The country.** YouTube answers a search differently by country and, when the question names none, by the place of the
machine that asks. On 22 Dec 2026 six of the downloads searches were asked from Spain twice within two minutes, once
without a country and once as from the United States: of the 50 videos of each answer, between 7 and 43 were the same.
So every search now names one, `regionCode=US` (`SEARCH_REGION` in `census/lib.ts`): a run sees the same from GitHub's
machines and from anyone's computer, and its files record it in `region`. Runs with `region` `null` or absent named
none: the three of 20 Dec 2026 were asked from the author's computer in Spain, and those of 21 and 22 Dec 2026 from
GitHub's machines. Part of the difference between them is the place, not a change on YouTube. A census as from the
United States is not what a student in Spain sees, and the five Spanish searches do not make it so.

**A first look at new searches** without touching the repository's data: `npm run census -- --family downloads --out
<folder>` writes everything under `<folder>/data` (with a tracker of its own) and prints counts only. The folder holds
API data, titles included, like `data/runs-private/`: keep it out of git and delete it within 30 days. `--family` alone
does that family's turn in place of the older one.

**Quota.** Since 1 June 2026 the YouTube Data API counts searches apart: a project has 100 `search.list` calls a day, and
10,000 units a day for all its other methods together ([quota
calculator](https://developers.google.com/youtube/data/determine_quota_cost), read on 22 Dec 2026). Both start again at
midnight Pacific time (09:00 in Spain in winter). A search returns one page of up to 50 videos; `videos.list` and
`channels.list` cost 1 unit per call of up to 50 ids.

| Per census run (`q2`, and `d1`: 27 searches each) | Upper bound | First `q2` run (`2026-12-20T1529`) |
|---|---|---|
| **Searches**, of the day's 100: 20 census + 7 control | **27** | **27** |
| Video details: at most 50 new ids per search, 50 ids per call | 27 units | 23 (1,101 videos) |
| Channel details: at most one call per video call | 27 units | 15 |
| Tracker refresh: 50 tracked lures of both families per call, plus re-checks of removed ones | 100 units allowed (5,000 lures) | 1 (22 lures asked) |
| Removal cohort refresh (28 days after its draw): at most 400 ids, 50 per call, part=status; ids that the search or the tracker refresh already settled are not asked | 8 units | 0 (no cohort yet) |
| **Units**, of the day's 10,000 | **162** | **39** |

The first `d1` run (`2026-12-22T2133`) took 27 searches and 57 units. Two runs a day, 11 hours apart or more, take 54 of
the 100 searches, and the other 46 are enough for one more by hand (`workflow_dispatch`, or `npm run census` with the
same key) and 19 searches: a second one by hand could leave the next scheduled run without searches, and then it stops,
writes nothing, and its family goes again. `test/query-set.test.ts` computes the same and fails when three runs no longer
fit in a day, so each list can grow to 33 searches. A day whose searches are spent does not stop the rest: the website's
checker (`api/video.js`) and the report experiment's checks (`analysis/reports.ts check`, one call for its 30 ids) only
use `videos.list`.

## Files and fields

### `data/runs-private/<stamp>.json` — every video of one census pass (not published)

Kept 30 days (see Retention). `<stamp>` is the UTC time of the run, e.g. `2026-12-20T1147`.

| Field | Meaning |
|---|---|
| `generatedAt` | time of the run (ISO 8601) |
| `family` | the family of its searches, `cheats` or `downloads`; runs from before 22 Dec 2026 have none and are `cheats` |
| `queries`, `controlQueries` | the census searches and the control searches (honest videos on the same subjects) |
| `topics` | the topic id of every search, census and control (`downloads` only) |
| `querySet` | name of those two lists (`q2`; see "Searches and quota"); lists that no set names are recorded as `x-<fingerprint>` |
| `windowDays` | only videos published in this many days before the run are searched (60) |
| `region` | the country its searches were asked as (`US`; see "Searches and quota"); absent in a run that named none |
| `signalSet` | version of the signal rules that scored the run (for example `v3.0`) |
| `signalIds` | ids of the signals active in that version |
| `videos[]` | one row per video, below |

Each row: `id` (YouTube video id), `title` (defanged), `group` (`census`, or `control` when only a control search
found it), `published`, `views`, `channelKey` (the channel, keyed for this run only, see Rules), `channelAgeDays`,
`channelVideos`, `oldQuietChannel` (channel older than 5 years with 20 videos or fewer), `signals` (signal ids found in
the title and description), `score` (number of signals; since `v3.0` a strong one, `run_command`, counts as two),
`verdict` (`lure` at a score of 2 or more, `suspicious` at 1, `clean`), `queries` (which searches found it),
`destinations[]` (`host`, `key`; social profiles and official sites are left out), `template` (the fingerprint of the
description's template, below; `null` under 10 words).

`template` is a MinHash of the description (`census/templates.ts`): 64 hashes of its 5-word shingles, taken after
links and hosts (live or defanged), @handles, the value after "password:", "clave:" and the like, numbers, emoji and
punctuation are removed, so copies of one template with other links and passwords get the same fingerprint. It is 64
numbers in base64url, kept only here: it lets the analysis group lures by template (see `network.json`) without keeping
any text. Run `2026-12-20T1529` got its fingerprints afterwards from its raw export (`census/backfill-templates.ts`,
which writes only fingerprints); the two earlier runs have none.

A destination `key` is the first 16 hex characters of the SHA-256 of the normalised link: the host without `www.` (the
scheme is dropped), the path without trailing slashes, the query parameters that name a file or a target (`id`,
`file`, `folder`, `resid`, `cid`, `authkey`, `rlkey`, `url`, `u`, `q`, `p`, `l` and a few more; sorted) or a bare query
(`mediafire.com/?abc`, `loot-link.com/s?abc`), and a hash-route fragment (`mega.nz/#!id!key`, `#F!`, `#/`), all in lower
case. Tracking parameters and download tokens (`utm_*`, `dkey`, `dl`, `usp`...) are dropped, so they do not split one
link into several keys, while `drive.google.com/uc?id=A` and `?id=B` get two keys.

The two runs of 20 Dec 2026 predate several fields: `2026-12-20T1135` has no `group`, `controlQueries`,
`oldQuietChannel` or `title` (every row is census); the titles of `2026-12-20T1147` were added afterwards from the raw
export of the same run (`census/backfill-titles.ts`). Both have `channelId` instead of `channelKey` (they were moved
unchanged; the scripts only compare it, never write it out), no `signalSet` (they are v1), and destination keys made the
older way (query and fragment dropped, scheme and `www.` kept). Keys are only compared within one run, so the two ways
never meet.

### `data/runs-private/tracker.json` — every lure followed, and what became of it (not published)

`startedAt` (the census that began this tracker; a lost cache starts a new one), `updatedAt` (last census, of either
family), `gainArchive` (below, the cheats family's; absent until it holds something), `families` (the same two numbers of
the downloads family: `downloads.startedAt`, its first run in this tracker, and `downloads.gainArchive`; also
`cheats.startedAt` when a downloads run began the tracker) and `videos`, keyed by video id. It follows the lures of both
families, and every census checks all of them, whichever family it searched. Only census lures are tracked, never
control videos. It is not published because its ids, with `removedAt: null`, list where the live lures are;
`latest.json`, `latest-downloads.json` and `survival.json` publish its aggregates.

| Field | Meaning |
|---|---|
| `firstSeen` | first census that flagged it as a lure |
| `lastAlive` | last census that found it public |
| `removedAt` | first census that found it gone (deleted, made private or unlisted, or channel removed); `null` while it is public |
| `reopenedAt` | last census that found a removed or cleaned lure public and a lure again (absent if never) |
| `cleanedAt` | first census that found it public but no longer a lure under the current signals; it is not followed after that (absent if never) |
| `cleanedSet` | the signal set that judged it no longer a lure. If it differs from `signalSet`, the rules changed, maybe not the video |
| `published` | publication date |
| `views` | views at `lastAlive`; dropped once `lastAlive` is more than 30 days old |
| `firstViews` | views at `firstSeen`, when the census first flagged it: where "views gained after the flag" starts. Never refreshed, so dropped once `firstSeen` is more than 30 days old; its gain then moves into `gainArchive` |
| `signals`, `signalSet` | the signals that flagged it at first sight, and the set they belong to |
| `family` | the family whose census first flagged it, for good: a run of the other family may find it again, but it counts once, in this one. Entries from before 22 Dec 2026 are `cheats` |

`gainArchive` (`lures`, `views`) is a running sum of one family, never per video: when an entry's `firstViews` is
dropped, its `views − firstViews` is added to `views` and `lures` grows by one. So each lure counts for about its first
30 days after the flag, and `survival.json` can keep quoting the views gained by every lure the tracker has followed.
`views` can be negative for a lure whose count went down (YouTube removes invalid views). Entries written before 20 Dec
2026, evening, have no `firstViews`: `analysis/history.ts` copies it from the first run file at or after their
`firstSeen` that saw the video (a later run gives a smaller gain, never a larger one), as long as their first flag is
less than 30 days old.

How every census updates it:

- A tracked video that the census searches found is public: `lastAlive`, `views` and a missing `published` come from
  its row; a removed one is re-opened; one that is no longer a lure is closed as cleaned (and re-opened if a later
  search finds it as a lure again). New census lures join with their first sight.
- Every other open lure, of either family, is asked about with `videos.list` and `part=snippet,status,statistics`, 50
  ids per call (1 quota unit per call). A public one gets `lastAlive`, `views` and a missing `published`, and is
  re-scored with the current signals from its title and description: not a lure any more, it is closed as cleaned. One
  that is missing or not public is marked removed, except: a chunk whose answer is not a list, or is empty for 10 or
  more open lures, is a glitch and marks none of its lures removed; a video that this census's own search returned is
  never marked removed; an answer without a status marks nothing. Those lures are counted as `unchecked` in
  `latest.json` and asked again at the next census. If every chunk of 10 or more open lures fails, the census refuses to
  write anything.
- Lures marked removed in the last 30 days are asked again, in chunks of their own; one that is public and a lure again
  is re-opened (this also undoes a wrong removal).
- Entries written before 20 Dec 2026 lose their `channelId` and get `signalSet` v1. A tracker without `startedAt`
  began with its earliest `firstSeen`; the next census writes that as its `startedAt`.
- New lures join with `firstViews` (their views at that census); entries whose first flag is more than 30 days old lose
  it into `gainArchive`, after the refresh, so the gain counted is up to that census.

### `data/runs-private/removal-cohort.json` — one run's videos, followed 28 days (not published)

Removal as a weak external label (`census/cohort.ts`): if YouTube removes the videos Baitline flags more often than the
ones it does not flag, that is a label from outside Baitline and outside any AI model. A weak one, because YouTube
removes videos for many reasons and leaves many lures up.

The first cheats census that finds no cohort draws one from its own census rows (control videos never), if it has at
least 10 lures and 10 videos it did not flag: every lure (a random 250 if there are more), a random 75 of its
`suspicious` videos (1 signal) and a random 75 of its `clean` ones (no signal), with a seed of its own. A downloads
census never draws one, so the cohort is always a sample of the free-cheat searches, like the one drawn on 21 Dec 2026.
The group is Baitline's verdict at that run and never changes. For the next 28 days every census, of either family,
refreshes it, after the tracker: ids that its own search found are up; ids that the tracker's refresh just settled take
that answer; the rest are asked with `videos.list` and `part=status` only, 50 ids per call (at most 8 calls). A video is
removed at the first census that finds it missing or not public; one found public again is re-opened. A chunk whose
answer is not a list, or is empty for 10 or more ids, and an answer without a status, mark nothing. After 28 days
nothing is asked or rewritten, and `analysis/history.ts` deletes the file 30 days after its last refresh; the next
cheats census then draws a new cohort.

The author's report experiment makes YouTube remove some lures for a reason other than Baitline's flag, so the draw
marks them: `reports.json` (next to `latest.json`) publishes the census keys of the experiment's lures, and every
cohort video whose census key is among them is `reported`; the other videos of the same channels, inside the drawing
run, are `sameChannelAsReported` (a report can close a whole channel). `removals.json` leaves the reported videos out of
every group, and also recognises a reported video by its key if the list changed after the draw. Each video keeps the
drawing run's salted channel key, so the intervals can treat a channel's videos as one cluster; it can be compared
inside the cohort only, never with another run.

| Field | Meaning |
|---|---|
| `drawnAt`, `run` | the census that drew it (the start of the follow-up) and its run file name |
| `signalSet`, `querySet` | the rules and the searches of that run |
| `followDays` | 28 |
| `population` | census videos of each group in that run (`lure`, `suspicious`, `clean`) |
| `sampled` | how many of each were drawn |
| `seed` | the draw's seed |
| `reportExperiment` | at the draw: `keys` (census keys `reports.json` listed), `inRun` (how many are census videos of the drawing run), `channels` (of how many channels); `null` without a list |
| `updatedAt` | the last census that refreshed it |
| `videos` | keyed by video id: `group`, `lastAlive`, `removedAt` (`null` while public), `reopenedAt` (absent if never), `channel` (the drawing run's salted channel key), `reported` (`true` for a lure of the report experiment), `sameChannelAsReported` (`true` for another video of a reported lure's channel) |

### `latest.json` — the summary of the cheats family's last census

`generatedAt`, `run` (name of the run file), `family` (`cheats`; absent before 22 Dec 2026), `signalSet`, `querySet`,
`windowDays`, `region` (the country the searches were asked as; `null` when the run named none), `queries` (number of
census searches), `videosSeen`, `lures`, `suspicious`, `lureChannels`,
`lureChannelsOldQuiet`, `control` (`videos`, `flaggedAsLure`), `talksToAi` (`videos`, `channels` with the "talks to AI"
signal), `viewsOnLures`, `trackingSince` (when the tracker behind the next counts began; see "If the cache is lost"),
`tracked`, `trackedRemoved`, `trackedCleaned`, `trackedReopened`, `trackerCheck` (what this census's refresh did to the
lures of this family: `asked` open lures, `alive`, `removed`, `cleaned`, `reopened`, `unchecked`, `rechecked` removed
lures; `null` when unknown), `liveLureHashes`, `sharedDestinations[]` (one entry per link used by 2 or more lure
channels in this run, most channels first: `host`, a generic host or `other site`; `channels`; `videos`; `views`,
rounded; no key), and `rounding` (`sharedDestinations[].views`: two significant figures).

The tracked counts, `trackerCheck` and `liveLureHashes` are of the lures this family first flagged. A downloads census
after this one checks them too, but writes only its own summary: this file changes at the next cheats census.

`liveLureHashes` is the list the browser extension ships with, joined with that of `latest-downloads.json`: for every
lure still followed (not removed, not cleaned), the first 16 hex characters of the SHA-256 of its video id in UTF-8,
sorted. The extension hashes the id of the open video the same way and looks it up, so its bundled list names no video.
It replaces `liveLureIds`. What the hashes hide, and what they cannot, is in "Rules for every published file".

The file of run `2026-12-20T1147` was brought to this form without a new census: `liveLureHashes` and `signalSet` v1;
`trackingSince`, `trackedCleaned`, `trackedReopened` and `trackerCheck` appear with the next census. An older file's
`sharedDestinations` (with a key, any host and exact views) is rewritten to the form above by `analysis/history.ts`.

### `latest-downloads.json` — the summary of the downloads family's last census

Exists since that family's first run. The same fields as `latest.json`, for its own run, searches and lures (`family` is
`downloads`; `trackingSince` is that first run, or the first one of a new tracker), plus the counts by topic:

| Field | Meaning |
|---|---|
| `topics[]` | one entry per topic, in the order of the searches: `topic` (its id), `searches` (its census searches), `videos` (distinct census videos at least one of them found), `lures` (flagged among them) and `viewsOnLures` (rounded to two significant figures) |
| `topicRule` | the rule in words |

A video that searches of two topics found counts in both, so the topics do not add up to the run's totals; videos only
the control searches found count in none. A topic with fewer than 5 videos gives no counts (`null`), and the views on its
lures are given only with 0 or at least 5 of them, so no small count points at a single video.

### `history.json` — one line per census, kept for good

`updatedAt` (date of the newest run in it), `retentionDays`, `note`, `signalSetChanges[]`, `querySetChanges[]`,
`corrections[]` (what was found wrong in a line after it was published: `run`, `foundOn`, `readAgain` flagged videos read
again, `wrong` of them flagged by mistake, or at least so many when `readAgain` is `null`, `text`; absent while there is
none) and `runs[]`, one line per run, oldest first: `run`, `date`, `family` (absent on the lines of runs from before 22 Dec
2026, which are `cheats`), `signalSet`, `querySet`, `region` (the country the searches were asked as; absent when the
run named none), `queries`, `videosSeen`, `lures`, `suspicious`, `viewsOnLures`, `lureChannels`, `sharedDestinations`
(links shared by 2 or more lure channels), `control` (`videos`, `flaggedAsLure`; `null` before the control group
existed). Only counts and sums: no video, channel or title. A line is recomputed while its run file exists and kept as
it is after the run file is deleted; a kept line without a query set would say `unknown` (none does: the lines of the
two morning runs of 20 Dec 2026 got theirs from their run files).

Counts are comparable only between runs of the same family, with the same `signalSet` and the same `querySet`; the runs
of the two families alternate in the list, so a chart takes the lines of one family (the website's shows `cheats`).
Between a line with a `region` and one without, part of the difference can be the country (see "Searches and quota").
`signalSetChanges` and `querySetChanges` list each change (`run`: the first run of its family scored with the new set or
searched with the new list, `date`, `family` when it is not `cheats`, `from`, `to`), one family at a time: a chart must
break its lines there and say so, never draw the jump as a trend. A query set that changes only after the dot (`q1` →
`q1.1`) changed only the control searches: census counts stay comparable across it, control counts do not. On 20 Dec
2026: `q1` → `q1.1` at `2026-12-20T1147` (the control group began), and `v1` → `v2.2` and `q1.1` → `q2` together at
`2026-12-20T1529` (Spanish signals and Spanish searches).

### `week.json` — lure of the week

For now it is about the cheats family only: its runs, its lures and its last census (the runs of the downloads family in
between change nothing in it). The lure: the census lure with the most views among those that the census first saw (in
any run, whatever their verdict then, or the tracker's first sight if earlier) in the 7 days before the last census and
that were published in the 14 days before it. If there is none, the most viewed lure of the last census published in
those 14 days; if there is none either, the most viewed lure of the last census, whatever its age. So a six-week-old
video is not called "new this week" because the census only started, or a rule change only flagged it, this week. A lure
closed as cleaned is never picked.

| Field | Meaning |
|---|---|
| `generatedAt`, `weekFrom`, `weekTo` | the last census, and the week before it |
| `windowDays`, `recentDays` | 7 and 14 |
| `trackingSince`, `firstWeek` | when the tracker began, and whether that is inside the week: then every lure is "first seen this week", and the sheet should say "first census" rather than a week of news |
| `rule`, `titleRule` | the two rules, in words |
| `basis` | `new` (first rule), `firstWeek` (the first rule in the census's first week, when it only means "published in the last 14 days"), `recent` or `top` (the two fallbacks); `null` with no lure at all |
| `fallback`, `fallbackReason` | whether a fallback picked it, and why, in plain words (`null` when not) |
| `candidates` | lures first seen this week and published in the last 14 days |
| `firstSeenThisWeek` | lures first seen this week, whatever their publication date |
| `lure` | the lure (below), or `null` |
| `traceability` | `rule`, `minimum` (10), `matchingCensusVideos` (census videos on disk, the lure among them, that share everything the card says about kind, size and date) and `met`; `null` with no lure |
| `rounding` | what is cut: `lure.redactedTitle` (a category line), `lure.viewsBand` (order of magnitude), `lure.publishedIn` (week, month or year), `lure.firstSeen` (day, UTC) |

The lure: `redactedTitle` (the field keeps its name for the site; it is no longer a title but a category line, below),
`viewsBand` (`under a thousand`, `thousands`, `tens of thousands`, `hundreds of thousands` or `millions`, from the views
at the last census; `null` when even the year needs it dropped), `publishedIn` (`unit`: `week`, Monday to Sunday,
`month` or `year`; `from` and `to`, its first and last day, UTC), `firstSeen` (the day any census run first saw it),
`stillUp` (online and still a lure at the last census), `signals` and `signalLabels` (the plain-English labels of
src/signals.ts; the extension words them as warnings of its own), `game` (Roblox, Fortnite, Minecraft, Valorant, CS2,
GTA...; executors count as Roblox) and `promise` (Robux generator, executor, aimbot, ESP / wallhack, mod menu, hack
client...; the most specific found), and `downloadLink`: `present`, `hosts` (generic hosts by name, defanged; any other
site as `other site`), `sharedWithOtherChannels` and `otherChannels` (other channels whose lure videos hand out the same
link, in the run that last saw this one: channel keys cannot be matched across runs). No title or word of it in its
order, no id or hash of it, no views, no day of publication, and no list of every game and promise the title names.

The category line (`categoryLine` in `analysis/week-lib.ts`) is built only from fixed lists: the first game and the
first promise found in the title ("Roblox executor"; "Fortnite cheat" with a game and no promise; "Cheat video" with
neither), "free" when the title says free, gratis or grátis, and the year of publication: "Roblox executor · free ·
2026". It names a kind of video that hundreds of titles share, never one title.

The traceability rule: among every census video on disk (the lure among them), at least 10 must share the card's head,
its "free", its views band and its publication period. The period is the week if 10 share it, else the month, else the
year; if even the year with the band is too few, the band is dropped. On the first card of the new form (census of 20
Dec 2026 15:29) the week and band were shared by only 2 census videos, the month by 11: the card says December 2026. The
first form of the card (a redacted title keeping 8 of the 12 words of the title in order, the day of publication and
about 52,000 views) let a date-filtered YouTube search find the video on its first screen. The census sees only the top
search results, so 10 is a lower bound of what a search would have to sift through: the card is hard to trace back to
the video, not impossible. Say "hard to trace", never "it cannot lead to the video".

`redactTitle` (a year and the first 5 generic lure words of a title, everything else `…`) is no longer used for
`week.json`; the site's specimens (`web/src/specimens.js`) still use it. The keyword maps and the word lists are in
`analysis/week-lib.ts`. With no run file on disk, a `week.json` less than 30 days old and in the current form is kept as
it is; an older form (with `views`, `published` or a title) never is.

### `network.json`, `network-downloads.json` — channels tied by a shared download link or a shared description template

One file per family, with the same fields; `network-downloads.json` exists since that family's first run. Each comes
from the newest run file of its family only: channel keys are salted per run, so runs are never joined. Three pictures
of coordination, from narrow to wide:

- **Link clusters**: channels that hand out the same download link. `lureVideos`, `lureChannels`,
  `channelsInSharedClusters`, `sharedDestinations` (links used by 2 or more channels), `largestCluster` and `clusters[]`
  (`channels`, `destinations`, `views`), and the graph the site draws: `nodes[]` and `links[]`. A destination node is
  `d:<n>` with `host` (a generic host or `other site`), `channels`, `videos`, `views`; a channel node is `c:<n>` with
  `oldQuiet` only; a link joins a channel to a destination it hands out. Only destinations used by 2 or more channels,
  and the channels that use them, are nodes.
- **Template clusters** (`templates`): lures whose descriptions share one template (estimated Jaccard similarity of
  their 5-word shingles at least `threshold`, 0.5; joined by single linkage), kept when 2 or more channels use the
  template. They see the campaigns whose download link sits in a pinned comment, which link clusters cannot: on the
  run of 20 Dec 2026 15:29 the largest link cluster is 15 channels with about 2,800 views, while one template, used by
  6 channels, carries 33 lures and about 1.5 million views, three quarters of all views on lures. Fields: `method`,
  `threshold`, `luresWithTemplate` (census lures with a fingerprint; 0 for runs from before fingerprints),
  `sharedTemplates`, `channelsInSharedTemplates`, `largest` (most channels), `mostViewed`, and `clusters[]` (`id`
  `t<n>`, `channels`, `videos`, `views`), most channels first.
- **Coordination** (`coordination`): channels joined by either a shared link or a shared template: `rule`, `channels`,
  `groups`, `largest` (`channels`, `videos`, `views` of all their lure videos). "8 channels on one link" is a lower bound
  on coordination; this is a better one, still a lower bound (a template reworded beyond the threshold is missed).

Ids are ordinals (`c:1`, `d:1`, `t1`) in an order that depends on no salt (most channels, then most videos and views,
then, privately, the link key or the smallest video id): the file is the same every time it is rebuilt from the same run
and says nothing about a link or a channel. Views are rounded to two significant figures (`rounding`); `hostRule`
states the host rule. Rows of the runs of 20 Dec 2026 morning carry a `channelId`: it is keyed under a random salt made
at each execution, only to group, and never written. With no run file on disk, a `network.json` in the current form and
less than 30 days old is kept as it is.

### Analysis files

- `survival.json`: Kaplan–Meier on the private tracker, in days since publication with delayed entry (`tracked`,
  `missingPublishDate`, `removed`, `stillUp`, `medianDaysUp`, `steps[]` of `day`, `survival`, `atRisk`, `removed`,
  `observedDays`), and `trackingSince`: when the tracker behind it began (a lost cache starts a new tracker, and the
  curve starts again from that date). A video closed by another signal set than the one that flagged it is in none of these
  numbers, only in `unflagged`: by the newer rules it is no lure. Aggregates only, no video id. Without any tracker the file is left as it was. The
  top level is the cheats family's lures; once the tracker follows lures the downloads family first flagged, `downloads`
  holds the same block for them (since that family's first run). Every census checks the lures of both.
  See the section below for its other later fields, and two that make the January sentence ("the census followed N
  lures for D days: half were removed within X days of being flagged, and they gained Y views after Baitline flagged
  them"):
  - `afterFlagged`: the same lures on the scale "days since the census first flagged each one" (everyone enters at 0;
    a lure that stops being a lure is censored there): `lures`, `medianDays` (when half had been removed; `null` until
    it happens), `stillUp[]` (`days`, `share`, `atRisk`: the Kaplan–Meier share still up 7, 14, 21 and 28 days after the
    flag, given only for the days at least `minAtRisk` lures were followed), `longestDays`.
  - `viewsGainedAfterFlagged`: `value`, the views the tracked lures gained between the census that first flagged each
    one and the last census that saw it up (`views − firstViews`, plus the tracker's `gainArchive`: about 30 days at
    most per lure), summed; `null` until the census has followed lures for `minFollowUpDays` (7) days and at least 10
    lures count. `lures` (how many count), `archived` (of them, in the archive), `rule`. Views, not people.
- `removals.json` (written by `analysis/survival.ts` when there is a removal cohort; left as it was without one):
  removal as a weak external label, counts only, without the lures the author reported by hand. `run`, `drawnOn` (the
  day), `lastCheck` (the day), `signalSet`, `querySet`, `followDays`, `daysFollowed`, `primaryDay` (21), `sampling` and
  `outcome` (the rules in words), `reported` (`excluded`: cohort videos that are lures of the report experiment, by
  census key, left out of every group; `keysAtDraw`; `sameChannelLures`; `scope`), `groups[]` (`group`: `lure`,
  `suspicious` or `clean`; `population`, `followed`, `channels`, `removed`, `stillUp`, and `byDay[]` for days 7, 14, 21
  and 28: `removed` (the first census that found it gone was by then, within 3 hours), `up`, `unknown`, `of`, `share`,
  `ci95`, `channels`, `effectiveN`, or `null` until the follow-up gets there), `sensitivity.lureWithoutReportedChannels`
  (the lures without those of a reported lure's channel, inside the drawing run: a report can close a whole channel),
  `status`, `scope` ("removal is a weak signal...") and `earlier[]` (the summaries of earlier cohorts, newest first, at
  most 3). No video, no channel key, no seed. `ci95` treats a channel's videos as one cluster: an exact
  (Clopper–Pearson) interval at an effective sample size `effectiveN` = p(1 − p) / v, where v is the variance of the
  share between channels, kept between the number of channels and the number of videos (Korn and Graubard 1998); with
  no removal, or all removed, `effectiveN` is the number of channels, the cautious end. With every video on a channel of
  its own it is the plain Clopper–Pearson interval.
- `reports.json` (written by `analysis/reports.ts`, by hand): the report experiment. `design` (2), `plannedOn`,
  `fromRun`, `unit` (channel), `pool` (`lures` and `channels` the pick drew from, `leftOut`), `selection`,
  `assignment`, `preregistration` (`commitment`, the SHA-256 of the plan; `committedOn`; `hashOf`, what was hashed;
  `primary`, `analysis` and `test`, the pre-registered comparison; `smallestShown` and `power`, the smallest
  differences the test can call), `censusKeys` (`keys`, the census key of every lure in the experiment, sorted, without
  its batch; `scope`), `how`, `outcome` (the rules in words), `batches[]` (`batch` A or B, `planned`, `scheduledFor`,
  `reportedOn`, `reported`, `notReported`, `goneBeforeReport`, `within7Days` and `within14Days` (`of`, `removed`, `up`,
  `unknown` among the reported lures, counted from the day after the report day; `null` until a check on or after the
  horizon), `stillUp` and `lastSeenDown` at the last look), `concurrentWindow` (the days after the first batch was
  reported while the other was not: `from`, `to`, `days`, `reported` and `notYetReported` with `batch`, `of`,
  `removed`, `up`, `unknown`, intention to treat; `test` (`p`, `shown`, `settled`); `perProtocol` (`reported`, `test`:
  without the channels that were not actually reported); `withoutLinked` (`excluded`, `notYetReported`, `test`: without
  the not-yet-reported channels that share a link or a template with a reported one); `null` until a check reaches its
  end), `checks`, `lastCheck`, `status`, `scope`. No video id, no channel, no link, no seed. See "The report
  experiment" below.
- `evaluation.json`: round 1 of the blind evaluation (method in [EVALUATION.md](EVALUATION.md)); later rounds go to
  `evaluation-round-<n>.json` with the same fields.
- `reputation.json`: blocklist lookups for round 1 (no link). A later round writes `reputation-round-<n>.json`, so round
  1 is never overwritten.
- `findings.json`: counts behind the "talks to AI" finding of 20 Dec 2026.

## Never published

- Descriptions, the links in them, and their link keys (public files name a generic host or `other site`, nothing more).
- The domain of any download site that is not a generic file host or shortener (a cheat vendor's own site).
- Channel ids, names or plain hashes of them, the per-run salts of channel keys (never stored anywhere), any channel
  key, and any count or number of views of a single channel. What is published about the biggest channels is a share
  of the views on lures to two decimals (`claims.json` → `census.topChannelShareOfViews`, `top2ChannelsShareOfViews`
  with the two channels' videos together, and `mostViewedTemplateShareOfViews.topTwoChannels`).
- Exact views of a single video or shared link, and publication times finer than the day (for the lure of the week,
  finer than the week, and no views but a band).
- The per-video run files (titles, views, scores, template fingerprints of every video of a census).
- Titles, exact or redacted: the lure of the week gets a category line from fixed word lists.
- The video id of any census video, or a hash of it other than `liveLureHashes` and the report experiment's
  `censusKeys` (the same hash), and so the tracker (`data/runs-private/tracker.json`), which lists the lures it follows
  by id, and the removal cohort (`data/runs-private/removal-cohort.json`). The labelling outputs in `data/raw/` name
  sampled ids, and stay there.
- Which lure of the report experiment is in which batch, before the experiment ends: the plan
  (`data/raw/reports/plan.json`: ids, channel keys, coordination groups, batches, seed, nonce and checks) stays on the
  author's machine, its checklist with the links lives outside the repository, and `reports.json` gets counts per
  batch, the sorted census keys and the SHA-256 of the committed document. The document (census keys and batches, the
  seed and the nonce, never an id) may be published after the last check, so the hash can be verified.
- The raw exports and labelling rounds in `data/raw/`, and the API keys.

## Retention (YouTube API Services terms)

The terms do not allow keeping API data for more than 30 days without refreshing it.

- **Run files** (`data/runs-private/`) are snapshots that are never refreshed. `analysis/history.ts` first writes their
  line into `history.json` and copies into the tracker the publication dates it still lacks (the survival analysis
  needs them), then deletes every run file whose run is more than 30 days old. A run file whose line is not in
  `history.json` is never deleted. `node analysis/history.ts --dry-run` shows what it would delete (and changes neither
  the tracker nor `latest.json`). The Action's cache follows: each census saves what is left, encrypted, under a new
  key and deletes the older caches, and a cache that no census refreshes is evicted by GitHub after 7 days. The two
  runs of 20 Dec 2026 expire on 19 Jan 2027 like any other.
- **The tracker** (`data/runs-private/tracker.json`, private) is rewritten by every census, which refreshes every lure
  still followed and asks again about lures removed in the last 30 days. Views are API data: once a lure has not been
  seen public for 30 days (removed, cleaned and no longer found, or the census stopped) its `views` are dropped; its
  id, dates and signals stay, since the survival analysis needs them. `firstViews`, a snapshot nothing refreshes, is
  dropped 30 days after the lure's first flag; only its contribution to a sum (`gainArchive`) stays. If the census
  stops for more than 30 days, `analysis/history.ts` warns that the tracker is stale. It lives as long as the Action's
  cache (or its backup): a lost cache ends it.
- **The removal cohort** (`data/runs-private/removal-cohort.json`) is refreshed by every census for 28 days after its
  draw, then left alone; `analysis/history.ts` deletes it 30 days after its last refresh. `removals.json` keeps its
  counts.
- **The backup artifact** (`runs-private-backup`) is kept 14 days and holds no run file older than 16 days at upload,
  so nothing in it is more than 30 days old when it expires; each census deletes the older backups.
- **The report experiment** (`data/raw/reports/plan.json`, private, and the checklist outside the repository) holds
  video ids, channel keys of the plan run and what each check saw. Delete both within 30 days of the last check
  (planned for 13 Jan 2027), after publishing the committed document if wanted; `reports.json` keeps the counts.
- **`latest.json`** is rewritten by every census.
- **`week.json`, `survival.json`, `network.json`** are rebuilt from the files above after every census.
- **`history.json`** holds only aggregates (counts and sums per run), no API data about any single video.
- **`data/raw/`** (git-ignored, never published) holds the raw exports (`BAITLINE_RAW=1`: defanged descriptions and
  raw links) and the labelling rounds. It is API data as well: delete raw exports and labelling `items-*.jsonl` once
  they are 30 days old and no longer needed. The labels, `key.json` and `verdicts.json` (Baitline's own verdicts for
  the sampled ids, copied from the run so a round can be re-evaluated after its run file is gone) are enough to
  re-evaluate a round.
- **Test fixtures** (`test/fixtures/run-2026-12-20T1147.pseudo.json`, in git) keep only what the tests count, from the
  run of 20 Dec 2026 11:47, so they hold no YouTube API data about any single video (`test/fixtures/build.ts` reads the
  run from `data/runs-private/`, or from `data/public/runs/` in checkouts from before 20 Dec 2026). Videos, channels
  and links are numbered in order of first appearance (`fx000000001`, `ch0001`, `k0001`): nothing to hash or match
  against a search. Each row keeps `id`, `group`, `verdict`, `score`, `signals` (the counts), `channelKey` (which videos
  share a channel), `oldQuietChannel`, `views` rounded to two significant figures, and `destinations` (`key` numbered,
  `host` generic or `other site`: which lures share a link); lures also keep `published`, cut to the day. Titles,
  descriptions, per-video searches, channel age and video count are left out. The top keeps `generatedAt`, the two
  search lists (public) and `viewsOnLures`, the run's exact total of views on lures (already public in `history.json`),
  which the rounded rows add up to within 0.1 %.

## Labelling rounds (data/raw/labeling, git-ignored)

Round 1 is the folder itself; round `n` is `round-<n>/`. Each holds `items-1.jsonl` and `items-2.jsonl` (what the
annotators see: id, defanged title, start of the defanged description), `key.json` (stratum and weights of each
sampled id), `verdicts.json`, the labels `labels-A-*.jsonl` and `labels-B-*.jsonl`, optionally `adjudicated.json` and
`annotators.json`, and the `disputed.jsonl` that `analysis/evaluate.ts` writes.

```bash
# a new blind round from a later census, leaving out every video already used by round 1
node analysis/sample.ts data/runs-private/<run>.json data/raw/<run>.jsonl --round 2
# after the two annotators have labelled it
node analysis/evaluate.ts data/raw/labeling/round-2
```

A new round's `key.json` records its seed, the earlier rounds it left out and its operating points (2 or more signals,
and 1 or more signals) before any label exists, so these are reported as results, not exploration.

Run files are read from `data/runs-private/<run>.json`. Round 1's `key.json` names the run where it was then,
`data/public/runs/2026-12-20T1147.json`; the same file is now `data/runs-private/2026-12-20T1147.json`. Its verdicts are
already in `verdicts.json`, so round 1 does not need the run file to be re-evaluated. Rows of new runs carry a
`channelKey` (salted per run) instead of a `channelId`; it groups the videos of one run by channel just as well.

## The report experiment (data/raw/reports, git-ignored)

The author reports lures to YouTube by hand, and the census counts what happens. To tell the effect of a report from
the removals that happen anyway, the lures are reported in two batches a week apart, drawn at random: while batch A is
reported and batch B is not yet, B is the comparison. Everyone ends up reported; only the date changes.

**The unit is the channel (design 2).** The first draw of 20 Dec 2026 took the 30 most-viewed lures, and they came
from only 6 channels (13, 12, 2, 1, 1 and 1 lures). YouTube often acts on a scam by closing the whole channel, so a
report in batch A could have removed batch B's videos of the same channel: the comparison would have been about 3
channels against 3, and biased towards no effect. That draw was withdrawn the same day, before any report and before
any commitment, and the plan was drawn again: one lure per channel (the most viewed of each), for the 30 channels whose
lure has the most views, ranked and paired by those views, a seeded coin flip per pair. Each channel is in one batch
only, and the analysis counts channels. The pool is the lures the census follows that the plan's run saw, since a
channel is known only through that run's salted key; lures the tracker follows but that run did not see are left out.

```bash
# once, on the machine with the private census data: one lure per channel for the 30 channels whose lure has the most
# views (open in the tracker and seen by the newest run, or --run), ranked and paired, a seeded coin flip per pair
node analysis/reports.ts plan
# which of the 30 are still public: one videos.list call, part=status, 1 quota unit (before each batch, and 7 and 14
# days after each; daily is better)
node --env-file-if-exists=.env analysis/reports.ts check
# after reporting a batch (a UTC day), with the numbers that were not reported, if any
node analysis/reports.ts record A --date 2026-12-23 --skip A3
node analysis/reports.ts status
```

`plan` writes `data/raw/reports/plan.json` (the ids, each lure's census key, its channel's salted key from the plan
run and its coordination group there (channels joined by a shared download link or description template), its rank,
pair, batch and checklist number, its views rounded to two significant figures, the seed, a random nonce, the
committed document and its SHA-256, and every check: when, and whether each video was public) and the printable
checklist, which holds the links the author opens, outside the repository: `../entrega/privado/denuncias.md` next to
the repository folder (`--checklist` sets another path; one inside the repository or the working folder is refused).
It draws once: a second `plan` is refused; `--force` is refused once a batch is recorded, and a plan with a commitment
also needs `--withdraw-commitment` (the commitment may already be public). `--seed` must be a whole number. Every
command but `status` rewrites the plan, `data/public/reports.json` and the checklist, and prints counts, the commitment
and paths only. Then it rebuilds `claims.json` with `analysis/claims.ts`, which quotes the experiment: a commit of `reports.json`
without it left `claims.json` behind, and `npm run analysis` on a fresh clone then changed a published file.

**Pre-registration.** Before the first report, `reports.json` publishes `preregistration.commitment`, the SHA-256 of
the compact JSON text `{"about":…,"run":…,"seed":…,"nonce":…,"units":[[census key, batch], …]}` with the units in
rank order, and `censusKeys`, the same census keys sorted (they say which videos are in the experiment, not which
batch). The nonce (16 random bytes) keeps anyone who matches the keys to videos from finding the seed by trying all
4,294,967,296 of them. After the last check the document can be published: it names no video, and anyone can
recompute the hash and redo the coin flips from the seed (`verifyReveal` in `analysis/reports-lib.ts`). The analysis is
fixed in the same file: the concurrent window (from the first report day to 7 days later, or to the second batch's
report day if earlier), intention to treat by channel (every channel in the batch it was drawn into, reported or not,
unless a check found its lure gone on or before the first report day: the same rule for both batches), Fisher's exact
test, two-sided, on the settled channels, alpha 0.05; next to it, per protocol (only the channels actually reported)
and without the not-yet-reported channels linked to a reported one (a shared download link or description template in
the plan run), in case YouTube acts on a network. With 15 channels a batch the test calls a difference only from about
5 of 15 removed against 0 of 15, 7 against 1, 9 against 2 or 10 against 3 (`smallestShown`); anything smaller reads as
"not shown", which is not evidence that reports do nothing.

A video counts as removed at the first check that finds it no longer public, whoever removed it. A removal found on a
report day counts in neither batch: the check of that day is the one made before reporting. `within7Days` and
`within14Days` count a batch's reported lures from the day after its report day, and stay `null` until a check on or
after the horizon exists; a video no check settled is `unknown`, never assumed up. In the window, a check made on the
second batch's report day after it was recorded counts for neither batch's removals.

The plan of 20 Dec 2026 (design 2) was drawn from run `2026-12-20T1529`: 189 open lures of 108 channels seen by that
run (22 followed lures it did not see left out), 30 channels, 15 per batch; batch A to be reported on 23 Dec 2026,
batch B on 30 Dec 2026. 21 of the 30 channels share a link or a template with another census channel (5 groups), and 8
channels of batch B share one with a channel of batch A, so `withoutLinked` will leave few channels; that is the reason
to read it next to the primary comparison, not instead of it.

## Changes of 20 Dec 2026 (privacy and correctness review)

For the website, the extension and anyone reading these files:

- **Run files** moved from `data/public/runs/` to the git-ignored `data/runs-private/`; they gained `signalSet` (now a
  version string, `v2.1`) and `signalIds`; rows have `channelKey` instead of `channelId`.
- **`latest.json`**: `liveLureIds` removed, replaced by `liveLureHashes`; added `signalSet`, `trackingSince`,
  `trackedCleaned`, `trackedReopened`, `trackerCheck`.
- **`tracker.json`** is no longer published: it moved to `data/runs-private/tracker.json` (git-ignored, carried in the
  Actions cache) and gained `startedAt`. Its entries lost `channelId` and gained `signalSet`, `reopenedAt`, `cleanedAt`,
  `cleanedSet`; `views` can be absent (dropped after 30 days without refresh); a removed lure found public again is
  re-opened (`removedAt` back to `null`).
- **`survival.json`**: added `trackingSince`; it reads the tracker from `data/runs-private/`.
- **`week.json`**: `lure.id` and `lure.title` removed, replaced by `lure.idHash` and `lure.redactedTitle`;
  `lure.firstSeen` now means the first time any run saw the video; added `recentDays`, `titleRule`, `basis`,
  `fallbackReason`, `firstSeenThisWeek`; `candidates` now counts lures first seen this week and published in the last
  14 days; `downloadLink.otherChannels` is counted within one run.
- **`history.json`**: added `signalSet` on every line and `signalSetChanges` at the top.
- **`network.json`**: built from the newest run only (it merged every run on disk before); channel nodes are
  `c:<channel key of that run>` instead of a plain hash of the channel id; added `run` and `generatedAt`. On the run of
  20 Dec 2026 the largest cluster is 8 channels on one link (the merge of two runs had made it 10).
- **Destination keys** keep the query parameters and fragments that name a file (Google Drive ids and the like) and
  drop the scheme and `www.`; keys of runs before and after the change are never compared.

## Changes of 20 Dec 2026, afternoon (Spanish signals and searches)

- **Signal set `v2.2`** (`src/signals.ts`): every signal also reads Spanish, with Spanish guards, and the cheat-title
  gate knows Spanish words and English plurals; ids, labels and the threshold (2 or more signals) are unchanged. What it
  reads is in [CODEBOOK.md](CODEBOOK.md) ("Spanish videos") and in the comments of `src/signals.ts`. On the English run
  of `2026-12-20T1147` it changes one verdict of 898 (a "Hacks" title whose AI sentence now counts); on the first `q2`
  run it changes four of 1,101 (one video from suspicious to lure, three from clean to suspicious, against what `v2.1`
  says of the same text). Not measured by an evaluation round yet.
- **Query set** (`census/query-set.ts`, see "Searches and quota"): run files, `latest.json` and `claims.json` (section
  `census`) gained `querySet`; `history.json` gained `querySet` on every line and `querySetChanges`.

## Changes of 20 Dec 2026, evening (engineering review: link signals, encrypted cache)

- **Signal set `v2.5`** (`src/signals.ts`, `src/defang.ts`, round-4 fixes of 20 Dec 2026): v2.4 in linear time on
  hostile text (eight quadratic paths removed; 100,000-character hostile texts score in under 0.2 s) and with every
  guard read in both readings, so a disguise inside a guard no longer sets a signal off. No verdict or signal changes
  on the 1,214 distinct videos of the two raw exports; frozen in `analysis/frozen/v2.5`, the set round 2 was to
  measure until v3.0 took its place (22 Dec 2026).
- **Signal set `v2.4`** (`src/signals.ts`, evasion review of 20 Dec 2026): the rules of v2.3, read twice, as written and
  the way a person sees the text (invisible characters dropped, NFKC, look-alike letters of other alphabets folded only
  when in disguise, small capitals, struck letters, letters spaced out joined). On the two runs with a raw export
  (1,214 distinct videos: 1,999 rows, as the two runs share 785) no score or signal changes. A unit test rewrites each
  flagged lure with the tricks `normalise()` undoes and v2.4 still flags them: that checks the normaliser against its
  own transformations, not resistance to a determined evader (rewording, or moving the text to the thumbnail or a
  comment), and the lures are Baitline's flags, not labels. Frozen in `analysis/frozen/v2.4`.
- **Signal set `v2.3`** (`src/signals.ts`, `src/defang.ts`): the link signals now also see links written without
  `https://` (`gofile[.]io/d/…`), on a subdomain of a listed host (`download9999[.]mediafire[.]com`) or with a final
  dot after the host (`cutt[.]ly[.]/…`), and `chat_download` also sees Discord invites on `discordapp[.]com`. The chat
  hosts are one exported list, `CHAT_HOSTS`. Ids, labels and the threshold are unchanged. On the two runs with a raw
  export it turns 8 verdicts of 1,999 from suspicious to lure (5 of 898 in `2026-12-20T1147`, 3 of 1,101 in
  `2026-12-20T1529`; 5 distinct census videos, each with a file-host link written without a scheme; the 2 of them in
  the blind sample were labelled lure by both annotators); no control video and no other verdict changes. Not measured
  by an evaluation round yet.
- **The Action's cache** holds the private files only as a gpg-encrypted tarball (`runs-private-gpg-…`, see "The
  GitHub Action and its cache"), restored and saved only when the `RUNS_CACHE_PASSPHRASE` secret exists, and saved only
  after a census. Caches of the older, unencrypted form are deleted by the next census.

## Changes of 20 Dec 2026, evening (second review: what the published data could lead back to)

A second review showed that published numbers could still lead back to lure videos, channels and vendors. For the
website and anyone reading these files:

- **`week.json`**: `lure.idHash` removed (unsalted, it confirmed a guessed video, and nothing used it); `lure.views`
  rounded to two significant figures; `lure.published` and `lure.firstSeen` cut to the day; `downloadLink.hosts` name
  generic hosts only (others are `other site`); added `rounding`. The generic-word list of the redacted title gained
  Spanish lure words.
- **`latest.json`**: `sharedDestinations[]` lost `key`; `host` is a generic host or `other site`; `views` rounded; added
  `rounding`. `liveLureHashes` is unchanged (the extension reads it); what it hides is now stated plainly in the rules.
- **`network.json`**: node ids are ordinals (`d:1`, `c:1`); destination hosts generic or `other site`; channel nodes lost
  `videos` and `views`; destination and cluster views rounded; added `templates` (template clusters), `coordination`
  (link or template), `hostRule` and `rounding`. The fields the site reads (`lureChannels`, `channelsInSharedClusters`,
  `sharedDestinations`, `clusters`, `nodes` with `id`, `kind`, `host`, `channels`, `oldQuiet`, and `links`) are all
  still there.
- **Run files** (private) gained `template` on every row.
- **The test fixture** keeps no exact views, no time finer than the day, no vendor host and no pseudonym that can be
  matched by hashing real ids (see Retention, "Test fixtures").

## Changes of 20 Dec 2026, night (measurement over time: reports, removals, the January sentence, a backup)

- **Report experiment**: `analysis/reports.ts` and the new `data/public/reports.json` (counts per batch); the plan stays
  in `data/raw/reports/` and the checklist outside the repository. `claims.json` gained `reportExperiment`.
- **Removal cohort**: the census draws and follows `data/runs-private/removal-cohort.json` (private);
  `analysis/survival.ts` writes the new `data/public/removals.json` from it. `claims.json` gained `removalLabel`. The
  bound of a run's quota grew by 8 units.
- **Tracker**: entries gained `firstViews`, the file gained `gainArchive`; `analysis/history.ts` fills `firstViews` for
  older entries from the run files and deletes the cohort 30 days after its last refresh.
- **`survival.json`** gained `afterFlagged` and `viewsGainedAfterFlagged`; `claims.json` → `survival` gained
  `afterFlagged`, `viewsGainedAfterFlagged` and `sentence`. No field was renamed or removed.
- **The census Action** backs up the private files as an encrypted artifact (`runs-private-backup`, 14 days) and
  restores it when the cache is missing or unreadable (see "The GitHub Action and its cache").

## Changes of 20 Dec 2026, late night (fourth review: the experiment's unit, the weekly sheet, single channels)

- **`reports.json`** (design 2): the report experiment was drawn again, before any report, with the channel as the
  unit (see "The report experiment"). New: `design`, `unit`, `pool`, `preregistration` (the SHA-256 commitment and the
  pre-registered test, with `smallestShown` and `power`), `censusKeys`; `concurrentWindow` gained `test`,
  `perProtocol` and `withoutLinked`, and its counts are now intention to treat by channel, with the same start rule for
  both batches (a removal found on the report day counts in neither). `within7Days` and `within14Days` count from the
  day after the report day. `analysis/reports.ts` no longer writes `claims.json`.
- **`removals.json`** (no cohort drawn yet): the lures of the report experiment are left out by census key instead of
  the 30 most viewed at the draw (`mostViewed` is gone from the cohort; `reported`, `sameChannelAsReported`, `channel`
  and `reportExperiment` are new there), `sensitivity.lureWithoutMostViewed` became
  `sensitivity.lureWithoutReportedChannels`, and `ci95` is clustered by channel, with `channels` and `effectiveN`.
- **`week.json`**: `lure.redactedTitle` is now a category line from fixed lists (the redacted title kept 8 of the 12
  words of the title in order); `lure.views` became `lure.viewsBand`, `lure.published` (a day) became
  `lure.publishedIn` (a week, month or year), `lure.games` and `lure.promises` were removed; added `trackingSince`,
  `firstWeek`, `traceability` and the `firstWeek` basis. `rounding` changed with them.
- **`claims.json`**: `census.topChannelShareOfViews` lost `views` and `videos` (a single channel's numbers) and is
  rounded to two decimals; `top2ChannelsShareOfViews` lost `views`, its `videos` is one sum, and it is rounded to two
  decimals; `mostViewedTemplateShareOfViews` gained `topTwoChannels` (on run `2026-12-20T1529`: of the template's 6
  channels, the two biggest hold 0.87 of its views and 21 of its 33 videos). `removalLabel` and `reportExperiment`
  follow the new files; `rules` gained one on single channels.

## Changes of 21 Dec 2026 (the census moves to GitHub Actions)

- **The tracker started again on GitHub.** The first census that ran to the end on GitHub Actions (21 Dec 2026,
  09:28 UTC) found no cache and no backup, so it began a new private tracker and drew the removal cohort
  (`removals.json`), as the workflow says it does after a lost cache. The author's machine had followed 213 lures for
  4.5 hours on 20 Dec (10:57 to 15:29 UTC, no removal seen); that tracker was not carried over, so `survival.json`
  counts follow-up from 21 Dec 09:28 UTC (`trackingSince`) and a lure first flagged on 20 Dec is first flagged on 21
  Dec there. `history.json` keeps every line of the earlier runs. The report experiment does not depend on the tracker:
  `analysis/reports.ts check` asks YouTube about its own lures directly.
- **The README follows the census.** The census job now runs `dev/readme-census.mjs` after `claims.ts`: it rewrites
  the README's headline numbers, its table "What the census found" and `docs/img/template.svg` (with the site's fonts
  inside, under the SIL Open Font License: `web/src/abismo/fonts/`) and commits them with `data/public`.
  `test/readme-census.test.ts` fails whenever the README or the picture disagrees with `claims.json`.

- **`analysis/reports.ts` rebuilds `claims.json`.** The first check (21 Dec) committed `reports.json` alone and CI
  failed: `claims.json` still showed no check, so `npm run analysis` on a fresh clone changed it. Every command that
  rewrites `reports.json` now runs `analysis/claims.ts` after it; commit the two together, never while a census is running.

## Changes of 22 Dec 2026 (signal set v3.0: from free cheats to every fake download)

- **Signal set `v3.0`** (`src/signals.ts`, `src/command.ts`, `src/defang.ts`). Two new signals:
  - `run_command`: the text gives a command that downloads and runs a program (PowerShell, `mshta`, `curl … | bash`, an
    encoded one…) or tells the reader to paste one into Run or a terminal. The commands of well-known developer tools and
    the warnings against such commands do not count. It is the first *strong* signal: it counts as two, so `score` is 2
    and the verdict `lure` with it alone. Every other signal counts one, and the threshold is still 2.
  - `fake_release`: the text offers a download of GTA 6 for a PC, Android or iPhone, which have no official version
    (Rockstar's own pages, checked on 21 and 22 Dec 2026).

  And the older ones changed: the title gate and the wordings cover cracks, activators, premium or modded apps, generators
  and game extensions; `disable_antivirus` reads any protection turned off; `link_in_pinned_comment` (same id) is now "a
  comment or a post": it also counts a link to a post of the channel where the download goes; `file_host` and
  `link_shortener` read a listed host broken up ("www .mediafire .com"); and one weak sign on its own (`fake_release`,
  `disable_antivirus`, `undetected_claim`) is dropped when the video warns about such downloads and hands out none.
  `signals` still lists each signal once, so `score` can be one more than their number.
- **What it changes against `v2.5`** on the distinct videos of the two raw exports (both searched only for free cheats;
  frozen v2.5 against frozen v3.0):

  | | Videos | Lures, v2.5 → v3.0 | suspicious → lure | clean → suspicious | Signals gained | Signals lost |
  |---|---|---|---|---|---|---|
  | Lure searches | 849 | 202 → 211 | 9 | 2 | `link_in_pinned_comment` 18, `archive_password` 1, `file_host` 1, `link_shortener` 1 | 0 |
  | Only control searches | 365 | 2 → 2 | 0 | 1 | `fake_release` 1 | 0 |

  No control video becomes a lure, and no video sets off `run_command`. By run: `2026-12-20T1147`, 5 suspicious → lure and
  3 clean → suspicious of 898; `2026-12-20T1529`, 9 and 3 of 1,101 (the two share 785 videos). The lines behind every
  change were read while the rules were written, but nobody labelled these videos: this counts what the rules do, not how
  often they are right.
  `test/signals-v3.test.ts` checks these numbers where the exports are.
- **An evaluation of the other fake downloads must use a later run.** Three of these rules (the download in a post, hosts
  broken up, videos that warn) were written after reading what v3.0 missed, and what it flagged wrongly, in the first run
  of the searches for them (22 Dec 2026, 08:29 UTC, a trial that was not published). That run cannot measure them.
- **No round has measured v3.0.** It is frozen in `analysis/frozen/v3.0`, and round 2 measures it in place of v2.5, on free
  cheats only (`docs/ROUND2.md` says when and why). `history.json` marks the first run scored with it
  (`signalSetChanges`): counts before and after are of different rules.
- **`claims.json`**: `ships.signalSet` is `v3.0`, and `census.rule` and `ships.scope` say that a command to paste counts as
  two.
- **No quoted line holds a password.** The lines the extension, `/api/video` and `/api/post` quote are cleaned of every
  password the text gives, whichever signal they are for ("Get it, pass: …, in our Discord"), before they are cut.

## Changes of 22 Dec 2026 (a second family of searches: other fake downloads)

The census no longer looks only for free cheats. A second family of 20 searches (`downloads`, query set `d1`, "Searches
and quota") looks for the other fake downloads that reach young people, with a topic for each search and 7 control
searches of its own. The free-cheat searches (`q2`) are unchanged, so their history stays comparable.

- **Runs take turns**: each census does the family whose last run is older, so the first one after this change does
  `downloads`, and each family is searched about once a day instead of the free cheats twice. The Action's look for a due
  census reads the newest run of either family. A run of either costs the same, 27 searches.
- **New files**: `latest-downloads.json` (the summary of the downloads family, with counts by topic) and
  `network-downloads.json`. `latest.json`, `network.json`, `week.json` and `removals.json` stay on the cheats family, and
  the website's trend chart shows its runs only.
- **`family`** is recorded in run files, tracker entries, `latest.json` (and `latest-downloads.json`) and new
  `history.json` lines. Whatever records none is `cheats`; older lines are not rewritten. `signalSetChanges` and
  `querySetChanges` follow one family at a time and name it when it is not `cheats`.
- **The tracker** follows the lures of both families, each in the family that first flagged it, and every census checks
  all of them. It gained `families` at the top (the downloads family's start and archive of gains).
- **`survival.json`** gained the `downloads` block; its other fields are the cheats lures, as before.
- **The removal cohort** is not changed: the one drawn on 21 Dec 2026 is refreshed by every census, of either family, as
  before. Only a cheats census may draw a new one.
- **`claims.json`** gained `downloads` (absent until the first run of that family), and `sources.downloads` and one more
  rule with it. `census` is as it was.
- **Totals over fewer than 5 lures** are rounded to two significant figures in the summaries, the history and
  `claims.json`. No run so far had fewer than 139.
- **The extension** bundles the live lures of both families, with the date of each (`downloadsGeneratedAt` in its
  `census.json`), and its popup shows both dates.
- **The README** gets one line and a short table for the downloads family after its first run, written by
  `dev/readme-census.mjs` like the rest.

## Changes of 22 Dec 2026, night (after the first run of the downloads family)

The first run of that family, `2026-12-22T2133`, flagged 49 of 952 videos, from 49 channels.

- **Every search names a country**, the United States, and run files, summaries, the lines of `history.json` and
  `claims.json` record it in `region` ("Searches and quota" says why). `analysis/history.ts` gives `region: null` to a summary from before, and now brings
  both families' summaries to their current form, not only `latest.json`.
- **`claims.json`: no share of the biggest channels when each has one lure.** That run gave the top channel's share of
  the views (and the top two's) although every channel had a single lure: with the exact total beside it, that was the
  views of one video to two significant figures. Both are `null` in such a run, and `keepRunLevel` does not bring them
  back. `luresHoldingHalfOfViews` stays: it says that one video holds at least half of the views, not how many.
- **The views of a run come with how few videos hold them**, in the README's table and on the home page: the total of
  that run reads as if 49 lures were watched, and one of them has most of it. The README's headline leaves it out.
- **The quota was described as it was before June 2026** (100 units a search, of 10,000 a day). Searches have an allowance
  of their own, 100 a day: "Searches and quota" and its test follow it, and a census prints both.

## Changes of 23 Dec 2026 (signal set v3.1, and a correction)

### The correction: most views of the first downloads run were on two honest videos

Run `2026-12-22T2133`, the first of the downloads family, was published with 49 lures and the sum of their views. The next
day the flagged videos were read again: 33 of them could be (they were also in other runs of the same searches, kept in
private for less than 30 days). **Two were honest videos flagged by mistake, and they held most of the views.** One was a
setup guide that tells its readers to *avoid* links in comments, which `link_in_pinned_comment` took for a link there. The
other linked to its sponsor through a shortener and to a Discord "to get help". The other 31 do hand out a download, with
warning signs.

- The views of that run must not be quoted. `analysis/corrections.ts` says so: `history.json` keeps the line and lists the
  correction, `claims.json` has it in `downloads.correction` with `viewsOnLures`, `top7ShareOfViews`,
  `luresHoldingHalfOfViews` and `mostViewedTemplateShareOfViews` at `null`, and the README and the home page give it in
  place of the sum. `latest-downloads.json` keeps the counts that day's rules gave until the next run of the family.
- **The two are out of the list the extension ships with.** A listed video gets the full warning whatever its text says, so
  their hashes were taken out of `liveLureHashes` in `latest-downloads.json` by hand (48 to 46). No released extension had
  them: 0.5.0 came out before that run.
- The free-cheat numbers are not touched: none of the lures of the raw exports of that family stops being one with v3.1.
- **Both mistakes are fixed in v3.1**, below, and videos made up in their shape are in the tests
  (`test/helpers/honest-videos.ts`).
- **A video that newer rules no longer flag leaves the numbers about the followed lures.** The census closes it as
  `cleaned` under another signal set than the one that flagged it; `survival.json` now counts it only in `unflagged`, and
  the views it gained enter no sum (`unflaggedByRules` in `census/lib.ts`).

### Signal set `v3.1`

- **Two new signals that count only beside another one**, never alone. Under a title that gives a crack or a cheat away, a
  link to it on an unknown site is that other sign, so the two together make a warning:
  - `bait_title`: the title offers a cheat, a crack or activator, a hacked app, a generator or a script. Not when it asks
    ("is it safe?"), warns, teaches, tells a story or speaks of a game of its own; and a cheat that is only named, with no
    word that gives it ("free", "download"), needs a sign that hands something over, because it may be a paid one.
  - `download_link`: under such a title, a link to the download on a site that is no official store, maker's site or social
    network; or the chat it sends to, when that is its only link. Not when another sign already speaks of the link.
- **56 more link lockers and shorteners**, from the lists of public tools that skip them and from uBlock Origin's own, and
  Discord invites written as `dsc.gg`.
- **Fewer false alarms.** The title gate no longer opens on a cheat sheet, study hacks, an exam to crack, an ESP32 or a game
  the author makes. Advice against such links ("avoid links in comments", "no abras enlaces en los comentarios") points to
  none. A Discord "to get help" hands out nothing. A shortened link and a shared file count as one sign under an ordinary
  title, and as none when they are the everyday ones (Google Drive, Dropbox, bit.ly, TinyURL). Several weak signs are
  dropped, as one was, when the title asks or warns and the text warns too.
- **What it changes against `v3.0`** on the distinct videos of the two raw exports (both searched only for free cheats):

  | | Videos | Lures, v3.0 → v3.1 | suspicious → lure | clean → lure | suspicious → clean | clean → suspicious |
  |---|---|---|---|---|---|---|
  | Lure searches | 849 | 211 → 443 | 138 | 94 | 3 | 1 |
  | Only control searches | 365 | 2 → 4 | 1 | 1 | 6 | 1 |

  No lure stops being one. **So the census will flag about twice as many free-cheat videos from its first run with v3.1:
  that is a change of rules, not of YouTube**, and `history.json` marks it (`signalSetChanges`). These are counts: of run
  `2026-12-20T1529`, kept for round 2, no video, title or label was read for v3.1. `test/signals-v31.test.ts` checks the
  numbers where the exports are.
- **What was read, and what was blind.** The labels below are by the AI model that writes the rules (Claude), from the
  title and the description, with the codebook. Nobody else has labelled these videos, so this is a check of the rules, not
  a measurement of them:

  | Videos | Read | v3.0 warns on | v3.1 warns on |
  |---|---|---|---|
  | 18 searches for honest videos, 896 videos | the 2 warnings | 1: an honest video about safety | 1: a cracked game on a file host |
  | 10 searches for lures, 498 videos (first reading) | 119: 79 lures, 26 honest, 14 undecided | 12 lures, 0 honest | draft: 68 lures, **6 honest**, 5 undecided |
  | 12 other searches, 600 videos (second reading, **rules fixed by hash before searching**) | 83: 38 lures, 30 honest, 15 undecided | 19 lures, 0 honest, 2 undecided | **32 lures, 0 honest, 6 undecided** |

  The six honest videos of the first reading (four shops of paid cheats, two official trials behind an affiliate link) were
  what the last changes fixed. Round 1's labels were used to write these rules too, so v3.1's results on them say nothing
  and are not given. After the second reading the rules changed once more (more names of Roblox games beside
  "script", "unlock all" tools, titles that ask), so the set that ships is slightly wider than the one it checked: on those 83
  videos it warns on 35 lures, 0 honest and 6 undecided, but it had seen them by then.
- **It still misses more lures than it catches.** 36 of the 319 videos that both sets let through in the second reading's
  searches for lures were read too: 5 were lures and 9 undecided. From them, a rough estimate of the lures the checked rules
  catch is 35 % (between 20 and 60 %), against 16 % for v3.0 (9 to 28 %). It misses generators of gift cards with no link in the text, pages given only by voice, "how to get X free" with nothing
  but a Discord, and titles written with accents over each letter or digits for letters.
- **No round has measured v3.1.** It is frozen in `analysis/frozen/v3.1`, and round 2 measures it in place of v3.0
  (`docs/ROUND2.md` says when and why). The videos read on 22 and 23 Dec 2026 cannot measure the downloads family either: that
  needs a later run without them.
- **`claims.json`**: `ships.signalSet` is `v3.1`.

## Changes of 24 Dec 2026 (signal set v3.2)

- **Five honest videos that v3.1 warned on**, found by reading its warnings one by one in private searches made for this.
  They are of three kinds, and each got the full warning for words that mean something else there:
  - **A crack in a picture.** A photo lesson about removing one read as "Photoshop crack". A crack in a picture or in a thing
    ("cracked paint texture", "wall crack effect") is no cracked program any more; a "Photo Editor crack" still is.
  - **A free program that does what a paid one does** (three of them) read as the paid one for free. A clone, an alternative or
    "free vs Pro" offers another program; "a free CapCut Pro: …" does too, when the text says that it is open source. An app
    that patches the paid one is still flagged, whatever its text says of itself.
  - **"100% safe" beside a bit.ly**, in the advertising of an ordinary tool. In the text of an ordinary video it says
    nothing now, alone or with an everyday short link; a title that says it keeps the small note. "No virus" and
    "undetected", which answer what nobody asked, still count, and so does "100% safe" beside any other sign or under a
    title that gives a paid program away.
- **What it changes against `v3.1`.** Nothing on the distinct videos of the two raw exports, 849 of the lure searches and
  365 only of the control ones: no verdict and no signal (`test/signals-v32.test.ts`, by counts only, where the exports
  are). On the texts read for this and for v3.1, from other searches, those five stop getting the warning, one more video,
  which warns about pirated downloads, loses the small note for "100% safe", and no other warning or note changes.
- **This is a repair, not a measurement.** The AI model that writes the rules (Claude) read the warnings and then changed
  the rules, so how many it read, and how many were right, would say little about how often v3.2 is wrong, and it is not
  given. No round has measured v3.2. It is frozen in `analysis/frozen/v3.2`, and round 2 measures it in place of v3.1.
- **One of the five is in a published run.** The photo lesson was flagged in the census of 24 Dec 2026, 00:29 UTC (run
  `2026-12-24T0029`), and holds less than 1 % of its views. The counts of that run stay as that day's rules gave them, and
  `analysis/corrections.ts` puts the correction beside them, in `history.json`, `claims.json`, the README and the home page:
  at least one of its 83 flagged videos is honest. No sum is taken back. It says "at least" because the list of that run
  mixes its videos with older ones the census follows, so how many of the 83 were read again is not known.
- **It is out of the list the extension ships with.** A listed video gets the full warning whatever its text says, so its
  hash was taken out of `liveLureHashes` in `latest-downloads.json` by hand (88 to 87), as on 23 Dec. No released extension
  had it. From its first run with v3.2 the census itself closes the videos v3.2 no longer flags (`unflagged` in
  `survival.json`).
- **`claims.json`**: `ships.signalSet` is `v3.2`.

## Second change of 24 Dec 2026 (signal set v3.3)

- **Two small notes with nothing behind them.** The census run of 17:20 UTC warned on one of its 330 control videos. To see
  whether a warning like that is a false alarm, its control searches were made again, in private, and what Baitline said of the
  videos was read. No rule changes for the warnings. Two small notes, the kind that does not stop a click, were for nothing:
  - **Minecraft's Marketplace Pass** ("Marketplace Pass: minecraft.net/…") read as the password of an archive.
  - **"No ban"** ("sin baneo") among the tags of an XP map for Fortnite. Alone, it says nothing now when the title offers no
    fake download and gives nothing away, and the video hands out none. "Undetected" and "no virus" count as before, and so
    does "no ban" beside any other sign.
- **What it changes against `v3.2`.** On the distinct videos of the two raw exports, 849 of the lure searches and 365 only of
  the control ones, one control video loses the small note of the password. No warning changes (`test/signals-v33.test.ts`,
  by counts only, where the exports are).
- **This is a repair, not a measurement**, by the AI model that writes the rules (Claude), as v3.2 was. No round has measured
  v3.3. It is frozen in `analysis/frozen/v3.3`, and round 2 measures it in place of v3.2.
- **`claims.json`**: `ships.signalSet` is `v3.3`.

## Headline numbers, evaluation statistics and blocklist detail (review of 20 Dec 2026)

### `claims.json`: the numbers Baitline may quote

Written by `analysis/claims.ts` (the census Action runs it after every census) and again at the end of
`analysis/evaluate.ts`, `analysis/reputation.ts` and `analysis/findings.ts`, from `latest.json` and the run file it
names, `network.json` (same run), `evaluation.json`, `reputation.json`, `survival.json`, `findings.json`,
`removals.json` and `reports.json`, and for `downloads` from `latest-downloads.json`, its run file,
`network-downloads.json` and the `downloads` block of `survival.json`. `analysis/reports.ts` does not write it (it writes `reports.json` only), so the
author's commits and the census bot's never edit it at once; `reportExperiment` follows `reports.json` at the next
census. It has no timestamp of its own, so rebuilding it from the same files changes nothing. **The README and the
website should quote a headline number only from this file, with its scope.**

Without the private run file (a fresh clone, the Action before its first census, a lost cache) the run-level numbers
already published for the same run are kept (`keepRunLevel`: `medianViewsPerLure`, `top7ShareOfViews`,
`luresHoldingHalfOfViews`, `topChannelShareOfViews`, `top2ChannelsShareOfViews`, `spanishSearches`,
`mostViewedTemplateShareOfViews`), and so are `signalSet` and `rule` (from `latest.json`): a known value is never
replaced by null, and `test/clean-clone.test.ts` checks that nothing published changes there. A single channel's
figures kept that way are brought to today's form first (no views, no video count of one channel, shares to two
decimals).

Top level: `about`, `rules` (how to word the numbers, including which comparisons are shown), `ships` (the live
signal set and the extension's operating points, not evaluated), `sources`, then the sections below. A claim is an
object with `value`, its denominator (`of`, or the counts behind it), `ci95` and `interval` (the method) where there is an interval,
`bounds` where undecided labels could move it, and `scope`: the exact population and meaning. Shares are fractions
rounded to 3 decimals (0.256 = 25.6 %). A section is null when its source file is missing (`downloads` is absent until
that family's first run); census claims that need the run file are null once the run file is gone.

| Section | Claims |
|---|---|
| `census` | `run`, `date`, `searches`, `windowDays`, `region`, `signalSet`, `querySet`, `rule`; `videosSeen`, `lures`, `viewsOnLures`, `medianViewsPerLure`, `top7ShareOfViews`, `luresHoldingHalfOfViews`, `topChannelShareOfViews` (a share to two decimals: no views and no video count of a single channel) and `top2ChannelsShareOfViews` (a share to two decimals, and the two channels' flagged lures together), both `null` in a run with as many lures as lure channels, `lureChannels`, `controlFlagged` (control videos Baitline flagged: unlabelled, so not a false-alarm rate), `sharedTemplates`, `coordination` and `largestSharedLink` (from `network.json` for the same run), `mostViewedTemplateShareOfViews` (exact share from the run file, no views; `channels`, `videos`, and `topTwoChannels`: `share` of the template's views held by its two channels with the most, to two decimals, and their `videos` together), `spanishSearches` (flagged lures found by at least one Spanish search, and only by Spanish searches; the language of the descriptions is not recorded) |
| `downloads` | the last run of the downloads family (absent before its first): the claims of `census` with their own scopes (and, in either section, `correction` when the run has one, with the claims it takes back, if any, at `value: null`) (other searches; not evaluated; its controls not labelled), its median rounded to two significant figures and no `top7ShareOfViews` while fewer than 5 lures are left beside the top 7 (the exact total minus the top 7 would give theirs); `topics` (`counts[]`: `name` and the fields of `latest-downloads.json`'s `topics[]`; `scope`) and `survival` (the claims of `survival` for its lures, or `null`). A rule says never to add it to `census`, draw both as one trend, or quote the evaluation for it |
| `evaluation` | `labels` (annotators, `sameModelFamily`, `humanLabelled`, `humanAdjudicated`, agreement and kappa on the sample, per stratum and `agreementCensusWeighted`/`kappaCensusWeighted`, `sameDecidedLabel`, disputes, undecided videos, `aiAddressedText`), `provenance` (what was measured, how the threshold was set, what was tuned on round 1, what ships), `precision` (exact Clopper–Pearson, with counts and `channelsAsUnit`), `baseline` (flag every video), `prevalence` (with `estimatedLures` and `leanToDecided`), `recall` (central, `ci95`, `bounds`, `leanToDecided`), `controlFalseAlarms` (exact, with `channelsAsUnit`), `exploratoryOneSignal`, `blocklists` (`allLures`, `luresWithLookedUpLink`, `luresWithoutLookedUpLink`, `hitsByGranularity`, `genericHostLinks`, `domains`, `lookups`, `differences`: paired, with `clear`), `sensitivity` (`leanToDecided`, `withoutPremise`), `missedLures` (by number of signals, by single signal, by how the download is handed out) |
| `survival` | `tracked`, `withPublishDate`, `removed`, `followUp` (`from`, `to`, `days`, `hours`), `curve`, `medianDaysUp`, `status`; `afterFlagged` (`medianDays`, `stillUp[]`, `lures`: days since the first flag), `viewsGainedAfterFlagged` (`value`, `lures`; `null` value until 7 days of follow-up), and `sentence`: the January sentence built only from the numbers that are ready ("The census followed N lures for D days: half of them were removed within X days of being flagged, and they gained Y views after Baitline flagged them"; with fewer than half removed, the share still up at the longest day that is ready), `null` until one of them is |
| `talksToAi` | `sentence`, `videos`, `channels`, `views`, `topChannelVideos`, `distinctWordings`, `games`, `flaggedByV1Signals`, `otherSignalsNow`, `anyInstructionToAi`, `labelled`, `reading` |
| `removalLabel` | from `removals.json`: `run`, `drawnOn`, `daysFollowed`, `primaryDay`, `reportedExcluded` (lures of the report experiment left out), `groups` (`lure`, `suspicious`, `clean`: `followed`, `channels`, `population`, `removedSoFar`, `atPrimaryDay` with `removed`, `of`, `share`, `ci95` clustered by channel, `channels`, `unknown`), `lureWithoutReportedChannels`, `status`, `scope`; `null` until the first cohort exists |
| `reportExperiment` | from `reports.json`: `design`, `plannedOn`, `unit`, `commitment`, `batches[]` (`batch`, `planned`, `reportedOn`, `reported`, `within7Days`, `within14Days`, `stillUp`), `concurrentWindow` (with its `test`), `lastCheck`, `status`, `scope` |

`test/claims.test.ts` fails if the `evaluation` or `talksToAi` section is out of date with its source files. The
`census`, `survival`, `removalLabel` and `reportExperiment` sections follow `latest.json`, `survival.json`,
`removals.json` and `reports.json` once `node analysis/claims.ts` runs, which the census Action does after every census.

### What changed in `evaluation.json` (and `evaluation-round-<n>.json`)

No field was renamed or removed; the values of `tp`, `fp`, `fn`, `tn`, `precision`, `recall`, `f1` and `ci` follow the
corrected estimator:

- **Weights.** A settled census video (labelled lure or legit) stands for stratum size / settled videos of its stratum:
  videos left undecided ("unclear", or a disagreement nobody settled) are missing at random within their stratum.
  Before, it stood for stratum size / sampled, so the undecided videos' share of the population vanished and recall
  was a best case (round 1: 32.7 %, now 25.6 % with bounds 23.8–32.7 %).
- **Intervals.** 95 % cluster bootstrap: channels resampled within each stratum (one channel often posts several
  lures), weights recomputed in every replicate, undecided videos kept in it as missing. Where a precision is a plain
  proportion of one stratum (Baitline at 2 or more signals), the exact Clopper–Pearson interval replaces the bootstrap,
  which could only say "100–100 %".

Added fields: `methods[]`, `exploratory[]` and `baseline` carry `ciMethod`, `bounds` (worst and best case for the
method over every assignment of the undecided videos), `scenarios` (`undecidedAllLure`, `undecidedNoneLure`) and
`counts` (unweighted: `flagged`, `flaggedLure`, `flaggedUndecided`, `lures`, `luresFlagged`); `baseline` ("Flag every
video", whose precision is `prevalence`); `agreement.perStratum[]` (`n`, `percent`, `kappa3`, `kappaLure`; null kappa:
one label only); `annotators.human`, `annotators.blinding` (`annotators.adjudicated` now counts the disagreements a
person settled); `control.falseAlarms` and `control.falseAlarmsAtOneSignal` (`value`, exact `ci`), `control.lureLabelled`,
`control.undecided`; `strata[].channels`, `strata[].maxPerChannel`; `design.weights`, `design.bootstrap` (`reps`,
`seed`, `unit`); `labelSource`; `prevalence`; `blocklistComparison`; `human` (null until a person labels).

### What changed in `reputation.json`, `findings.json` and `survival.json`

- **`reputation.json`.** Per video: `lookups` (`domains`, `exactUrls`), `flaggedBy` (`ownDomain`: a domain the video
  links to was listed, URLhaus "ever listed" or 2+ VirusTotal engines; `exactUrl`: the exact link on a file host or
  shortener was listed) and `notLookedUp` (`chatLinks`: Discord or Telegram invites, never looked up;
  `pointsToComment`: the description sends readers to a pinned or first comment). Top level: `collectedAt`,
  `lookupsFrom`, `lookupsTo`, `minutesAfterCollection`, `queried`, `notQueried` (Google Safe Browsing), `domains`,
  `grain`, `genericHostLinks.byKind`; `checkedAt` is the time of the last lookup used. When every lookup is cached,
  `node analysis/reputation.ts` rebuilds the file with no key and no request.
- **`findings.json`.** `talksToAi.videos`, `channels` and `views` count the videos carrying the published `sentence`
  itself (20 Dec 2026: 6 videos, 4 channels, 62,138 views). The earlier 7 / 5 / 67,608 counted any wording addressed to
  an AI reader; that scope is now `anyInstructionToAi` (with its `wordings`). Added: `topChannelVideos`,
  `distinctWordings`, `signalNow`, `games`, `labelled` (round-1 labels of these videos), `scope`, and `reading`: the
  sentence appears aimed at AI readers, or may be a leftover from a description written with an AI tool.
- **`survival.json`.** Kaplan–Meier counts a removal only inside its own risk interval (two zero-length intervals had
  driven the estimate below zero). Steps are published only with at least `minAtRisk` (10) lures at risk: the curve
  starts at `curveFrom` (conditional on being up then) and stops when the risk set shrinks; `removedOffCurve` counts the
  rest. `observedDays` now means days from the first sighting of a tracked lure to the last census (`followUp`), to
  one decimal: 0 means less than 0.05 days, see `observedHours`; the longest single observation is
  `longestObservedDays`. Lures that stopped being lures while still up (`cleaned`) are censored, not counted as removed.
  Run files are read from `data/runs-private/` or `data/public/runs/`; either may be missing.

### New files in a labelling round folder

- `channels.json`: a salted key for each sampled video's channel (never a channel id): the bootstrap's resampling unit.
  Written by `analysis/sample.ts`, or by `analysis/evaluate.ts` while the run file still exists (round 1).
- `human-*.jsonl`: a person's labels, one line per video in the annotators' format
  (`{"id": "...", "label": "lure|legit|unclear", "why": "..."}`; extra fields such as `annotator` are ignored). A
  person's label settles a disagreement and replaces the models' label where it differs; `evaluation.json` → `human`
  reports the person's agreement with each model and with the models' consensus. Run `node analysis/evaluate.ts`
  (plus the round folder for round 2 on) after adding one.
- `annotators.json` may carry `blinding`: how the items reached the annotators without the key. Round 1's items sat
  next to `key.json` and `verdicts.json`, so its blinding rested on instructions.

### Second review of 20 Dec 2026 (evening): what was added

- **`evaluation.json`.** `agreement.censusWeighted` (`percent`, `kappa3`, `kappaLure`: the census strata weighted back
  to the run, stratum size / sampled) and `agreement.sameDecidedLabel`; `blocklistComparison.differences` (paired
  differences of recall on the same lures from one cluster bootstrap of 10,000 resamples: `value`, `ci`,
  `atOrBelowZero`, `clear` when the interval leaves 0 out); `sensitivity.leanToDecided` (each undecided video takes the
  label of the annotator who decided) and `sensitivity.withoutPremise` (without the sampled videos of the premise check
  that set the threshold); `robustness` (the exact intervals with the channel as the unit); `missedLures`;
  `aiAddressedText` (sampled videos whose text speaks to AI readers, and how the AI annotators labelled them);
  `provenance`; and, for rounds that compare frozen signal sets, `setComparison`, `newTemplates` and `models`.
  Round 1 labels each signal and scores nothing with the live rules: `analysis/frozen/` keeps the measured sets.
- **Round folders.** `premise-ids.json` (round 1: the 60 videos of the premise check, copied from the research notes
  outside the repository); `model-<name>.jsonl` (AI labels as a second source, never the gold); `key.json` of round 2
  carries `signalSets`, `primary`, `provenance`, `seedSha256` and, per video, `similarToEarlier` and `jaccard`;
  `verdicts.json` of round 2 carries each video's score under every frozen set (`bySet`).
- **Human batch.** `dev/human-batch.mjs` writes `data/raw/labeling/human/batch-1.jsonl` (126 videos: every video the
  two AI annotators left undecided, the videos whose text speaks to AI readers, then a seeded random sample) and
  `batch-1-key.json` next to it, which the person labelling must not open.
- **Round 2** is pre-registered in [ROUND2.md](ROUND2.md); `analysis/round2.ts` draws it (`check`, `seed`, `draw`).
- **Fresh clone.** `analysis/evaluate.ts`, `reputation.ts`, `findings.ts`, `sample.ts`, `round2.ts` and
  `dev/human-batch.mjs` print one line and change nothing when the private data they need is not on the machine.

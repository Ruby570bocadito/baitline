# Data

What Baitline publishes in `data/public/`, which script writes each file, what every field means, and how long the
data is kept. Everything here is produced by a script; nothing is typed by hand.

## Rules for every published file

- **Public metadata only**, read through the YouTube Data API. No link from a description is ever visited, resolved
  or downloaded.
- **No live link.** A download link is reduced to its defanged host (`mediafire[.]com`) plus `key`, the first 16 hex
  characters of the SHA-256 of the normalised link: enough to see that ten channels share one folder, never enough to
  open it. Titles are defanged too (`hxxps://…`, `krnl[.]gg`).
- **No description**, ever. `test/published-data.test.ts` fails the build if a file in `data/public/` holds a live
  link or a `"description"` field.
- **Fields are only added**, never renamed or removed: `web/sync-data.mjs` and `extension/build.mjs` read these files.
- **Atomic writes**: each file is written to a temporary file and renamed into place, so nobody reads half a file.
  A census writes its three files only after every API call succeeded; a failed run changes nothing.

## Who writes what

| File | Written by | When |
|---|---|---|
| `runs/<stamp>.json` | `census/run.ts` | every census (GitHub Action, 06:17 and 18:17 UTC) |
| `tracker.json`, `latest.json` | `census/run.ts` | every census |
| `survival.json` | `analysis/survival.ts` | after every census |
| `network.json` | `analysis/network.ts` | after every census |
| `history.json` (+ retention; fills missing `published` in `tracker.json`) | `analysis/history.ts` | after every census, also when the census is skipped |
| `week.json` | `analysis/week.ts` | after every census |
| `evaluation.json`, `evaluation-round-<n>.json` | `analysis/evaluate.ts` | by hand, after a labelling round |
| `reputation.json`, `reputation-round-<n>.json` | `analysis/reputation.ts` | by hand (URLhaus and VirusTotal lookups) |
| `findings.json` | `analysis/findings.ts` | by hand |

`census/run.ts` exits with **0** when done, **1** when it failed and wrote nothing, and **2** when the YouTube API
quota ran out (nothing written; the quota resets at midnight Pacific time). Network errors, timeouts, rate limits and
5xx answers are retried with exponential backoff first. Without `YOUTUBE_API_KEY` the Action skips the census with a
warning and still runs the analysis and the retention.

## Files and fields

### `runs/<stamp>.json` — every video of one census pass

Kept 30 days (see Retention). `<stamp>` is the UTC time of the run, e.g. `2026-12-20T1147`.

| Field | Meaning |
|---|---|
| `generatedAt` | time of the run (ISO 8601) |
| `queries`, `controlQueries` | the census searches and the control searches (legitimate tutorials) |
| `windowDays` | only videos published in this many days before the run are searched (60) |
| `signalSet` | ids of the signals active in `src/signals.ts` when the run was scored |
| `videos[]` | one row per video, below |

Each row: `id` (YouTube video id), `title` (defanged), `group` (`census`, or `control` when only a control search
found it), `published`, `views`, `channelId`, `channelAgeDays`, `channelVideos`, `oldQuietChannel` (channel older than
5 years with 20 videos or fewer), `signals` (signal ids found in the title and description), `score` (number of
signals), `verdict` (`lure` at 2 or more, `suspicious` at 1, `clean`), `queries` (which searches found it),
`destinations[]` (`host`, `key`, as above; social profiles and official sites are left out).

Older runs miss the fields added later: `2026-12-20T1135` has no `group`, `controlQueries`, `oldQuietChannel` or
`title` (every row is census); `windowDays` and `signalSet` start with the next census. The titles of
`2026-12-20T1147` were added afterwards from the raw export of the same run (`census/backfill-titles.ts`).

### `tracker.json` — every lure ever seen, and when it disappeared

`updatedAt` (last census) and `videos`, keyed by video id: `firstSeen`, `lastAlive` (last census that still found it
public), `removedAt` (first census that did not: deleted, made private or unlisted, or channel removed; `null` while
up), `views` (refreshed every census while up), `channelId`, `signals` (at first sight), `published` (set by the census;
for lures tracked before that, `analysis/history.ts` copies it from the run files before they are deleted). Only
census lures are tracked, never control videos.

### `latest.json` — the summary of the last census

`generatedAt`, `run` (name of the run file), `windowDays`, `queries` (number of census searches), `videosSeen`,
`lures`, `suspicious`, `lureChannels`, `lureChannelsOldQuiet`, `control` (`videos`, `flaggedAsLure`), `talksToAi`
(`videos`, `channels` with the "talks to AI" signal), `viewsOnLures`, `tracked`, `trackedRemoved`, `liveLureIds` (the
list the browser extension ships with), `sharedDestinations[]` (`key`, `host`, `channels`, `videos`, `views` for each
link used by 2 or more lure channels in this run).

### `history.json` — one line per census, kept for good

`updatedAt` (date of the newest run in it), `retentionDays`, `note`, and `runs[]`, one line per run, oldest first:
`run`, `date`, `queries`, `videosSeen`, `lures`, `suspicious`, `viewsOnLures`, `lureChannels`, `sharedDestinations`
(links shared by 2 or more lure channels), `control` (`videos`, `flaggedAsLure`; `null` before the control group
existed). Only counts and sums: no video, channel or title. A line is recomputed while its run file exists and kept as
it is after the run file is deleted.

### `week.json` — lure of the week

The census lure first seen in the 7 days before the last census with the most views; if there is none, the most
viewed lure of the last census (`fallback: true`). Fields: `generatedAt` (the last census), `windowDays`, `weekFrom`,
`weekTo`, `rule`, `fallback`, `candidates` (lures first seen in the window), and `lure` (or `null`):

| Field | Meaning |
|---|---|
| `id`, `title` | video id and defanged title |
| `views`, `published`, `firstSeen`, `stillUp` | from the tracker |
| `signals`, `signalLabels` | signal ids and their plain-English labels (as the extension shows them) |
| `game`, `games` | game named in the title (Roblox, Fortnite, Minecraft, Valorant, CS2, GTA…); executors count as Roblox |
| `promise`, `promises` | what the title promises, most specific first (Robux generator, executor, aimbot, ESP / wallhack, mod menu, hack client…) |
| `downloadLink` | `present`, `hosts` (defanged), `sharedWithOtherChannels`, `otherChannels`: other channels whose lure videos hand out the same link, in the runs on disk |

The keyword maps are in `analysis/week-lib.ts`.

### Analysis files

- `survival.json`: Kaplan–Meier on the tracker, in days since publication with delayed entry (`tracked`,
  `missingPublishDate`, `removed`, `stillUp`, `medianDaysUp`, `steps[]` of `day`, `survival`, `atRisk`, `removed`,
  `observedDays`).
- `network.json`: channels linked by the same download link, from the lure rows of the runs on disk (so the last 30
  days). Channel ids are replaced by a short hash (`c:<hash>`); destinations are `d:<key>` with their defanged host.
- `evaluation.json`: round 1 of the blind evaluation (method in [EVALUATION.md](EVALUATION.md)); later rounds go to
  `evaluation-round-<n>.json` with the same fields. `round` and `design` (operating points fixed before labelling,
  exploratory ones, whether blocklists were looked up, how many earlier-round videos were left out) were added later.
- `reputation.json`: blocklist lookups per sampled video of round 1 (`links`, `flagged`, `unseenByVirusTotal`; no
  link). A later round writes `reputation-round-<n>.json`, so round 1 is never overwritten.
- `findings.json`: counts behind the "talks to AI" finding of 20 Dec 2026.

## Retention (YouTube API Services terms)

The terms do not allow keeping API data for more than 30 days without refreshing it.

- **Run files** are snapshots that are never refreshed. `analysis/history.ts` first writes their line into
  `history.json` and copies into `tracker.json` the publication dates it still lacks (the survival analysis needs
  them), then deletes every `runs/*.json` whose run is more than 30 days old. A run file whose line is not in
  `history.json` is never deleted. `node analysis/history.ts --dry-run` shows what it would delete.
- **`tracker.json` and `latest.json`** are rewritten by every census and refreshed then (views and status of every
  lure still up). Lures already removed keep their last values: YouTube no longer serves them, so they cannot be
  refreshed. If the census stops for more than 30 days, `analysis/history.ts` warns that the tracker is stale.
- **`week.json`, `survival.json`, `network.json`** are rebuilt from the files above after every census.
- **`history.json`** holds only aggregates (counts and sums per run), no API data about any single video.
- **`data/raw/`** (git-ignored, never published) holds the raw exports (`BAITLINE_RAW=1`: defanged descriptions and
  raw links) and the labelling rounds. It is API data as well: delete raw exports and labelling `items-*.jsonl` once
  they are 30 days old and no longer needed. The labels, `key.json` and `verdicts.json` (Baitline's own verdicts for
  the sampled ids, copied from the run so a round can be re-evaluated after its run file is gone) are enough to
  re-evaluate a round.
- **Test fixtures** (`test/fixtures/`) are pseudonymised: the shape and numbers of the run of 20 Dec 2026 with made-up
  video and channel ids, no titles and no descriptions (`test/fixtures/build.ts`).

## Labelling rounds (data/raw/labeling, git-ignored)

Round 1 is the folder itself; round `n` is `round-<n>/`. Each holds `items-1.jsonl` and `items-2.jsonl` (what the
annotators see: id, defanged title, start of the defanged description), `key.json` (stratum and weights of each
sampled id), `verdicts.json`, the labels `labels-A-*.jsonl` and `labels-B-*.jsonl`, optionally `adjudicated.json` and
`annotators.json`, and the `disputed.jsonl` that `analysis/evaluate.ts` writes.

```bash
# a new blind round from a later census, leaving out every video already used by round 1
node analysis/sample.ts data/public/runs/<run>.json data/raw/<run>.jsonl --round 2
# after the two annotators have labelled it
node analysis/evaluate.ts data/raw/labeling/round-2
```

A new round's `key.json` records its seed, the earlier rounds it left out and its operating points (2 or more signals,
and 1 or more signals) before any label exists, so these are reported as results, not exploration.

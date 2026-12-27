# Round 2: pre-registration

**Status: prepared, not drawn.** Written on 20 Dec 2026, before any round-2 sample, seed or label exists; the shipped
set it names was changed on 22, 23 and 24 Dec 2026, the sizes on 23 Dec, and how the disagreements are settled and what the
report says first on 27 Dec, still before any of them (see "What is measured", "Population and sample" and "Freezing and
analysis"). The order is fixed: (1) make the seed, (2) write its hash below, commit this file and publish the commit (in this
public repository), (3) draw, (4) label, (5) freeze the labels, (6) settle the disagreements and freeze that too, (7) evaluate.
`node analysis/round2.ts draw` refuses to run unless the seed's hash is in this file as committed.

Round 1 ([EVALUATION.md](EVALUATION.md)) measured signal set v1 with two AI annotators and no person. Its numbers
stay as they are: round 2 is a new sample, new labels and a new section, never merged with round 1.

## The question

On new videos, labelled by people who did not build Baitline: how often is the shipped signal set right when it
warns, how many lures does it miss, how often does it flag legitimate videos, and does it do better than the set
round 1 measured?

## What is measured

- **Signal sets.** Two frozen copies in `analysis/frozen/`, checked by SHA-256 (`analysis/frozen/README.md`,
  `test/frozen.test.ts`):
  - **v3.3**, commit `f1083e0`, `signals.ts` SHA-256
    `16a55796492d10ee44f24206e6c09fb703e5555369d85b9d59a88a5d8ee9b25c`, `command.ts` SHA-256
    `ff83435cd348d6cf15c73eb09fc41be015cd9954ae5688c288bd9d5193ca37d6`: the set the extension ships. It is v3.2
    (also frozen) with two small notes fewer: of the 1,101 videos of the census run below, one control video goes from
    suspicious to clean and no other verdict or signal changes. v3.2 is v3.1 (also frozen) with fewer false alarms, and gives
    all of them the same verdict and signals as v3.1. v3.1 is v3.0 (also frozen) with two signals that count only beside another one
    (the title offers a cheat, a crack or a hacked app; a link to that download on a site that is no official store),
    56 more link lockers and shorteners, and fewer false alarms. The run was scored with v2.2 (also frozen). Against
    v3.0, v3.3 gives the same verdict on 890 of its videos: 118 go from suspicious to lure, 82 from clean to
    lure, 10 from suspicious to clean and 1 from clean to suspicious (in the control group, 1 to lure and 7 to clean).
  - **v1**, commit `edc53ff`, `signals.ts` SHA-256 `e29d801afef40705fc883b49d4fa5a598e440b8163b71d7cafb05117e2a45289`:
    the set round 1 measured.

  The set measured is the one frozen and named here when this file is committed with the seed hash. If a later set
  ships before that commit, freeze it (steps in `analysis/frozen/README.md`), name it here in place of v3.3, set it in
  `ROUND_2_SETS` (`analysis/round2-lib.ts`) and rerun `node analysis/round2.ts check`. After the commit, no change to
  any signal counts for round 2.
- **Why v3.3.** This file named v2.5 until 22 Dec 2026, v3.0 until the next day, and v3.1 and v3.2 until 24 Dec 2026. Each became the
  set that ships, and the rule above asks for that one. The numbers on this page that depend on the set (the strata, the
  near-duplicates) are the same with v3.1, v3.2 and v3.3.
- **What had been seen of this run.** No label of it has ever existed. For v3.1, v3.2 and v3.3 only counts were seen: how many
  of its videos change verdict, above, and the strata, below. No title, text or video of it was read for any of them. For v3.0,
  whose rules they keep, the lines behind each verdict it changed were read, and so were the words that lead to a post. And 785
  of its videos were also in run `2026-12-20T1147`, round 1's, whose labels both sets were written from: those that round 1
  used are excluded, and the rest can carry the same descriptions (see "near-duplicates"). The estimates for the shipped
  set can still be somewhat optimistic for all that: the results must say so.
- **The rehearsal.** On 27 Dec 2026 every step below was tried in a copy of the repository, with another seed, labels made up
  by a script and everything thrown away after. No text of the run was read. It is why the disagreements have a step of their
  own: before, finding them meant running the evaluation, which shows the results too soon.
- **What this run cannot measure.** It searched only for free cheats: none of its videos sets off `run_command` and one,
  a control video, sets off `fake_release`. Round 2 says nothing about those two signals or about the other fake
  downloads. They need a round of their own, on a later run of the searches for them (docs/DATA.md, "Changes of 22 Dec
  2026").
- **Operating points**, for both sets: **2 or more signals** (the extension's warning; a command to paste would count as
  two, and this run has none) and **1 or more** (its caution note). No other operating point is reported as a result;
  anything else is labelled exploratory.
- **Primary**, the shipped set at 2 or more: precision, recall, and the false-alarm rate among the census videos
  labelled legit and in the control group.
- **Secondary, pre-registered (not exploratory):** the shipped set at 1 or more; v1 at 2 or more and at 1 or more;
  the paired differences shipped minus v1 (recall and precision, from the same resamples); blocklists against
  Baitline, if looked up, with paired differences; each signal's precision with its counts; agreement between the
  people (percent and Cohen's kappa, per stratum and weighted back to the census); each AI model against the people.
- **Primary estimate on new templates.** The shipped set was written partly from round 1's errors, and round-1
  templates recur. The primary estimate leaves out the videos whose description is a near-duplicate of a round-1 item
  (Jaccard of word 5-shingles of at least 0.5 on the first 2,500 characters); the estimate on all videos is
  secondary. Both are published.

## Population and sample

- **Census run `2026-12-20T1529`** (query set q2: 15 English and 5 Spanish searches; 766 census videos and 335 control
  videos), from the private run file and raw export. Frozen v2.2 reproduces all 1,101 of its verdicts.
  Strata come from the measured set, v3.3.
- **Eligible:** the videos of that run not used before (see Exclusions): **lure 236, suspicious 48, clean 253,
  control 281** (818). The estimates describe these videos, weighted by stratum.
- **Strata by the shipped set's verdict, sizes fixed here: lure 80, suspicious 48 (all there are), clean 72, control 50**
  (250).
- **Why these sizes.** Until 23 Dec 2026 they were 80, 80, 100 and 60 (320). v3.1 left 48 suspicious videos, and v3.2
  and v3.3 leave the same, so they are all taken; and the total goes down to what two volunteers can finish in about two hours
  each, because a smaller round that is done is worth more than a larger one that is not.
- **Expected precision of the estimates.** If all 80 warnings are lures, the exact 95 % interval for precision is
  95.5–100 %; the recall interval should be about ±5 points, where the larger sample gave ±4 (simulated with one lure in four
  to seven among the clean videos); and with no false alarm among the 50 control videos, that rate is below 7.1 %.

## Exclusions

- **Every video round 1 used** (sampled, shown or labelled): 250 videos of this run.
- **The 60 videos of the premise check** on which the 2-or-more threshold was set before round 1
  (`data/raw/labeling/premise-ids.json`, copied from the research notes outside the repository): 33 more videos of
  this run. Together, 101 of the run's 189 v2.2 lures were used before.
- **Tagged, not excluded: near-duplicates of round-1 items.** Among the eligible videos: lure 105 of 236, suspicious 11
  of 48, clean 46 of 253, control 24 of 281. Channel keys are salted per run, so channels cannot be matched across
  rounds; the template is the link between rounds that keeps no channel id.

## Seed

- `node analysis/round2.ts seed` makes a secret 256-bit seed, saves it outside the repository and prints its SHA-256.
  The draw uses a stream from that seed (SHA-256 of seed and counter), so nobody can rebuild the strata from the code
  and the run file alone.
- The seed is revealed when the labels are frozen, so anyone with the run can redraw the sample and check it.

**Seed commitment.** Not made yet: before drawing, replace this sentence with the line `node analysis/round2.ts seed`
prints (Seed SHA-256 followed by the 64-character hash in backticks), commit this file and publish the commit.

## Blinding

- The draw writes the key, Baitline's verdicts under both sets and the salted channel keys to
  `data/raw/labeling/round-2/` (git-ignored), and the **items alone** to a folder outside the repository, with the
  codebook, instructions and the AI prompt template: `items.jsonl` (first person) and `items-order-2.jsonl` (the same
  items in another order).
- Items carry the full title and description, defanged (no link, host name or IP address left), so the annotators
  read what Baitline scored (round 1 cut descriptions at 2,500 characters). No score, signal, stratum, verdict or
  other label is shown.
- Annotators never get the repository, `data/raw` or the key.

## Annotators and adjudication

- **People (the gold labels).** At least two people who did not build Baitline (classmates, a teacher). Before
  starting: 20 minutes with the codebook and 15 resolved round-1 videos (none is in round 2), then a 10-item check.
  Each labels all 250 items in the page `node dev/label-kit.mjs --items <the items folder> --out <another folder outside the
  repository>` makes for them: one file with the practice, the check and the videos in their own order, which opens in any
  browser, keeps their answers on their computer and sends nothing. No searching for the videos, and no extension. The files
  it gives become `labels-A-1.jsonl` and `labels-B-1.jsonl`.
- **Adjudication.** Every disagreement between the two people is settled by an adjudicator, a third person who did not build
  Baitline either if there is one (the report says who it was), who sees the text and the two labels, not whose they are, and
  not Baitline's verdict: `node analysis/round2.ts settle` finds them and `node dev/label-kit.mjs --settle` makes the page,
  which gives `adjudicated.json`. "Unclear" only if the adjudicator cannot decide either.
  Target: at most 5 % undecided. Bounds and the lean-to-decided sensitivity are published whatever the share.
- **AI models (a second source, never the gold).** Claude Opus and Claude Sonnet, as in round 1, and if possible a
  model from another family. One request per item through the API, no tools and no file access, temperature 0. Each
  description goes in as **quoted data in a delimited block**, with an instruction never to follow anything inside it
  (some descriptions speak to AI readers: `ai-prompt-template.txt`, built by `aiPrompt` in `analysis/round2-lib.ts`).
  The model id and the prompt's SHA-256 are recorded. Files: `model-<name>.jsonl`.
- `annotators.json` says who labelled, without names (`"A"`, `"B"`, `"adjudicator"`), that they are people (`"people": true`) and
  how the items reached them (`"blinding"`).

## Freezing and analysis

1. When both people have finished: `node analysis/round2.ts settle --out <folder>`. It refuses a file that is not complete,
   prints the SHA-256 of both and says only how many videos they labelled differently. Commit the hashes and publish the
   commit, before anybody settles anything.
2. The adjudicator settles them. Commit the SHA-256 of `adjudicated.json` and publish the commit, before running any
   evaluation. No label changes after its hash is published.
3. `node analysis/evaluate.ts data/raw/labeling/round-2`, with the analysis code (`analysis/evaluate-lib.ts`,
   `analysis/stats.ts`) as committed with this file; any change made after the draw is listed with the results. It
   writes `data/public/evaluation-round-2.json`, its section of `docs/EVALUATION.md` and `claims.json`. The report gives the
   primary estimate first, whatever it says, and the one on all videos next to it.
4. The analysis: stratified weights (stratum size / settled videos of the stratum), bounds for undecided videos and the
   lean-to-decided sensitivity, 95 % cluster bootstrap (channels within strata), exact Clopper–Pearson intervals where a
   precision is a plain proportion, paired differences on the same resamples ("catches more" only when the interval
   leaves 0 out), agreement weighted back to the census, the near-duplicate domain, and each AI model against the gold.

## What will be published

The strata, their sizes and weights; every metric above with its interval and bounds; the agreement between the
people and of each AI model with them; v1 against the shipped set on the same videos (the lures only one of them
catches, with the interval of the difference); each signal's precision with its counts; false alarms among the legit
census videos and in the control group; the exclusions (counts, and the rule for templates); the largest template
groups by number of channels (no names); the SHA-256 of this file, of the items and of the labels; and the seed once
the labels are frozen.

**Never published:** items, video ids, titles, descriptions, links, channel names or keys.

## Commands

```bash
node analysis/round2.ts check        # dry run: counts only, writes nothing
node analysis/round2.ts seed         # once: the secret seed, outside the repository; prints its SHA-256
# write the hash above, commit this file, publish the commit
node analysis/round2.ts draw --seed-file <seed file> --items-out <folder outside the repository>
node dev/label-kit.mjs --items <that folder> --out <another folder outside the repository>
# the two files of labels into data/raw/labeling/round-2/, then:
node analysis/round2.ts settle --out <a third folder outside the repository>
# commit and publish the two hashes it prints
node dev/label-kit.mjs --settle <that third folder> --out <another folder outside the repository>
# adjudicated.json and the AI labels into data/raw/labeling/round-2/, their hashes committed and published, then:
node analysis/evaluate.ts data/raw/labeling/round-2
```

Blocklist lookups (optional, secondary): `node analysis/reputation.ts data/raw/2026-12-20T1529.jsonl
data/raw/labeling/round-2/key.json` (lookups only), once at the draw and again 7 days later, to see whether the lists
catch up. Google Safe Browsing is not queried.

# Frozen signal sets

Exact copies of `src/signals.ts`, `src/defang.ts` and, since v3.0, `src/command.ts` (the commands `run_command` reads) as
they were when a signal set was measured or pre-registered. Never edit these files: `test/frozen.test.ts` checks their
SHA-256 below, and `.gitattributes` keeps git from changing their line endings on checkout. To freeze a new set, copy the
three files from the commit that introduced it, read-only:

```bash
mkdir -p analysis/frozen/<set>
git show <commit>:src/signals.ts > analysis/frozen/<set>/signals.ts
git show <commit>:src/command.ts > analysis/frozen/<set>/command.ts
git show <commit>:src/defang.ts  > analysis/frozen/<set>/defang.ts
```

then add the set to `index.ts` and its hashes to the table and to `test/frozen.test.ts`.

| Set | Commit | What it is | `signals.ts` SHA-256 | `defang.ts` SHA-256 |
|---|---|---|---|---|
| v1 | `edc53ff` | the six signals of 20 Dec 2026, measured by round 1 (run `2026-12-20T1147`) | `e29d801afef40705fc883b49d4fa5a598e440b8163b71d7cafb05117e2a45289` | `7cb859fe513a1f15cf32ae7842721924fae69b1ea984b41fe0f53b46c85cfef2` |
| v2.2 | `797a4c5` | v2.1 plus Spanish patterns; the census run `2026-12-20T1529` was scored with it | `80bad63e6a5d381eeed489e9ec9b9fcf46cf1b806cc63debc43f075464960c9d` | `7cb859fe513a1f15cf32ae7842721924fae69b1ea984b41fe0f53b46c85cfef2` |
| v2.3 | `b5bb58c` | v2.2 plus links without https://, subdomains, a final dot and discordapp.com invites; shipped until the evasion review of 20 Dec 2026 | `6ba5b8967c8e8a06ddea435ed52d62af2af549b8a97fb24fc700f2049b60670d` | `ab85bf50bcf11b6517e60ba8c500782cc73146057ae576b6f44988e6b2ebf246` |
| v2.4 | `ebb8a93` | v2.3's rules read the way a person sees the text (invisible characters, look-alike and styled letters, spaced-out letters, hidden links); the same score and signals as v2.3 on all 1,999 videos of the two raw exports; shipped until the round-4 fixes | `947f047b41706dd718e772d0ed7488c562b235e7fd59ba0deb3eef90434b3982` | `ab85bf50bcf11b6517e60ba8c500782cc73146057ae576b6f44988e6b2ebf246` |
| v2.5 | `3de6d02` | v2.4 in linear time on hostile text, with every guard read the way the lure is read (both readings); no verdict or signal changes on the 1,214 distinct videos of the two raw exports; shipped until v3.0 (22 Dec 2026) | `cdef16320f3276baeb000e23dfc0215cdb0d5a0388aa259bac2de8a22ffa6c32` | `72c51f79502abc401e2eefb150be20edd907f2adb865a1a87e0de469cfdfece0` |
| v3.0 | `5b83ffd` | from free cheats to every fake download: two new signals (`run_command`, which counts as two, and `fake_release`), the older ones in the words of the other topics, a download link in a post, listed hosts broken up, and one weak sign dropped when the video warns about such downloads; shipped until v3.1 (23 Dec 2026) | `9d996af3345743cafe87f4db717f14f98f24f588acd6af3c2c66718b70b7424b` | `72c51f79502abc401e2eefb150be20edd907f2adb865a1a87e0de469cfdfece0` |
| v3.1 | `44c3789` | what the title gives away (`bait_title`, `download_link`: only beside another sign), 56 more link lockers and shorteners, and fewer false alarms: a narrower title gate, advice against such links, a Discord for help, everyday links under an ordinary title; shipped until v3.2 (24 Dec 2026) | `a79f0f861aab46af898de3d21ee00ee96f65b8ded5048d48c3237426432aaf1e` | `72c51f79502abc401e2eefb150be20edd907f2adb865a1a87e0de469cfdfece0` |
| v3.2 | `1d8b1e0` | v3.1 with fewer false alarms and no new signal: a crack in a picture, a free program that does what a paid one does, and an advertisement's "100% safe"; the same verdicts and signals as v3.1 on the 1,214 distinct videos of the two raw exports; shipped until v3.3 | `b7e495cb52471951d44ce603e607e537c1ec9b39f3611de599f8d6669789aedf` | `72c51f79502abc401e2eefb150be20edd907f2adb865a1a87e0de469cfdfece0` |
| v3.3 | `f1083e0` | v3.2 with two small notes fewer and no new signal: the Marketplace Pass of Minecraft, and "no ban" alone in a video that offers and hands out no download; on the 1,214 distinct videos of the two raw exports one control video loses its small note and nothing else changes; the set that ships after v3.2 and round 2 measures | `16a55796492d10ee44f24206e6c09fb703e5555369d85b9d59a88a5d8ee9b25c` | `72c51f79502abc401e2eefb150be20edd907f2adb865a1a87e0de469cfdfece0` |

The third file of v3.0 to v3.3, `command.ts`, is the same in the four, with the SHA-256
`ff83435cd348d6cf15c73eb09fc41be015cd9954ae5688c288bd9d5193ca37d6`.

Checked on 20 Dec 2026: v1 reproduces every verdict of run `2026-12-20T1147` (898 of 898) and v2.2 every verdict of
run `2026-12-20T1529` (1,101 of 1,101), scoring the raw exports with their links re-fanged (the exports store
descriptions defanged, the census scored them as published).

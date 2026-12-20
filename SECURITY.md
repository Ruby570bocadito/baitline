# Security

Baitline studies malware lures, so it is built not to touch them:

- The census reads public YouTube metadata only. It never visits, resolves, downloads or runs a link or file from a
  video description. Reputation checks are lookups (URLhaus, VirusTotal).
- Published data contains no clickable link and no bare domain: links are defanged or hashed, every host-like word in a
  title is defanged, and a test fails if one slips through. It names no channel, no exact lure title and no video of
  the census: live lures appear only as hashes, and a test fails if a census video id appears anywhere in it (details
  in [docs/DATA.md](docs/DATA.md)).
- The per-video census files and the tracker (the list of lures followed, by video id) are never committed: they stay
  in a git-ignored folder and the GitHub Actions cache, hold no description, raw link or channel id, and run files are
  deleted after 30 days. Raw exports with live links stay on the author's machine (`data/raw/`, git-ignored).
- The local preview server (`dev/serve.mjs`) listens on 127.0.0.1 only, answers only requests addressed to localhost,
  and refuses `data/raw/`, the private run files, `.env` files and `.git`.
- The browser extension makes no network requests and sends nothing anywhere.
- The website has no accounts, no analytics and no cookies.

## Reporting a vulnerability

Please report privately through GitHub's "Report a vulnerability" (Security tab of this repository). If you find a
live malicious link anywhere in this repository or on the site, report it the same way and it will be removed.

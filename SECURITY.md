# Security

Baitline studies malware lures, so it is built not to touch them:

- The census reads public YouTube metadata only. It never visits, resolves, downloads or runs a link or file from a
  video description. Reputation checks are lookups (URLhaus, VirusTotal).
- Published data contains no clickable link and no bare domain: links are defanged or hashed, every host-like word in a
  title is defanged, and a test fails if one slips through. It names no channel, no exact lure title, no video of the
  census and no cheat vendor's site (a download host is named only when it is a generic file host, shortener or chat;
  anything else is "other site"). Numbers about a single video, channel or link are rounded and dates cut to the day,
  because exact ones are fingerprints (details in [docs/DATA.md](docs/DATA.md)).
- Live lures appear only as hashes of their video ids, for the extension's offline check. The hashes keep the list
  from being read at a glance, but anyone who reruns the census's public searches can match them, just as they could
  rerun the open scorer; a test fails if a census video id appears anywhere in the published data.
- The per-video census files and the tracker (the list of lures followed, by video id) are never committed: they stay
  in a git-ignored folder and travel between census runs in the GitHub Actions cache only as a tarball encrypted with
  gpg (AES-256), because a pull request's workflow, a fork's included, can read a repository's caches but never gets
  its secrets. They hold no description, raw link or channel id, and run files are deleted after 30 days. Raw exports
  with live links stay on the author's machine (`data/raw/`, git-ignored).
- The census Action runs on `main` only, uses actions pinned to full commit SHAs, keeps no git credentials after the
  checkout, and commits only after a census. `.github/workflows/ci.yml` checks every push and pull request with a
  read-only token and no secrets.
- The local preview server (`dev/serve.mjs`) listens on 127.0.0.1 only, answers only requests addressed to localhost,
  and refuses `data/raw/`, the private run files, `.env` files and `.git`.
- The browser extension makes no network requests and sends nothing anywhere.
- The website has no accounts, no analytics and no cookies.

## Secrets the author creates

Only the author can create these, in the repository's Settings → Secrets and variables → Actions. No file in the
repository holds them, and no workflow run for a pull request receives them.

- `YOUTUBE_API_KEY`: a YouTube Data API v3 key, restricted to that API. Without it the census is skipped.
- `RUNS_CACHE_PASSPHRASE`: a long random passphrase that encrypts the private run files and the tracker in the Actions
  cache, for example `openssl rand -base64 48 | gh secret set RUNS_CACHE_PASSPHRASE`. Without it nothing private is
  cached at all, and each census starts a new tracker. Changing it makes the cached files unreadable, which only starts
  a new tracker.

## Reporting a vulnerability

Please report privately through GitHub's "Report a vulnerability" (Security tab of this repository). If you find a
live malicious link anywhere in this repository or on the site, report it the same way and it will be removed.

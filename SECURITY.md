# Security

Baitline studies malware lures, so it is built not to touch them:

- The census reads public YouTube metadata only. It never visits, resolves, downloads or runs a link or file from a
  video description. Reputation checks are lookups (URLhaus, VirusTotal).
- Published data contains no clickable link: links are defanged or hashed, and a test fails if one slips through.
- The browser extension makes no network requests and sends nothing anywhere.
- The website has no accounts, no analytics and no cookies.

## Reporting a vulnerability

Please report privately through GitHub's "Report a vulnerability" (Security tab of this repository). If you find a
live malicious link anywhere in this repository or on the site, report it the same way and it will be removed.

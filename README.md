# Baitline

**Free-cheat videos are a kill chain we can measure.** Baitline follows YouTube videos that promise free Robux,
Roblox executors and game cheats, flags the ones that are infostealer lures, measures how long they stay up, and warns
students right where they would click.

> Work in progress for [Cosmo Hacks 2026](https://cosmohacks.devpost.com/) (Middle/High School division),
> built from December 19, 2026.

## Safety rules of this project

- Baitline only reads public metadata (titles, descriptions, channel data) through the YouTube Data API.
- It never visits, resolves, downloads, unpacks or runs any link or file found in a video description.
- Reputation checks are lookups only, against URLhaus (abuse.ch) and VirusTotal.
- Every link published in this repository is defanged (`hxxp://example[.]com`).
- Videos are described by signals and a confidence score; channels are not accused by name, because many lure
  channels are hijacked accounts of real creators.

## Use of AI

This project is built with help from Claude (Anthropic) for research, code and writing. Details will be listed here
before submission.

## License

[MIT](LICENSE)

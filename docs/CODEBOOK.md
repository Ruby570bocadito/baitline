# Labelling codebook

Used by every annotator, human or model. Annotators see only a video's title and description (links defanged), in a
shuffled order, and never see Baitline's score, signals or the group a video came from.

## The question

**Would a typical 13-year-old who follows this video's instructions end up downloading and running a program from
an unofficial source to cheat, get free paid items, or unlock something?**

## Labels

- **lure**: yes. The video offers a free cheat, hack, executor/injector, "mod menu", Robux/V-Bucks/skin generator,
  cracked game or similar program, and the way to get it is a link in the description or comments, a website,
  a file-sharing site, a shortener, a Discord or a Telegram. It does not matter whether the program might "work"
  or whether the description sounds friendly.
- **legit**: no. Examples: gameplay, reviews or news with no download offer; honest warnings ("generators are
  scams"); official ways to get items; legitimate mods from official mod platforms (CurseForge, Modrinth, Nexus
  Mods, the Steam Workshop, Fortnite Creative, Roblox Studio and the Roblox Creator Store); tutorials that use
  official tools; paid commercial clients sold through their own site with no "free download" pitch.
- **unclear**: the text is too short or ambiguous to decide (for example a free "script" with no link and no
  instructions). Use it sparingly.

## Notes

- Script hubs and "executors" for Roblox: label **lure** when the video tells the viewer to download an executor
  or a program from a link. A pure in-game script shown with no download path is **unclear**.
- Mobile "mod APK" offers (unlimited Robux, mod menus) from a website: **lure**.
- Decide from the text alone. Do not look anything up and do not open any link.

## Output

One line per video: `{"id": "...", "label": "lure|legit|unclear", "why": "max 12 words"}`.

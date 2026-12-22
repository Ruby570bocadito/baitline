// The census list the extension bundles, extension/dist/census.json: { generatedAt, downloadsGeneratedAt, hashes },
// written by extension/build.mjs (censusFrom() in src/census.ts). The file exists only after a build, so on a fresh clone the type
// check of extension/src (content.ts and popup.ts import it) reads this declaration instead; once the file is built,
// TypeScript reads the real JSON, so a change of its shape still fails the check.
declare module '*/dist/census.json' {
  /** When the census behind the free-cheat lures ran (ISO time), or '' when undated. */
  export const generatedAt: string;
  /** The same for the other fake downloads, or '' while there is no list of them. */
  export const downloadsGeneratedAt: string;
  /** Census keys of the live lures (the first 16 hex characters of the SHA-256 of each video id), plus the test id's. */
  export const hashes: string[];
}

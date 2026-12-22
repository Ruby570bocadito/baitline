// Writes api/_signals.js: the signal code /api/video runs, bundled from the TypeScript sources into one plain JavaScript
// module. Vercel runs the files of api/ as plain JavaScript and the deploy folder holds no src/ or extension/, so the
// function cannot import the .ts files the census and the extension use; this bundle is those same files, nothing
// added: src/signals.ts (the rules, signal set v3.0), src/command.ts (commands), src/defang.ts (links) and the extension's
// quotes (extension/src/logic.ts evidence(): which lines a warning quotes, and how).
//
//   npm run build:api              writes api/_signals.js
//   npm run build:api -- --check   exits 1 if api/_signals.js is not what the sources make now
//
// test/video.test.ts fails when the committed file is stale (it runs bundleSignals() and compares). The file starts
// with "_" so Vercel does not turn it into a function of its own.
import { build, version } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
export const OUT = join(ROOT, 'api', '_signals.js');

// Only what api/video.js imports. esbuild keeps what these need and drops the rest of each file.
const ENTRY = `export { SIGNAL_SET, scoreVideo } from './src/signals.ts';
export { defang, findLinks, hostOf } from './src/defang.ts';
export { QUOTE_MAX, evidence } from './extension/src/logic.ts';
`;

const HEADER = `// GENERATED FILE: do not edit. Made by dev/build-api-signals.mjs (npm run build:api) with esbuild ${version} from
// src/signals.ts, src/command.ts, src/defang.ts and extension/src/logic.ts, so /api/video runs the census's and the
// extension's own signal code as plain JavaScript. test/video.test.ts fails when this file no longer matches those sources: run
// npm run build:api again and commit the result.
`;

/** The text of api/_signals.js as the sources make it now. */
export async function bundleSignals() {
  const result = await build({
    stdin: { contents: ENTRY, resolveDir: ROOT, sourcefile: 'api-signals-entry.ts', loader: 'ts' },
    absWorkingDir: ROOT,
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    target: 'es2022',
    write: false,
    legalComments: 'none',
    logLevel: 'warning',
  });
  return HEADER + result.outputFiles[0].text;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const text = await bundleSignals();
  if (process.argv.includes('--check')) {
    let current = '';
    try {
      current = readFileSync(OUT, 'utf8').replace(/\r\n/g, '\n');
    } catch {
      /* missing: stale */
    }
    if (current !== text) {
      console.error('api/_signals.js is stale: run npm run build:api');
      process.exit(1);
    }
    console.log('api/_signals.js matches its sources');
  } else {
    writeFileSync(OUT, text);
    console.log(`api/_signals.js written (${Buffer.byteLength(text)} bytes, esbuild ${version})`);
  }
}

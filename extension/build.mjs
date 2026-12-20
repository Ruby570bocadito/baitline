// Builds the extension: bundles the content script with the shared signal library and the list of tracked lures.
import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
mkdirSync(join(here, 'dist'), { recursive: true });

const latest = JSON.parse(readFileSync(join(here, '..', 'data', 'public', 'latest.json'), 'utf8'));
writeFileSync(join(here, 'dist', 'lures.json'), JSON.stringify(latest.liveLureIds));

for (const name of ['content', 'bridge']) {
  await build({
    entryPoints: [join(here, 'src', `${name}.ts`)],
    bundle: true,
    format: 'iife',
    target: 'chrome120',
    outfile: join(here, 'dist', `${name}.js`),
    legalComments: 'none',
  });
}
console.log(`built extension with ${latest.liveLureIds.length} tracked lures (census ${latest.generatedAt})`);

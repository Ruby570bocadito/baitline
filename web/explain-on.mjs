// Whether the site offers "Explain it to me", the optional explanation written by an AI model (web/src/explain,
// api/explain.js). Both builds read it: vite.site.config.mjs for the home page and check-page.mjs for /check.
//
// Off, no page shows the button, names the model or calls /api/explain, and the privacy page and the README say it is off
// (test/explain.test.ts). To bring it back: `true` here, EXPLAIN_ENABLED=1 on Vercel, those sentences out, and first
// dev/explain-smoke.mjs, which asks the real model a few times.
const SITE = false;

/** EXPLAIN_BUTTON=1 in the shell builds it in all the same: dev/explain-check.mjs does, in a folder aside. */
export const EXPLAIN_ON = process.env.EXPLAIN_BUTTON ? process.env.EXPLAIN_BUTTON === '1' : SITE;

/** For the bundlers (vite and esbuild): they write it in place of __EXPLAIN__ in the pages' scripts, so a build without
 *  the button does not carry its code either. */
export const define = { __EXPLAIN__: JSON.stringify(EXPLAIN_ON) };

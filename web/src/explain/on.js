// Whether this build of the site offers "Explain it to me": the switch is web/explain-on.mjs, and the bundler writes its
// value here. Outside a build (a test in Node) it is off.
// @ts-ignore: __EXPLAIN__ exists only for the bundler
export const EXPLAIN_ON = typeof __EXPLAIN__ === 'boolean' && __EXPLAIN__;

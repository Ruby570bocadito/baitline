// The service worker of /app (built to /app-sw.js by web/app-page.mjs, in charge of /app and nothing else). Two jobs:
//   1. What a student shares never reaches the server. Android opens /app?text=… with the shared link or message in the
//      address; the worker asks the network for plain /app instead, and page.js reads the address in the phone.
//   2. Baitline opens without a connection: the page, its style, its scripts and its two fonts are kept, and used only when
//      the network does not answer. With a connection it is always the site's own copy, never an old one.
// Nothing else is kept: not what was shared, not an answer.
/// <reference lib="webworker" />
const sw = /** @type {ServiceWorkerGlobalScope} */ (/** @type {unknown} */ (self));
// Written by the bundler: the files, and a fingerprint of what is in them, so a new version of the page is a new copy.
// @ts-ignore
const FILES = /** @type {string[]} */ (__FILES__);
// @ts-ignore
const CACHE = `baitline-app-${__VERSION__}`;
const PAGE = '/app';
/** How long a page may take before the kept copy opens, in milliseconds: a bad connection is worse than none. */
const PATIENCE = 4000;

sw.addEventListener('install', (e) => {
  sw.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});
sw.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      for (const name of await caches.keys()) if (name.startsWith('baitline-app-') && name !== CACHE) await caches.delete(name);
      await sw.clients.claim();
    })(),
  );
});

/** The site's copy of a file; the kept one if the network fails or, for the page, takes too long. */
async function fresh(/** @type {string} */ path, patience = 0) {
  const asked = fetch(path, { redirect: 'error' }).then((r) => (r.ok ? r : Promise.reject(new Error(String(r.status)))));
  const late = new Promise((ok) => (patience ? setTimeout(ok, patience) : undefined));
  const first = await Promise.race([asked.catch(() => null), late]);
  if (first) return /** @type {Response} */ (first);
  return (await (await caches.open(CACHE)).match(path)) ?? asked;
}

sw.addEventListener('fetch', (e) => {
  const { request } = e;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== sw.location.origin) return;
  if (request.mode === 'navigate') {
    if (url.pathname === PAGE || url.pathname === `${PAGE}/`) e.respondWith(fresh(PAGE, PATIENCE));
  } else if (FILES.includes(url.pathname)) e.respondWith(fresh(url.pathname));
});

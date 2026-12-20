// The worker of /check (bundled to /check/worker.js by web/check-page.mjs): the page hands it the File the person
// chose, and it reads that file's bytes in chunks with Blob.slice, so the page stays responsive however big the file.
// It posts back progress and the report. It runs nothing, unpacks nothing and sends nothing anywhere: no fetch, no
// import at run time. The page ends it (terminate) to stop a check.
import { analyze } from './analyze.js';

self.addEventListener('message', async (/** @type {MessageEvent} */ event) => {
  const file = event.data?.file;
  if (!(file instanceof Blob)) {
    self.postMessage({ type: 'error', code: 'unreadable' });
    return;
  }
  const reader = {
    size: file.size,
    read: async (/** @type {number} */ at, /** @type {number} */ length) => new Uint8Array(await file.slice(at, at + length).arrayBuffer()),
  };
  let last = 0;
  const onProgress = (/** @type {number} */ done, /** @type {number} */ total) => {
    const now = Date.now();
    if (now - last < 80 && done < total) return;
    last = now;
    self.postMessage({ type: 'progress', done, total });
  };
  try {
    const report = await analyze(reader, { name: /** @type {File} */ (file).name ?? '', onProgress });
    self.postMessage({ type: 'result', report });
  } catch {
    self.postMessage({ type: 'error', code: 'unreadable' });
  }
});

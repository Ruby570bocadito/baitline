// Atomic writes for the published data. Each file is first written in full to a temporary sibling (flushed to disk),
// and only then renamed over the old one, so a reader (the web build, the extension build, git) never sees a
// half-written JSON file. writeFilesAtomic writes every temporary file before renaming any: if one write fails,
// nothing is replaced.

import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { randomBytes } from 'node:crypto';

export interface PendingFile {
  path: string;
  data: string;
}

const sleepSync = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/** rename() can fail for a moment on Windows while an antivirus or an editor holds the target open. */
function renameWithRetry(from: string, to: string, attempts = 8): void {
  for (let i = 1; ; i++) {
    try {
      renameSync(from, to);
      return;
    } catch (err: any) {
      if (i >= attempts || !['EPERM', 'EACCES', 'EBUSY'].includes(err?.code)) throw err;
      sleepSync(25 * i);
    }
  }
}

export const tempPathFor = (path: string): string =>
  join(dirname(path), `.${basename(path)}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`);

export function writeFilesAtomic(files: PendingFile[]): void {
  const staged: { tmp: string; path: string }[] = [];
  try {
    for (const f of files) {
      mkdirSync(dirname(f.path), { recursive: true });
      const tmp = tempPathFor(f.path);
      staged.push({ tmp, path: f.path });
      writeFileSync(tmp, f.data, { flag: 'wx', flush: true });
    }
    for (const s of staged) renameWithRetry(s.tmp, s.path);
  } finally {
    for (const s of staged) rmSync(s.tmp, { force: true }); // no-op for the ones already renamed
  }
}

export const writeFileAtomic = (path: string, data: string): void => writeFilesAtomic([{ path, data }]);

export const writeJsonAtomic = (path: string, value: unknown, indent?: number): void =>
  writeFileAtomic(path, JSON.stringify(value, null, indent));

export function readJson<T = any>(path: string, fallback?: T): T {
  if (fallback !== undefined && !existsSync(path)) return fallback;
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

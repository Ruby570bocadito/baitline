// The census workflow's safety rules, read from .github/workflows/census.yml as text (no YAML library is installed):
// pinned actions, no git credentials, main only, nothing private ever cached or uploaded unencrypted, the backup kept
// 14 days at most and restored only from this workflow's own runs on main, and only when the cache is not usable.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const text = readFileSync(join(ROOT, '.github', 'workflows', 'census.yml'), 'utf8').replace(/\r\n/g, '\n');
/** The job's steps, each as its own text (a step starts with "      - " at the steps' indentation). */
const steps = text.split('\n      - ').slice(1);
const step = (pattern: RegExp) => {
  const found = steps.filter((s) => pattern.test(s));
  assert.equal(found.length, 1, `exactly one step matches ${pattern}`);
  return found[0];
};
const env = (name: string) => new RegExp(`^ {6}${name}: (.+)$`, 'm').exec(text)?.[1]?.trim();

test('census.yml: every action is pinned to a full commit SHA, the checkout keeps no credentials, and it runs on main only', () => {
  const uses = [...text.matchAll(/uses: (\S+)/g)].map((m) => m[1]);
  assert.equal(uses.length, 5, 'checkout, setup-node, cache restore and save, upload-artifact');
  for (const u of uses) assert.match(u, /^[\w.-]+\/[\w.-]+(?:\/[\w.-]+)?@[0-9a-f]{40}$/, `${u} is not pinned to a commit`);
  assert.match(step(/uses: actions\/checkout@/), /persist-credentials: false/);
  assert.match(text, /^permissions: \{\}$/m);
  assert.match(text, /^ {4}if: github\.ref == 'refs\/heads\/main'$/m);
  assert.match(text, /cancel-in-progress: false/);
});

test('census.yml: the private files reach the cache and the backup only as gpg files, after a census and its commit', () => {
  const encrypt = step(/id: encrypt\n/);
  assert.match(encrypt, /steps\.census\.outputs\.ran == 'true' && steps\.census\.outcome == 'success' && steps\.commit\.outcome == 'success'/);
  assert.match(encrypt, /--symmetric --cipher-algo AES256/);
  assert.match(encrypt, /encrypt runs-private\.tar\.gz runs-private\.tar\.gz\.gpg/);
  assert.match(encrypt, /encrypt runs-private-backup\.tar\.gz "\$BACKUP_FILE"/);
  // Each plain tarball is deleted by the same function that encrypts it.
  assert.match(encrypt, /encrypt\(\) \{[\s\S]*?rm "\$1"[\s\S]*?\}/);
  assert.match(env('BACKUP_FILE') ?? '', /\.gpg$/);
  const save = step(/uses: actions\/cache\/save@/);
  assert.match(save, /path: runs-private\.tar\.gz\.gpg\n/);
  assert.match(save, /steps\.encrypt\.outcome == 'success'/);
  const upload = step(/uses: actions\/upload-artifact@/);
  assert.match(upload, /path: \$\{\{ env\.BACKUP_FILE \}\}\n/);
  assert.match(upload, /steps\.encrypt\.outcome == 'success'/);
  assert.match(upload, /if-no-files-found: error/);
  const days = Number(/retention-days: (\d+)/.exec(upload)?.[1]);
  assert.ok(days >= 8 && days <= 14, `the backup must outlive the cache's 7 days and be kept 14 at most, not ${days}`);
  // A run file in the backup never outlives its 30 days: kept BACKUP_RUN_DAYS + the retention.
  assert.ok(Number(env('BACKUP_RUN_DAYS')) + days <= 30, 'run files in the backup would outlive 30 days');
  // Nothing else is uploaded or cached.
  for (const s of steps.filter((x) => /uses: actions\/(?:upload-artifact|cache\/save)@/.test(x))) assert.match(/path: (.+)/.exec(s)![1], /\.gpg$|BACKUP_FILE/);
  assert.equal(steps.filter((s) => /uses: actions\/upload-artifact@/.test(s)).length, 1);
  // Older backups go once the new one is known.
  assert.match(step(/name: Delete older backups/), /steps\.backup\.outputs\.artifact-id != ''/);
});

test('census.yml: the backup is restored only when the cache is not usable, only from this workflow\'s runs on main, and verified by gpg', () => {
  const restore = step(/name: Decrypt the private files/);
  const cacheFirst = restore.indexOf('if [ -f runs-private.tar.gz.gpg ]');
  const download = restore.indexOf('gh run download');
  assert.ok(cacheFirst > 0 && download > cacheFirst, 'the cache is tried before any backup');
  assert.match(restore, /exit 0\n {12}fi\n {12}rm -f runs-private\.tar\.gz\.gpg/, 'a usable cache ends the step');
  assert.match(restore, /\.workflow_run\.head_branch == "main" and \.workflow_run\.head_repository_id == \.workflow_run\.repository_id/);
  assert.match(restore, /"\.github\/workflows\/census\.yml schedule main" \| "\.github\/workflows\/census\.yml workflow_dispatch main"\) ;;\n\s+\*\) continue ;;/);
  // Unpacked only after gpg has decrypted (and so verified) the whole file.
  assert.match(restore, /if ! gpg [^\n]*\\\n\s+--decrypt "\$1"[\s\S]*?return 1[\s\S]*?tar -xzf runs-private\.tar\.gz -C data/);
  assert.match(restore, /\[ "\$tried" -ge 3 \] && break/);
});

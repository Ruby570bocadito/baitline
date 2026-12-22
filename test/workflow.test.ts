// The census workflow's safety rules, read from .github/workflows/census.yml as text (no YAML library is installed):
// pinned actions, no git credentials, main only, nothing private ever cached or uploaded unencrypted, the backup kept
// 14 days at most and restored only from this workflow's own runs on main, and only when the cache is not usable.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';

import { LATEST_FILE, type Family } from '../census/families.ts';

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
  assert.equal(uses.length, 6, 'checkout (twice: the look for a due census and the census), setup-node, cache restore and save, upload-artifact');
  for (const u of uses) assert.match(u, /^[\w.-]+\/[\w.-]+(?:\/[\w.-]+)?@[0-9a-f]{40}$/, `${u} is not pinned to a commit`);
  const checkouts = steps.filter((x) => /uses: actions\/checkout@/.test(x));
  assert.equal(checkouts.length, 2);
  for (const c of checkouts) assert.match(c, /persist-credentials: false/);
  assert.match(text, /^permissions: \{\}$/m);
  assert.match(text, /^ {4}if: github\.ref == 'refs\/heads\/main'$/m, 'the look runs on main only');
  assert.match(text, /^ {4}if: github\.ref == 'refs\/heads\/main' && needs\.due\.outputs\.run == 'true'$/m, 'and so does the census');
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

/** A bash that sees this process's environment and files: on Windows that is Git's, not WSL's bash.exe. */
function findBash(): string | null {
  const tried = process.platform === 'win32' ? ['bash', join(process.env.ProgramFiles ?? 'C:\\Program Files', 'Git', 'bin', 'bash.exe')] : ['bash'];
  return (
    tried.find((b) => {
      const r = spawnSync(b, ['-c', 'uname -s'], { encoding: 'utf8' });
      return r.status === 0 && (process.platform !== 'win32' || /^(?:MINGW|MSYS)/.test(r.stdout));
    }) ?? null
  );
}

/** The script of a step (the `run: |` block), as bash gets it. */
const scriptOf = (text: string) => /\n {8}run: \|\n([\s\S]+?)(?=\n\n|$)/.exec(text)?.[1].replace(/^ {10}/gm, '');

// GitHub delays scheduled runs by hours and drops some, so a light job looks every two hours and the census runs only
// when the last one, of either family of searches, is 11 hours old or more: at most two a day, whatever the schedule does,
// and no quota for a look. Which family then runs is census/run.ts's choice (test/census-families.test.ts).
test('census.yml: a scheduled look runs a census only when the newest run of either family is 11 hours old or more; a manual run always', (t) => {
  assert.match(text, /- cron: "\d+ \*\/2 \* \* \*"/);
  const due = step(/name: Is a census due\?/);
  const checkout = steps.find((x) => /sparse-checkout: \|/.test(x)) ?? '';
  for (const file of Object.values(LATEST_FILE)) assert.match(checkout, new RegExp(`^ {12}data/public/${file.replace('.', '\\.')}$`, 'm'), `the look checks out ${file}`);
  const script = scriptOf(due);
  assert.ok(script, 'the look has a script');
  const bash = findBash();
  if (!bash) return t.skip('no bash here (it is on GitHub, where this runs)');

  const dir = mkdtempSync(join(tmpdir(), 'baitline-due-'));
  try {
    // On GitHub the real jq. Where there is none (a Windows machine), a stand-in for the one filter the look uses, so the
    // rest of the script (which files, which is newer, the hours) runs here too; any other filter makes it fail.
    const bin = join(dir, 'bin');
    mkdirSync(bin);
    if (spawnSync('jq', ['--version']).status !== 0) {
      const js = 'const v = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).generatedAt; if (v != null && v !== false) console.log(v);';
      writeFileSync(join(bin, 'jq'), `#!/usr/bin/env bash\n[ "$1" = "-r" ] && [ "$2" = ".generatedAt // empty" ] || { echo "stand-in jq: only -r '.generatedAt // empty'" >&2; exit 3; }\nnode -e '${js}' "$3"\n`);
      chmodSync(join(bin, 'jq'), 0o755);
      t.diagnostic('no jq here: a stand-in for its one filter');
    }
    const look = (event: string, generated: Partial<Record<Family, string | null>>) => {
      rmSync(join(dir, 'data'), { recursive: true, force: true });
      mkdirSync(join(dir, 'data', 'public'), { recursive: true });
      for (const [family, at] of Object.entries(generated) as [Family, string | null][]) {
        writeFileSync(join(dir, 'data', 'public', LATEST_FILE[family]), JSON.stringify(at === null ? {} : { generatedAt: at }));
      }
      const out = join(dir, 'output');
      writeFileSync(out, '');
      const r = spawnSync(bash, ['-eo', 'pipefail', '-c', script], { cwd: dir, encoding: 'utf8', env: { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH}`, GITHUB_EVENT_NAME: event, GITHUB_OUTPUT: out } });
      assert.equal(r.status, 0, r.stderr);
      return readFileSync(out, 'utf8').trim();
    };
    const ago = (hours: number) => new Date(Date.now() - hours * 36e5).toISOString();
    // Only the cheats family has run (today's data), then both: the newer of the two decides, in either order.
    assert.equal(look('schedule', { cheats: ago(2) }), 'run=false');
    assert.equal(look('schedule', { cheats: ago(10.5) }), 'run=false');
    assert.equal(look('schedule', { cheats: ago(11.1) }), 'run=true');
    assert.equal(look('schedule', { cheats: ago(40) }), 'run=true');
    assert.equal(look('schedule', { cheats: ago(23), downloads: ago(11.5) }), 'run=true');
    assert.equal(look('schedule', { cheats: ago(23), downloads: ago(10.5) }), 'run=false', 'a downloads run is as good as a cheats run');
    assert.equal(look('schedule', { cheats: ago(3), downloads: ago(15) }), 'run=false');
    assert.equal(look('schedule', { cheats: ago(30), downloads: ago(18) }), 'run=true', 'a late or missed run is made at the next look');
    assert.equal(look('schedule', { downloads: ago(2) }), 'run=false', 'a cheats file that does not exist');
    assert.equal(look('schedule', {}), 'run=true', 'no census yet');
    assert.equal(look('schedule', { cheats: null }), 'run=true', 'no date in the file');
    assert.equal(look('workflow_dispatch', { cheats: ago(1), downloads: ago(2) }), 'run=true', 'a manual run always makes one');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('census.yml: the census step lets census/run.ts choose the family, and both families\' files are committed', () => {
  const census = step(/name: Run census/);
  assert.match(census, /^\s+node census\/run\.ts$/m, 'no family is fixed in the workflow, so the turns hold after a missed run');
  assert.match(step(/id: commit\n/), /git add -A data\/public README\.md docs\/img\/template\.svg/);
});

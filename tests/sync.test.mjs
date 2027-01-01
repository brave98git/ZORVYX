import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';

test('sync-main fast-forwards, preserves feature work and refuses dirty or ahead main', t => {
  const dir = mkdtempSync(join(tmpdir(), 'zorvyx-sync-'));
  t.after(() => rmSync(dir, {recursive:true, force:true}));
  const repo = join(dir, 'repo');
  const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=Sync Test',
    '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', ...args],
    {cwd, stdio:['ignore','pipe','pipe'], encoding:'utf8'}).trim();
  const sync = () => spawnSync(process.execPath, [resolve('scripts/sync.mjs'), 'main'],
    {cwd:repo, encoding:'utf8'});
  git(dir, 'init', '-b', 'main');
  git(dir, 'commit', '--allow-empty', '-m', 'base');
  git(dir, 'clone', '.', repo);
  git(repo, 'switch', '-c', 'feature');
  git(repo, 'commit', '--allow-empty', '-m', 'feature');
  const feature = git(repo, 'rev-parse', 'HEAD');
  git(dir, 'commit', '--allow-empty', '-m', 'update');
  writeFileSync(join(repo, 'pending'), 'local');
  assert.match(sync().stderr, /Save local changes/);
  assert.equal(git(repo, 'branch', '--show-current'), 'feature');
  rmSync(join(repo, 'pending'));
  const result = sync();
  assert.equal(result.status, 0, result.stderr);
  assert.equal(git(repo, 'rev-parse', 'HEAD'), git(dir, 'rev-parse', 'HEAD'));
  assert.equal(git(repo, 'rev-parse', 'feature'), feature);
  git(repo, 'commit', '--allow-empty', '-m', 'unpublished');
  assert.match(sync().stderr, /unpublished commits/);
});

import { execFileSync } from 'node:child_process';
import { realpathSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = realpathSync('.');
function git(cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 16e6 }).trim();
}
function clean(dir) {
  if (realpathSync(git(dir, 'rev-parse', '--show-toplevel')) !== dir)
    throw Error('Use a separate Git repository root.');
  if (git(dir, 'status', '--porcelain')) throw Error('Save local changes first in ' + dir);
}
function latest() {
  git(root, 'fetch', 'origin', 'refs/heads/main:refs/remotes/origin/main');
  return git(root, 'rev-parse', 'refs/remotes/origin/main');
}
function syncMain() {
  clean(root);
  const sha = latest();
  const local = git(root, 'branch', '--list', 'main');
  if (local && git(root, 'merge-base', 'main', sha) !== git(root, 'rev-parse', 'main'))
    throw Error('Local main has unpublished commits. Reconcile them before syncing.');
  if (local) git(root, 'switch', '--no-overwrite-ignore', 'main');
  else git(root, 'switch', '--no-overwrite-ignore', '-c', 'main', '--track', 'origin/main');
  git(root, 'merge', '--ff-only', '--no-overwrite-ignore', sha);
  if (git(root, 'rev-parse', 'HEAD') !== sha) throw Error('Main changed during sync.');
  console.log('main synced to', sha);
}

function live(mode, path, expected) {
  if (!path) throw Error('Provide the isolated Sites checkout path.');
  const site = realpathSync(path);
  if (site === root || realpathSync(git(site, 'rev-parse', '--show-toplevel')) !== site)
    throw Error('Use a separate Sites checkout.');
  const id = 'appgprj_6b2d2d6c25408191811c8d120772900a';
  if (JSON.parse(readFileSync(resolve(site, '.openai/hosting.json'))).project_id !== id)
    throw Error('Wrong Site.');
  if (!/^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)brave98git\/ZORVYX(?:\.git)?\/?$/i.test(git(root, 'remote', 'get-url', 'origin')))
    throw Error('Use the canonical brave98git/ZORVYX origin for publication.');
  const sha = latest();
  const tree = git(root, 'rev-parse', sha + '^{tree}');
  if (mode === 'prepare') {
    clean(site);
    // Sites keeps a compact history. Match the previous release by content.
    const old = git(site, 'rev-parse', 'HEAD^{tree}');
    const base = git(root, 'log', '--format=%T %H', sha).split('\n')
      .find(line => line.startsWith(old + ' '))?.split(' ')[1];
    if (!base) throw Error('Unmerged Sites changes or incomplete Git history. Reconcile before publishing.');
    if (old !== tree) {
      const patch = execFileSync('git', ['diff', '--no-ext-diff', '--no-textconv', '--binary', '--full-index', base, sha], {maxBuffer: 128e6});
      execFileSync('git', ['apply', '--index', '--whitespace=nowarn'], {cwd:site, input:patch});
    }
  } else if (sha !== expected) throw Error('Remote main moved. Prepare a fresh release.');
  if (git(site, 'write-tree') !== tree || git(site, 'diff', '--name-only') || git(site, 'ls-files', '--others', '--exclude-standard'))
    throw Error('Sites source differs from GitHub main.');
  if (mode === 'verify') {
    if (!readFileSync(resolve(site, 'dist/server/index.js'), 'utf8').includes(sha))
      throw Error('Build does not contain the requested revision.');
  }
  console.log(mode, sha, 'tree', tree);
}

try {
  const [mode, path, sha] = process.argv.slice(2);
  if (mode === 'main') syncMain();
  else if (mode === 'prepare' || mode === 'verify') live(mode, path, sha);
  else throw Error('Expected main, prepare <site>, or verify <site> <sha>.');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}

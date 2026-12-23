/**
 * Publie la version construite ici sur la branche `gh-pages`, que GitHub Pages sert telle quelle.
 * Aucun workflow : lancer `npm run verify` avant. Chaque publication s'ajoute à la précédente.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const BRANCH = 'gh-pages';
const temporary = mkdtempSync(join(tmpdir(), 'holdem-solo-'));
// Index séparé : la zone de préparation et la branche en cours ne changent pas.
const env = { ...process.env, GIT_INDEX_FILE: join(temporary, 'index') };
const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const site = (...args: string[]) =>
  execFileSync('git', ['--work-tree', resolve('dist'), ...args], { encoding: 'utf8', env }).trim();

try {
  if (git('status', '--porcelain'))
    throw new Error('Des modifications ne sont pas commitées : le site ne correspondrait à rien.');
  execFileSync('npx', ['vite', 'build'], { stdio: 'inherit', shell: process.platform === 'win32' });
  // Après la construction : GitHub ne sert pas ce fichier, il ne doit pas entrer dans la liste hors ligne.
  writeFileSync('dist/.nojekyll', '');
  site('add', '--all', '--force', '.');
  const tree = site('write-tree');
  const parents: string[] = [];
  if (git('ls-remote', '--heads', 'origin', BRANCH)) {
    git('fetch', '--quiet', 'origin', BRANCH);
    parents.push('-p', git('rev-parse', 'FETCH_HEAD'));
  }
  const message = `Site construit depuis ${git('rev-parse', '--short', 'HEAD')}`;
  const commit = git('commit-tree', tree, ...parents, '-m', message);
  git('push', 'origin', `${commit}:refs/heads/${BRANCH}`);
  console.log(`${message}, envoyé sur ${BRANCH}.`);
} catch (e) {
  console.error((e as Error).message);
  process.exitCode = 1;
} finally {
  rmSync(temporary, { recursive: true, force: true });
}

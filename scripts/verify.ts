/**
 * Vérification complète, en local. Les étapes indépendantes tournent en même temps ;
 * budget et navigateur attendent la version construite. `--quick` saute le navigateur.
 */
import { spawn, spawnSync } from 'node:child_process';

const quick = process.argv.includes('--quick');
const failures: string[] = [];

function run(name: string, command: string): Promise<boolean> {
  const started = performance.now();
  return new Promise((resolve) => {
    const child = spawn(command, { shell: true, env: { ...process.env, FORCE_COLOR: '0' } });
    let output = '';
    child.stdout.on('data', (d: Buffer) => (output += d.toString()));
    child.stderr.on('data', (d: Buffer) => (output += d.toString()));
    child.on('close', (code) => {
      const ok = code === 0;
      if (!ok) failures.push(name);
      const seconds = ((performance.now() - started) / 1000).toFixed(1);
      console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} (${seconds} s)`);
      const summary = output
        .split('\n')
        .filter((l) =>
          /^\s*(Tests |\d+ (passed|failed|skipped|flaky)|JavaScript |Module )/.test(l),
        );
      console.log(ok ? summary.join('\n') : output);
      resolve(ok);
    });
  });
}

/** Le solveur se vérifie avec Rust. Sans lui, son module versionné reste testé par les tests unitaires. */
const rust = spawnSync('cargo', ['--version']).status === 0;
if (!rust) console.log('NOT RUN  solveur Rust (cargo absent)\n');

const tests = run('tests', 'vitest run');
const types = run('types', 'tsc --noEmit');
const built = run('build', 'vite build').then(
  (ok) => ok && run('budget', 'tsx scripts/check-bundle.ts'),
);
await Promise.all([run('lint', 'eslint .'), run('format', 'prettier --check .'), types, tests]);
// Le navigateur et Rust occupent tous les cœurs. L'un après l'autre, une fois les tests finis : certains
// tests ont un délai, et mesurent un vrai calcul.
if ((await built) && !quick) await run('navigateur', 'playwright test --trace off');
if (rust)
  await run(
    'solveur',
    'cd solver && cargo fmt --check && cargo clippy --release --all-targets -- -D warnings && cargo test --release',
  );

if (failures.length) {
  console.error(`Échec : ${failures.join(', ')}`);
  process.exit(1);
}
console.log(quick ? 'Tout passe (navigateur non lancé).' : 'Tout passe.');

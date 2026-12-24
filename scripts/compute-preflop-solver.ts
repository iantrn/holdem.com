/**
 * Résout les situations de `src/strategy/preflop-solver.ts` et écrit une solution par fichier dans
 * src/strategy/data/preflop/. De quatre à vingt minutes par situation sur quatre cœurs.
 * Lancer : npx tsx scripts/compute-preflop-solver.ts [--manquants] [id…]
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { PREFLOP_SPOTS, type PreflopSpot } from '../src/strategy/preflop-solver.ts';

const OUT = 'src/strategy/data/preflop';
const bb = (x: number) => String(x / 100);

function options(s: PreflopSpot): string[] {
  return [
    ...['--tapis', bb(s.stack), '--mise0', bb(s.blinds[0]), '--mise1', bb(s.blinds[1])],
    ...['--mort', bb(s.dead), '--premier', String(s.first)],
    ...(s.opened ? ['--ouvert', bb(s.opened.to), '--range0', s.opened.range] : []),
    ...['--ouvertures', s.opens.map(bb).join(','), '--isolations', s.isos.map(bb).join(',')],
    ...['--relances', s.reraises.map((r) => r.join(',')).join('/')],
    // À tapis court, le tapis est proposé dès la sur-relance.
    ...['--tapis-des', s.stack <= 2000 ? '0' : s.stack <= 4000 ? '1' : '3'],
    ...['--flop', '0.5', '--turn', '0.75', '--riviere', '0.75'],
  ];
}

const args = process.argv.slice(2);
const missing = args.includes('--manquants');
const ids = args.filter((a) => !a.startsWith('--'));
execFileSync('cargo', ['build', '--release', '--quiet', '--bin', 'preflop'], {
  cwd: 'solver',
  stdio: 'inherit',
});
mkdirSync(OUT, { recursive: true });
for (const s of PREFLOP_SPOTS) {
  const file = `${OUT}/${s.id}.json`;
  if ((ids.length && !ids.includes(s.id)) || (missing && existsSync(file))) continue;
  console.log(s.id);
  const run = spawnSync(
    'solver/target/release/preflop',
    [
      ...options(s),
      ...[
        '--tableaux',
        '3000',
        '--estimation',
        '500',
        '--tours',
        '200',
        // Au-delà de 100 bb, 39 flops ne suffisent plus : le gain d'une main dépend trop de la suite.
        '--flops',
        s.stack > 10000 ? '59' : '39',
        '--controle',
        '16',
        '--iterations',
        '30',
        '--fils',
        '4',
      ],
      ...['--sortie', file],
    ],
    { stdio: 'inherit' },
  );
  if (run.status !== 0) throw new Error(`Échec du calcul : ${s.id}`);
}

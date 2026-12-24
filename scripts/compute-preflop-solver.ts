/**
 * Résout les situations de `src/strategy/preflop-solver.ts` et écrit une solution par fichier dans
 * src/strategy/data/preflop/. De dix à trente-cinq minutes par situation sur quatre cœurs.
 * Lancer : npx tsx scripts/compute-preflop-solver.ts [--manquants] [id…]
 * Contrôler une solution déjà écrite : ajouter --verifier=flops,itérations[,graine]. L'écart du
 * fichier est remplacé.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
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
const check = args
  .find((a) => a.startsWith('--verifier='))
  ?.slice(11)
  .split(',');
for (const s of PREFLOP_SPOTS) {
  const file = `${OUT}/${s.id}.json`;
  if ((ids.length && !ids.includes(s.id)) || (missing && existsSync(file))) continue;
  console.log(s.id);
  if (check) {
    const [flops, iterations, seed = '99'] = check;
    const how = ['--controle', flops, '--iterations', iterations, '--graine', seed];
    const [low, high] = execFileSync(
      'solver/target/release/preflop',
      [...options(s), '--verifier', file, ...how],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] },
    )
      .trim()
      .split(' ');
    const text = readFileSync(file, 'utf8');
    writeFileSync(
      file,
      text.replace(/"checked":\d+,"gap":\[[^\]]*\]/, `"checked":${flops},"gap":[${low},${high}]`),
    );
    continue;
  }
  const run = spawnSync(
    'solver/target/release/preflop',
    [
      ...options(s),
      ...[
        '--tableaux',
        '3000',
        '--estimation',
        '500',
        // À 200 bb, 200 tours laissent encore 0,06 bb d'écart dans le jeu réduit.
        '--tours',
        s.stack > 15000 ? '400' : '200',
        // Au-delà de 100 bb, les flops pèsent plus lourd dans le gain d'une main.
        '--flops',
        s.stack > 10000 ? '59' : '39',
        '--controle',
        '16',
        // Trop peu d'itérations et l'adversaire du contrôle profite de flops mal résolus : à 200 bb, 30 au lieu
        // de 120 doublent l'écart mesuré.
        '--iterations',
        '120',
        '--fils',
        '4',
      ],
      ...['--sortie', file],
    ],
    { stdio: 'inherit' },
  );
  if (run.status !== 0) throw new Error(`Échec du calcul : ${s.id}`);
}

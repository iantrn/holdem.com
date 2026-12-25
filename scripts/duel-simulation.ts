/**
 * Mains simulées contre le bot du solveur : jetons conservés, aucune action interdite, fréquences conformes à
 * la stratégie. Lancer : npx tsx scripts/duel-simulation.ts --mains 100000 [--graine nuit]
 */
import { score, simulate, type Tally } from '../tests/helpers/duel.ts';

const option = (name: string, other: string) => {
  const at = process.argv.indexOf(`--${name}`);
  return at < 0 ? other : process.argv[at + 1];
};
const hands = Number(option('mains', '100000'));
const started = performance.now();
void simulate(hands, { seed: option('graine', 'nuit') }).then((r) => {
  const minutes = (performance.now() - started) / 60_000;
  console.log(`${r.hands} mains, ${r.decisions} décisions du bot, ${minutes.toFixed(1)} min`);
  console.log('Origine des décisions :', r.bases);
  let failed = 0;
  const show = (name: string, x: Tally) => {
    const z = score(x);
    failed += Number(Math.abs(z) > 4.5);
    console.log(
      `${name.padEnd(32)} ${x.count} fois, attendu ${((100 * x.expected) / x.count).toFixed(2)} %, ` +
        `joué ${((100 * x.seen) / x.count).toFixed(2)} %, ${z.toFixed(2)} écarts types`,
    );
  };
  [...r.play].sort().forEach(([name, x]) => show(name, x));
  const total = [...r.opening.values()];
  const far = total.filter((x) => x.variance > 1).map((x) => Math.abs(score(x)));
  console.log(
    `Première action par type de main et tapis : ${far.length} cases, pire écart ${Math.max(...far).toFixed(2)} écarts types`,
  );
  failed += far.filter((z) => z > 5).length;
  // Une fréquence de 0 ou de 1 ne laisse aucune place au hasard.
  const sure = total.filter((x) => x.variance === 0 && Math.abs(x.seen - x.expected) > 1e-6).length;
  console.log(`Cases à fréquence fixe non respectées : ${sure}`);
  console.log(failed + sure ? `ÉCHEC : ${failed + sure} écarts` : 'Aucun écart.');
  process.exitCode = failed + sure ? 1 : 0;
});

/**
 * Mesure les profils de bots et écrit src/strategy/data/bots-report.json (environ une minute, 4 processus).
 * Donnes dupliquées : chaque profil joue chaque siège de chaque donne, ce qui réduit la part des cartes.
 */
import { execFile } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { BOT_IDS, type BotId } from '../src/strategy/bots.ts';
import { audit, emptyStats, playHand, record, type BotStats } from '../src/strategy/simulate.ts';

const PROCESSES = 4;
const TABLE_DEALS = 5000;
const DUEL_DEALS = 1500;
const STACK = 10_000;
const RIVALS = BOT_IDS.filter((b) => b !== 'equilibre');

interface Part {
  stats: Record<BotId, BotStats>;
  /** Résultat moyen par donne, en bb. */
  table: Record<BotId, number[]>;
  duel: Record<string, number[]>;
}

function measure(part: number): Part {
  const zero = <T>(make: () => T) =>
    Object.fromEntries(BOT_IDS.map((b) => [b, make()])) as Record<BotId, T>;
  const out: Part = { stats: zero(emptyStats), table: zero(() => []), duel: zero(() => []) };
  for (let i = part; i < TABLE_DEALS; i += PROCESSES) {
    const sum = zero(() => 0);
    for (let r = 0; r < 5; r++) {
      const players = [0, 1, 2, 3, 4].map((k) => BOT_IDS[(k * (1 + (i % 4)) + r) % 5]);
      const hand = playHand(players, { stack: STACK, button: 0, seed: `table ${i}` });
      audit(hand);
      players.forEach((b, seat) => {
        record(out.stats[b], hand, seat);
        sum[b] += hand.result!.net[seat] / 100 / 5;
      });
    }
    for (const b of BOT_IDS) out.table[b].push(sum[b]);
  }
  for (const rival of RIVALS)
    for (let i = part; i < DUEL_DEALS; i += PROCESSES) {
      let sum = 0;
      for (const players of [
        ['equilibre', rival],
        [rival, 'equilibre'],
      ] as BotId[][]) {
        const hand = playHand(players, { stack: STACK, button: 0, seed: `duel ${i}` });
        audit(hand);
        sum += hand.result!.net[players.indexOf('equilibre')] / 100 / 2;
      }
      out.duel[rival].push(sum);
    }
  return out;
}

const summary = (values: number[]) => {
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const sd = Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / (values.length - 1));
  return {
    mean: Math.round(100 * mean),
    margin: Math.round((196 * sd) / Math.sqrt(values.length)),
  };
};
const ratio = (a: number, b: number) => Math.round((1000 * a) / Math.max(1, b)) / 1000;

if (process.argv[2]) process.stdout.write(JSON.stringify(measure(Number(process.argv[2]))));
else {
  const run = promisify(execFile);
  const parts = await Promise.all(
    Array.from({ length: PROCESSES }, async (_, k) => {
      const { stdout } = await run('npx', ['tsx', fileURLToPath(import.meta.url), String(k)], {
        maxBuffer: 1e8,
      });
      return JSON.parse(stdout) as Part;
    }),
  );
  const profiles = Object.fromEntries(
    BOT_IDS.map((b) => {
      const s = emptyStats();
      for (const p of parts)
        for (const k of Object.keys(s) as (keyof BotStats)[]) s[k] += p.stats[b][k];
      return [
        b,
        {
          entered: ratio(s.entered, s.hands),
          raised: ratio(s.raisedPreflop, s.hands),
          aggression: ratio(s.bets, s.calls),
          foldsToBet: ratio(s.folds, s.faced),
          per100: summary(parts.flatMap((p) => p.table[b])),
          lostToBalanced: b === 'equilibre' ? null : summary(parts.flatMap((p) => p.duel[b])),
        },
      ];
    }),
  );
  const report = {
    method: `${TABLE_DEALS} donnes à cinq joueurs jouées cinq fois, un profil par place ; ${DUEL_DEALS} donnes en tête-à-tête jouées deux fois. Tapis de 100 bb, graines fixes.`,
    hands: TABLE_DEALS * 5,
    profiles,
  };
  writeFileSync('src/strategy/data/bots-report.json', JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(profiles, null, 1));
}

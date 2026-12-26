import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { expect } from 'vitest';
import type { Card } from '../../src/domain/cards.ts';
import { potTotal, visibleBoard, type Action } from '../../src/domain/hand.ts';
import { AFTER_TABLES, readPuzzle, SCENES } from '../../src/strategy/puzzle.ts';
import type { SolverMove } from '../../src/strategy/solver.ts';
import { decodeReplay, encodeReplay, type TableSetup } from '../../src/strategy/table.ts';
import { loadPuzzles } from '../../src/workers/puzzle-module.ts';
import { call, load } from '../../src/workers/solver-module.ts';

const wasm = await load(readFileSync('src/workers/solver.wasm'));
export const setupOf = (button: number, stacks: number[], bigAnte = 0): TableSetup => ({
  button,
  stacks,
  small: 50,
  big: 100,
  ante: 0,
  bigAnte,
  straddles: [],
  dead: 0,
  rake: { rate: 0, cap: 0, noFlopNoDrop: true },
});
export function replay(
  setup: TableSetup,
  board: readonly Card[],
  acts: SolverMove[],
  hands: readonly (readonly [Card, Card] | null)[] = [],
) {
  const { output } = call(wasm, 'replay_table', [], encodeReplay(setup, null, board, acts, hands));
  return decodeReplay(output, setup.stacks.length, acts.length, false);
}
export const moveOf = (a: Action): SolverMove =>
  a.type === 'bet' || a.type === 'raise' ? { type: 'bet', to: a.to } : { type: a.type };

/** Graines par scénario d’après-flop, plus lentes à tirer. `GRAINES=60` pour un passage plus large. */
const AFTER = Number(process.env.GRAINES ?? 8);

/**
 * Chaque puzzle est un coup permis, au jeton près. Une part des scénarios par fichier de test : les turns et
 * les rivières se calculent pour de vrai, et les fichiers se partagent les cœurs.
 */
export async function legalPuzzles(part: number, parts: number): Promise<void> {
  const puzzles = await loadPuzzles(readFileSync('src/workers/puzzle.wasm'));
  const table = (name: string) => gunzipSync(readFileSync(`public/tables/puzzles/${name}.tab`));
  puzzles.preflop(table('preflop.bin'));
  AFTER_TABLES.forEach((name, i) => puzzles.flops(i, table(name)));
  for (const [scene, { id, side }] of SCENES.entries()) {
    if (scene % parts !== part) continue;
    let made = 0;
    for (let seed = 700_000; seed < 700_000 + (side === 'preflop' ? 200 : AFTER); seed++) {
      const text = puzzles.open(scene, seed);
      if (typeof text === 'number') continue;
      made++;
      const p = readPuzzle(text);
      const last = p.states.at(-1)!;
      const acts = last.log.map((e) => moveOf({ type: e.type, to: e.to }));
      const big = p.names.indexOf('BB');
      const ante =
        p.states[0].contributed.reduce((a, b) => a + b, 0) -
        p.states[0].streetBets.reduce((a, b) => a + b, 0);
      expect(ante === 0 || p.states[0].contributed[big] === 100 + ante).toBe(true);
      const { button, stacks } = last.config;
      const { states } = replay(setupOf(button, [...stacks], ante), visibleBoard(last), acts);
      const real = states.at(-1)!;
      const where = `${id} ${seed}`;
      expect(real.phase, where).toBe('mises');
      expect(real.toAct, where).toBe(p.hero);
      expect(real.pot, where).toBe(potTotal(last));
      expect(
        real.seats.map((x) => [x.stack, x.bet, x.folded]),
        where,
      ).toEqual(last.stacks.map((x, i) => [x, last.streetBets[i], last.folded[i]]));
      // Chaque réponse proposée est permise, et la somme à suivre est la bonne.
      const { legal } = real;
      for (const o of p.ask!.options) {
        if (o.type === 'fold') expect(legal.fold, where).toBe(true);
        else if (o.type === 'check') expect(legal.check, where).toBe(true);
        else if (o.type === 'call') expect(legal.call, where).toBe(p.ask!.call);
        else {
          expect(o.to, where).toBeGreaterThanOrEqual(legal.raise![0]);
          expect(o.to, where).toBeLessThanOrEqual(legal.raise![1]);
        }
      }
      const cards = [...p.hole, ...(p.rival?.hole ?? []), ...last.config.runout];
      expect(new Set(cards).size, where).toBe(cards.length);
    }
    expect(made, id).toBeGreaterThan(AFTER / 4);
  }
}

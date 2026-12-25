import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import type { Card } from '../../src/domain/cards.ts';
import {
  applyAction,
  legalActions,
  potTotal,
  startHand,
  visibleBoard,
  type Action,
} from '../../src/domain/hand.ts';
import { rngFrom, shuffle } from '../../src/domain/rng.ts';
import { FLOP_LINES, readPuzzle, SCENES } from '../../src/strategy/puzzle.ts';
import type { SolverMove } from '../../src/strategy/solver.ts';
import { decodeReplay, encodeReplay, type TableSetup } from '../../src/strategy/table.ts';
import { loadPuzzles } from '../../src/workers/puzzle-module.ts';
import { call, load } from '../../src/workers/solver-module.ts';

/**
 * Deux moteurs de règles écrits séparément, l'un en TypeScript pour jouer, l'autre en Rust pour calculer :
 * ils doivent dire la même chose de chaque coup.
 */
const wasm = await load(readFileSync('src/workers/solver.wasm'));
const setupOf = (button: number, stacks: number[], bigAnte = 0): TableSetup => ({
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
function replay(
  setup: TableSetup,
  board: readonly Card[],
  acts: SolverMove[],
  hands: readonly (readonly [Card, Card] | null)[] = [],
) {
  const { output } = call(wasm, 'replay_table', [], encodeReplay(setup, null, board, acts, hands));
  return decodeReplay(output, setup.stacks.length, acts.length, false);
}
const moveOf = (a: Action): SolverMove =>
  a.type === 'bet' || a.type === 'raise' ? { type: 'bet', to: a.to } : { type: a.type };

/** Graines par scénario d’après-flop, plus lentes à tirer. `GRAINES=60` pour un passage plus large. */
const AFTER = Number(process.env.GRAINES ?? 4);

describe('attaque des règles', () => {
  it('les deux moteurs s’accordent sur 5 000 coups', { timeout: 60_000 }, () => {
    const rng = rngFrom('attaque des règles');
    let [showdowns, sidePots, short] = [0, 0, 0];
    for (let hand = 0; hand < 5000; hand++) {
      const seats = 2 + rng.int(5);
      const most = [250, 600, 1500, 10_000][rng.int(4)];
      const stacks = Array.from({ length: seats }, () => 1 + rng.int(most));
      const deck = shuffle(
        Array.from({ length: 52 }, (_, c) => c),
        rng,
      );
      const holes = stacks.map((_, i) => [deck[2 * i], deck[2 * i + 1]] as [Card, Card]);
      const runout = deck.slice(20, 25);
      const button = rng.int(seats);
      let s = startHand({ button, smallBlind: 50, bigBlind: 100, stacks, holes, runout });
      const seen = [s];
      const acts: SolverMove[] = [];
      for (let legal = legalActions(s); legal; legal = legalActions(s)) {
        const range = legal.bet ?? legal.raise;
        const type = legal.bet ? 'bet' : 'raise';
        const r = rng.int(6);
        const action: Action =
          range && r === 0
            ? { type, to: range.max }
            : range && r === 1
              ? { type, to: range.min + rng.int(range.max - range.min + 1) }
              : r === 2 && legal.canFold
                ? { type: 'fold' }
                : { type: legal.canCheck ? 'check' : 'call' };
        if (range && range.min < s.currentBet + s.lastRaise) short++;
        s = applyAction(s, action);
        seen.push(s);
        acts.push(moveOf(action));
      }
      const { states, end } = replay(setupOf(button, stacks), runout, acts, holes);
      const where = `coup ${hand} : ${stacks.join(' ')}, bouton ${button}, ${JSON.stringify(acts)}`;
      seen.forEach((state, k) => {
        const legal = legalActions(state);
        const other = states[k];
        if (!legal) return;
        expect(other.phase, where).toBe('mises');
        expect(other.toAct, where).toBe(legal.seat);
        expect(other.pot, where).toBe(potTotal(state));
        const range = legal.bet ?? legal.raise;
        expect(other.legal, where).toEqual({
          fold: legal.canFold,
          check: legal.canCheck,
          call: legal.callAmount,
          raise: range && [range.min, range.max],
        });
        expect(
          other.seats.map((x) => [x.stack, x.bet, x.folded]),
          where,
        ).toEqual(state.stacks.map((x, i) => [x, state.streetBets[i], state.folded[i]]));
      });
      const won = s.result!;
      expect(end!.stacks, where).toEqual(s.stacks.map((x, i) => x + won.payouts[i]));
      if (won.showdown) showdowns++;
      if (end!.pots.length > 1) sidePots++;
    }
    expect(Math.min(showdowns, sidePots, short)).toBeGreaterThan(200);
  });

  it('chaque puzzle est un coup permis, au jeton près', { timeout: 120_000 }, async () => {
    const puzzles = await loadPuzzles(readFileSync('src/workers/puzzle.wasm'));
    const table = (name: string) => gunzipSync(readFileSync(`public/tables/puzzles/${name}.tab`));
    puzzles.preflop(table('preflop.bin'));
    FLOP_LINES.forEach((line, i) => puzzles.flops(i, table(`${line}.flops`)));
    for (const [scene, { id, side }] of SCENES.entries()) {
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
  });
});

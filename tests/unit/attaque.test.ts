import { describe, expect, it } from 'vitest';
import type { Card } from '../../src/domain/cards.ts';
import {
  applyAction,
  legalActions,
  potTotal,
  startHand,
  type Action,
} from '../../src/domain/hand.ts';
import { rngFrom, shuffle } from '../../src/domain/rng.ts';
import type { SolverMove } from '../../src/strategy/solver.ts';
import { moveOf, replay, setupOf } from './attaque.ts';

/**
 * Deux moteurs de règles écrits séparément, l'un en TypeScript pour jouer, l'autre en Rust pour calculer :
 * ils doivent dire la même chose de chaque coup.
 */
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
});

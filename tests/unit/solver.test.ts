import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { sourceHash } from '../../scripts/solver-hash.ts';
import { cardToString, parseCard, parseCards } from '../../src/domain/cards.ts';
import { cellName, parseHolding } from '../../src/strategy/ranges.ts';
import { average, cellMix, summarize, type Problem } from '../../src/strategy/solver.ts';
import { call, load } from '../../src/workers/solver-module.ts';
import { estimate, SolverSession, type Calculator } from '../../src/workers/solver-session.ts';

const bytes = readFileSync('src/workers/solver.wasm');
async function calculator(): Promise<Calculator> {
  const module = await load(bytes);
  return {
    call: (name, args = [], input) => {
      try {
        return Promise.resolve(call(module, name, args, input));
      } catch (e) {
        return Promise.reject(e as Error);
      }
    },
    close: () => {},
  };
}
const team = (n: number) => Promise.all(Array.from({ length: n }, calculator));

function problem(board: string, oop: string, ip: string, more: Partial<Problem> = {}): Problem {
  const cards = parseCards(board);
  const street = { bets: [0.75], raises: [0.6], allIn: false };
  return {
    board: cards,
    ranges: [parseHolding(oop, cards), parseHolding(ip, cards)],
    pot: 1000,
    stack: 3000,
    sizes: [street, street, street],
    maxRaises: 3,
    donk: true,
    ...more,
  };
}

describe('solveur', () => {
  it('le module versionné correspond aux sources Rust', () => {
    expect(readFileSync('solver/wasm.sha256', 'utf8').trim()).toBe(sourceHash());
  });

  it('retrouve la solution connue d’une range polarisée', async () => {
    // 6 mains gagnantes et 12 bluffs possibles contre 6 mains moyennes, mise du pot à la rivière.
    const p = problem('Qs Jh 2h 8d 3c', 'AA, 54o', 'KK', {
      stack: 1000,
      sizes: [
        { bets: [], raises: [], allIn: false },
        { bets: [], raises: [], allIn: false },
        { bets: [1], raises: [], allIn: false },
      ],
    });
    const s = await SolverSession.open(p, await team(1));
    const { gap } = await s.solve(0.0005, 3000);
    expect(gap).toBeLessThanOrEqual(0.0005);
    const bet = await s.look({ actions: [], streets: [] });
    const { moves, gains } = summarize(bet, bet.decision!, s.hands);
    // 6 mains de valeur et 3 bluffs sur 18.
    expect(moves[1].frequency).toBeCloseTo(0.5, 1);
    expect(gains[0]).toBeCloseTo(500, -1);
    expect(gains[0] + gains[1]).toBeCloseTo(1000, 0);
    const reply = await s.look({ actions: [1], streets: [] });
    const after = summarize(reply, reply.decision!, s.hands);
    expect(reply.decision!.moves).toEqual([{ type: 'fold' }, { type: 'call' }]);
    expect(after.moves[1].frequency).toBeCloseTo(0.5, 1);
    // Se coucher vaut 0 à partir du nœud, et suivre un bluff bien dosé ne rapporte rien.
    expect(after.moves[0].gain).toBeCloseTo(0, 3);
    expect(Math.abs(after.moves[1].gain)).toBeLessThan(30);
  });

  it('donne le même résultat avec un ou trois calculateurs, et le lit rue par rue', async () => {
    const p = problem('Qs Js 2h', 'QQ, KTs, A5s', 'JJ, T9s, AQo');
    const [one, three] = await Promise.all(
      [1, 3].map(async (n) => {
        const s = await SolverSession.open(p, await team(n));
        await s.solve(0, 40);
        return s;
      }),
    );
    expect(three.progress).toEqual(one.progress);
    const line = {
      actions: [0, 0],
      streets: [
        { card: parseCard('7c'), actions: [1, 1] },
        { card: parseCard('Kd'), actions: [] },
      ],
    };
    const [a, b] = await Promise.all([one.look(line), three.look(line)]);
    expect(a.kind).toBe('action');
    expect(a.street).toBe(2);
    expect(a.put).toEqual([750, 750]);
    expect(b).toEqual(a);
    // Deux couleurs équivalentes donnent des tirages symétriques.
    const twin = await one.look({
      ...line,
      streets: [
        { card: parseCard('7d'), actions: [1, 1] },
        { card: parseCard('Kc'), actions: [] },
      ],
    });
    const swap = (c: string) => c.replace(/[cd]$/, (x) => (x === 'c' ? 'd' : 'c'));
    const names = one.hands[0].cards.map((h) => h.map(cardToString).sort().join());
    one.hands[0].cards.forEach((h, i) => {
      const j = names.indexOf(
        h
          .map((c) => swap(cardToString(c)))
          .sort()
          .join(),
      );
      expect(twin.reach[0][j]).toBeCloseTo(a.reach[0][i], 5);
    });
  });

  it('calcule l’équité exacte et résume par case', async () => {
    const p = problem('Qs Jh 2h', 'AA, KTs:0.5', 'QQ');
    const s = await SolverSession.open(p, await team(1));
    await s.solve(1, 10);
    const line = { actions: [], streets: [] };
    const spot = await s.look(line);
    const equity = await s.equity(0, spot, line);
    const aces = s.hands[0].cards.flatMap(([a], i) => (a >> 2 === 12 ? [i] : []));
    // AA contre brelan au flop : environ 9 %.
    expect(
      average(
        aces.map((i) => equity[i]),
        aces.map(() => 1),
      ),
    ).toBeCloseTo(0.09, 1);
    const { presence, mix } = cellMix(s.hands[0], spot.reach[0], spot.decision!.strategy);
    presence.forEach((x, cell) => {
      if (cellName(cell) === 'KTs') expect(x).toBeCloseTo(0.5, 5);
      if (x > 0) expect(mix.reduce((t, row) => t + row[cell], 0)).toBeCloseTo(1, 4);
    });
  });

  it('refuse un problème impossible et estime la mémoire', async () => {
    const [c] = await team(1);
    await expect(estimate(c, problem('Qs Jh 2h', 'AhKh', 'AhKd'))).rejects.toThrow(/ensemble/);
    const small = await estimate(c, problem('Qs Jh 2h', 'QQ', 'JJ'));
    const large = await estimate(c, problem('Qs Jh 2h', '22+, A2s+', '22+, A2s+'));
    expect(large.megabytes).toBeGreaterThan(20 * small.megabytes);
  });

  it('saute les décisions sans choix quand la mise dans l’agresseur est exclue', async () => {
    const s = await SolverSession.open(
      problem('Qs Jh 2h', 'QQ', 'JJ', { donk: false }),
      await team(1),
    );
    await s.solve(1, 10);
    expect((await s.look({ actions: [], streets: [] })).decision!.player).toBe(1);
  });
});

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { sourceHash } from '../../scripts/solver-hash.ts';
import { cardToString, parseCard, parseCards } from '../../src/domain/cards.ts';
import { cellName, parseHolding } from '../../src/strategy/ranges.ts';
import {
  average,
  cellMix,
  summarize,
  type Problem,
  type Sizing,
} from '../../src/strategy/solver.ts';
import { call, load } from '../../src/workers/solver-module.ts';
import {
  estimate,
  SolverSession,
  type Calculator,
  type Line,
} from '../../src/workers/solver-session.ts';
import { lighten, readStreet, solveStreet, StreetReader } from '../../src/workers/street.ts';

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

const both = (s: Sizing): [Sizing, Sizing] => [s, s];
function problem(board: string, oop: string, ip: string, more: Partial<Problem> = {}): Problem {
  const cards = parseCards(board);
  const street = { bets: [0.75], raises: [0.6], allIn: false };
  return {
    board: cards,
    ranges: [parseHolding(oop, cards), parseHolding(ip, cards)],
    pot: 1000,
    stack: 3000,
    sizes: both([street, street, street]),
    maxRaises: 3,
    donk: true,
    leader: cards.length === 3 ? 1 : null,
    rake: { rate: 0, cap: 0 },
    sample: null,
    locks: [],
    ...more,
  };
}

/** Horloge des tests : chaque lecture avance d'une milliseconde, pour un nombre d'itérations fixe. */
const ticking = () => {
  let ms = 0;
  return () => ms++;
};

describe('solveur', () => {
  it('le module versionné correspond aux sources Rust', () => {
    expect(readFileSync('solver/wasm.sha256', 'utf8').trim()).toBe(sourceHash());
  });

  it('retrouve la solution connue d’une range polarisée', async () => {
    // 6 mains gagnantes et 12 bluffs possibles contre 6 mains moyennes, mise du pot à la rivière.
    const p = problem('Qs Jh 2h 8d 3c', 'AA, 54o', 'KK', {
      stack: 1000,
      sizes: both([
        { bets: [], raises: [], allIn: false },
        { bets: [], raises: [], allIn: false },
        { bets: [1], raises: [], allIn: false },
      ]),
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

  it('résout chaque rue à l’arrivée, dans le repère du calcul complet', async () => {
    const p = problem('Qs Jh 2h', 'QQ, KTs, A5s', 'JJ, AQs', { pot: 1000, stack: 4000 });
    const all = await team(2);
    const solve = (q: Problem) =>
      solveStreet(q, all, { deadline: 400, target: 0.003, now: ticking() });
    const full = await SolverSession.open(p, await team(2));
    await full.solve(0.003, 200);
    const reader = new StreetReader(await readStreet(full, p), solve);
    const compare = async (line: Line, share: number) => {
      const [a, b] = [(await reader.look(line)).spot, await full.look(line)];
      expect(a.kind).toBe(b.kind);
      expect(a.put).toEqual(b.put);
      expect(a.decision!.moves).toEqual(b.decision!.moves);
      expect(a.decision!.player).toBe(b.decision!.player);
      const pot = p.pot + 2 * b.put[0];
      const [x, y] = [a, b].map((s) => summarize(s, s.decision!, full.hands).gains);
      expect((x[0] + x[1]) / pot).toBeCloseTo(1, 3);
      expect(Math.abs(x[0] - y[0]) / pot).toBeLessThan(share);
    };
    // Turns fréquents : les deux calculs trouvent les mêmes gains.
    for (const flop of [
      [0, 0],
      [0, 1, 1],
    ])
      for (const card of ['7c', '3h'])
        await compare({ actions: flop, streets: [{ card: parseCard(card), actions: [] }] }, 0.03);
    // Rivière d'une ligne rare : plusieurs équilibres y sont possibles, le repère doit rester le même.
    const turn = { card: parseCard('7c'), actions: [0, 1, 1] };
    await compare(
      { actions: [0, 1, 1], streets: [turn, { card: parseCard('Kd'), actions: [] }] },
      0.2,
    );
  }, 30_000);

  it('allège un gros flop, garde un turn entier, et s’arrête à l’échéance', async () => {
    const all = await team(1);
    const wide = problem('Qs Jh 2h', '22+, A2s+, KTo+', '22+, A2s+, KTo+');
    const light = await lighten(all[0], wide, 4);
    expect(light.sample![0]).toBeLessThan(49);
    expect((await estimate(all[0], light)).megabytes).toBeLessThanOrEqual(16);
    const turn = problem('Qs Jh 2h 8d', '22+, A2s+', '22+, A2s+');
    expect(await lighten(all[0], turn, 4)).toBe(turn);
    const now = ticking();
    const s = await SolverSession.open(problem('Qs Jh 2h 8d', 'QQ, KTs', 'JJ, T9s'), all);
    await s.solveBy(30, 0, now);
    expect(now()).toBeLessThanOrEqual(40);
    expect(s.progress.gap).toBeLessThan(1);
  });

  it('impose une décision et trouve la réponse qui en profite', async () => {
    const base = problem('Qs Jh 2h 8d 3c', 'AA, 54o', 'KK', { stack: 1000 });
    const all = await team(1);
    const solve = (q: Problem) =>
      solveStreet(q, all, { deadline: 5000, target: 0.0005, now: ticking() });
    const free = await solve(base);
    const n = free.hands[1].cards.length;
    const always = [new Float32Array(n), new Float32Array(n).fill(1)];
    const forced = await solve({ ...base, locks: [{ path: [1], strategy: always }] });
    expect([...forced.spots['1'].decision!.strategy[1]].every((x) => x > 0.999)).toBe(true);
    const bluffs = (s: typeof free) =>
      s.hands[0].cards.flatMap(([a], i) =>
        a >> 2 < 12 ? [s.spots[''].decision!.strategy[1][i]] : [],
      );
    expect(Math.max(...bluffs(forced))).toBeLessThan(0.01);
    expect(Math.max(...bluffs(free))).toBeGreaterThan(0.2);
    const gain = (s: typeof free) =>
      summarize(s.spots[''], s.spots[''].decision!, s.hands).gains[0];
    expect(gain(forced)).toBeGreaterThan(gain(free) + 20);
  });

  it('prélève sur le pot final, avec un plafond', async () => {
    const p = problem('Qs Jh 2h 8d 3c', 'AA', 'KK', { stack: 0, rake: { rate: 0.05, cap: 30 } });
    const s = await solveStreet(p, await team(1), { deadline: 50, target: 0.01, now: ticking() });
    expect(s.spots[''].kind).toBe('showdown');
    expect(s.gap).toBeLessThan(1e-6);
    const bet = problem('Qs Jh 2h 8d 3c', 'AA, 54o', 'KK', {
      stack: 1000,
      rake: { rate: 0.05, cap: 30 },
    });
    const played = await solveStreet(bet, await team(1), {
      deadline: 5000,
      target: 0.001,
      now: ticking(),
    });
    const root = played.spots[''];
    const { gains } = summarize(root, root.decision!, played.hands);
    expect(gains[0] + gains[1]).toBeCloseTo(970, 0);
  });

  it('allège assez deux ranges complètes pour une seconde, sans valeur infinie', async () => {
    const street = { bets: [0.33, 0.75, 1.5], raises: [0.6], allIn: false };
    const p = problem('Ts 8h 5c', 'random', 'random', { sizes: both([street, street, street]) });
    const workers = await team(1);
    const light = await lighten(workers[0], p, 4);
    // Trois rivières au moins : une main de deux cartes ne peut pas les bloquer toutes.
    expect(light.sample![1]).toBeGreaterThanOrEqual(3);
    const s = await SolverSession.open(light, workers);
    const { gap } = await s.solve(1, 2);
    expect(gap).toBeGreaterThan(0);
    expect(Number.isFinite(gap)).toBe(true);
  });

  it('explique qu’aucune main n’arrive ici quand la carte bloque toute une range', async () => {
    const p = problem('Qs Jh 2h 8d', 'AsKs', 'QQ, 99');
    const solve = async (x: Problem) =>
      solveStreet(x, await team(1), { deadline: 20, target: 0, now: ticking() });
    const reader = new StreetReader(await solve(p), solve);
    const line: Line = { actions: [0, 0], streets: [{ card: parseCard('As'), actions: [] }] };
    await expect(reader.look(line)).rejects.toThrow('Aucune main n’arrive ici');
  });
});

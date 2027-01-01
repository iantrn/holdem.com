import { describe, expect, it } from 'vitest';
import { cardToString, parseCards, type Card } from '../../src/domain/cards.ts';
import { rngFrom, shuffle } from '../../src/domain/rng.ts';
import {
  canonicalFlop,
  decodeFlop,
  flopKey,
  followFlop,
  narrowBy,
  nearestFlop,
  rangeGap,
  type FlopSpot,
} from '../../src/strategy/flop-table.ts';
import { cellName } from '../../src/strategy/ranges.ts';
import {
  byCell,
  COMBOS,
  comboIndex,
  distanceOf,
  frequencies,
  PAIRS,
  spread,
  type Answer,
  type Format,
  type Situation,
} from '../../src/strategy/situation.ts';
import type { Problem, SolverMove } from '../../src/strategy/solver.ts';
import { alive } from '../../src/strategy/table.ts';
import {
  PRESETS,
  readActs,
  readForm,
  type TableForm,
} from '../../src/ui/screens/study/table-form.ts';
import { Study, withRealBets, type Reply } from '../../src/workers/study.ts';
import { calculator, tables } from '../helpers/solver.ts';

const study = new Study([await calculator()], tables(), () => performance.now());
function situation(
  format: Format,
  line = '',
  board = '',
  form: Partial<TableForm> = {},
): Situation {
  const ready = readForm({ ...PRESETS[format], ...form });
  if (typeof ready === 'string') throw new Error(ready);
  return { ...ready, board: parseCards(board), acts: readActs(line) };
}
const ask = async (s: Situation, budget = 150): Promise<Answer> =>
  (await study.ask(s, { budget })).answer!;
/** Fréquence d'une action pour un type de main. */
function mix(a: Answer, hand: string, type: SolverMove['type']): number {
  const cell = Array.from({ length: 169 }, (_, c) => c).find((c) => cellName(c) === hand)!;
  const rows = byCell(a).mix;
  return a.moves.reduce((s, m, i) => s + (m.type === type ? rows[i][cell] : 0), 0);
}
/** Ce que toute réponse doit respecter. */
function check({ answer, replay }: Reply, s: Situation): void {
  const state = replay.states.at(-1)!;
  if (!answer) return expect(state.phase).not.toBe('mises');
  expect(answer.seat).toBe(state.toAct);
  const { legal } = state;
  for (const m of answer.moves) {
    if (m.type === 'check') expect(legal.check).toBe(true);
    else if (m.type === 'bet') {
      expect(m.to).toBeGreaterThanOrEqual(legal.raise![0]);
      expect(m.to).toBeLessThanOrEqual(legal.raise![1]);
    } else expect(legal.check).toBe(false);
  }
  const players = alive(state).length;
  if (players > 2) expect(['resolu', 'precalcule']).not.toContain(answer.label);
  if (state.street > 0 && players > 3)
    expect(['heuristique', 'non-couvert']).toContain(answer.label);
  if (state.street > 0 && players > 2) expect(answer.gap).toBeNull();
  if (answer.label === 'non-couvert') return expect(answer.play).toEqual([]);
  expect(answer.play).toHaveLength(answer.moves.length);
  answer.range.forEach((w, i) => {
    expect(w).toBeGreaterThanOrEqual(0);
    if (!(w > 0) || Number.isNaN(answer.play[0][i])) return;
    if (PAIRS[i].some((c) => s.board.slice(0, state.street ? state.street + 2 : 0).includes(c)))
      throw new Error('Une main touche le tableau.');
    const sum = answer.play.reduce((n, row) => n + row[i], 0);
    if (Math.abs(sum - 1) > 1e-3) throw new Error(`Fréquences : ${sum}`);
  });
}

describe('avant le flop', () => {
  it('lit la table de neuf, puis le même coup à six', async () => {
    const nine = await ask(situation('cash'));
    expect([nine.label, nine.method, nine.gap]).toEqual(['approximation', 'table-preflop', null]);
    expect(mix(nine, 'AA', 'fold')).toBeLessThan(0.02);
    expect(mix(nine, '72o', 'fold')).toBeGreaterThan(0.98);
    const six = await ask(situation('cash', '', '', { players: 6 }));
    const after = await ask(situation('cash', 'f f f'));
    expect(frequencies(six)).toEqual(frequencies(after));
    expect(six.distance!.gaps).toContainEqual({ kind: 'places', from: 6, to: 9 });
    // Le bouton joue plus de mains que la première place.
    const button = await ask(situation('cash', 'f f f f f f'));
    expect(frequencies(button)[0]).toBeLessThan(frequencies(nine)[0] - 0.2);
  });

  it('dit l’écart d’une mise ou d’un tapis qui n’est pas dans la table', async () => {
    const a = await ask(situation('cash', 'f f f f f f 300 f', '', { stacks: '120' }));
    expect(a.distance!.gaps).toContainEqual({ kind: 'mise', from: 300, to: 250 });
    expect(a.distance!.gaps).toContainEqual({ kind: 'tapis', from: 12_000, to: 10_000 });
    expect(a.distance!.value).toBeCloseTo(0.2, 9);
  });

  it('un straddle ou un tapis trop loin des tables passe aux règles d’équité', async () => {
    const straddle = await ask(situation('cash', '', '', { straddles: '2' }));
    expect(straddle.label).toBe('heuristique');
    const deep = await ask(situation('cash', '', '', { stacks: '900' }));
    expect(deep.label).toBe('heuristique');
  });
});

describe('après le flop', () => {
  const open = 'f f f f f f 250 f c';
  // Dans le temps réel, c'est `npm run bench:table` qui le contrôle : ici, la machine peut être chargée.
  it('résout la rivière à deux', async () => {
    const s = situation('cash', `${open} x 180 c x x x`, 'Qs Jh 2h 8d 3c');
    const a = await steady(s, 700);
    expect(a.label).toBe('resolu');
    expect(a.gap!.value).toBeLessThan(0.01);
    expect(a.gains).not.toBeNull();
  }, 20_000);

  it('une seule mesure n’étiquette jamais « résolu » un turn simplifié', async () => {
    const s = situation('cash', `${open} x x`, 'Qs Jh 2h 8d');
    const a = await ask(s, 200);
    if (a.abstraction.sample || a.abstraction.depth !== 'fin')
      expect(a.label).toBe('approximation');
    else expect(a.label === 'resolu').toBe(a.gap!.value <= 0.01);
  }, 20_000);

  it('au flop, un appareil lent calcule un jeu plus petit plutôt qu’un grand à peine commencé', async () => {
    const s = situation('cash', 'f+f+250+f+f+f+f+f+c', 'Ts 9s 4d');
    const on = async (pace: number) => {
      const own = new Study([await calculator()], tables(), () => performance.now() * pace);
      const { answer } = await own.ask(s, { budget: 700 });
      return { cards: answer!.abstraction.sample![0] * answer!.abstraction.sample![1], answer };
    };
    const [fast, slow] = [await on(0.2), await on(6)];
    expect(slow.cards).toBeLessThan(fast.cards);
    expect(slow.answer!.label).toBe('approximation');
  });

  it('à trois, une seule rue et aucune garantie', async () => {
    const a = await ask(situation('cash', 'f f f f f f 250 c c', 'Qs Jh 2h'));
    expect([a.label, a.method, a.gap, a.abstraction.depth]).toEqual([
      'sans-garantie',
      'rue',
      null,
      'rue',
    ]);
  }, 20_000);

  it('à quatre et plus, des règles : la valeur mise, l’air s’arrête', async () => {
    const s = situation('cash', 'f f f f f 250 c c c x x 700', 'Qs Jh 2h');
    const a = await ask(s);
    expect([a.label, a.method, a.gap]).toEqual(['heuristique', 'regles', null]);
    const at = (text: string) => {
      const [x, y] = parseCards(text);
      return a.play.map((row) => row[comboIndex(x, y)]);
    };
    expect(at('Qh Qd')[2]).toBeGreaterThan(0.9);
    expect(at('5c 4c')[0]).toBeGreaterThan(0.9);
  }, 20_000);

  it('ne répond rien quand plus personne n’a de décision', async () => {
    const reply = await study.ask(situation('spin', '1500 c f'));
    expect(reply.answer).toBeNull();
    expect(reply.replay.end!.pots[0].amount).toBe(3100);
  });

  it('refuse un coup illégal au lieu d’inventer', async () => {
    await expect(ask(situation('cash', '150'))).rejects.toThrow();
  });
});

it('relancer à tapis un joueur plus court reste un montant permis', async () => {
  // Il reste 5,04 bb à l'adversaire : une relance complète le dépasse, seul le tapis entier est permis.
  const s = situation('cash', 'f+264+c+f+x+x+x+3232', 'Ts Js 6d 4c', {
    players: 4,
    stacks: '62 40 60 18',
  });
  const reply = await study.ask(s, { budget: 150 });
  check(reply, s);
  expect(reply.answer!.moves).toContainEqual({ type: 'bet', to: 5736 });
  const next = await study.replay({ ...s, acts: [...s.acts, { type: 'bet', to: 5736 }] });
  expect(next.states.at(-1)!.phase).toBe('mises');
});

/** Réponse avec une horloge simulée : toujours le même travail, quelle que soit la charge de la machine. */
async function steady(s: Situation, budget: number): Promise<Answer> {
  let ticks = 0;
  const own = new Study([await calculator()], tables(), () => (ticks += 1));
  const reply = await own.ask(s, { budget });
  check(reply, s);
  return reply.answer!;
}

describe('défauts trouvés à la relecture', () => {
  it('en tournoi, un partage certain se suit toujours', async () => {
    const s = situation('sng', 'f+c+x+x+x+x+x+1400', 'As Ks Qs Js Ts', { players: 3 });
    const a = await steady(s, 300);
    expect(frequencies(a)[a.moves.findIndex((m) => m.type === 'call')]).toBeGreaterThan(0.98);
  });

  it('un tapis court n’est pas lu comme le tapis entier de la table', async () => {
    const short = await ask(
      situation('mtt', '300+f+f+f+f', '', { stacks: '3 20 20 20 20 20 20 20 20' }),
    );
    const full = await ask(situation('mtt', '2000+f+f+f+f', '', { stacks: '20' }));
    expect(short.distance?.gaps.some((g) => g.kind === 'mise') ?? true).toBe(true);
    expect(mix(short, '88', 'fold')).toBeLessThan(mix(full, '88', 'fold'));
  });

  it('miser plus que ce que chacun peut suivre se lit comme son tapis', async () => {
    const stacks = '100 20 20 20 20 20 20 20 20';
    const a = await ask(situation('mtt', '10000', '', { stacks }));
    expect(a.method).toBe('table-preflop');
    expect(a.distance?.gaps.filter((g) => g.kind === 'mise') ?? []).toEqual([]);
  });

  it('la réponse ne dépend pas des questions posées avant', async () => {
    const line = '210+c+c+x+x';
    const more = { players: 3, stacks: '25 100 100' };
    const at = (n: number) =>
      situation('mtt', line.split('+').slice(0, n).join('+'), 'Qs Jh 2h', more);
    const fresh = new Study([await calculator()], tables(), () => performance.now());
    const direct = (await fresh.ask(at(5), { budget: 150 })).answer!;
    for (const n of [3, 4]) await ask(at(n));
    const after = await ask(at(5));
    expect(after.distance?.gaps).toEqual(direct.distance?.gaps);
    expect([...after.range]).toEqual([...direct.range]);
  });

  it('des ranges tirées de règles se signalent, même quand la rivière est résolue', async () => {
    const s = situation('cash', 'f+f+f+f+450+c+x+x+x+x', 'Qs Jh 2h 8d 3c', {
      players: 6,
      stacks: '25',
      straddles: '2',
    });
    const a = await steady(s, 700);
    expect(a.label).toBe('resolu');
    expect(a.distance!.gaps.map((g) => g.kind)).toContain('estimees');
  });

  it('sans la carte du turn, le coup s’y arrête', async () => {
    const s = situation('cash', '250+c+x+x+x', 'Qs Jh 2h', { players: 2 });
    const { answer, replay } = await study.ask(s, { budget: 50 });
    expect(answer).toBeNull();
    expect(replay.states).toHaveLength(5);
    expect(replay.states.at(-1)!.phase).toBe('carte');
  });

  it('un tapis court ne paie pas pour des jetons qu’il ne peut pas gagner', async () => {
    const pay = async (to: number) => {
      const s = situation('cash', `f+f+f+f+f+250+c+c+c+x+x+x+x+x+x+x+x+${to}`, 'Qs Jh 2h 8d 3c', {
        stacks: '100 100 100 100 100 100 100 100 10',
      });
      const line = `f+f+f+f+f+250+c+c+c+x+x+x+x+x+x+x+x+${to}`;
      const { answer, replay } = await study.ask({ ...s, acts: readActs(line) }, { budget: 50 });
      expect(replay.states.at(-1)!.seats[answer!.seat].stack).toBe(750);
      return frequencies(answer!)[answer!.moves.findIndex((m) => m.type === 'call')];
    };
    expect(await pay(9000)).toBeCloseTo(await pay(750), 1);
  });

  it('un plafond de prélèvement nul annule le prélèvement, au calcul comme au partage', async () => {
    const at = (form: Partial<TableForm>) =>
      situation('cash', '250+c+x+x+x+x', 'Qs Jh 2h 8d 3c', { players: 2, ...form });
    const solve = (form: Partial<TableForm>) => steady(at(form), 300);
    const [none, zero] = [await solve({ rate: '0' }), await solve({ cap: '0' })];
    expect(zero.iterations).toBe(none.iterations);
    expect(frequencies(zero)[0]).toBeCloseTo(frequencies(none)[0], 4);
    expect(at({ cap: '' }).setup.rake.cap).toBeGreaterThan(1e5);
  });

  // Trouvés par `scripts/duel-simulation.ts`.
  it.each([
    ['relance de même proportion que la mise', 20_000, [2, 49, 0], '200 c x 300 900 2550'],
    ['deux tailles à un centième près', 15_000, [28, 49, 8, 1], 'c x x x 200 572 1378 3208'],
  ])('sur-relance après le flop, %s : une réponse', async (_, stack, board, line) => {
    const s: Situation = {
      format: 'cash',
      setup: {
        button: 0,
        stacks: [stack, stack],
        small: 50,
        big: 100,
        ante: 0,
        bigAnte: 0,
        straddles: [],
        dead: 0,
        rake: { rate: 0, cap: 0, noFlopNoDrop: true },
      },
      prizes: null,
      board,
      acts: readActs(line),
    };
    for (let n = 3; n <= s.acts.length; n++) {
      const part = { ...s, acts: s.acts.slice(0, n) };
      check(await study.ask(part, { budget: 150 }), part);
    }
  });
  it('un joueur peut relancer deux fois sur la même rue', async () => {
    for (const [line, board] of [
      ['250+c+x+x+x+x+200+600+1400+3000', 'Qs Jh 2h 8d 3c'],
      ['250+c+x+x+200+600+1400+3000', 'Qs Jh 2h 8d'],
      ['250+c+x+200+600+1400+3000', 'Qs Jh 2h'],
      ['250+c+x+x+x+x+x+200+600+1400+3000', 'Qs Jh 2h 8d 3c'],
    ]) {
      const s = situation('cash', line, board, { players: 2, stacks: '200' });
      check(await study.ask(s, { budget: 150 }), s);
    }
  });

  it('une table apprise avec des prix le dit, même si les prix sont effacés', async () => {
    const a = await ask(situation('sng', '', '', { places: '' }));
    expect(a.distance!.gaps.map((g) => g.kind)).toContain('prix');
  });

  it('petite blinde égale à la grosse : parole, jamais un appel de zéro', async () => {
    const s = situation('cash', 'f+f+f+f', '', { players: 6, small: '1' });
    const reply = await study.ask(s, { budget: 50 });
    check(reply, s);
    expect(reply.answer!.moves.map((m) => m.type)).not.toContain('call');
    const next = { ...s, acts: [...s.acts, { type: 'check' } as const] };
    check(await study.ask(next, { budget: 50 }), next);
  });
});

it('des coups au hasard, dans tous les formats, ont toujours une réponse valable', async () => {
  const rng = rngFrom('coups au hasard');
  const random = () => rng.next();
  const formats = Object.keys(PRESETS) as Format[];
  const seen = new Set<string>();
  for (let k = 0; k < 36; k++) {
    const format = formats[k % formats.length];
    const players = 2 + Math.floor(random() * 8);
    const stacks = Array.from({ length: players }, () => 5 + Math.floor(random() * 60)).join(' ');
    const deck = shuffle(
      Array.from({ length: 52 }, (_, c) => c),
      rng,
    );
    const board = deck.slice(0, 5).map(cardToString).join(' ');
    const more = random() < 0.2 ? { straddles: '2' } : { ante: random() < 0.5 ? '0,1' : '0' };
    const s = situation(format, '', board, { players, stacks, ...(players > 2 ? more : {}) });
    for (let step = 0; step < 24; step++) {
      const reply = await study.ask(s, { budget: 25 });
      check(reply, s);
      if (!reply.answer) break;
      seen.add(reply.answer.label);
      const { legal } = reply.replay.states.at(-1)!;
      // Rarement coucher, sinon le coup finit avant le flop. Parfois un montant hors de l'arbre.
      const pick = random();
      const move: SolverMove =
        legal.raise && pick < 0.2
          ? {
              type: 'bet',
              to: Math.round(legal.raise[0] + random() ** 3 * (legal.raise[1] - legal.raise[0])),
            }
          : pick < 0.4 && !legal.check
            ? { type: 'fold' }
            : { type: legal.check ? 'check' : 'call' };
      s.acts.push(move);
    }
  }
  expect([...seen]).toEqual(
    expect.arrayContaining(['approximation', 'heuristique', 'sans-garantie']),
  );
}, 60_000);

describe('flops résolus d’avance', () => {
  it('hors ligne, un flop jamais ouvert se calcule en direct', async () => {
    const s = situation('cash', '210 c', 'Ks 7d 2c', { players: 2, stacks: '40' });
    expect((await ask(s)).method).toBe('table-flop');
    const own = new Study([await calculator()], tables(/^flop-/), () => performance.now());
    const reply = await own.ask(s, { budget: 300 });
    check(reply, s);
    expect(reply.answer!.label).toBe('approximation');
  });

  const swap = (cards: readonly Card[], suits: number[]) =>
    cards.map((c) => (c & ~3) | suits[c & 3]);
  it('ramène les 22 100 flops à 1 755', () => {
    const keys = new Set<string>();
    for (let a = 0; a < 52; a++)
      for (let b = 0; b < a; b++)
        for (let c = 0; c < b; c++) keys.add(flopKey(canonicalFlop([a, b, c]).flop));
    expect(keys.size).toBe(1755);
    const { flop, suits } = canonicalFlop(parseCards('Qs Jh 2h'));
    expect(swap(parseCards('Qs Jh 2h'), suits).sort((x, y) => x - y)).toEqual(flop);
  });

  it('relit un flop dans d’autres couleurs', () => {
    const { flop } = canonicalFlop(parseCards('Qs Jh 2h'));
    const header = {
      flops: [flop],
      nodes: [
        {
          path: [],
          player: 0,
          moves: [
            [1, 0],
            [3, 180],
          ],
        },
      ],
    };
    const text = new TextEncoder().encode(JSON.stringify(header));
    const bytes = new Uint8Array(8 + text.length + COMBOS).fill(0);
    bytes.set(new TextEncoder().encode('HSF1'));
    new DataView(bytes.buffer).setUint32(4, text.length, true);
    bytes.set(text, 8);
    // Une seule main dit parole, dans les couleurs du fichier ; une autre est absente.
    const { suits } = canonicalFlop(parseCards('Qd Jc 2c'));
    const [x, y] = swap(parseCards('Ac Kc'), suits);
    bytes[8 + text.length + comboIndex(x, y)] = 20;
    const [u, v] = swap(parseCards('Ad Kd'), suits);
    bytes[8 + text.length + comboIndex(u, v)] = 255;
    const table = decodeFlop(bytes, parseCards('Qd Jc 2c'));
    const [check, bet] = table.play(0);
    const at = (row: Float32Array, hand: string) => {
      const [a, b] = parseCards(hand);
      return row[comboIndex(a, b)];
    };
    expect([at(check, 'Ac Kc'), at(bet, 'Ac Kc')]).toEqual([1, 0]);
    expect([at(check, 'As Ks'), at(bet, 'As Ks')]).toEqual([0, 1]);
    expect(at(check, 'Ad Kd')).toBeNaN();
    expect(() => decodeFlop(bytes, parseCards('As Ks Qs'))).toThrow();
  });

  const range = Array.from({ length: 169 }, (_, c) => (c < 60 ? 100 : 0));
  const spot = { id: 'a', pot: 550, stack: 9750, leader: 1, ranges: [range, range] } as FlopSpot;
  it('ne rapproche que des situations semblables', () => {
    const own = spread(range);
    const near = (patch: object) =>
      nearestFlop([spot], {
        pot: 600,
        stack: 9000,
        leader: 1,
        ranges: [own, own],
        board: [],
        ...patch,
      });
    expect(near({})!.spot.id).toBe('a');
    expect(near({})!.gaps[0]).toEqual({ kind: 'profondeur', from: 15, to: 17.73 });
    expect(near({ leader: 0 })).toBeNull();
    expect(near({ stack: 3000 })).toBeNull();
    const other = spread(range.map((x) => 100 - x));
    expect(near({ ranges: [own, other] })).toBeNull();
  });

  it('les cartes du tableau n’écartent pas une range d’elle-même', () => {
    const board = parseCards('Ks 7d 2c');
    const alive = spread(range).map((w, i) => (PAIRS[i].some((c) => board.includes(c)) ? 0 : w));
    expect(rangeGap(alive, range)).toBeGreaterThan(0.05);
    expect(rangeGap(alive, range, board)).toBeCloseTo(0, 6);
  });

  it('suit une mise proche et refuse une mise lointaine', () => {
    const table = {
      nodes: [
        { path: [], player: 1 as const, moves: readActs('x 180 400') },
        { path: [1], player: 0 as const, moves: readActs('f c') },
      ],
      play: () => [],
    };
    const found = followFlop(table, spot, 1100, readActs('400'));
    expect([found.node, found.path]).toEqual([1, [{ node: 0, move: 1 }]]);
    expect(found.gaps).toEqual([{ kind: 'part', from: 36, to: 33 }]);
    expect(followFlop(table, spot, 1100, readActs('2500')).path).toEqual([]);
  });

  it('une main absente de la table suit la moyenne des autres', () => {
    const out = narrowBy(Float32Array.of(1, 3, 2), Float32Array.of(1, 0, NaN));
    expect([...out]).toEqual([1, 0, 0.5]);
  });
});

it('la mise réelle remplace la taille la plus proche de l’arbre', () => {
  const sizes = { bets: [0.33, 0.75], raises: [0.6], allIn: false };
  const p = {
    board: parseCards('Qs Jh 2h 8d'),
    pot: 1000,
    stack: 5000,
    sizes: [
      [sizes, sizes, sizes],
      [sizes, sizes, sizes],
    ],
    allInFrom: 0.67,
  } as unknown as Problem;
  const out = withRealBets(p, readActs('x 600 1800'));
  expect(out.sizes[1][1].bets).toEqual([0.33, 0.6]);
  // Relance à 1 800 : 1 200 de plus dans un pot de 2 200 une fois suivi.
  expect(out.sizes[0][1].raises[0]).toBeCloseTo(1200 / 2200, 9);
  expect(out.sizes[0][1].bets).toEqual(sizes.bets);
  expect(p.sizes[1][1].bets).toEqual([0.33, 0.75]);
  // Une mise de presque tout le tapis reste une mise.
  expect(withRealBets(p, readActs('4900')).allInFrom).toBeGreaterThan(0.98);
});

it('un écart se mesure en rapport, et les places n’en sont pas un', () => {
  expect(distanceOf([{ kind: 'places', from: 6, to: 9 }]).value).toBe(0);
  expect(distanceOf([{ kind: 'mise', from: 200, to: 250 }]).value).toBeCloseTo(0.25, 9);
});

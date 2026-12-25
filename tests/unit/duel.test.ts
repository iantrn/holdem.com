import { describe, expect, it } from 'vitest';
import { parseCards, type Card } from '../../src/domain/cards.ts';
import { compareHands } from '../helpers/naive.ts';
import {
  applyAction,
  legalActions,
  viewFor,
  type Action,
  type HandState,
} from '../../src/domain/hand.ts';
import {
  actionsOf,
  fromConfig,
  parseLine,
  replay,
  type HandSetup,
} from '../../src/domain/record.ts';
import { rngFrom } from '../../src/domain/rng.ts';
import {
  conceptOf,
  duelMove,
  gradeMove,
  reviewDuel,
  situationOf,
  toAction,
  type Ask,
} from '../../src/strategy/duel.ts';
import { deal } from '../../src/strategy/simulate.ts';
import { COMBOS, comboIndex, PAIRS, type Answer } from '../../src/strategy/situation.ts';
import type { SolverMove } from '../../src/strategy/solver.ts';
import { Study } from '../../src/workers/study.ts';
import { score, simulate } from '../helpers/duel.ts';
import { calculator, tables } from '../helpers/solver.ts';

const setup = (hero: string, board = '', stack = 10_000): HandSetup => ({
  button: 0,
  smallBlind: 50,
  bigBlind: 100,
  stacks: [stack, stack],
  holes: [hero, '2c2d'],
  board,
});
const at = (s: HandSetup, line: string): HandState => replay(s, parseLine(s, line)).at(-1)!;
/** Réponse inventée, la même pour toutes les mains. */
const answer = (moves: SolverMove[], play: number[], more: Partial<Answer> = {}): Answer => ({
  seat: 0,
  moves,
  play: play.map((p) => new Float32Array(COMBOS).fill(p)),
  range: new Float32Array(COMBOS).fill(1),
  gains: null,
  label: 'resolu',
  method: 'duel',
  gap: { value: 0.001, of: 'pot' },
  iterations: 1,
  abstraction: { hands: COMBOS, bets: [], sample: null, depth: 'fin' },
  distance: null,
  deadCards: false,
  ...more,
});
const gains = (list: number[]) => list.map((g) => new Float32Array(COMBOS).fill(g));
const never = () => {
  throw new Error('Le bot à règles ne devait pas jouer.');
};

describe('bot du solveur', () => {
  it('ne reçoit que ce que tout le monde voit', async () => {
    const seen: string[] = [];
    const spy: Ask = (s, o) => {
      seen.push(JSON.stringify([s, o]));
      return Promise.resolve({ answer: answer([{ type: 'call' }, { type: 'fold' }], [0.5, 0.5]) });
    };
    const played = [];
    // Mêmes cartes pour le bot, au bouton ; toutes sortes de mains en face, et la suite du tableau change.
    for (const other of ['AsAh', '7c2d', 'KdQd'])
      for (const board of ['3c4c5c6c7s', 'TsTdThJcJd']) {
        const s = at({ ...setup('9s9h', board), holes: ['9s9h', other] }, '');
        played.push(JSON.stringify(await duelMove(spy, s, rngFrom('même hasard'), never)));
      }
    expect(new Set(seen).size).toBe(1);
    expect(new Set(played).size).toBe(1);
    expect(seen[0]).not.toMatch(/hole|seen/);
  });

  it('tire ses actions selon leurs fréquences', async () => {
    const s = at(setup('9s9h'), '');
    const moves: SolverMove[] = [{ type: 'fold' }, { type: 'call' }, { type: 'bet', to: 250 }];
    const plan = [0.2, 0.5, 0.3];
    const ask: Ask = () => Promise.resolve({ answer: answer(moves, plan) });
    const rng = rngFrom('fréquences');
    const count = { fold: 0, call: 0, raise: 0, check: 0, bet: 0 };
    const n = 20_000;
    for (let i = 0; i < n; i++) count[(await duelMove(ask, s, rng, never)).action.type]++;
    [count.fold, count.call, count.raise].forEach((c, i) => {
      const sigma = Math.sqrt(n * plan[i] * (1 - plan[i]));
      expect(Math.abs(c - n * plan[i])).toBeLessThan(4 * sigma);
    });
  });

  it('passe au bot à règles, et le signale, quand le solveur ne dit rien de sa main', async () => {
    const s = at(setup('9s9h'), '');
    const empty = answer([{ type: 'fold' }], [NaN]);
    for (const given of [null, empty, answer([], [], { label: 'non-couvert' })]) {
      const ask: Ask = () => Promise.resolve({ answer: given });
      expect(await duelMove(ask, s, rngFrom('x'), () => ({ type: 'call' }))).toEqual({
        action: { type: 'call' },
        basis: 'heuristique',
      });
    }
    const ruled: Ask = () =>
      Promise.resolve({ answer: answer([{ type: 'call' }], [1], { label: 'heuristique' }) });
    expect((await duelMove(ruled, s, rngFrom('x'), never)).basis).toBe('heuristique');
  });

  it('ramène chaque action à ce qui est permis', () => {
    const open = at(setup('9s9h'), 'r3');
    expect(toAction({ type: 'bet', to: 1 }, open)).toEqual({ type: 'raise', to: 500 });
    expect(toAction({ type: 'bet', to: 1e6 }, open)).toEqual({ type: 'raise', to: 10_000 });
    const shoved = at(setup('9s9h'), 'r100');
    expect(toAction({ type: 'bet', to: 1e6 }, shoved)).toEqual({ type: 'call' });
    const flop = at(setup('9s9h', '3c4c5c'), 'c x /');
    expect(toAction({ type: 'bet', to: 66 }, flop)).toEqual({ type: 'bet', to: 100 });
    expect(toAction({ type: 'fold' }, flop)).toEqual({ type: 'check' });
  });

  it('joue des mains légales, jetons conservés, aux fréquences annoncées', async () => {
    const r = await simulate(400, { seed: 'test', budget: 15, each: 100 });
    expect(r.hands).toBe(400);
    for (const x of r.play.values()) expect(Math.abs(score(x))).toBeLessThan(4.5);
    for (const x of r.opening.values())
      if (x.variance === 0) expect(x.seen).toBeCloseTo(x.expected, 6);
  }, 120_000);
});

describe('note d’une décision', () => {
  const river = at(setup('9s9h', '3c4c5cKdQs'), 'c x / x x / x x / b2');
  const hole = parseCards('9s9h') as [Card, Card];
  const moves: SolverMove[] = [{ type: 'fold' }, { type: 'call' }, { type: 'bet', to: 600 }];
  const grade = (g: number[], play: number[], action: Action, more: Partial<Answer> = {}) =>
    gradeMove(answer(moves, play, { gains: gains(g), ...more }), river, hole, action, 0);

  it('suit les seuils des puzzles et compte une note sûre', () => {
    // Le pot vaut 4 bb : 3 % font 12 centièmes.
    const wrong = grade([0, 50, 10], [0, 1, 0], { type: 'fold' });
    expect(wrong.options[wrong.picked!]).toMatchObject({ verdict: 'mistake', loss: 50 });
    // Sûre contre ce bot, mais rien après le flop n'entre dans les points faibles.
    expect(wrong).toMatchObject({ counted: true, trains: false, best: 1, basis: 'solveur' });
    const best = grade([0, 50, 10], [0, 1, 0], { type: 'call' });
    expect(best.options[best.picked!]).toMatchObject({ verdict: 'best', loss: 0 });
  });
  it('ne tranche pas près d’un seuil', () => {
    const near = grade([0, 8, 0], [0.02, 0.98, 0], { type: 'fold' });
    expect(near.options[near.picked!].verdict).toBeUndefined();
    expect(near.counted).toBe(false);
  });
  it('à la rivière, un coup sans perte mais rarement joué n’est pas donné pour bon', () => {
    // Même règle que les puzzles : un calcul plus long abandonne parfois une telle action.
    const seldom = grade([0, 50, 50], [0, 0.9, 0.1], { type: 'raise', to: 600 });
    expect(seldom.options[seldom.picked!].verdict).toBeUndefined();
    expect(seldom.counted).toBe(false);
    const often = grade([0, 50, 50], [0, 0.7, 0.3], { type: 'raise', to: 600 });
    expect(often.options[often.picked!].verdict).toBe('best');
  });
  it('à la rivière, une erreur doit coûter au moins 6 % du pot', () => {
    // Le pot vaut 4 bb : 5 % font 20 centièmes, 7 % en font 28.
    const five = grade([0, 20, 0], [0, 1, 0], { type: 'fold' });
    expect(five.options[five.picked!].verdict).toBeUndefined();
    const seven = grade([0, 28, 0], [0, 1, 0], { type: 'fold' });
    expect(seven.options[seven.picked!].verdict).toBe('mistake');
  });
  it('ne compte ni approximation, ni heuristique, ni calcul trop loin de l’équilibre', () => {
    const play = [0, 1, 0];
    const fold: Action = { type: 'fold' };
    expect(grade([0, 90, 10], play, fold, { label: 'approximation' }).counted).toBe(false);
    expect(grade([0, 90, 10], play, fold, { label: 'heuristique' }).counted).toBe(false);
    expect(grade([0, 90, 10], play, fold, { gap: { value: 0.008, of: 'pot' } }).counted).toBe(
      false,
    );
    const guessed = { value: 0, gaps: [{ kind: 'estimees' as const, from: 0, to: 1 }] };
    expect(grade([0, 90, 10], play, fold, { distance: guessed }).counted).toBe(false);
    expect(gradeMove(null, river, hole, fold, 0)).toMatchObject({
      counted: false,
      basis: 'heuristique',
      picked: null,
    });
  });
  it('préflop, une note sûre entre dans les points faibles', () => {
    const open = at(setup('9s9h'), 'r2.5');
    const three: SolverMove[] = [{ type: 'fold' }, { type: 'call' }, { type: 'bet', to: 1000 }];
    const note = gradeMove(
      answer(three, [0, 1, 0], { gains: gains([0, 80, 10]), method: 'duel-preflop' }),
      open,
      hole,
      { type: 'fold' },
      1,
    );
    expect(note).toMatchObject({ counted: true, trains: true });
  });
  it('ne note pas une taille absente du calcul', () => {
    const far = grade([0, 50, 10], [0, 1, 0], { type: 'raise', to: 1500 });
    expect(far).toMatchObject({ picked: null, counted: false });
    const near = grade([0, 50, 10], [0, 1, 0], { type: 'raise', to: 620 });
    expect(near.picked).toBe(2);
  });

  it('ne lit rien dans des fréquences toutes égales : le calcul n’a pas travaillé cette main', () => {
    const third = 1 / 3;
    const lost = grade([0, 50, 10], [third, third, third], { type: 'call' });
    expect(lost).toMatchObject({ options: [], picked: null, counted: false });
    expect(grade([0, 50, 10], [0.33, 0.33, 0.34], { type: 'call' }).picked).toBe(1);
  });
  it('ne lit rien pour une main que la solution préflop n’amène pas là', () => {
    // Une main jamais arrivée garde ses fréquences de départ, toutes égales : elles ne veulent rien dire.
    const range = new Float32Array(COMBOS).fill(1);
    range[comboIndex(...hole)] = 0;
    const lost = grade(
      [0, 50, 10],
      [0.33, 0.33, 0.33],
      { type: 'call' },
      {
        method: 'duel-preflop',
        range,
      },
    );
    expect(lost).toMatchObject({ options: [], picked: null, counted: false, basis: 'solveur' });
  });

  it('range chaque décision sous une notion', () => {
    const board = '3c4c5cKdQs';
    const concept = (line: string, stack?: number, hero = '9s9h') =>
      conceptOf(at(setup(hero, board, stack), line));
    expect(concept('')).toBe('ouverture');
    expect(concept('r2.5')).toBe('defense-blindes');
    expect(concept('r2.5 r10')).toBe('sur-relance');
    expect(concept('', 1500)).toBe('tapis-court');
    expect(concept('r2.5 c / x')).toBe('mise-de-continuation');
    expect(concept('r2.5 c / x b2')).toBe('cote-du-pot');
    expect(concept('c x / x')).toBe('position');
    expect(concept('c x / x x / x x / b2')).toBe('bluff-catch');
    expect(concept('c x / x x / x x / x')).toBe('valeur');
    expect(concept('c x / x x / x x / x', undefined, 'Js9h')).toBe('bluff');
  });
});

describe('relecture', async () => {
  const study = new Study([await calculator()], tables(), () => performance.now());
  const asked: (Answer | null)[] = [];
  const ask: Ask = async (s, o) => {
    const { answer: found } = await study.ask(s, { budget: 400, ...o });
    asked.push(found);
    return { answer: found };
  };
  /** Une main jouée jusqu'à une mise du bot à la rivière. */
  async function toRiverBet(
    seed: string,
  ): Promise<{ setup: HandSetup; states: HandState[] } | null> {
    const rng = rngFrom(seed);
    let s = deal([10_000, 10_000], 0, rng);
    const states = [s];
    while (s.status === 'betting') {
      const legal = legalActions(s)!;
      if (s.toAct === 0 && s.street === 'river' && !legal.canCheck)
        return { setup: fromConfig(s.config), states };
      const action: Action =
        s.toAct === 1
          ? (await duelMove(ask, s, rng, () => ({ type: legal.canCheck ? 'check' : 'call' })))
              .action
          : { type: legal.canCheck ? 'check' : 'call' };
      s = applyAction(s, action);
      states.push(s);
    }
    return null;
  }

  it('à la rivière, la perte se recompte main par main contre la stratégie jouée par le bot', async () => {
    let [checked, sure] = [0, 0];
    for (let n = 0; checked < 14 && n < 160; n++) {
      asked.length = 0;
      const hand = await toRiverBet(`rivière ${n}`);
      if (!hand) continue;
      const s = hand.states.at(-1)!;
      // Le bot vient de miser : sa stratégie à cet instant, avant qu'il tire son action.
      const bet = s.log.at(-1)!;
      const mine = asked.at(-1)!;
      if (mine.label === 'heuristique' || bet.type !== 'bet') continue;
      const hole = parseCards(hand.setup.holes[0]!) as [Card, Card];
      const board = parseCards(hand.setup.board);
      const row = mine.moves.findIndex((m) => m.type === 'bet' && Math.abs(m.to - bet.to) <= 1);
      let [won, total] = [0, 0];
      PAIRS.forEach((pair, i) => {
        if (pair.some((c) => hole.includes(c) || board.includes(c))) return;
        const w = mine.range[i] * mine.play[row][i];
        if (!(w > 0)) return;
        total += w;
        const x = compareHands([...hole, ...board], [...pair, ...board]);
        won += w * (x > 0 ? 1 : x === 0 ? 0.5 : 0);
      });
      const pot = s.contributed[0] + s.contributed[1];
      /** Ce que suivre rapporte de plus que se coucher, en parts de pot. */
      const gain = ((won / total) * (pot + bet.to) - bet.to) / pot;
      const read = (found: Answer | null) => {
        const { options } = gradeMove(found, s, hole, { type: 'call' }, 0);
        const loss = (type: string) => options.find((o) => o.action.type === type)?.loss;
        return [loss('call'), loss('fold')];
      };
      const [call, fold] = read((await ask(situationOf(viewFor(s, 0)))).answer);
      if (call == null || fold == null) continue;
      expect(Math.abs((fold - call) / pot - gain)).toBeLessThan(0.005);
      checked++;
      // Une note sûre dit vrai contre ce que le bot a joué, pas seulement contre le calcul de la relecture.
      for (const type of ['call', 'fold'] as const) {
        const note = (await reviewDuel(ask, hand.setup, [...actionsOf(s), { type }], 0)).at(-1)!;
        if (!note.counted) continue;
        sure++;
        const { verdict } = note.options[note.picked!];
        const over = type === 'call' ? gain : -gain;
        if (verdict === 'best') expect(over).toBeGreaterThan(-0.015);
        // Une erreur l'est peut-être face à une relance : alors le meilleur coup n'est ni l'un ni l'autre.
        if (verdict === 'mistake' && ['call', 'fold'].includes(note.options[note.best].action.type))
          expect(over).toBeLessThan(-0.015);
      }
    }
    expect(checked).toBeGreaterThanOrEqual(8);
    expect(sure).toBeGreaterThanOrEqual(8);
  }, 240_000);

  it('ne tranche pas quand le calcul joué par le bot dit autre chose', async () => {
    const s = setup('9s9h', '3c4c5cKdQs');
    const actions = parseLine(s, 'c x / x x / x x / b2 f');
    const say = (played: number[]): Ask => {
      const moves: SolverMove[] = [{ type: 'fold' }, { type: 'call' }];
      return (_, o) =>
        Promise.resolve({
          answer: answer(moves, [0, 1], { gains: gains(o?.seen ? [0, 90] : played) }),
        });
    };
    const agreed = (await reviewDuel(say([0, 60]), s, actions, 0)).at(-1)!;
    expect(agreed).toMatchObject({ counted: true, trains: false });
    const split = (await reviewDuel(say([0, 5]), s, actions, 0)).at(-1)!;
    expect(split.counted).toBe(false);
    expect(split.options[split.picked!].verdict).toBeUndefined();
  });

  it('chiffre une main que la stratégie n’amène jamais là, sans changer les réponses au bot', async () => {
    // 7-2 suivi contre une relance : le solveur se couche avant le flop.
    const s: HandSetup = { ...setup('7s2h', 'AdKc9s4h3d'), button: 1 };
    const actions = parseLine(s, 'r2.5 c / x x / x x / x b3 f');
    const notes = await reviewDuel(ask, s, actions, 0);
    const last = notes.at(-1)!;
    expect(last.options.length).toBeGreaterThan(1);
    expect(last.options.every((o) => o.loss !== null)).toBe(true);
    const states = replay(s, actions);
    const before = situationOf(states[actions.length - 1]);
    const plain = (await ask(before)).answer!;
    expect(Number.isNaN(plain.play[0][comboIndex(...(parseCards('7s2h') as [Card, Card]))])).toBe(
      true,
    );
  }, 60_000);
});

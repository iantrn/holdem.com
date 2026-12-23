import { describe, expect, it } from 'vitest';
import { parseCards } from '../../src/domain/cards.ts';
import { evaluate } from '../../src/domain/evaluator.ts';
import { rngFrom } from '../../src/domain/rng.ts';
import {
  allSpots,
  dailyQuestion,
  dayNumber,
  matches,
  nextQuestion,
  NO_FILTERS,
  questionById,
  rushQuestion,
} from '../../src/training/bank.ts';
import { missing } from '../../src/training/best-hand.ts';
import { GENERATED_KINDS, generateQuestion } from '../../src/training/generators.ts';
import { expectedScore, START_RATING, updateRating } from '../../src/training/rating.ts';
import { reviewAfter } from '../../src/training/srs.ts';
import {
  byWeek,
  conceptNeeds,
  groupBy,
  weakConcepts,
  wilson,
  type Attempt,
} from '../../src/training/stats.ts';

const DAY = 86_400_000;

describe('questions générées', () => {
  it.each(GENERATED_KINDS)('%s : 300 questions valides et reproductibles', (kind) => {
    for (let i = 0; i < 300; i++) {
      const q = generateQuestion(kind, `t${i}`);
      expect(q.choices.length, q.id).toBeGreaterThanOrEqual(2);
      expect(new Set(q.choices.map((c) => c.label)).size, q.id).toBe(q.choices.length);
      expect(
        q.choices.filter((c) => c.verdict === 'best'),
        q.id,
      ).toHaveLength(1);
      expect(q.explanation).not.toMatch(/undefined|NaN/);
      expect(q.prompt).not.toMatch(/undefined|NaN/);
      if (i < 20) expect(questionById(q.id)).toEqual(q);
    }
  });

  it('cote : la réponse recalculée depuis l’énoncé est la bonne', () => {
    for (let i = 0; i < 200; i++) {
      const q = generateQuestion('cote', `c${i}`);
      const [pot, bet] = q.facts.map(([, v]) => Number(v.replace(' bb', '').replace(',', '.')));
      const label = q.choices.find((c) => c.verdict === 'best')!.label;
      expect(label).toBe(`${Math.round((100 * bet) / (pot + 2 * bet))} %`);
    }
  });

  it('abattage : même vainqueur que l’évaluateur', () => {
    for (let i = 0; i < 200; i++) {
      const q = generateQuestion('abattage', `a${i}`);
      const v = [q.hole!, q.rival!].map((h) => evaluate(parseCards(h + q.board!)));
      const right = q.choices.findIndex((c) => c.verdict === 'best');
      expect(right - 1).toBe(Math.sign(v[0] - v[1]));
    }
  });

  it('meilleure main : même réponse qu’une énumération de toutes les mains de deux cartes', () => {
    const names = 'Carte haute,Paire,Deux paires,Brelan,Quinte,Couleur,Full,Carré,Quinte flush';
    const answers = new Set<number>();
    for (let i = 0; i < 150; i++) {
      const q = generateQuestion('meilleure-main', `m${i}`);
      const board = parseCards(q.board!);
      expect([3, 4, 5]).toContain(board.length);
      let best = 0;
      const possible = new Set<number>();
      for (let a = 0; a < 52; a++)
        for (let b = 0; b < a; b++) {
          if (board.includes(a) || board.includes(b)) continue;
          const value = evaluate([a, b, ...board]);
          best = Math.max(best, value);
          possible.add(value >> 20);
        }
      expect(q.choices).toHaveLength(4);
      for (const c of q.choices) {
        const category = names.split(',').indexOf(c.label);
        expect(c.verdict === 'best', `${q.board} ${c.label}`).toBe(category === best >> 20);
        expect(c.why.startsWith('Possible'), `${q.board} ${c.label}`).toBe(possible.has(category));
        // L'exemple cité donne bien la catégorie, et la meilleure valeur pour la bonne réponse.
        const cited = /avec (\S+) (\S+),/.exec(c.why);
        if (!cited) continue;
        const hole = cited.slice(1).map((x) => x[0] + 'shdc'['♠♥♦♣'.indexOf(x[1])]);
        const value = evaluate(parseCards(hole.join('') + q.board!));
        expect(value >> 20).toBe(category);
        if (c.verdict === 'best') expect(value).toBe(best);
      }
      answers.add(best >> 20);
    }
    expect([...answers].sort()).toEqual([3, 4, 5, 7, 8]);
  });

  it('meilleure main : dit ce qui manque au tableau, as bas compris', () => {
    const why = (category: number, board: string) => missing(category, parseCards(board));
    expect(why(4, 'As2h3d')).toBeNull();
    expect(why(4, 'KsAh2d')).toMatch(/suite de cinq/);
    expect(why(8, 'As9s2sKh')).toMatch(/trop éloignées/);
    expect(why(8, 'As9s2hKh')).toMatch(/trois cartes de la même couleur/);
    expect(why(5, 'As9s2s')).toBeNull();
    expect(why(7, 'As9s2s')).toMatch(/une paire/);
    expect(why(7, 'As9s9h')).toBeNull();
  });

  it('outs : compte indépendant des cartes qui donnent quinte, couleur ou quinte flush', () => {
    for (let i = 0; i < 200; i++) {
      const q = generateQuestion('outs', `o${i}`);
      const cards = parseCards(q.hole! + q.board!);
      let n = 0;
      for (let c = 0; c < 52; c++) {
        if (cards.includes(c)) continue;
        const cat = evaluate([...cards, c]) >> 20;
        if (cat === 4 || cat === 5 || cat === 8) {
          // La carte doit servir la main privée, pas seulement le tableau.
          const board = parseCards(q.board!);
          const boardCat = board.length === 4 ? evaluate([...board, c]) : -1;
          if (boardCat !== evaluate([...cards, c])) n++;
        }
      }
      expect(Number(q.choices.find((c) => c.verdict === 'best')!.label), q.id).toBe(n);
    }
  });
});

describe('choix des exercices', () => {
  it('respecte les filtres et rend null si rien ne correspond', () => {
    const f = { ...NO_FILTERS, streets: ['preflop'], maxDifficulty: 3 };
    const rng = rngFrom('f');
    const ctx = { rating: 1000, recent: [], weak: new Map() };
    for (let i = 0; i < 50; i++) expect(matches(nextQuestion(f, ctx, rng)!, f)).toBe(true);
    const impossible = { ...NO_FILTERS, kinds: ['cote' as const], streets: ['river'] };
    expect(nextQuestion(impossible, ctx, rng)).toBeNull();
  });

  it('adapte la difficulté au niveau', () => {
    const mean = (rating: number) => {
      const rng = rngFrom('niveau');
      let s = 0;
      for (let i = 0; i < 200; i++)
        s += nextQuestion(NO_FILTERS, { rating, recent: [], weak: new Map() }, rng)!.difficulty;
      return s / 200;
    };
    expect(mean(800)).toBeLessThan(2);
    expect(mean(1500)).toBeGreaterThan(3.2);
  });

  it('insiste sur les thèmes faibles', () => {
    const share = (weak: Map<'tapis-court', number>) => {
      const rng = rngFrom('faible');
      let n = 0;
      for (let i = 0; i < 300; i++)
        if (
          nextQuestion(NO_FILTERS, { rating: 1200, recent: [], weak }, rng)!.concepts.includes(
            'tapis-court',
          )
        )
          n++;
      return n;
    };
    expect(share(new Map([['tapis-court', 1]]))).toBeGreaterThan(1.4 * share(new Map()));
  });

  it('défi du jour : stable dans la journée, sans répétition avant la fin du cycle', () => {
    const n = allSpots().length;
    const days = Array.from({ length: n }, (_, i) => dailyQuestion(n * 400 + i).id);
    expect(new Set(days).size).toBe(n);
    expect(dailyQuestion(20000).id).toBe(dailyQuestion(20000).id);
    // 23 h 30 UTC à Paris l'été (décalage -120) : déjà le lendemain.
    const late = Date.UTC(2026, 6, 1, 23, 30);
    expect(dayNumber(late, -120)).toBe(dayNumber(late, 0) + 1);
  });

  it('rush : la difficulté monte', () => {
    const rng = rngFrom('rush');
    for (let i = 0; i < 20; i++) {
      expect(rushQuestion(0, rng, []).difficulty).toBe(1);
      expect(rushQuestion(15, rng, []).difficulty).toBeGreaterThanOrEqual(4);
    }
  });
});

describe('cote d’entraînement', () => {
  it('monte avec les réussites, baisse avec les erreurs, et se stabilise', () => {
    const up = updateRating(START_RATING, 3, 1, 1);
    expect(up.value).toBeGreaterThan(1000);
    expect(updateRating(START_RATING, 1, 0, 1).value).toBeLessThan(1000);
    expect(up.deviation).toBeLessThan(START_RATING.deviation);
    let r = START_RATING;
    for (let i = 0; i < 200; i++) r = updateRating(r, 2, i % 2, i * 1000);
    const before = r.value;
    r = updateRating(r, 2, 0, 200_000);
    expect(Math.abs(r.value - before)).toBeLessThan(12);
    expect(r.deviation).toBeLessThan(50);
  });
  it('retrouve le niveau simulé d’un joueur', () => {
    const rng = rngFrom('joueur');
    let r = START_RATING;
    for (let i = 0; i < 600; i++) {
      const difficulty = 1 + rng.int(5);
      r = updateRating(r, difficulty, rng.next() < expectedScore(1350, difficulty) ? 1 : 0, i);
    }
    expect(Math.abs(r.value - 1350)).toBeLessThan(120);
  });
  it("l'incertitude remonte après une longue pause", () => {
    const steady = { value: 1200, deviation: 50, count: 100, at: DAY };
    expect(updateRating(steady, 3, 1, 400 * DAY).deviation).toBeGreaterThan(90);
  });
});

describe('révision espacée', () => {
  it('une erreur entre au palier 0, cinq réussites la font sortir', () => {
    expect(reviewAfter(null, 'q', 'best', 0)).toBeNull();
    let card = reviewAfter(null, 'q', 'mistake', 0);
    expect(card).toMatchObject({ box: 0, due: DAY });
    const dues: number[] = [];
    for (let i = 0; i < 5; i++) {
      dues.push(card!.due - card!.lastAt);
      card = reviewAfter(card, 'q', 'best', card!.due);
    }
    expect(dues.map((d) => d / DAY)).toEqual([1, 3, 7, 16, 35]);
    expect(card).toBeNull();
  });
  it('répondre en avance ne fait pas avancer, une erreur ramène au début', () => {
    const card = { questionId: 'q', box: 2, due: 10 * DAY, lastAt: 0 };
    expect(reviewAfter(card, 'q', 'best', DAY)).toBe(card);
    expect(reviewAfter(card, 'q', 'mistake', DAY)).toMatchObject({ box: 0, due: 2 * DAY });
    expect(reviewAfter(card, 'q', 'ok', 10 * DAY)).toMatchObject({ box: 2, due: 17 * DAY });
  });
});

describe('statistiques', () => {
  it('range les réponses par semaine, de la plus ancienne à la plus récente', () => {
    const now = 100 * DAY;
    const at = (days: number) => ({ at: now - days * DAY, verdict: 'best' }) as Attempt;
    const weeks = byWeek([at(0), at(6.9), at(7), at(20), at(21), at(-1)], now, 3);
    expect(weeks.map((w) => w.tally.count)).toEqual([1, 1, 2]);
    expect(weeks[2].from).toBe(now - 7 * DAY);
  });
  const attempt = (o: Partial<Attempt>): Attempt => ({
    at: 0,
    questionId: 'x',
    kind: 'cote',
    mode: 'theme',
    concepts: ['cote-du-pot'],
    difficulty: 1,
    street: null,
    position: null,
    stack: null,
    verdict: 'best',
    choice: 0,
    ms: 1000,
    ...o,
  });
  it('intervalle de Wilson : valeurs de référence', () => {
    const w = wilson(8, 10);
    expect(w.low).toBeCloseTo(0.4902, 3);
    expect(w.high).toBeCloseTo(0.9433, 3);
    expect(wilson(0, 0)).toEqual({ low: 0, high: 1 });
  });
  it('ne signale un point faible qu’avec assez de réponses', () => {
    const good = Array.from({ length: 20 }, () => attempt({}));
    const few = Array.from({ length: 5 }, () =>
      attempt({ concepts: ['bluff'], verdict: 'mistake' }),
    );
    expect(weakConcepts([...good, ...few])).toEqual([]);
    expect(weakConcepts([...good, ...few, ...few]).map((w) => w.concept)).toEqual(['bluff']);
    expect(conceptNeeds([...good, ...few]).get('bluff')).toBeGreaterThan(0.8);
  });
  it('regroupe par dimension sans compter les valeurs absentes', () => {
    const g = groupBy([attempt({ street: 'flop' }), attempt({}), attempt({ stack: 10 })], 'street');
    expect([...g]).toEqual([['flop', { count: 1, good: 1, best: 1, mistakes: 0 }]]);
  });
});

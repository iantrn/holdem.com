import { describe, expect, it } from 'vitest';
import { parseLine, replay, type HandSetup } from '../../src/domain/record.ts';
import { rngFrom } from '../../src/domain/rng.ts';
import { advise } from '../../src/strategy/advice.ts';
import { BOTS, decide } from '../../src/strategy/bots.ts';
import { judge, reviewHand } from '../../src/strategy/review.ts';

/** Cas trouvés par une relecture critique : chacun a produit un mauvais conseil ou une erreur. */
function spot(
  line: string,
  hero: number,
  hole: string,
  o: { stacks?: number[]; button?: number; board?: string } = {},
) {
  const stacks = (o.stacks ?? [100, 100, 100, 100, 100, 100]).map((x) => Math.round(x * 100));
  const setup: HandSetup = {
    button: o.button ?? 0,
    smallBlind: 50,
    bigBlind: 100,
    stacks,
    holes: stacks.map((_, i) => (i === hero ? hole : null)),
    board: o.board ?? '',
  };
  const actions = parseLine(setup, line);
  const state = replay(setup, actions).at(-1)!;
  expect(state.toAct).toBe(hero);
  const advice = advise(state, { seed: 'test', samples: 20_000 });
  const verdict = (type: string) => advice.lines.find((l) => l.type === type)?.verdict;
  return { setup, actions, state, advice, verdict };
}

describe('ranges estimées impossibles', () => {
  it.each([
    ['range vidée par les cartes visibles', 'f r2.5 c f r12.5 f c c /', 1, 2, 'JhJs', 'AsJc9d'],
    ['deux ranges qui se contredisent', 'f r2.5 c c r15 f f c c /', 0, 1, 'QhQc', 'JcJs2d'],
  ])('%s : conseil, bot et revue répondent quand même', (_, line, button, seat, hole, board) => {
    const { setup, actions, state, advice } = spot(line, seat, hole, { button, board });
    expect(advice.assumptions.join(' ')).toMatch(/aucune main plausible/);
    for (const bot of Object.values(BOTS))
      expect(() => decide(state, bot, rngFrom('x'))).not.toThrow();
    const played = [...actions, { type: 'check' as const }];
    expect(() => reviewHand({ setup, actions: played, hero: seat })).not.toThrow();
  });
});

describe('préflop : le prix compte', () => {
  it.each([
    ['T9s contre un tapis de 100 bb', 'r100 f f', 0, 'Ts9s', 'fold'],
    ['K9s contre une relance à 50 bb', 'f f f r50 f', 2, 'Ks9s', 'fold'],
  ])('%s', (_, line, seat, hole, best) => {
    const { verdict, advice } = spot(line, seat, hole);
    expect(verdict(best)).toBe('best');
    expect(verdict('call')).not.toBe('best');
    expect(advice.equity).not.toBeNull();
  });
  it('tapis de 2 bb en grosse blinde : la cote impose de payer', () => {
    const { verdict } = spot('r2.5 f c f f', 2, 'Qs7d', { stacks: [100, 100, 2, 100, 100, 100] });
    expect(verdict('call')).toBe('best');
  });
  it('AA relance toujours, même face à une énorme relance', () => {
    expect(spot('r30 f f', 0, 'AsAd').verdict('raise')).toBe('best');
    expect(spot('r100 f f', 0, 'AsAd').verdict('call')).toBe('best');
  });
});

describe('jeu résolu : seulement tapis ou fold', () => {
  const stacks = [10, 10];
  it('reste cité pour le tapis d’entrée et la réponse de la grosse blinde', () => {
    expect(spot('', 0, 'Ah2d', { stacks }).advice.basis).toBe('solveur');
    expect(spot('r10', 1, 'Ah2d', { stacks }).advice.basis).toBe('solveur');
  });
  it.each([
    ['r2.5 r10', '9c8c'],
    ['r6 r10', '7s6d'],
    ['c r10', 'Qs8d'],
  ])('ne juge pas %s', (line, hole) => {
    const { advice, verdict } = spot(line, 0, hole, { stacks });
    expect(advice.basis).toBe('heuristique');
    if (line !== 'c r10') expect(verdict('call')).not.toBe('mistake');
  });
  it('contre une grosse blinde déjà à tapis, la cote décide', () => {
    expect(spot('', 0, '3s2d', { stacks: [10, 1] }).verdict('call')).toBe('best');
    const deep = spot('', 0, 'Ah2d', { stacks: [150, 0.71] });
    expect(deep.advice.lines.some((l) => l.verdict === 'best')).toBe(true);
  });
  it('une petite relance n’y est pas la ligne recommandée', () => {
    const { state, advice } = spot('', 0, 'Ah2d', { stacks });
    expect(judge(state, { type: 'raise', to: 200 }, advice)?.verdict).toBe('ok');
    expect(judge(state, { type: 'raise', to: 1000 }, advice)?.verdict).toBe('best');
  });
});

describe('taille et textes', () => {
  it('ouvrir pour 100 bb avec AA n’est pas recommandé', () => {
    const { state, advice } = spot('', 3, 'AsAd');
    expect(judge(state, { type: 'raise', to: 250 }, advice)?.verdict).toBe('best');
    const jam = judge(state, { type: 'raise', to: 10_000 }, advice);
    expect(jam?.verdict).toBe('ok');
    expect(jam?.sizing).toMatch(/^Tapis/);
  });
  it('ne cite pas la charte d’une autre position après une simple entrée', () => {
    const { advice } = spot('f f f f c r4', 1, 'Ks7s');
    expect(advice.lines.map((l) => l.why).join(' ')).not.toMatch(/charte «/);
    expect(advice.assumptions.join(' ')).toMatch(/Aucune charte/);
  });
  it('à la rivière, aucun texte ne parle de cartes ou de mises à venir', () => {
    for (const hole of ['Jh4s', 'AcAd', '7c7d', 'KdQd', '2c3c'])
      for (const line of ['f f f r2.5 f c / x b3 c / x b5 c / x', 'f f f r2.5 f c / x x / x x /']) {
        const seat = line.endsWith('/') ? 2 : 0;
        const { advice } = spot(line, seat, hole, { board: 'As5hJsKc8h' });
        const text = advice.lines.map((l) => l.why).join(' ');
        expect(text).not.toMatch(/trois mises|deux grosses|carte gratuite|carte suivante|tirage/);
        if (seat === 0) expect(text).not.toMatch(/Sans initiative/);
      }
  });
  it('ne conseille pas une mise que personne ne peut suivre', () => {
    const { advice } = spot('f f f r2.5 f c / x', 0, 'AcAd', {
      stacks: [100, 100, 6, 100, 100, 100],
      board: 'As7d2c',
    });
    expect(advice.lines.find((l) => l.type === 'bet')!.to).toBeLessThanOrEqual(350);
  });
});

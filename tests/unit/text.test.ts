import { describe, expect, it } from 'vitest';
import { cardsToString } from '../../src/domain/cards.ts';
import { applyAction, legalActions, positionOf, startHand } from '../../src/domain/hand.ts';
import { actionsOf, fromConfig, replay, validateRecord } from '../../src/domain/record.ts';
import { rngFrom, shuffle } from '../../src/domain/rng.ts';
import {
  formatHandText,
  joinHands,
  parseHandText,
  splitHands,
  TEXT_EXAMPLE,
} from '../../src/domain/text.ts';
import { EXAMPLES } from '../../src/content/examples.ts';
import { reviewHand } from '../../src/strategy/review.ts';

describe('format texte des mains', () => {
  it('lit l’exemple documenté', () => {
    const h = parseHandText(TEXT_EXAMPLE);
    expect(h).toMatchObject({ hero: 2, title: 'Tirage couleur en grosse blinde' });
    expect(h.setup.holes).toEqual(['KsQd', null, 'Ah9h', null, null, null]);
    expect(h.actions).toHaveLength(13);
    expect(replay(h.setup, h.actions).at(-1)!.status).toBe('complete');
  });
  it.each([
    ['Joueurs : 6', /Héros/],
    ['Héros : BB AhAh', /deux fois/],
    ['Joueurs : 3\nHéros : UTG AhKh', /UTG/],
    ['Héros : BB AhKh\nActions : f f z', /inconnue/],
    ['Héros : BB AhKh\nActions : x', /action 1/],
    ['Héros : BB AhKh\nTapis : beaucoup', /montant/],
    ['Héros : BB AhKh\nAdversaire : BTN Ah2c', /deux fois/],
    ['Héros : BB AhKh\nblabla', /Ligne 2/],
    ['Héros : BB AhKh\nJoueurs : 9', /2 à 6/],
    ['Héros : BB AhKh\nHéros : SB 2c2d', /plusieurs fois/],
  ])('refuse %j', (text, message) => {
    expect(() => parseHandText(text)).toThrow(message);
  });
  it('sépare plusieurs mains', () => {
    expect(splitHands(`${TEXT_EXAMPLE}\n---\n${TEXT_EXAMPLE}\n`)).toHaveLength(2);
  });
  it('se relit à l’identique après écriture, sur des mains au hasard', () => {
    const rng = rngFrom('format');
    for (let k = 0; k < 300; k++) {
      const seats = 2 + rng.int(5);
      const deck = shuffle(
        Array.from({ length: 52 }, (_, i) => i),
        rng,
      );
      let s = startHand({
        button: rng.int(seats),
        smallBlind: 50,
        bigBlind: 100,
        stacks: Array.from({ length: seats }, () => 100 + rng.int(20_000)),
        holes: Array.from({ length: seats }, (_, i) => [deck[2 * i], deck[2 * i + 1]] as const),
        runout: deck.slice(20, 25),
      });
      while (s.status === 'betting') {
        const l = legalActions(s)!;
        const range = l.bet ?? l.raise;
        const r = rng.next();
        if (range && r < 0.2)
          s = applyAction(s, {
            type: l.bet ? 'bet' : 'raise',
            to: range.min + rng.int(range.max - range.min + 1),
          });
        else if (l.canFold && r < 0.35) s = applyAction(s, { type: 'fold' });
        else s = applyAction(s, { type: l.canCheck ? 'check' : 'call' });
      }
      const setup = fromConfig(s.config);
      const hand = { title: 'x', notes: 'a\nb', hero: 0, setup, actions: actionsOf(s) };
      const text = formatHandText(hand);
      const back = parseHandText(text);
      expect(formatHandText(back)).toBe(text);
      expect(back.actions).toEqual(hand.actions);
      const end = replay(back.setup, back.actions).at(-1)!;
      const net = (state: typeof s) =>
        Object.fromEntries(
          state.result!.net.map((v, i) => [positionOf(i, state.config.button, seats), v]),
        );
      expect(net(end)).toEqual(net(s));
      expect(cardsToString(end.config.runout)).toBe(setup.board);
    }
  });
});

describe('allers-retours', () => {
  it('plusieurs mains exportées se relisent, même avec des notes trompeuses', () => {
    const hand = { ...parseHandText(TEXT_EXAMPLE), notes: 'avant\n---\nActions : rien\naprès' };
    const parts = splitHands(joinHands([formatHandText(hand), formatHandText(hand)]));
    expect(parts).toHaveLength(2);
    for (const p of parts) {
      expect(parseHandText(p).actions).toEqual(hand.actions);
      expect(parseHandText(p).notes).toContain('après');
    }
  });
  it('un très long texte blanc est lu sans délai', () => {
    const start = performance.now();
    expect(splitHands(' '.repeat(1_000_000) + 'x')).toEqual(['x']);
    expect(performance.now() - start).toBeLessThan(500);
  });
  const record = (unit: number, id = 'x') => ({
    schema: 1,
    id,
    createdAt: 1,
    source: 'import',
    title: '',
    hero: 0,
    names: ['A', 'B'],
    setup: {
      button: 0,
      smallBlind: unit / 2,
      bigBlind: unit,
      stacks: [100 * unit, 100 * unit],
      holes: ['AsKd', null],
      board: '',
    },
    actions: [{ type: 'raise', to: 2.5 * unit }, { type: 'fold' }],
    tags: [],
    notes: '',
  });
  it('des blindes 1/2 sont converties en grosses blindes', () => {
    const { setup, actions } = validateRecord(record(2));
    expect(setup).toMatchObject({ smallBlind: 50, bigBlind: 100, stacks: [10_000, 10_000] });
    expect(actions[0]).toEqual({ type: 'raise', to: 250 });
  });
  it('refuse une unité impossible à convertir ou un identifiant qui casse l’adresse', () => {
    expect(() =>
      validateRecord({ ...record(100), setup: { ...record(100).setup, bigBlind: 0 } }),
    ).toThrow();
    const odd = record(7);
    odd.setup.stacks = [100, 100];
    expect(() => validateRecord(odd)).toThrow(/convertir/);
    expect(() => validateRecord(record(100, 'a/b?c#d'))).toThrow(/Identifiant/);
  });
});

describe('mains d’exemple', () => {
  it.each(EXAMPLES.map((e) => [e.id, e] as const))('%s : jouable et bien commentée', (_, e) => {
    const states = replay(e.hand.setup, e.hand.actions);
    expect(states.at(-1)!.status).toBe('complete');
    const own = states.flatMap((s, i) => (s.toAct === e.hand.hero ? [i] : []));
    for (const k of Object.keys(e.comments)) expect(own).toContain(Number(k));
    // La revue ne doit pas contredire le commentaire d'une main présentée comme bien jouée.
    const r = reviewHand(e.hand);
    expect(r.decisions.filter((d) => d.verdict === 'mistake').map((d) => d.index)).toEqual([]);
  });
});

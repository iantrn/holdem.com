import { describe, expect, it } from 'vitest';
import { positionOf } from '../../src/domain/hand.ts';
import { newGame, plainFold } from '../../src/ui/screens/play/deal.ts';
import { placesOf, readOptions, tableText } from '../../src/ui/screens/play/game.ts';
import type { Line } from '../../src/strategy/advice.ts';

const table = (opponents: number, more = {}) =>
  readOptions({ opponents: new Array<string>(opponents).fill('equilibre'), ...more });

describe('donne à une place choisie', () => {
  it('garde la place main après main, de deux à six joueurs', () => {
    for (let seats = 2; seats <= 6; seats++)
      for (const place of placesOf(seats)) {
        let game = newGame(table(seats - 1, { place }));
        for (let i = 0; i < 20; i++) {
          expect(positionOf(game.hero, game.setup.button, seats)).toBe(place);
          game = newGame(table(seats - 1, { place }), game);
        }
      }
  });

  it('tourne sans place, ou si la table n’a pas cette place', () => {
    for (const place of [null, 'UTG']) {
      let game = newGame(table(2, { place }));
      const seen = new Set<string>();
      for (let i = 0; i < 3; i++) {
        seen.add(positionOf(0, game.setup.button, 3));
        game = newGame(table(2, { place }), game);
      }
      expect(seen).toEqual(new Set(['BTN', 'SB', 'BB']));
    }
    expect(tableText(table(2, { place: 'UTG' }))).not.toContain('UTG');
    expect(tableText(table(5, { place: 'UTG' }))).toContain('toujours UTG');
  });

  it('des réglages d’avant, ou abîmés, laissent la place tourner', () => {
    expect(readOptions({ opponents: ['payeur'] })).toMatchObject({ place: null, skip: false });
    expect(readOptions({ place: 'MP', skip: 1 })).toMatchObject({ place: null, skip: true });
  });

  it('ne passe une main que si tout le reste est une erreur', () => {
    const line = (type: Line['type'], verdict: Line['verdict']) => ({ type, verdict, why: '' });
    expect(plainFold({ lines: [line('fold', 'best'), line('raise', 'mistake')] })).toBe(true);
    expect(plainFold({ lines: [line('fold', 'best'), line('call', 'ok')] })).toBe(false);
    expect(plainFold({ lines: [line('call', 'best'), line('raise', 'mistake')] })).toBe(false);
    expect(plainFold({ lines: [line('fold', 'ok'), line('call', 'best')] })).toBe(false);
  });
});

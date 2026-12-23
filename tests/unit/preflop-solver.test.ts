import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  flopQuestion,
  follow,
  PREFLOP_SPOTS,
  preflopSummary,
  type PreflopSolution,
  type PreflopSpot,
} from '../../src/strategy/preflop-solver.ts';
import { cellIndex, parseRange, rangeShare } from '../../src/strategy/ranges.ts';

const read = (s: PreflopSpot): PreflopSolution =>
  JSON.parse(readFileSync(`src/strategy/data/preflop/${s.id}.json`, 'utf8')) as PreflopSolution;
const spotOf = (id: string) => PREFLOP_SPOTS.find((s) => s.id === id)!;
const ranks = '23456789TJQKA';
const cell = (h: string, suited = false) =>
  cellIndex(ranks.indexOf(h[0]), ranks.indexOf(h[1]), suited);

describe('solutions préflop', () => {
  it('chaque situation a son fichier, complet et cohérent', () => {
    for (const s of PREFLOP_SPOTS) {
      expect(existsSync(`src/strategy/data/preflop/${s.id}.json`), s.id).toBe(true);
      const d = read(s);
      expect(d.gap[0], s.id).toBeLessThanOrEqual(d.gap[1]);
      expect(d.gap[1], s.id).toBeLessThan(40);
      expect(d.inside, s.id).toBeLessThan(5);
      // Personne ne gagne ce que l'autre ne perd pas, argent mort mis à part.
      expect(d.values[0] + d.values[1], s.id).toBeCloseTo(s.dead, 0);
      for (const n of d.nodes) {
        expect(Math.max(...n.put), s.id).toBeLessThanOrEqual(s.stack);
        if (n.kind !== 'action') continue;
        for (let c = 0; c < 169; c++) {
          const total = n.moves!.reduce((x, m) => x + m.play[c], 0);
          expect(Math.abs(total - 1000), `${s.id} ${c}`).toBeLessThanOrEqual(3);
        }
      }
    }
  });

  it('retrouve les évidences du préflop', () => {
    const s = spotOf('tete-a-tete-100');
    const { node } = follow(s, read(s), []);
    const fold = node.moves![0];
    expect(fold.type).toBe('fold');
    expect(fold.play[cell('AA')]).toBe(0);
    expect(fold.play[cell('72')]).toBeGreaterThan(300);
    // Le bouton joue l'immense majorité de ses mains en tête-à-tête.
    expect(preflopSummary(node, new Array<number>(169).fill(1))[0].frequency).toBeLessThan(0.25);
    // Se coucher vaut 0 quand on compte à partir de la décision.
    expect(fold.gain[cell('72')]! + node.put[0]).toBe(0);
  });

  it('suit une ligne jusqu’au flop et prépare la question suivante', () => {
    const s = spotOf('bb-face-btn');
    const d = read(s);
    const call = d.nodes[0].moves!.findIndex((m) => m.type === 'call');
    const place = follow(s, d, [call]);
    expect(place.node.kind).toBe('flop');
    // Payer 1,5 bb ne peut pas coûter bien plus, même avec une main que l'équilibre couche toujours.
    const gains = d.nodes[0].moves![call].gain.filter((x) => x !== null);
    expect(Math.min(...gains) + d.nodes[0].put[1]).toBeGreaterThan(-100);
    const q = flopQuestion(s, place);
    expect([q.pot, q.tapis, q.relanceur]).toEqual([550, 9750, 'en']);
    // La grosse blinde parle la première ; l'ouvreur garde sa range d'ouverture.
    expect(rangeShare(parseRange(q.en))).toBeCloseTo(rangeShare(parseRange(s.opened!.range)), 5);
    expect(rangeShare(parseRange(q.hors))).toBeLessThan(rangeShare(parseRange(q.en)) + 0.35);
    expect(Math.max(...parseRange(q.hors))).toBe(1);
  });

  it('donne l’initiative au dernier relanceur', () => {
    const s = spotOf('bb-face-btn');
    const d = read(s);
    const raise = d.nodes[0].moves!.findIndex((m) => m.type === 'bet');
    const reply = follow(s, d, [raise]).node;
    const call = reply.moves!.findIndex((m) => m.type === 'call');
    const place = follow(s, d, [raise, call]);
    expect(place.raiser).toBe(1);
    expect(flopQuestion(s, place).relanceur).toBe('hors');
  });
});

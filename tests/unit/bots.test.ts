import { describe, expect, it } from 'vitest';
import { applyAction, legalActions, startHand, viewFor } from '../../src/domain/hand.ts';
import { actionsOf, fromConfig, replay } from '../../src/domain/record.ts';
import { rngFrom } from '../../src/domain/rng.ts';
import { resolveScenario } from '../../src/domain/scenario.ts';
import { BOT_IDS, BOTS, decide } from '../../src/strategy/bots.ts';
import { completeSetup } from '../../src/strategy/complete.ts';
import report from '../../src/strategy/data/bots-report.json' with { type: 'json' };
import { audit, deal, emptyStats, playHand, record } from '../../src/strategy/simulate.ts';
import { handlers } from '../../src/workers/handlers.ts';
import { SCENARIOS } from '../../src/content/scenarios/index.ts';

describe('bots : règles et comptes', () => {
  // L'engin refuse toute action illégale ; audit() contrôle pots, tapis et somme nulle.
  it.each([1, 2, 3, 4])(
    '500 mains de 2 à 6 joueurs, tapis de 1 à 250 bb, lot %i',
    (part) => {
      const rng = rngFrom(`bots inégaux ${part}`);
      for (let i = 0; i < 500; i++) {
        const seats = 2 + rng.int(5);
        const stacks = Array.from({ length: seats }, () =>
          rng.next() < 0.4 ? 100 + rng.int(1500) : 1000 + rng.int(24_000),
        );
        const bots = stacks.map(() => BOTS[BOT_IDS[rng.int(5)]]);
        let s = deal(stacks, rng.int(seats), rng);
        let guard = 0;
        while (s.status === 'betting') {
          s = applyAction(s, decide(s, bots[s.toAct], rng));
          expect(++guard).toBeLessThan(200);
        }
        audit(s);
      }
    },
    60_000,
  );

  it('même graine, même main', () => {
    const o = { stack: 10_000, button: 0, seed: 'fixe' };
    const a = playHand(BOT_IDS, o);
    expect(playHand(BOT_IDS, o)).toEqual(a);
    expect(actionsOf(playHand(BOT_IDS, { ...o, seed: 'autre' }))).not.toEqual(actionsOf(a));
  });
});

describe('bots : loyauté', () => {
  it('la décision ne change pas si les cartes cachées changent', () => {
    for (let i = 0; i < 60; i++) {
      let s = deal([10_000, 10_000, 10_000], i % 3, rngFrom(`loyal ${i}`));
      const other = deal([10_000, 10_000, 10_000], i % 3, rngFrom(`caché ${i}`));
      const rng = rngFrom(`jeu ${i}`);
      while (s.status === 'betting') {
        const seat = s.toAct;
        const bot = BOTS[BOT_IDS[i % 5]];
        const seed = `d ${i} ${s.log.length}`;
        const real = decide(s, bot, rngFrom(seed));
        const seen = viewFor(s, seat);
        expect(seen.config.holes.filter(Boolean)).toHaveLength(1);
        expect(decide(seen, bot, rngFrom(seed))).toEqual(real);
        // Mêmes informations publiques, autres cartes adverses.
        const swapped = {
          ...s,
          config: {
            ...s.config,
            runout: [
              ...seen.config.runout,
              ...other.config.runout.filter((c) => !seen.config.runout.includes(c)),
            ].slice(0, 5),
            holes: s.config.holes.map((h, k) => (k === seat ? h : other.config.holes[k])),
          },
        };
        expect(decide(swapped, bot, rngFrom(seed))).toEqual(real);
        s = applyAction(s, decide(s, BOTS[BOT_IDS[(i + seat) % 5]], rng));
      }
    }
  });
  it('le travail du worker accepte une position masquée', () => {
    const s = deal([5000, 5000], 0, rngFrom('worker'));
    const { config } = viewFor(s, s.toAct);
    const action = handlers.bot({
      setup: fromConfig(config),
      actions: [],
      bot: 'prudent',
      seed: 'x',
    });
    expect(() => applyAction(s, action)).not.toThrow();
  });
});

describe('bots : profils', () => {
  const p = report.profiles;
  it('le rapport mesuré distingue les profils comme leur description', () => {
    expect(p.debutant.entered).toBeGreaterThan(p.equilibre.entered + 0.12);
    expect(p.payeur.entered).toBeGreaterThan(p.equilibre.entered + 0.12);
    expect(p.prudent.entered).toBeLessThan(p.equilibre.entered - 0.06);
    expect(p.agressif.raised).toBeGreaterThan(p.equilibre.raised + 0.15);
    expect(p.payeur.aggression).toBeLessThan(0.5);
    expect(p.agressif.aggression).toBeGreaterThan(p.equilibre.aggression * 1.5);
    expect(p.prudent.foldsToBet).toBeGreaterThan(p.payeur.foldsToBet + 0.2);
  });
  it('l’ordre de difficulté affiché vient des résultats mesurés', () => {
    const low = (x: { mean: number; margin: number }) => x.mean - x.margin;
    const high = (x: { mean: number; margin: number }) => x.mean + x.margin;
    // Facile : débutant et payeur. Moyen : prudent. Difficile : équilibré et agressif.
    for (const easy of [p.debutant, p.payeur])
      expect(high(easy.per100)).toBeLessThan(low(p.prudent.per100));
    expect(high(p.prudent.per100)).toBeLessThan(low(p.equilibre.per100));
    // L'agressif bat l'équilibré en tête-à-tête, ce que l'écran annonce.
    expect(high(p.agressif.lostToBalanced)).toBeLessThan(0);
  });
  it('le rapport correspond encore aux bots actuels, pour les cinq profils', () => {
    const stats = BOT_IDS.map(emptyStats);
    for (let i = 0; i < 700; i++) {
      const hand = playHand(BOT_IDS, { stack: 10_000, button: i % 5, seed: `contrôle ${i}` });
      stats.forEach((s, seat) => record(s, hand, seat));
    }
    BOT_IDS.forEach((id, k) => {
      const s = stats[k];
      const near = (measured: number, stored: number, gap: number, what: string) =>
        expect(Math.abs(measured - stored), `${id}, ${what}`).toBeLessThan(gap);
      near(s.entered / s.hands, p[id].entered, 0.07, 'mains jouées');
      near(s.raisedPreflop / s.hands, p[id].raised, 0.07, 'relances');
      near(s.folds / s.faced, p[id].foldsToBet, 0.12, 'abandons');
      near(Math.log(s.bets / s.calls), Math.log(p[id].aggression), 0.5, 'agressivité');
    });
  }, 30_000);
});

describe('jouer depuis une situation', () => {
  it.each(SCENARIOS.slice(0, 50).map((s) => [s.id, s] as const))('%s', (id, scenario) => {
    const { state } = resolveScenario(scenario);
    const hero = state.toAct;
    const setup = completeSetup(state, hero, rngFrom(id));
    const states = replay(setup, actionsOf(state));
    const s = states.at(-1)!;
    expect(s.toAct).toBe(hero);
    expect(s.config.holes[hero]).toEqual(state.config.holes[hero]);
    expect(s.config.runout).toHaveLength(5);
    s.config.holes.forEach((h, i) => expect(h !== null || s.folded[i]).toBe(true));
    expect(legalActions(s)).toEqual(legalActions(state));
    expect(() => startHand(s.config)).not.toThrow();
  });
});

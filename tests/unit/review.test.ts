import { describe, expect, it } from 'vitest';
import { applyAction, legalActions, startHand, viewFor } from '../../src/domain/hand.ts';
import { parseLine, replay, toConfig, type HandSetup } from '../../src/domain/record.ts';
import { rngFrom, shuffle } from '../../src/domain/rng.ts';
import { resolveScenario } from '../../src/domain/scenario.ts';
import { SCENARIOS } from '../../src/content/scenarios/index.ts';
import { cardsToString } from '../../src/domain/cards.ts';
import { advise } from '../../src/strategy/advice.ts';
import { opponentRange } from '../../src/strategy/opponents.ts';
import { cellIndex, rangeShare } from '../../src/strategy/ranges.ts';
import { adviceSeed, judge, reviewHand, summarize } from '../../src/strategy/review.ts';

const setup = (hero: number, hole: string, board = '', stacks = 100, seats = 6): HandSetup => ({
  button: 0,
  smallBlind: 50,
  bigBlind: 100,
  stacks: new Array<number>(seats).fill(stacks * 100),
  holes: Array.from({ length: seats }, (_, i) => (i === hero ? hole : null)),
  board,
});
const at = (s: HandSetup, line: string) => replay(s, parseLine(s, line)).at(-1)!;
const verdicts = (s: HandSetup, line: string) =>
  Object.fromEntries(advise(at(s, line), { seed: 't' }).lines.map((l) => [l.type, l.verdict]));

describe('conseil préflop', () => {
  it('suit les chartes', () => {
    expect(verdicts(setup(3, 'AsAd'), '')).toMatchObject({ raise: 'best', fold: 'mistake' });
    expect(verdicts(setup(3, '7s2d'), '')).toMatchObject({ raise: 'mistake', fold: 'best' });
    expect(verdicts(setup(0, 'Ah9d'), 'f f f')).toMatchObject({ raise: 'best' });
    expect(verdicts(setup(2, 'Qs7s'), 'f f f r2.5 f')).toMatchObject({
      call: 'best',
      fold: 'mistake',
    });
    expect(verdicts(setup(2, '7s2d'), 'f f f r2.5 f')).toMatchObject({ fold: 'best' });
    expect(verdicts(setup(2, 'KsKd'), 'f f f r2.5 f')).toMatchObject({ raise: 'best' });
  });
  it('propose la parole à la grosse blinde sans relance', () => {
    const v = verdicts(setup(2, '7s2d'), 'f f f c c');
    expect(v).toMatchObject({ check: 'best', raise: 'mistake' });
    expect(v.fold).toBeUndefined();
  });
  it('utilise l’équilibre tapis ou fold en tête-à-tête court', () => {
    const a = advise(at(setup(0, 'Ks2d', '', 10, 2), ''), { seed: 't' });
    expect(a.basis).toBe('solveur');
    expect(a.lines.find((l) => l.verdict === 'best')).toMatchObject({ type: 'raise', to: 1000 });
  });
  it('juge un tapis adverse à la cote', () => {
    const a = advise(at(setup(2, 'AsKs', '', 20), 'f f f r20 f'), { seed: 't' });
    expect(a.equity!.value).toBeGreaterThan(a.facts.requiredEquity!);
    expect(a.lines.find((l) => l.type === 'call')!.verdict).toBe('best');
  });
});

describe('conseil après le flop', () => {
  it('mise un brelan, garde une paire moyenne, abandonne une main vide face à une grosse mise', () => {
    expect(verdicts(setup(0, '8s8d', '8h4cKd'), 'f f f r2.5 f c / x')).toMatchObject({
      bet: 'best',
    });
    expect(verdicts(setup(2, '7s6s', 'AhKdQc'), 'f f f r2.5 f c / x b5.5')).toMatchObject({
      fold: 'best',
      call: 'mistake',
    });
    expect(
      verdicts(setup(0, 'AsAd', 'AhKdQc2s2h'), 'f f f r2.5 f c / x b3 c / x b8 c / x'),
    ).toMatchObject({ bet: 'best', check: 'mistake' });
  });
  it('ne propose que des actions légales, avec au moins une ligne recommandée', () => {
    const rng = rngFrom('conseil');
    for (let k = 0; k < 40; k++) {
      const deck = shuffle(
        Array.from({ length: 52 }, (_, i) => i),
        rng,
      );
      const seats = 2 + (k % 5);
      let s = startHand(
        toConfig({
          ...setup(0, '', '', 20 + 10 * (k % 9), seats),
          holes: Array.from({ length: seats }, (_, i) =>
            cardsToString(deck.slice(2 * i, 2 * i + 2)),
          ),
          board: cardsToString(deck.slice(20, 25)),
        }),
      );
      while (s.status === 'betting') {
        const legal = legalActions(s)!;
        const { lines } = advise(s, { seed: `${k}`, samples: 200 });
        expect(lines.some((l) => l.verdict === 'best')).toBe(true);
        const allowed = [
          legal.canFold && 'fold',
          legal.canCheck && 'check',
          legal.callAmount > 0 && 'call',
          legal.bet && 'bet',
          legal.raise && 'raise',
        ].filter(Boolean);
        expect(lines.map((l) => l.type).sort()).toEqual(allowed.sort());
        const line = lines[rng.int(lines.length)];
        s = applyAction(
          s,
          line.type === 'bet' || line.type === 'raise'
            ? { type: line.type, to: line.to! }
            : { type: line.type },
        );
      }
    }
  });
});

describe('range adverse estimée', () => {
  it('part de la charte et se resserre avec les relances', () => {
    const s = at(setup(2, 'AhKh', 'Qs8d3c2h5s'), 'f f f r2.5 f c / x b3.5 c / x b9 c / x b25');
    const all = opponentRange(s, 0, []);
    expect(all.steps.map((x) => x.street)).toEqual(['preflop', 'flop', 'turn', 'river']);
    const open = opponentRange(at(setup(2, 'AhKh'), 'f f f r2.5 f'), 0, []);
    expect(Math.round(rangeShare(open.grid) * 100)).toBe(44);
    // Les brelans pèsent plus que les mains sans rien.
    expect(all.grid[cellIndex(6, 6, false)]).toBeGreaterThan(all.grid[cellIndex(9, 5, true)]);
  });
  it('ignore les cartes réelles des adversaires et les cartes à venir', () => {
    const s = setup(2, 'AhKh', 'Qs8d3c2h5s');
    const line = 'f f f r2.5 f c / x b3.5';
    const known = { ...s, holes: ['7c2d', '4c4d', 'AhKh', null, null, null] };
    const a = advise(at(s, line), { seed: 't' });
    expect(advise(at(known, line), { seed: 't' })).toEqual(a);
    expect(viewFor(at(known, line), 2).config.holes.filter(Boolean)).toHaveLength(1);
    expect(viewFor(at(known, line), 2).config.runout).toHaveLength(3);
  });
});

describe('revue', () => {
  const s = setup(0, 'AhKd', 'Ac7d2s9h3c');
  const actions = parseLine(s, 'f f f r2.5 f c / x b1.8 c / x b6 c / x x');
  it('donne deux fois le même résultat', () => {
    const r = { setup: s, actions, hero: 0 };
    expect(reviewHand(r)).toEqual(reviewHand(structuredClone(r)));
  });
  it('ne change pas avec les cartes de l’adversaire', () => {
    const lost = { ...s, holes: s.holes.map((h, i) => (i === 2 ? '7c7s' : h)) };
    expect(reviewHand({ setup: lost, actions, hero: 0 })).toEqual(
      reviewHand({ setup: s, actions, hero: 0 }),
    );
  });
  it('relit chaque décision du héros et compte les verdicts', () => {
    const r = reviewHand({ setup: s, actions, hero: 0 });
    expect(r.decisions.map((d) => d.street)).toEqual(['preflop', 'flop', 'turn', 'river']);
    expect(r.counts.best + r.counts.ok + r.counts.mistake).toBe(4);
    expect(r.decisions[0].verdict).toBe('best');
  });
  it('signale une taille démesurée', () => {
    const open = parseLine(s, 'f f f r40 f f');
    const [d] = reviewHand({ setup: { ...s, board: '' }, actions: open, hero: 0 }).decisions;
    expect(d.sizing).toMatch(/40 bb/);
    expect(d.verdict).toBe('ok');
  });
  it('demande les cartes du héros', () => {
    expect(() =>
      reviewHand({ setup: { ...s, holes: s.holes.map(() => null) }, actions, hero: 0 }),
    ).toThrow(/vos cartes/);
  });
});

/** Règles corrigées d'après le solveur : `scripts/banc-heuristique.ts`, mesure dans `docs/nuit/DECISIONS.md`. */
describe('règles après le flop recalées sur le solveur, à deux joueurs', () => {
  const BTN_BB = 'f f f r2.5 f c';
  it('suit une relance au flop avec un brelan et des tapis profonds, relance encore s’ils sont courts', () => {
    expect(verdicts(setup(0, '8s8d', '8h4cKd'), `${BTN_BB} / x b3 r10`)).toMatchObject({
      call: 'best',
      raise: 'ok',
      fold: 'mistake',
    });
    expect(verdicts(setup(0, '8s8d', '8h4cKd', 20), `${BTN_BB} / x b3 r10`)).toMatchObject({
      raise: 'best',
    });
  });
  it('ne change rien à trois joueurs, où rien n’est mesuré', () => {
    // Petite blinde mise, grosse blinde relance, et les deux restent dans le coup.
    expect(verdicts(setup(0, '8s8d', '8h4cKd'), 'f f f r2.5 c c / b3 r10')).toMatchObject({
      raise: 'best',
    });
  });
  it('couche une petite paire face à une relance au flop, sans la coucher face à une simple mise', () => {
    expect(verdicts(setup(0, '5s5d', 'Kh8c2d'), `${BTN_BB} / x b2 r9`)).toMatchObject({
      fold: 'best',
    });
  });
  it('garde une paire moyenne, un tirage ou un pot déjà sur-relancé face à cette relance', () => {
    expect(verdicts(setup(0, '7s7c', '4sThTd'), `${BTN_BB} / x b1.82 r7.3`)).toMatchObject({
      call: 'best',
      fold: 'mistake',
    });
    const threeBet = 'f f f r2.5 f r10 c / b6.77 r27.19';
    expect(verdicts(setup(2, '8h8d', '5s7h9d'), threeBet)).toMatchObject({ call: 'best' });
    expect(verdicts(setup(0, '9s9d', 'Kh8c2d', 20), `${BTN_BB} / x b2 r17`)).toMatchObject({
      fold: 'mistake',
    });
  });
  it('regarde aussi le tapis du joueur avant de lui conseiller de seulement suivre', () => {
    const short = setup(0, '8s8d', '8h4cKd');
    short.stacks[0] = 2000;
    expect(verdicts(short, `${BTN_BB} / x b3 r10`)).toMatchObject({ raise: 'best' });
  });
  it('à la rivière, passe la parole avec une avance courte, jamais avec une main imbattable', () => {
    const line = `${BTN_BB} / x b1.75 c / x b6 c / x`;
    const thin = advise(at(setup(0, 'As4d', 'Ad8c9hTs5s'), line), { seed: 't' });
    const of = Object.fromEntries(thin.lines.map((l) => [l.type, l.verdict]));
    expect(of).toMatchObject({ check: 'best', bet: 'ok' });
    expect(thin.lines.find((l) => l.type === 'bet')!.why).toMatch(/qui paie trop/);
    const straight = setup(0, 'As9h', 'KhJhTs9cQd');
    expect(verdicts(straight, line)).toMatchObject({
      bet: 'best',
      check: 'mistake',
    });
  });
});

describe('cohérence avec les exercices écrits à la main', () => {
  it.each(SCENARIOS.map((s) => [s.id, s] as const))('%s', (_, s) => {
    const r = resolveScenario(s);
    const { lines } = advise(r.state, { seed: s.id });
    const spot = (type: string) =>
      r.options.filter((o) => o.action.type === type).map((o) => o.option.verdict);
    for (const l of lines) {
      const verdicts = spot(l.type);
      if (l.verdict === 'best' && verdicts.length)
        expect(
          verdicts.every((v) => v === 'mistake'),
          `${l.type} : ${l.why}`,
        ).toBe(false);
      if (l.verdict === 'mistake') expect(verdicts, `${l.type} : ${l.why}`).not.toContain('best');
    }
  });
});

describe('bilan de fin de main', () => {
  const s = {
    ...setup(2, 'Qs7s', 'Js8s2dKhQd'),
    holes: [null, null, 'Qs7s', null, null, 'AhKd'],
  };
  const actions = parseLine(s, 'f f r2.5 f f c / x b3 c / x b8 c / x b20 f');
  const review = reviewHand({ setup: s, actions, hero: 2 });

  it('donne le même verdict que l’avis pendant la main, cartes adverses inconnues', () => {
    const states = replay(s, actions);
    expect(review.decisions.length).toBeGreaterThan(4);
    for (const d of review.decisions) {
      const seen = viewFor(states[d.index], 2);
      const live = judge(seen, d.played, advise(seen, { seed: adviceSeed(d.index) }));
      expect(live).toEqual({ verdict: d.verdict, why: d.why, sizing: d.sizing });
    }
  });

  it('résume une partie des décisions sans compter les autres', () => {
    expect(summarize(review.decisions)).toEqual({ counts: review.counts, toWork: review.toWork });
    const last = review.decisions.slice(-1);
    const { counts } = summarize(last);
    expect(counts.best + counts.ok + counts.mistake).toBe(1);
    expect(summarize([])).toEqual({ counts: { best: 0, ok: 0, mistake: 0 }, toWork: [] });
  });
});

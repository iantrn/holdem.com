import { existsSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { SCENE_TEXTS } from '../../src/content/puzzles.ts';
import { potTotal, visibleBoard } from '../../src/domain/hand.ts';
import {
  AFTER_TABLES,
  RANKED,
  puzzleKey,
  readPuzzle,
  SCENES,
  sceneRank,
  type PuzzleAsk,
  type PuzzleRef,
  type PuzzleStep,
} from '../../src/strategy/puzzle.ts';
import { pushFoldAt } from '../../src/strategy/pushfold.ts';
import { rngFrom } from '../../src/domain/rng.ts';
import { cellName, cellOfCards } from '../../src/strategy/ranges.ts';
import {
  bestRun,
  dailySeeds,
  difficultyOf,
  missedPuzzles,
  puzzleTally,
  ratingAfter,
  sideOf,
  START_RATINGS,
  worst,
  type PuzzleAttempt,
} from '../../src/training/puzzles.ts';
import {
  connect,
  Current,
  familyOf,
  Reserve,
  TARGET,
  type Drawn,
  type Lane,
} from '../../src/ui/puzzles.ts';
import { MISSING_TABLE, loadPuzzles, type PuzzleModule } from '../../src/workers/puzzle-module.ts';
import { gunzipSync } from 'node:zlib';

const TABLES = 'public/tables/puzzles';
const table = (name: string) => gunzipSync(readFileSync(`${TABLES}/${name}.tab`));
let module: PuzzleModule;
beforeAll(async () => {
  module = await loadPuzzles(readFileSync('src/workers/puzzle.wasm'));
  expect(module.preflop(table('preflop.bin'))).toBe(true);
  AFTER_TABLES.forEach((name, i) => expect(module.flops(i, table(name))).toBe(true));
});

interface SolvedNode {
  put: number[];
  player: number;
  moves: { type: string; to: number; child: number; gain: (number | null)[] }[];
}
const familyOfMove = (type: string): string =>
  type === 'fold' ? 'fold' : type === 'call' || type === 'check' ? 'call' : 'raise';
/** Actions du même genre dans l'arbre du solveur préflop, de la taille la plus proche à la plus lointaine. */
const alike = (node: SolvedNode, move: { type: string; to: number }) =>
  node.moves
    .filter((m) => familyOfMove(m.type) === familyOfMove(move.type))
    .sort((a, b) => Math.abs(a.to - move.to) - Math.abs(b.to - move.to));

/** Puzzles préflop de 3 000 graines par scénario. */
let found: PuzzleStep[] | null = null;
function preflop(): PuzzleStep[] {
  found ??= SCENES.flatMap(({ side }, scene) => (side === 'preflop' ? draw(scene, 3000) : []));
  return found;
}
const solutions = new Map<string, SolvedNode[]>();
function solution(id: string): SolvedNode[] {
  const nodes =
    solutions.get(id) ??
    (
      JSON.parse(readFileSync(`src/strategy/data/preflop/${id}.json`, 'utf8')) as {
        nodes: SolvedNode[];
      }
    ).nodes;
  solutions.set(id, nodes);
  return nodes;
}
/** Solution qui répond à la même question que la table « cash-100 » : un ouvreur, une réponse. */
function solutionFor(p: PuzzleStep): string | undefined {
  if (p.table !== 'cash-100') return;
  const { log } = p.states.at(-1)!;
  const live = new Set(log.filter((e) => e.type !== 'fold').map((e) => e.seat)).add(p.hero);
  const opener = log.find((e) => e.type === 'raise' || e.type === 'bet')?.seat;
  if (opener === undefined || live.size !== 2) return;
  const [other] = [...live].filter((s) => s !== opener);
  const id = `${p.names[other]}-face-${p.names[opener]}`.toLowerCase();
  return existsSync(`src/strategy/data/preflop/${id}.json`) ? id : undefined;
}
function nodeAt(id: string, p: PuzzleStep): SolvedNode {
  const nodes = solution(id);
  let node = nodes[0];
  const played = p.states.at(-1)!.log.filter((e) => id.startsWith('tete') || e.type !== 'fold');
  // Ces solutions-là commencent après l'ouverture.
  for (const e of played.slice(Number(id.includes('-face-'))))
    node = nodes[alike(node, e)[0].child];
  return node;
}

/** Une graine redonne le même texte : plusieurs tests s'en servent, un seul le calcule. */
const opened = new Map<string, ReturnType<typeof module.open>>();

/** Premières graines d'un scénario qui donnent un puzzle. */
function draw(scene: number, count: number): PuzzleStep[] {
  const out: PuzzleStep[] = [];
  for (let seed = 0; out.length < count && seed < 20 * count; seed++) {
    const key = `${scene}:${seed}`;
    const text = opened.get(key) ?? module.open(scene, seed);
    opened.set(key, text);
    if (typeof text === 'string') out.push(readPuzzle(text));
  }
  return out;
}

describe('fausses erreurs trouvées par l’audit', () => {
  // Ces graines notaient « erreur » une relance de turn affichée à 6,3 à 8,4 % du pot. Un calcul dix fois
  // plus long lui en trouve 0 à 1,9 %.
  it.each([5_000_080, 5_000_216, 5_000_220, 5_000_353])(
    'graine %i : une relance avant la rivière coûte presque rien, ou nettement',
    (seed) => {
      const text = module.open(sceneRank('defense-barrel'), seed);
      if (typeof text !== 'string') return;
      const { ask, states } = readPuzzle(text);
      expect(states.at(-1)!.street).toBe('turn');
      const raises = ask!.options.filter((o) => o.type === 'raise');
      expect(raises.length).toBeGreaterThan(0);
      for (const { loss } of raises)
        expect(loss <= 0.0101 || loss >= 0.0999, `relance qui perd ${loss}`).toBe(true);
    },
  );
});

describe('puzzles tirés du module', () => {
  it.each(SCENES.map((s, i) => [s.id, i] as const))(
    '%s : décision jouable, correction cohérente',
    (id, scene) => {
      const list = draw(scene, familyOf(id) === 'calcul' ? 2 : 40);
      expect(list.length).toBeGreaterThan(0);
      for (const p of list) {
        const where = `${id}:${p.seed}`;
        const ask = p.ask!;
        const here = p.states.at(-1)!;
        expect(here.toAct, where).toBe(p.hero);
        // Le pot de la table est celui du calcul, et chaque action annoncée est permise.
        expect(potTotal(here) / 100, where).toBeCloseTo(ask.pot / 100, 1);
        const cards = [...p.hole, ...visibleBoard(here)];
        expect(new Set(cards).size, where).toBe(cards.length);
        const offered = ask.options.filter((o) => o.verdict);
        expect(offered.length, where).toBeGreaterThanOrEqual(2);
        expect(ask.options[ask.best].verdict, where).toBe('best');
        expect(ask.options[ask.best].loss, where).toBeLessThanOrEqual(0.005);
        expect(Math.max(...offered.map((o) => o.loss)), where).toBeGreaterThanOrEqual(0.05);
        const played = ask.options.reduce((s, o) => s + o.play, 0);
        expect(played, where).toBeGreaterThan(0.98);
        expect(played, where).toBeLessThan(1.02);
        for (const o of offered) {
          expect(o.loss, where).toBeGreaterThanOrEqual(0);
          if (o.loss > 0.02) expect(o.verdict, where).toBe('mistake');
          if (o.verdict === 'ok') expect(o.play, where).toBeGreaterThanOrEqual(0.05);
          // Après une erreur, la main repart sur une action qui n'en est pas une.
          expect(ask.options[o.next].verdict, where).not.toBe('mistake');
        }
        expect(difficultyOf(ask)).toBeGreaterThanOrEqual(1);
        expect(difficultyOf(ask)).toBeLessThanOrEqual(5);
      }
    },
    60_000,
  );

  // Un calcul dix fois plus long abandonne souvent la moins jouée de deux actions presque égales : elle
  // passait alors de « meilleur coup » à « erreur ».
  it('après le flop, une bonne réponse se joue plus souvent que toutes les autres réunies', () => {
    for (const [scene, { id }] of SCENES.entries())
      for (const p of draw(scene, familyOf(id) === 'calcul' ? 2 : 100))
        if (p.states.at(-1)!.street !== 'preflop')
          for (const o of p.ask!.options.filter((x) => x.verdict !== 'mistake'))
            expect(o.play, `${id}:${p.seed}`).toBeGreaterThanOrEqual(0.5);
  });

  /*
   * Les tables « flops-… » viennent des solutions de « Solveur préflop » : mêmes gains, et une note qui en
   * découle. Les autres viennent d'un modèle : là où ces solutions répondent aussi, il ne les contredit pas.
   */
  it('préflop : les gains sont ceux du solveur, et le modèle est d’accord avec lui', () => {
    const wrong = new Set<string>();
    const seen = { solver: new Set<string>(), model: new Set<string>() };
    for (const p of preflop()) {
      const solved = p.table.startsWith('flops-');
      const id = solved
        ? p.table.replace('flops-duel', 'tete-a-tete').replace('flops-', '')
        : solutionFor(p);
      const node = id && nodeAt(id, p);
      if (!node) continue;
      const cell = cellOfCards(...p.hole);
      // `null` : taille écartée d'entrée par le solveur. Si toutes le sont, l'action perd trop.
      const gain = (o: { type: string; to: number }) =>
        o.type === 'fold'
          ? 0
          : (alike(node, o)
              .map((m) => m.gain[cell])
              .find((x) => x !== null) ?? Number.NEGATIVE_INFINITY) + node.put[node.player];
      const { options, scale } = p.ask!;
      // Une main qui, dans la solution, n'arrive jamais jusqu'ici n'y a aucun gain.
      if (!node.moves.some((m) => m.type !== 'fold' && m.gain[cell] !== null)) continue;
      const best = Math.max(...options.map(gain));
      const line = p.states.at(-1)!.log.length;
      for (const o of options) {
        if (!o.verdict) continue;
        const loss = best - gain(o);
        const what = `${p.table}, ${line} actions, place ${p.hero}, ${cellName(cell)}, ${o.type}`;
        seen[solved ? 'solver' : 'model'].add(what);
        if (solved && Math.abs(o.gain - gain(o)) > 0.6) wrong.add(`${what} : gain`);
        // Deux centièmes de la base, et deux erreurs types de la solution.
        if (o.verdict === 'mistake' ? loss <= 0.005 * scale : loss > 0.02 * scale + 20)
          wrong.add(`${what} : ${loss}`);
      }
    }
    expect(seen.solver.size).toBeGreaterThan(1000);
    expect(seen.model.size).toBeGreaterThan(100);
    expect([...wrong]).toEqual([]);
  });
  it('ne pose pas une question sur une mise qu’un calcul plus long abandonne', () => {
    // Trois mises vues par `puzzles auditer --flops 2` : 8, 10 et 12 % des coups, puis 0,03 % au plus dans
    // un calcul dix fois plus long. Face à elles, le « meilleur coup » coûtait alors jusqu'à 36 % du pot.
    const gone = [
      { stack: 10_000, ranks: '1,2,2', bet: 413 },
      { stack: 3000, ranks: '5,7,8', bet: 428 },
      { stack: 3000, ranks: '1,7,8', bet: 428 },
    ];
    const asked: string[] = [];
    let flops = 0;
    for (const step of draw(sceneRank('defense-cbet'), 1500)) {
      const last = step.states.at(-1)!;
      const board = visibleBoard(last)
        .map((c) => c >> 2)
        .sort((a, b) => a - b);
      const spot = gone.find(
        (x) => x.stack === Math.min(...last.config.stacks) && x.ranks === board.join(),
      );
      if (!spot) continue;
      flops++;
      const bet = last.log.at(-1)!;
      if (bet.type === 'bet' && Math.abs(bet.to - spot.bet) <= 2) asked.push(puzzleKey(step));
    }
    expect(flops).toBeGreaterThan(20);
    expect(asked).toEqual([]);
  });

  it('aucune action proposée ne trahit la réponse : chacune est parfois la bonne', () => {
    const of = new Map<string, { offered: number; right: number }>();
    for (const p of preflop()) {
      const { options, best } = p.ask!;
      options.forEach((o, i) => {
        if (!o.verdict) return;
        const key = `${p.scene}, ${familyOfMove(o.type)}`;
        const x = of.get(key) ?? { offered: 0, right: 0 };
        of.set(key, { offered: x.offered + 1, right: x.right + Number(i === best) });
      });
    }
    const rare = [...of].filter(([, x]) => x.offered > 200 && x.right / x.offered < 0.1);
    expect(of.size).toBeGreaterThan(15);
    expect(rare).toEqual([]);
  });
  it('suivre une ouverture est parfois la bonne réponse, avec et sans blinde', () => {
    for (const scene of ['defense-blinde', 'sur-relance'] as const) {
      const flat = preflop().filter((p) => {
        const best = p.scene === scene && p.ask!.options[p.ask!.best];
        return best && best.type === 'call' && !best.allIn;
      });
      expect(new Set(flat.map((p) => cellOfCards(...p.hole))).size, scene).toBeGreaterThan(10);
    }
  });
  it('équité requise : la mise, sur le pot que le joueur peut gagner, commission comprise', () => {
    let spared = 0;
    let raked = 0;
    const list = [
      ...preflop(),
      ...draw(
        SCENES.findIndex((s) => s.id === 'defense-cbet'),
        40,
      ),
    ];
    for (const p of list) {
      const { need, call, pot, spare, options } = p.ask!;
      const offered = options.some((o) => o.type === 'call' && o.verdict);
      expect(need !== undefined).toBe(offered);
      if (need === undefined) continue;
      const total = pot - spare + call;
      const taken = p.rake ? Math.min(p.rake.rate * total, p.rake.cap) : 0;
      expect(need).toBeCloseTo(call / (total - taken), 2);
      spared += Number(spare > 0);
      raked += Number(taken > 0);
    }
    expect(spared).toBeGreaterThan(10);
    expect(raked).toBeGreaterThan(10);
  });
  it('tapis ou fold à 8 bb : d’accord avec la solution exacte', () => {
    const { push, call } = pushFoldAt(8)!;
    const scene = SCENES.findIndex((s) => s.id === 'push-fold');
    const list = draw(scene, 8000).filter((p) => p.table === 'duel-8t');
    const wrong = list.flatMap((p) => {
      const range = p.states.at(-1)!.log.length === 0 ? push : call;
      const cell = cellOfCards(...p.hole);
      const fold = p.ask!.options[p.ask!.best].type === 'fold';
      return range[cell] === (fold ? 1 : 0) ? [`${cellName(cell)} ${fold}`] : [];
    });
    const hands = list.map((p) => `${p.states.at(-1)!.log.length} ${cellOfCards(...p.hole)}`);
    expect(new Set(hands).size).toBeGreaterThan(100);
    expect(wrong).toEqual([]);
  });
  it('la même graine redonne le même texte, et la suite ne dépend pas de l’ordre des demandes', () => {
    const scene = SCENES.findIndex((s) => s.id === 'cbet');
    const [p] = draw(scene, 1);
    const first = module.open(scene, p.seed);
    const path = [p.ask!.options[p.ask!.best].next];
    const next = module.step(path);
    module.open(scene, p.seed + 1);
    expect(module.open(scene, p.seed)).toBe(first);
    expect(module.step(path)).toBe(next);
  });

  it('chaque scénario a un nom et une idée, sans répéter la réponse', () => {
    expect(SCENES).toHaveLength(21);
    for (const { id } of SCENES) {
      expect(SCENE_TEXTS[id].name).not.toBe('');
      expect(SCENE_TEXTS[id].idea).not.toBe('');
    }
  });
});

const attempt = (over: Partial<PuzzleAttempt>): PuzzleAttempt => ({
  id: 'a',
  at: 0,
  mode: 'classique',
  scene: 'ouverture',
  seed: 1,
  version: 'v',
  choices: [0],
  verdicts: ['best'],
  difficulty: 3,
  hint: false,
  ms: 1000,
  ...over,
});

describe('cote, puzzle du jour et erreurs', () => {
  it('un puzzle vaut sa décision la plus faible', () => {
    expect(worst(['best', 'ok'])).toBe('ok');
    expect(worst(['best', 'mistake', 'ok'])).toBe('mistake');
    expect(worst([])).toBe('best');
  });
  it('la cote monte, baisse, et monte moins avec un indice', () => {
    const start = START_RATINGS.preflop;
    const good = ratingAfter(start, attempt({})).value;
    const helped = ratingAfter(start, attempt({ hint: true })).value;
    const bad = ratingAfter(start, attempt({ verdicts: ['best', 'mistake'] })).value;
    expect(good).toBeGreaterThan(start.value);
    expect(helped).toBeLessThan(good);
    expect(bad).toBeLessThan(start.value);
  });
  it('plus la moins mauvaise erreur coûte cher, plus le puzzle est facile', () => {
    const level = (losses: number[]) =>
      difficultyOf({
        options: losses.map((loss) => ({ loss, verdict: loss ? 'mistake' : 'best' })),
      } as unknown as PuzzleAsk);
    expect([0.5, 0.2, 0.1, 0.06, 0.03].map((x) => level([0, x, 0.9]))).toEqual([1, 2, 3, 4, 5]);
  });
  it('le puzzle du jour ne dépend que du jour et du type', () => {
    const take = (day: number, choice: 'melange' | 'preflop' | 'postflop') => {
      const seeds = dailySeeds(day, choice);
      return Array.from({ length: 5 }, () => seeds.next().value as PuzzleRef);
    };
    expect(take(20_000, 'melange')).toEqual(take(20_000, 'melange'));
    expect(take(20_000, 'melange')).not.toEqual(take(20_001, 'melange'));
    expect(take(20_000, 'preflop').every((r) => sideOf(r.scene) === 'preflop')).toBe(true);
  });
  it('trois joueurs après le flop : jamais puzzle du jour', () => {
    expect(RANKED).toHaveLength(SCENES.length - 1);
    const seeds = dailySeeds(20_000, 'postflop');
    const daily = Array.from({ length: 2000 }, () => (seeds.next().value as PuzzleRef).scene);
    expect(new Set(daily).size).toBe(RANKED.filter((s) => s.side === 'postflop').length);
    expect(daily).not.toContain('trois');
  });
  it('trois joueurs : deux ranges adverses, une approximation dont l’écart est dit', () => {
    for (const p of draw(sceneRank('trois'), 60)) {
      const { rivals, gap } = p.ask!;
      const last = p.states.at(-1)!;
      expect(p.states[0].stacks).toHaveLength(6);
      expect(last.street).toBe('river');
      expect(rivals).toHaveLength(2);
      expect(rivals.map((r) => r.seat)).not.toContain(p.hero);
      expect(gap).toBeGreaterThan(0);
      expect(gap).toBeLessThanOrEqual(0.005);
    }
  });
  it('une erreur quitte la liste une fois réussie, et une autre version ne compte pas', () => {
    const miss = attempt({ id: '1', verdicts: ['mistake'] });
    const fixed = attempt({ id: '2', mode: 'erreurs', done: true });
    // Réussie au début mais laissée en route : la décision ratée n'a peut-être pas été rejouée.
    const started = attempt({ id: '3', mode: 'erreurs' });
    expect(missedPuzzles([started, miss], 'v', 'melange')).toEqual([miss]);
    expect(missedPuzzles([started, fixed, miss], 'v', 'melange')).toEqual([]);
    expect(missedPuzzles([miss], 'v', 'melange')).toEqual([miss]);
    expect(missedPuzzles([fixed, miss], 'v', 'melange')).toEqual([]);
    expect(missedPuzzles([miss, fixed], 'v', 'melange')).toEqual([miss]);
    expect(missedPuzzles([miss], 'autre', 'melange')).toEqual([]);
    expect(missedPuzzles([miss], 'v', 'postflop')).toEqual([]);
  });
  it('bilan et record', () => {
    const list = [attempt({}), attempt({ verdicts: ['ok'] }), attempt({ verdicts: ['mistake'] })];
    expect(puzzleTally(list)).toEqual({ count: 3, good: 2, best: 1, mistakes: 1 });
    const run = { id: 'r', at: 0, choice: 'melange', answered: 9 } as const;
    expect(
      bestRun(
        [
          { ...run, minutes: 3, correct: 7 },
          { ...run, minutes: 5, correct: 9 },
        ],
        3,
      ),
    ).toBe(7);
  });
});

/** Couloir de calcul simulé : répond au tour suivant, ou quand `open` le permet. */
function fakeLane(reply: (scene: number, seed: number, path: readonly number[]) => Drawn) {
  const asked: { scene: number; seed: number; path: readonly number[] }[] = [];
  const lane: Lane = {
    ready: Promise.resolve('v'),
    onTable: () => undefined,
    onNoFlops: () => undefined,
    close: () => undefined,
    ask: (scene, seed, path) => {
      asked.push({ scene, seed, path });
      return Promise.resolve().then(() => reply(scene, seed, path));
    },
  };
  return { lane, asked };
}
const settle = async () => {
  for (let i = 0; i < 400; i++) await Promise.resolve();
};

describe('réserve de puzzles prêts', () => {
  const stepOf = (scene: number, seed: number): PuzzleStep => ({
    ...sample,
    scene: SCENES[scene].id,
    seed,
    hole: [seed % 52, (seed + 1) % 52] as PuzzleStep['hole'],
  });
  let sample: PuzzleStep;
  beforeAll(() => {
    [sample] = draw(0, 1);
  });
  const counter = () => {
    let n = 0;
    return () => (n = (n + 0.137) % 1);
  };

  it('garde au moins trois puzzles de chaque côté et se remplit après chaque prise', async () => {
    const quick = fakeLane((s, g) => ({ step: stepOf(s, g) }));
    const slow = fakeLane((s, g) => ({ step: stepOf(s, g) }));
    const reserve = new Reserve({ quick: quick.lane, slow: slow.lane }, () => true, counter());
    await settle();
    expect(reserve.count('preflop')).toBe(TARGET.preflop);
    expect(reserve.count('postflop')).toBe(TARGET.flop + TARGET.calcul);
    const taken = await reserve.take('preflop');
    expect(sideOf(taken.scene)).toBe('preflop');
    await settle();
    expect(reserve.count('preflop')).toBe(TARGET.preflop);
    // Les calculs longs ne passent jamais par le couloir rapide.
    expect(quick.asked.every((a) => familyOf(SCENES[a.scene].id) !== 'calcul')).toBe(true);
    expect(slow.asked.every((a) => familyOf(SCENES[a.scene].id) === 'calcul')).toBe(true);
  });

  it('modes classique et série : tous les scénarios classés, jamais celui à trois joueurs', async () => {
    const quick = fakeLane((s, g) => ({ step: stepOf(s, g) }));
    const slow = fakeLane((s, g) => ({ step: stepOf(s, g) }));
    const rng = rngFrom('réserve');
    const lanes = { quick: quick.lane, slow: slow.lane };
    const reserve = new Reserve(
      lanes,
      () => true,
      () => rng.next(),
    );
    for (let i = 0; i < 200; i++) {
      await reserve.take(i % 2 ? 'preflop' : 'postflop');
      await settle();
    }
    const asked = new Set([...quick.asked, ...slow.asked].map((a) => SCENES[a.scene].id));
    expect([...asked].sort()).toEqual(RANKED.map((s) => s.id).sort());
  });

  it('laisse la main en cours calculer avant de remplir', async () => {
    let idle = false;
    const quick = fakeLane((s, g) => ({ step: stepOf(s, g) }));
    const slow = fakeLane((s, g) => ({ step: stepOf(s, g) }));
    const reserve = new Reserve({ quick: quick.lane, slow: slow.lane }, () => idle, counter());
    await settle();
    expect(slow.asked).toHaveLength(0);
    // Même vide côté calcul, la réserve sert un flop lu dans une table.
    expect(familyOf((await reserve.take('postflop')).scene)).toBe('flop');
    idle = true;
    reserve.fill();
    await settle();
    expect(slow.asked.length).toBeGreaterThan(0);
  });

  it('ne pose pas deux fois la même situation', async () => {
    let seed = 0;
    const lane = fakeLane((s) => ({ step: stepOf(s, Math.floor(seed++ / 3)) }));
    const reserve = new Reserve({ quick: lane.lane, slow: lane.lane }, () => true, counter());
    const seen: string[] = [];
    for (let i = 0; i < 12; i++) {
      seen.push(puzzleKey(await reserve.take('preflop')));
      await settle();
    }
    expect(new Set(seen).size).toBe(seen.length);
  });

  it('masque un scénario sans table et le dit au lieu d’attendre sans fin', async () => {
    const lane = fakeLane(() => ({ reject: MISSING_TABLE }));
    const reserve = new Reserve({ quick: lane.lane, slow: lane.lane }, () => true, counter());
    await expect(reserve.take('icm')).rejects.toThrow('Aucun puzzle pour ce thème.');
    expect(reserve.masked.has('icm')).toBe(true);
  });

  it('sans table de flops, le préflop reste jouable et le postflop dit pourquoi', async () => {
    const lane: Lane = {
      ...fakeLane((s, g) => (s < 8 ? { step: stepOf(s, g) } : { reject: MISSING_TABLE })).lane,
      onNoFlops: (f) => void Promise.resolve().then(() => f(new Error('sans flops'))),
    };
    const reserve = new Reserve({ quick: lane, slow: lane }, () => true, counter());
    await expect(reserve.take('postflop')).rejects.toThrow('sans flops');
    await expect(reserve.take('barrel')).rejects.toThrow('sans flops');
    expect(sideOf((await reserve.take('preflop')).scene)).toBe('preflop');
  });

  it('un calcul en panne remonte jusqu’à l’écran', async () => {
    const lane: Lane = {
      ...fakeLane(() => ({ reject: 2 })).lane,
      ready: Promise.reject(new Error('panne')),
    };
    const reserve = new Reserve({ quick: lane, slow: lane }, () => true, counter());
    await expect(reserve.take('preflop')).rejects.toThrow('panne');
  });

  it('un puzzle à revoir n’attend pas la suite du puzzle précédent', async () => {
    const free = () => fakeLane((s, g) => ({ step: stepOf(s, g) }));
    const [quick, slow, table] = [free(), free(), free()];
    // La main en cours calcule une suite qui ne finit jamais.
    table.lane.ask = () => new Promise(() => undefined);
    const service = connect({ quick: quick.lane, slow: slow.lane, table: table.lane }, counter());
    service.current.begin(sample);
    expect(service.current.idle).toBe(false);
    for (const scene of ['ouverture', 'cbet', 'trois', 'barrel', 'value'] as const)
      expect(await service.open({ scene, seed: 7 })).toMatchObject({ scene, seed: 7 });
  });

  it('un puzzle préparé d’avance ne se calcule qu’une fois, et un échec s’oublie', async () => {
    let down = true;
    const lane = fakeLane((s, g) => {
      if (down && g === 7) throw new Error('coupure');
      return { step: stepOf(s, g) };
    });
    const { open } = connect({ quick: lane.lane, slow: lane.lane, table: lane.lane }, counter());
    const ref = { scene: 'cbet', seed: 7 } as const;
    await expect(open(ref)).rejects.toThrow('coupure');
    down = false;
    const [a, b] = await Promise.all([open(ref), open(ref)]);
    expect(a).toBe(b);
    expect(lane.asked.filter((q) => q.seed === 7)).toHaveLength(2);
  });

  it('prépare les suites de la main, la réponse du joueur d’abord', async () => {
    const lane = fakeLane((s, g) => ({ step: stepOf(s, g) }));
    const current = new Current(lane.lane, () => undefined);
    current.begin(sample);
    const { options, best } = sample.ask!;
    const other = options.map((o) => o.next).find((n) => n !== options[best].next);
    if (other !== undefined) await current.follow([other]);
    await current.follow([options[best].next]);
    await settle();
    // Une suite déjà prête n'est pas recalculée.
    const paths = lane.asked.map((a) => a.path.join('.'));
    expect(new Set(paths).size).toBe(paths.length);
    expect(current.idle).toBe(true);
  });
});

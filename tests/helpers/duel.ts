import { readFileSync } from 'node:fs';
import { fullDeck } from '../../src/domain/cards.ts';
import {
  applyAction,
  legalActions,
  potTotal,
  startHand,
  viewFor,
  type Action,
  type Hole,
} from '../../src/domain/hand.ts';
import { rngFrom, shuffle, type Rng } from '../../src/domain/rng.ts';
import { BOTS, decide } from '../../src/strategy/bots.ts';
import { duelMove, DUEL_STACKS, toAction, type Ask } from '../../src/strategy/duel.ts';
import type { PreflopSolution } from '../../src/strategy/preflop-solver.ts';
import { cellOfCards } from '../../src/strategy/ranges.ts';
import { audit } from '../../src/strategy/simulate.ts';
import { PAIRS, type Answer } from '../../src/strategy/situation.ts';
import { Study } from '../../src/workers/study.ts';
import { calculator, tables } from './solver.ts';

/** Coups observés face à ceux qu'annonce la stratégie. */
export interface Tally {
  count: number;
  seen: number;
  expected: number;
  variance: number;
}
export interface Simulated {
  hands: number;
  decisions: number;
  /** Décisions par origine. */
  bases: Record<string, number>;
  /** Par rue et action, puis première action par type de main. */
  play: Map<string, Tally>;
  opening: Map<string, Tally>;
}
export const score = (x: Tally) => (x.seen - x.expected) / Math.sqrt(Math.max(x.variance, 1e-9));

const note = (to: Map<string, Tally>, key: string, p: number, seen: boolean) => {
  const x = to.get(key) ?? { count: 0, seen: 0, expected: 0, variance: 0 };
  to.set(key, x);
  x.count++;
  x.seen += Number(seen);
  x.expected += p;
  x.variance += p * (1 - p);
};
const same = (a: Action, b: Action) =>
  a.type === b.type && (!('to' in a) || !('to' in b) || a.to === b.to);

/** Joueur qui essaie tout : une action permise au hasard, de n'importe quelle taille. */
function anything(s: Parameters<typeof legalActions>[0], rng: Rng): Action {
  const legal = legalActions(s)!;
  const range = legal.bet ?? legal.raise;
  const x = rng.next();
  if (range && x < 0.4) {
    const size = Math.round(s.currentBet + potTotal(s) * (0.2 + 1.3 * rng.next()));
    const to = x < 0.03 ? range.max : Math.max(range.min, Math.min(range.max, size));
    return { type: legal.bet ? 'bet' : 'raise', to };
  }
  if (legal.canCheck) return { type: 'check' };
  return { type: x < 0.85 ? 'call' : 'fold' };
}

/**
 * Joue `hands` mains entre le bot et lui-même, ou un joueur qui essaie tout. Le même tableau sert à plusieurs
 * mains : les réponses du solveur n'en dépendent pas, elles sont donc gardées d'une main à l'autre.
 */
export async function simulate(
  hands: number,
  { seed, budget = 40, each = 250 }: { seed: string; budget?: number; each?: number },
): Promise<Simulated> {
  const study = new Study([await calculator()], tables(), () => performance.now());
  const out: Simulated = { hands: 0, decisions: 0, bases: {}, play: new Map(), opening: new Map() };
  let kept = new Map<string, Awaited<ReturnType<Ask>>>();
  const ask: Ask = async (s) => {
    const key = JSON.stringify(s);
    const hit = kept.get(key);
    if (hit) return hit;
    const { answer } = await study.ask(s, { budget }).catch((e: Error) => {
      throw new Error(`${e.message} Main ${out.hands} : ${key}`);
    });
    const made = { answer };
    kept.set(key, made);
    return made;
  };
  for (let n = 0; n < hands; n++) {
    const group = Math.floor(n / each);
    if (n % each === 0) kept = new Map();
    const shared = rngFrom(`${seed} tableau ${group}`);
    const stack = DUEL_STACKS[group % DUEL_STACKS.length] * 100;
    const runout = shuffle(fullDeck(), shared).slice(0, 5);
    const rng = rngFrom(`${seed} main ${n}`);
    const deck = shuffle(
      fullDeck().filter((c) => !runout.includes(c)),
      rng,
    );
    const holes: Hole[] = [
      [deck[0], deck[1]],
      [deck[2], deck[3]],
    ];
    const config = { button: n % 2, smallBlind: 50, bigBlind: 100, stacks: [stack, stack] };
    let s = startHand({ ...config, holes, runout });
    // Une main sur deux, l'adversaire du bot essaie tout.
    const wild = n % 4 < 2 ? -1 : n % 4 === 2 ? 0 : 1;
    while (s.status === 'betting') {
      const seat = s.toAct;
      if (seat === wild && rng.next() < 0.5) {
        s = applyAction(s, anything(s, rng));
        continue;
      }
      let given: Answer | null = null;
      const now = s;
      const { action, basis } = await duelMove(
        async (q) => {
          const reply = await ask(q);
          given = reply.answer;
          return reply;
        },
        s,
        rng,
        () => decide(viewFor(now, seat), BOTS.equilibre, rng),
      );
      out.decisions++;
      out.bases[basis] = (out.bases[basis] ?? 0) + 1;
      // Si le bot à règles a joué, la réponse du solveur n'annonçait rien.
      if (given && (basis !== 'heuristique' || (given as Answer).label === 'heuristique')) {
        // La ligne attendue est relue autrement que par le code vérifié.
        const { moves, play } = given as Answer;
        const [x, y] = [...holes[seat]].sort((a, b) => a - b);
        const at = PAIRS.findIndex(([a, b]) => a === x && b === y);
        const row = play.map((r) => r[at]);
        const sum = row.reduce((a, b) => a + b, 0);
        if (sum > 0)
          moves.forEach((m, a) =>
            note(
              out.play,
              `${s.street} ${toAction(m, s).type} ${basis}`,
              row[a] / sum,
              same(toAction(m, s), action),
            ),
          );
      }
      if (!s.log.length) {
        const cell = cellOfCards(...holes[seat]);
        note(out.opening, `${stack} ${cell}`, first(stack)[cell], action.type === 'raise');
      }
      // Lève une erreur si l'action n'est pas permise.
      s = applyAction(s, action);
    }
    audit(s);
    out.hands++;
  }
  return out;
}

const openings = new Map<number, number[]>();
/** Part de relance du bouton à sa première décision, lue directement dans le fichier de la solution. */
function first(stack: number): number[] {
  const known = openings.get(stack);
  if (known) return known;
  const file = `src/strategy/data/preflop/tete-a-tete-${stack / 100}.json`;
  const { nodes } = JSON.parse(readFileSync(file, 'utf8')) as PreflopSolution;
  const moves = nodes[0].moves!;
  const made = Array.from({ length: 169 }, (_, c) => {
    const all = moves.reduce((sum, m) => sum + m.play[c], 0);
    return moves.reduce((sum, m) => sum + (m.type === 'bet' ? m.play[c] : 0), 0) / all;
  });
  openings.set(stack, made);
  return made;
}

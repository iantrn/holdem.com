import {
  legalActions,
  positionOf,
  viewFor,
  type Action,
  type HandState,
} from '../../../domain/hand.ts';
import { fromConfig, replay, type HandSetup } from '../../../domain/record.ts';
import { rngFrom } from '../../../domain/rng.ts';
import type { Advice } from '../../../strategy/advice.ts';
import type { BotId } from '../../../strategy/bots.ts';
import { duelMove } from '../../../strategy/duel.ts';
import { adviceSeed } from '../../../strategy/review.ts';
import { deal } from '../../../strategy/simulate.ts';
import { randomRng, randomSeed } from '../../clock.ts';
import { compute } from '../../compute.ts';
import { studySituation } from '../../study.ts';
import type { Game, TableOptions } from './game.ts';

export const newSeed = () => randomSeed().join('-');

/** Action d'un bot, d'après ses cartes, le tableau visible et les actions passées. */
export async function botAction(
  state: HandState,
  past: Action[],
  bot: Game['bots'][number],
  seed: string,
): Promise<{ action: Action; ruled: boolean }> {
  const rules = (by: BotId) =>
    compute('bot', { setup: masked(state), actions: past, bot: by, seed });
  if (bot !== 'solveur') return { action: await rules(bot ?? 'equilibre'), ruled: false };
  const found = await duelMove(studySituation, state, rngFrom(seed), () => rules('equilibre'));
  return { action: found.action, ruled: found.basis === 'heuristique' };
}

/** Ce que voit une place, prêt à être envoyé au calcul. */
export const masked = (state: HandState): HandSetup =>
  fromConfig(viewFor(state, state.toAct).config);

/** Nouvelle donne. Le bouton avance, sauf si la place est fixe ; les tapis repartent du même montant. */
export function newGame(o: TableOptions, previous?: Pick<Game, 'setup'>): Game {
  const opponents = o.duel ? ['solveur' as const] : o.opponents;
  const seats = opponents.length + 1;
  // La graine de la donne n'est pas gardée : celle de la main, transmise aux bots, ne dit rien des cartes.
  const rng = randomRng();
  const kept = Array.from({ length: seats }, (_, b) => b).find(
    (b) => positionOf(0, b, seats) === o.place,
  );
  const button = kept ?? (previous ? (previous.setup.button + 1) % seats : rng.int(seats));
  const stack = o.duel ? o.duelStack : o.stack;
  const s = deal(new Array<number>(seats).fill(stack * 100), button, rng);
  return {
    seed: newSeed(),
    setup: fromConfig(s.config),
    actions: [],
    given: 0,
    hero: 0,
    bots: [null, ...opponents],
    // Contre le solveur, aucune aide pendant la main : la note vient à la fin.
    mode: o.duel ? 'defi' : o.mode,
    fast: o.fast,
  };
}

/** Se coucher est le seul bon choix : tout le reste est une erreur nette. */
export const plainFold = ({ lines }: Pick<Advice, 'lines'>): boolean =>
  lines.some((l) => l.type === 'fold' && l.verdict === 'best') &&
  lines.every((l) => l.type === 'fold' || l.verdict === 'mistake');

/** Une main jouable arrive bien avant. Au-delà, la dernière est servie telle quelle. */
const MOST_SKIPPED = 60;

/**
 * Main suivante. Avec « Passer les mains à coucher », les bots parlent comme à la table, puis l'avis de
 * la table dit si la main se couche sans hésiter : une autre est alors distribuée.
 */
export async function nextGame(o: TableOptions, previous?: Game): Promise<Game> {
  let game = newGame(o, previous);
  if (!o.skip || o.duel) return game;
  for (let skipped = 0; ; skipped++) {
    const actions: Action[] = [];
    let state = replay(game.setup, actions).at(-1)!;
    while (legalActions(state) && state.toAct !== game.hero) {
      const { action } = await botAction(
        state,
        [...actions],
        game.bots[state.toAct],
        `${game.seed} ${actions.length}`,
      );
      actions.push(action);
      state = replay(game.setup, actions).at(-1)!;
    }
    // Tous couchés avant vous : rien à décider non plus.
    const over = state.status === 'complete';
    const advice =
      !over &&
      (await compute('advice', {
        setup: masked(state),
        actions,
        seed: adviceSeed(actions.length),
      }));
    if (skipped === MOST_SKIPPED || (advice && !plainFold(advice)))
      return over ? game : { ...game, actions, given: actions.length, skipped };
    game = newGame(o, game);
  }
}

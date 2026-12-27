import { positionOf, POSITIONS, type Action, type Position } from '../../../domain/hand.ts';
import { replay, type HandSetup } from '../../../domain/record.ts';
import type { Advice } from '../../../strategy/advice.ts';
import { BOT_IDS, type BotId } from '../../../strategy/bots.ts';
import { DUEL_STACKS, type DuelNote } from '../../../strategy/duel.ts';
import { bb, num, plural, t } from '../../i18n.ts';

/** Main en cours. Seules cette main et ses cartes sont gardées, jamais un résultat cumulé. */
export interface Game {
  /** Nom de la main et source d'aléa des bots. Sans lien avec le tirage des cartes. */
  seed: string;
  setup: HandSetup;
  actions: Action[];
  /** Actions déjà jouées au départ : situation reprise, ou mains à coucher passées. */
  given: number;
  /** Mains passées avant celle-ci, parce qu'elles se couchaient sans hésiter. */
  skipped?: number;
  hero: number;
  /** Profil par place, null pour le héros. Le solveur ne joue qu'à deux. */
  bots: (BotId | 'solveur' | null)[];
  mode: 'guide' | 'defi';
  fast: boolean;
  /** Contre le solveur : actions du bot jouées par heuristique. */
  ruled?: number[] | undefined;
  /** Notes de la main finie. Recalculées, elles viseraient un bot un peu différent. */
  notes?: DuelNote[] | undefined;
  /** Vrai si cette donne a déjà compté : une donne connue ne dit plus rien du niveau. */
  counted?: boolean;
  from?: { title: string; path: string };
}

export interface TableOptions {
  opponents: BotId[];
  /** Tapis de départ de chaque main, en bb. */
  stack: number;
  /** En tête-à-tête contre le solveur, avec son propre tapis. */
  duel: boolean;
  duelStack: number;
  mode: Game['mode'];
  fast: boolean;
  /** Place tenue à chaque main. `null`, ou une place absente de cette table : elle tourne. */
  place: Position | null;
  /** Passer les mains à coucher sans hésiter. Sans effet contre le solveur, qui note tout. */
  skip: boolean;
}
export const STACKS = [10, 20, 50, 100, 200];
/** Tables prêtes, la plus facile d'abord : c'est aussi celle d'une première visite. */
export const TABLES: { title: string; text: string; options: Partial<TableOptions> }[] = [
  {
    title: t('Débuter'),
    text: t('Deux bots faciles, avec un avis après chaque décision'),
    options: { opponents: ['debutant', 'payeur'], stack: 100, duel: false, mode: 'guide' },
  },
  {
    title: t('Table de six'),
    text: t('Les cinq profils de bots, du plus facile au plus dur'),
    options: {
      opponents: ['equilibre', 'prudent', 'payeur', 'agressif', 'debutant'],
      stack: 100,
      duel: false,
      mode: 'guide',
    },
  },
  {
    title: t('Le solveur, tête-à-tête'),
    text: t('Aucune aide pendant la main, chaque décision notée à la fin'),
    options: { duel: true, duelStack: 100 },
  },
];
const DEFAULTS: TableOptions = {
  opponents: ['debutant', 'payeur'],
  stack: 100,
  duel: false,
  duelStack: 100,
  mode: 'guide',
  fast: false,
  place: null,
  skip: false,
};
/** Places d'une table, dans l'ordre de parole avant le flop. */
export const placesOf = (seats: number): Position[] => {
  const at = Array.from({ length: seats }, (_, i) => positionOf(i, 0, seats));
  return POSITIONS.filter((p) => at.includes(p));
};

/** Réglages en une ligne. */
export const tableText = (o: TableOptions): string => {
  const kept = o.place && placesOf(o.duel ? 2 : o.opponents.length + 1).includes(o.place);
  return [
    o.duel
      ? t('Contre le solveur, {n}, noté à la fin', { n: bb(100 * o.duelStack) })
      : t('{bots}, {n}, {aide}', {
          bots: plural(o.opponents.length, 'Contre {n} bot', 'Contre {n} bots'),
          n: bb(100 * o.stack),
          aide: o.mode === 'guide' ? t('guidé') : t('défi sans aide'),
        }),
    ...(kept ? [t('toujours {p}', { p: o.place! })] : []),
    ...(o.skip && !o.duel ? [t('sans les mains à coucher d’entrée')] : []),
  ].join(', ');
};

const isBot = (x: unknown) => BOT_IDS.includes(x as BotId);
const isMode = (x: unknown) => x === 'guide' || x === 'defi';

/** Main gardée par le navigateur, ou undefined si une autre version l'a laissée illisible. */
export function readGame(x: unknown): { game: Game; over: boolean } | undefined {
  const g = x as Game;
  try {
    const last = replay(g.setup, g.actions).at(-1)!;
    const seats = g.setup.stacks.length;
    const ok =
      typeof g.seed === 'string' &&
      Number.isInteger(g.hero) &&
      g.hero >= 0 &&
      g.hero < seats &&
      g.bots.length === seats &&
      g.bots.every((b, i) => i === g.hero || isBot(b) || (b === 'solveur' && seats === 2)) &&
      g.setup.holes.every((h, i) => h !== null || last.folded[i]) &&
      isMode(g.mode) &&
      Number.isInteger(g.given) &&
      (g.from === undefined ||
        (typeof g.from.title === 'string' && typeof g.from.path === 'string'));
    return ok ? { game: g, over: last.status === 'complete' } : undefined;
  } catch {
    return undefined;
  }
}

/** Derniers réglages de table. Chaque valeur inattendue est remplacée. */
export function readOptions(x: unknown): TableOptions {
  const o = { ...DEFAULTS, ...(x as Partial<TableOptions> | undefined) };
  const seated = Array.isArray(o.opponents) && o.opponents.length >= 1 && o.opponents.length <= 5;
  return {
    opponents: seated && o.opponents.every(isBot) ? o.opponents : DEFAULTS.opponents,
    stack: STACKS.includes(o.stack) ? o.stack : DEFAULTS.stack,
    duel: Boolean(o.duel),
    duelStack: DUEL_STACKS.includes(o.duelStack) ? o.duelStack : DEFAULTS.duelStack,
    mode: isMode(o.mode) ? o.mode : DEFAULTS.mode,
    fast: Boolean(o.fast),
    place: POSITIONS.find((p) => p === o.place) ?? null,
    skip: Boolean(o.skip),
  };
}

const same = (a: Action, b: Action | undefined) =>
  b !== undefined && a.type === b.type && ('to' in a ? a.to : 0) === ('to' in b ? b.to : 0);
/** Vrai si `other`, venu d'un autre onglet, n'est pas un simple début de `mine`. */
export const movedOn = (other: readonly Action[], mine: readonly Action[]): boolean =>
  !other.every((a, i) => same(a, mine[i]));

/** D'où vient l'équité d'un avis, et avec quelle précision. */
export const equityNote = ({ equity }: Advice): string =>
  !equity
    ? ''
    : equity.method === 'exact'
      ? t('Équité exacte, mais contre une range supposée.')
      : t('Équité estimée sur {n} tirages, ± {x} points, contre des ranges supposées.', {
          n: num(equity.trials),
          x: num(equity.margin * 100, 1),
        });

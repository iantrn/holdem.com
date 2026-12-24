import { FORMATS, type Format, type Situation } from '../../../strategy/situation.ts';
import type { SolverMove } from '../../../strategy/solver.ts';
import { MAX_SEATS } from '../../../strategy/table.ts';
import { t } from '../../i18n.ts';

/** Table décrite dans le formulaire, telle qu'elle est tapée. Montants en grosses blindes. */
export interface TableForm {
  format: Format;
  players: number;
  /** Un tapis pour tous, ou un par place. */
  stacks: string;
  small: string;
  ante: string;
  bigAnte: string;
  straddles: string;
  dead: string;
  /** Prélèvement en pour cent, puis plafond. Vide : sans plafond. */
  rate: string;
  cap: string;
  noFlopNoDrop: boolean;
  /** Prix des places payées, en part du total. Vide : chaque jeton vaut autant. */
  places: string;
  /** Prime sur chaque tête, une pour tous ou une par place. */
  heads: string;
}

const plain = {
  small: '0,5',
  ante: '0',
  bigAnte: '0',
  straddles: '',
  dead: '0',
  noFlopNoDrop: true,
};
const free = { rate: '0', cap: '0' };
/** Réglages de départ : ceux des tables calculées d'avance. */
export const PRESETS: Record<Format, TableForm> = {
  cash: {
    ...plain,
    format: 'cash',
    players: 9,
    stacks: '100',
    rate: '5',
    cap: '3',
    places: '',
    heads: '',
  },
  mtt: {
    ...plain,
    ...free,
    format: 'mtt',
    players: 9,
    stacks: '30',
    bigAnte: '1',
    places: '',
    heads: '',
  },
  sng: {
    ...plain,
    ...free,
    format: 'sng',
    players: 9,
    stacks: '15',
    places: '50 30 20',
    heads: '',
  },
  spin: { ...plain, ...free, format: 'spin', players: 3, stacks: '15', places: '', heads: '' },
  ko: {
    ...plain,
    ...free,
    format: 'ko',
    players: 9,
    stacks: '20',
    bigAnte: '1',
    places: '100',
    heads: '20',
  },
  pko: {
    ...plain,
    ...free,
    format: 'pko',
    players: 9,
    stacks: '20',
    bigAnte: '1',
    places: '100',
    heads: '20',
  },
};

/** Plus que tous les tapis d'une table réunis. */
const UNCAPPED = 1e6;
/** Place du bouton : la première à parler avant le flop porte le numéro 0. */
export const buttonOf = (players: number): number => (players <= 3 ? 0 : players - 3);

const read = (text: string): number =>
  text.trim() ? Math.round(Number(text.replace(',', '.')) * 100) : 0;
const readList = (text: string): number[] =>
  text
    .split(/[\s;/]+/)
    .filter(Boolean)
    .map(read);
const between = (x: number, low: number, high: number) => x >= low && x <= high;

/** Situation sans tableau ni action, ou ce qui manque. */
export function readForm(f: TableForm): Omit<Situation, 'board' | 'acts'> | string {
  const { players, format } = f;
  const each = (text: string): number[] | null => {
    const list = readList(text);
    if (list.length === 1) return new Array<number>(players).fill(list[0]);
    return list.length === players ? list : null;
  };
  const stacks = each(f.stacks);
  if (!stacks?.every((x) => between(x, 50, 1e5)))
    return t('Tapis : un nombre, ou un par place, entre 0,5 et 1 000 bb.');
  const straddles = readList(f.straddles);
  const amounts = [f.small, f.ante, f.bigAnte, f.dead].map(read);
  if (!amounts.every((x) => between(x, 0, 1e4)) || amounts[0] > 100)
    return t('Blindes et antes : des nombres positifs, petite blinde de 1 bb au plus.');
  if (
    straddles.length > players - 2 ||
    !straddles.every((x, i) => x >= (straddles[i - 1] ?? 100) * 2)
  )
    return t(
      'Straddles : le double de la mise précédente au moins, un par place après la grosse blinde.',
    );
  const rake = {
    rate: read(f.rate) / 1e4,
    cap: f.cap.trim() ? read(f.cap) : UNCAPPED,
    noFlopNoDrop: f.noFlopNoDrop,
  };
  if (!between(rake.rate, 0, 0.2) || !between(rake.cap, 0, UNCAPPED))
    return t('Prélèvement : entre 0 et 20 % du pot, avec un plafond en grosses blindes.');
  const places = readList(f.places);
  const shares = places.reduce((a, b) => a + b, 0);
  if (
    !places.every((x) => between(x, 0, 1e6)) ||
    (places.length > 0 && !(shares > 0)) ||
    places.length > MAX_SEATS
  )
    return t('Prix : la part de chaque place payée, de la première à la dernière.');
  const kind = format === 'ko' || format === 'pko' ? format : 'aucune';
  const heads = kind === 'aucune' ? [] : each(f.heads);
  if (!heads?.every((x) => between(x, 0, 1e5)))
    return t('Primes : un nombre, ou un par place, en bb.');
  // Tout le tournoi vaut les jetons de la table : un jeton vaut alors un jeton en moyenne.
  const total = stacks.reduce((a, b) => a + b, 0) / 100;
  return {
    format,
    setup: {
      button: buttonOf(players),
      stacks,
      small: amounts[0],
      big: 100,
      ante: amounts[1],
      bigAnte: amounts[2],
      straddles,
      dead: amounts[3],
      rake,
    },
    prizes:
      places.length || kind !== 'aucune'
        ? {
            places: (places.length ? places : [1]).map((x) => (x / (shares || 1)) * total),
            kind,
            heads: heads.map((x) => x / 100),
          }
        : null,
  };
}

const LETTERS = { f: 'fold', x: 'check', c: 'call' } as const;
/** « f f 250 c » : ligne d'une adresse. Montants en centièmes de grosse blinde. */
export function readActs(text: string): SolverMove[] {
  return text
    .split(/[\s+]+/)
    .filter(Boolean)
    .flatMap((m): SolverMove[] => {
      if (m in LETTERS) return [{ type: LETTERS[m as keyof typeof LETTERS] }];
      const to = Math.round(Number(m));
      return to > 0 ? [{ type: 'bet', to }] : [];
    });
}

/** Formulaire décrit par une adresse. */
export function formOf(query: URLSearchParams): TableForm {
  const base = PRESETS[FORMATS.find((f) => f === query.get('format')) ?? 'cash'];
  const players = Number(query.get('joueurs') ?? base.players);
  return {
    ...base,
    players: Number.isInteger(players) && between(players, 2, MAX_SEATS) ? players : base.players,
    stacks: query.get('tapis') ?? base.stacks,
  };
}

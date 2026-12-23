import type { Position } from '../domain/hand.ts';
import { parseRange } from './ranges.ts';

/**
 * Chartes préflop écrites pour ce projet. Heuristiques : elles résument une approche solide et
 * courante, sans provenir d'un solveur ni d'une base tierce.
 */
export const CHART_VERSION = 1;
export const CHART_ASSUMPTIONS =
  '6 joueurs, 100 bb de tapis effectif, sans ante ni prélèvement. Ouverture à 2,5 bb (3 bb depuis la petite blinde), sur-relance à environ 3 fois en position et 4 fois hors de position.';
export const HEADS_UP_ASSUMPTIONS =
  'Tête-à-tête, 100 bb de tapis effectif, sans ante ni prélèvement. Ouverture à 2,5 bb depuis le bouton.';

export type ChartSpot =
  'ouverture' | 'face-ouverture' | 'face-sur-relance' | 'face-4-bet' | 'tete-a-tete';

export interface Chart {
  id: string;
  spot: ChartSpot;
  title: string;
  /** Positions concernées pour le joueur. */
  hero: Position[];
  /** Positions de l'adversaire qui a relancé, si pertinent. */
  versus: Position[];
  raiseLabel: string;
  raise: string;
  call: string;
  note: string;
}

const OPEN = {
  UTG: '55+, A2s+, K9s+, QTs+, JTs, T9s, 98s, ATo+, KJo+',
  HJ: '44+, A2s+, K8s+, Q9s+, J9s+, T9s, 98s, 87s, 76s, ATo+, KJo+, QJo',
  CO: '22+, A2s+, K5s+, Q8s+, J8s+, T8s+, 97s+, 86s+, 76s, 65s, 54s, A8o+, KTo+, QTo+, JTo',
  BTN: '22+, A2s+, K2s+, Q4s+, J6s+, T6s+, 96s+, 85s+, 75s+, 64s+, 53s+, 43s, A2o+, K8o+, Q9o+, J9o+, T9o, 98o',
  SB: '22+, A2s+, K2s+, Q5s+, J7s+, T7s+, 96s+, 86s+, 75s+, 65s, 54s, A2o+, K9o+, Q9o+, J9o+, T9o',
};

const open = (p: keyof typeof OPEN, note: string): Chart => ({
  id: `ouverture-${p.toLowerCase()}`,
  spot: 'ouverture',
  title: `Ouvrir depuis ${p}`,
  hero: [p],
  versus: [],
  raiseLabel: 'Ouvrir',
  raise: OPEN[p],
  call: '',
  note,
});

export const CHARTS: Chart[] = [
  open('UTG', 'Cinq joueurs parlent encore après vous : seules les mains solides ouvrent.'),
  open('HJ', 'Un joueur de moins derrière : quelques connecteurs assortis de plus.'),
  open('CO', 'Seul le bouton a la position sur vous : la range s’élargit nettement.'),
  open(
    'BTN',
    'Position garantie après le flop et deux joueurs à faire coucher : la range la plus large.',
  ),
  open(
    'SB',
    'Un seul adversaire, mais hors de position : relance à 3 bb ou fold, sans simple paiement.',
  ),
  {
    id: 'bb-face-debut',
    spot: 'face-ouverture',
    title: 'Grosse blinde face à UTG ou HJ',
    hero: ['BB'],
    versus: ['UTG', 'HJ'],
    raiseLabel: 'Sur-relancer',
    raise: 'QQ+, AQs+, A5s, KQs, AKo',
    call: '22-JJ, A2s-A4s, A6s-AJs, K9s-KJs, Q9s+, J9s+, T8s+, 97s+, 87s, 76s, 65s, 54s, AJo-AQo, KQo',
    note: 'La range adverse est forte. On défend surtout des mains qui jouent bien après le flop.',
  },
  {
    id: 'bb-face-co',
    spot: 'face-ouverture',
    title: 'Grosse blinde face au CO',
    hero: ['BB'],
    versus: ['CO'],
    raiseLabel: 'Sur-relancer',
    raise: 'TT+, AJs+, A4s-A5s, KJs+, QJs, AQo+',
    call: '22-99, A2s-A3s, A6s-ATs, K5s-KTs, Q8s-QTs, J8s+, T7s+, 97s+, 86s+, 75s+, 64s+, 54s, A9o-AJo, KTo+, QTo+, JTo',
    note: 'La blinde déjà postée et la bonne cote permettent de défendre bien plus large qu’ailleurs.',
  },
  {
    id: 'bb-face-btn',
    spot: 'face-ouverture',
    title: 'Grosse blinde face au bouton',
    hero: ['BB'],
    versus: ['BTN'],
    raiseLabel: 'Sur-relancer',
    raise: 'TT+, ATs+, A3s-A5s, KTs+, QTs+, JTs, AJo+, KQo',
    call: '22-99, A2s, A6s-A9s, K2s-K9s, Q4s-Q9s, J6s-J9s, T6s+, 95s+, 85s+, 74s+, 64s+, 53s+, 43s, A2o-ATo, K8o-KJo, Q9o+, J9o+, T8o+, 98o, 87o',
    note: 'Le bouton ouvre large : se coucher trop souvent ici coûte cher.',
  },
  {
    id: 'bb-face-sb',
    spot: 'face-ouverture',
    title: 'Grosse blinde face à la petite blinde',
    hero: ['BB'],
    versus: ['SB'],
    raiseLabel: 'Sur-relancer',
    raise: 'TT+, ATs+, A3s-A5s, KTs+, QTs+, JTs, AJo+, KQo',
    call: '22-99, A2s, A6s-A9s, K2s-K9s, Q5s-Q9s, J7s-J9s, T7s+, 96s+, 86s+, 75s+, 64s+, 54s, A2o-ATo, K8o-KJo, Q9o+, J9o+, T9o, 98o',
    note: 'Vous avez la position sur toute la suite du coup : payez souvent.',
  },
  {
    id: 'sb-face-debut',
    spot: 'face-ouverture',
    title: 'Petite blinde face à UTG ou HJ',
    hero: ['SB'],
    versus: ['UTG', 'HJ'],
    raiseLabel: 'Sur-relancer',
    raise: 'TT+, AJs+, A5s, KQs, AQo+',
    call: '',
    note: 'Hors de position avec un joueur derrière : relancer ou se coucher garde le jeu simple.',
  },
  {
    id: 'sb-face-fin',
    spot: 'face-ouverture',
    title: 'Petite blinde face au CO ou au bouton',
    hero: ['SB'],
    versus: ['CO', 'BTN'],
    raiseLabel: 'Sur-relancer',
    raise: '77+, A8s+, A4s-A5s, KTs+, QTs+, JTs, T9s, AJo+, KQo',
    call: '',
    note: 'Même principe, avec une range plus large car l’ouverture l’est aussi.',
  },
  {
    id: 'position-face-debut',
    spot: 'face-ouverture',
    title: 'HJ, CO ou bouton face à une ouverture en début de parole',
    hero: ['HJ', 'CO', 'BTN'],
    versus: ['UTG', 'HJ'],
    raiseLabel: 'Sur-relancer',
    raise: 'QQ+, AQs+, A5s, KQs, AKo',
    call: '66-JJ, ATs-AJs, KJs, QJs, JTs, T9s, AQo',
    note: 'Payer reste possible en position, avec des mains qui touchent fort.',
  },
  {
    id: 'btn-face-co',
    spot: 'face-ouverture',
    title: 'Bouton face au CO',
    hero: ['BTN'],
    versus: ['CO'],
    raiseLabel: 'Sur-relancer',
    raise: 'TT+, AQs+, A4s-A5s, KJs+, AQo+',
    call: '22-99, A8s-AJs, KTs, QTs+, JTs, T9s, 98s, 87s, 76s, AJo, KQo',
    note: 'La position compense une range un peu plus faible.',
  },
  {
    id: 'ouvreur-en-position',
    spot: 'face-sur-relance',
    title: 'Vous avez ouvert, sur-relance d’une blinde',
    hero: ['UTG', 'HJ', 'CO', 'BTN'],
    versus: ['SB', 'BB'],
    raiseLabel: 'Relancer encore',
    raise: 'QQ+, AKs, A5s, AKo',
    call: '77-JJ, ATs-AQs, KTs+, QTs+, JTs, T9s, 98s, AQo',
    note: 'En position : payez avec des mains jouables, relancez avec le haut de la range et un bluff.',
  },
  {
    id: 'ouvreur-hors-position',
    spot: 'face-sur-relance',
    title: 'Vous avez ouvert, sur-relance d’un joueur en position',
    hero: ['UTG', 'HJ', 'CO', 'SB'],
    versus: ['HJ', 'CO', 'BTN', 'BB'],
    raiseLabel: 'Relancer encore',
    raise: 'QQ+, AKs, A5s, AKo',
    call: '99-JJ, AJs-AQs, KJs+, QJs, JTs',
    note: 'Hors de position : la range de paiement se resserre.',
  },
  {
    id: 'face-4-bet',
    spot: 'face-4-bet',
    title: 'Vous avez sur-relancé, l’ouvreur relance encore',
    hero: ['HJ', 'CO', 'BTN', 'SB', 'BB'],
    versus: ['UTG', 'HJ', 'CO', 'BTN', 'SB'],
    raiseLabel: 'Mettre à tapis',
    raise: 'KK+, AKs, AKo',
    call: 'JJ-QQ, AQs',
    note: 'Un pot déjà énorme : on continue avec le très haut de la range.',
  },
  {
    id: 'tete-a-tete-bouton',
    spot: 'tete-a-tete',
    title: 'Tête-à-tête, ouvrir au bouton',
    hero: ['BTN'],
    versus: [],
    raiseLabel: 'Ouvrir',
    raise:
      '22+, A2s+, K2s+, Q2s+, J2s+, T3s+, 94s+, 84s+, 74s+, 63s+, 53s+, 43s, A2o+, K2o+, Q4o+, J6o+, T6o+, 96o+, 86o+, 76o, 65o',
    call: '',
    note: 'Un seul adversaire et la position : presque toutes les mains ouvrent.',
  },
  {
    id: 'tete-a-tete-bb',
    spot: 'tete-a-tete',
    title: 'Tête-à-tête, grosse blinde face à une ouverture',
    hero: ['BB'],
    versus: ['BTN'],
    raiseLabel: 'Sur-relancer',
    raise: '99+, ATs+, A2s-A5s, KTs+, QTs+, JTs, ATo+, KQo',
    call: '22-88, A6s-A9s, K2s-K9s, Q2s-Q9s, J5s-J9s, T5s+, 95s+, 85s+, 74s+, 64s+, 53s+, 43s, A2o-A9o, K5o-KJo, Q8o+, J8o+, T8o+, 97o+, 87o, 76o',
    note: 'L’adversaire ouvre très large : on défend plus d’une main sur deux.',
  },
];

export const chartById = (id: string): Chart | undefined => CHARTS.find((c) => c.id === id);

const parsed = new Map<string, { raise: number[]; call: number[] }>();
export function chartRanges(chart: Chart): { raise: number[]; call: number[] } {
  let r = parsed.get(chart.id);
  if (!r)
    parsed.set(chart.id, (r = { raise: parseRange(chart.raise), call: parseRange(chart.call) }));
  return r;
}

/** Charte pour ouvrir quand personne n'a encore relancé. La grosse blinde n'ouvre pas : null. */
export function openingChart(position: Position, seats: number): Chart | null {
  if (position === 'BB') return null;
  if (seats === 2) return chartById('tete-a-tete-bouton')!;
  return chartById(`ouverture-${position.toLowerCase()}`) ?? null;
}

/** Charte face à une ouverture simple. */
export function facingOpenChart(hero: Position, opener: Position, seats: number): Chart | null {
  if (seats === 2) return chartById('tete-a-tete-bb')!;
  const early = opener === 'UTG' || opener === 'HJ';
  if (hero === 'BB')
    return chartById(early ? 'bb-face-debut' : `bb-face-${opener.toLowerCase()}`) ?? null;
  if (hero === 'SB') return chartById(early ? 'sb-face-debut' : 'sb-face-fin')!;
  return chartById(early ? 'position-face-debut' : 'btn-face-co')!;
}

/** Charte de l'ouvreur face à une sur-relance. */
export const facingThreeBetChart = (inPosition: boolean): Chart =>
  chartById(inPosition ? 'ouvreur-en-position' : 'ouvreur-hors-position')!;

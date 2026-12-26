import type { Street } from '../domain/hand.ts';
import type { Concept, Verdict } from '../domain/scenario.ts';
import type { MadeHand, Draw } from '../strategy/strength.ts';
import type { Basis, QuestionKind } from '../training/question.ts';
import type { By } from '../training/decisions.ts';
import { t } from './i18n.ts';

export const CONCEPT_LABELS: Record<Concept, string> = {
  ouverture: t('Ouverture'),
  'defense-blindes': t('Défense des blindes'),
  'sur-relance': t('Sur-relance'),
  position: t('Position'),
  'cote-du-pot': t('Cote du pot'),
  'cote-implicite': t('Cote implicite'),
  tirages: t('Tirages'),
  valeur: t('Valeur'),
  bluff: t('Bluff'),
  'bluff-catch': t('Attraper un bluff'),
  'mise-de-continuation': t('Mise de continuation'),
  texture: t('Texture du tableau'),
  'taille-de-mise': t('Taille de mise'),
  spr: t('Rapport tapis/pot'),
  'tapis-court': t('Tapis court'),
};
export const KIND_LABELS: Record<QuestionKind, string> = {
  spot: t('Spot de décision'),
  preflop: t('Charte préflop'),
  cote: t('Cote du pot'),
  outs: t('Outs'),
  abattage: t('Qui gagne ?'),
  'meilleure-main': t('Meilleure main'),
  combos: t('Combinaisons'),
  'tapis-court': t('Tapis ou fold'),
};
export const STREET_LABELS: Record<Street, string> = {
  preflop: t('Préflop'),
  flop: t('Flop'),
  turn: t('Turn'),
  river: t('Rivière'),
};
export const VERDICT_LABELS: Record<Verdict, string> = {
  best: t('Recommandé'),
  ok: t('Acceptable'),
  mistake: t('Erreur'),
};
export const BASIS_LABELS: Record<Basis, { name: string; detail: string }> = {
  exact: { name: t('Exact'), detail: t('Résultat calculé, sans approximation.') },
  heuristique: {
    name: t('Heuristique'),
    detail: t('Conseil fondé sur des règles et les hypothèses énoncées, pas sur un solveur.'),
  },
  solveur: {
    name: t('Solveur'),
    detail: t('Équilibre calculé pour le jeu simplifié décrit dans les hypothèses.'),
  },
};
export const MADE_LABELS: Record<MadeHand, string> = {
  rien: t('rien'),
  'as-haut': t('as haut'),
  'petite-paire': t('petite paire'),
  'sous-paire': t('paire sous la plus haute carte'),
  'deuxieme-paire': t('deuxième paire'),
  'top-paire': t('top paire'),
  surpaire: t('surpaire'),
  'deux-paires': t('deux paires'),
  brelan: t('brelan'),
  'brelan-servi': t('brelan avec paire en main'),
  quinte: t('quinte'),
  couleur: t('couleur'),
  full: t('full'),
  carre: t('carré'),
  'quinte-flush': t('quinte flush'),
};
export const DRAW_LABELS: Record<Draw, string> = {
  'tirage-couleur': t('tirage couleur'),
  'tirage-quinte': t('tirage quinte par les deux bouts'),
  'tirage-ventral': t('tirage quinte ventral'),
  'tirage-couleur-differe': t('tirage couleur différé'),
};
const RANK_NAMES = [
  'deux',
  'trois',
  'quatre',
  'cinq',
  'six',
  'sept',
  'huit',
  'neuf',
  'dix',
  'valet',
  'dame',
  'roi',
  'as',
];
const SUIT_NAMES = ['pique', 'cœur', 'carreau', 'trèfle'];
export const rankName = (r: number): string => t(RANK_NAMES[r]);
export const suitName = (s: number): string => t(SUIT_NAMES[s]);
export const cardLabel = (c: number): string => t(`${RANK_NAMES[c >> 2]} de ${SUIT_NAMES[c & 3]}`);

/** Nom d'une ligne des décisions notées par un calcul. */
export const decisionLabel = (by: By, key: string): string => {
  if (by === 'concept') return CONCEPT_LABELS[key as Concept];
  if (by === 'street') return STREET_LABELS[key as Street];
  return key.startsWith('duel-') ? t('{p}, tête-à-tête', { p: key.slice(5) }) : key;
};

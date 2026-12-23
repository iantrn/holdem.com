import type { Concept } from '../domain/scenario.ts';
import type { LessonId } from './catalog.ts';

/** Leçon à relire pour chaque thème. */
export const CONCEPT_LESSON: Record<Concept, LessonId> = {
  ouverture: 'choisir-ses-mains',
  'defense-blindes': 'defendre-sa-blinde',
  'sur-relance': 'sur-relancer',
  position: 'positions',
  'cote-du-pot': 'cote-du-pot',
  'cote-implicite': 'cote-implicite',
  tirages: 'outs-et-tirages',
  valeur: 'miser-pour-la-valeur',
  bluff: 'bluffer',
  'bluff-catch': 'attraper-un-bluff',
  'mise-de-continuation': 'mise-de-continuation',
  texture: 'textures-de-flop',
  'taille-de-mise': 'taille-des-mises',
  spr: 'rapport-tapis-pot',
  'tapis-court': 'jouer-un-tapis-court',
};

import type { Concept } from '../domain/scenario.ts';
import type { SceneId } from '../strategy/puzzle.ts';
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

/** Leçon à relire pour chaque scénario de puzzle : plus précise que celle de son thème. */
export const SCENE_LESSON: Record<SceneId, LessonId> = {
  ouverture: 'choisir-ses-mains',
  'defense-blinde': 'defendre-sa-blinde',
  'sur-relance': 'sur-relancer',
  squeeze: 'sur-relancer',
  'face-3-bet': 'sur-relancer',
  'face-4-bet': 'sur-relancer',
  'push-fold': 'jouer-un-tapis-court',
  icm: 'theorie-des-tournois',
  cbet: 'mise-de-continuation',
  'defense-cbet': 'cote-du-pot',
  'check-raise': 'textures-de-flop',
  'face-check-raise': 'cote-du-pot',
  barrel: 'turn-et-riviere',
  'defense-barrel': 'cote-du-pot',
  'semi-bluff': 'bluffer',
  probe: 'turn-et-riviere',
  value: 'miser-pour-la-valeur',
  bluff: 'bluffer',
  'bluff-catch': 'attraper-un-bluff',
  taille: 'taille-des-mises',
  trois: 'miser-pour-la-valeur',
};

/**
 * Puzzle qui met une leçon en pratique. `null` : aucun scénario ne la travaille, ses exercices suffisent. Les
 * puzzles visent l'équilibre, l'inverse d'une adaptation aux profils.
 */
export const LESSON_SCENE: Record<LessonId, SceneId | null> = {
  'deroulement-d-une-main': null,
  'classement-des-mains': null,
  positions: 'ouverture',
  'actions-et-relances': null,
  'choisir-ses-mains': 'ouverture',
  'lire-une-range': 'ouverture',
  'defendre-sa-blinde': 'defense-blinde',
  'sur-relancer': 'sur-relance',
  'outs-et-tirages': 'semi-bluff',
  'cote-du-pot': 'defense-cbet',
  equite: 'defense-cbet',
  'cote-implicite': 'face-check-raise',
  'compter-les-combos': 'bluff-catch',
  'textures-de-flop': 'check-raise',
  'mise-de-continuation': 'cbet',
  'rapport-tapis-pot': null,
  'taille-des-mises': 'taille',
  'miser-pour-la-valeur': 'value',
  bluffer: 'bluff',
  'attraper-un-bluff': 'bluff-catch',
  'turn-et-riviere': 'barrel',
  'jouer-un-tapis-court': 'push-fold',
  's-adapter-aux-profils': null,
  'theorie-des-tournois': 'icm',
  'mental-et-jeu-responsable': null,
};

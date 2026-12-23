/** Identifiants des leçons, dans l'ordre des parcours. Source de vérité pour les liens. */
export const LESSON_IDS = [
  // Parcours « bases »
  'deroulement-d-une-main',
  'classement-des-mains',
  'positions',
  'actions-et-relances',
  // Parcours « preflop »
  'choisir-ses-mains',
  'lire-une-range',
  'defendre-sa-blinde',
  'sur-relancer',
  // Parcours « calculs »
  'outs-et-tirages',
  'cote-du-pot',
  'equite',
  'cote-implicite',
  'compter-les-combos',
  // Parcours « postflop »
  'textures-de-flop',
  'mise-de-continuation',
  'rapport-tapis-pot',
  'taille-des-mises',
  'miser-pour-la-valeur',
  'bluffer',
  'attraper-un-bluff',
  'turn-et-riviere',
  // Parcours « approfondir »
  'jouer-un-tapis-court',
  's-adapter-aux-profils',
  'theorie-des-tournois',
  'mental-et-jeu-responsable',
] as const;
export type LessonId = (typeof LESSON_IDS)[number];

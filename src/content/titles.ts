import type { LessonId } from './catalog.ts';

/** Titres seuls, pour créer des liens sans charger le texte des leçons. Un test les compare aux leçons. */
const TITLES: Record<LessonId, string> = {
  'deroulement-d-une-main': 'Le déroulement d’une main',
  'classement-des-mains': 'Le classement des mains',
  positions: 'Les positions',
  'actions-et-relances': 'Actions et relances',
  'choisir-ses-mains': 'Choisir ses mains de départ',
  'lire-une-range': 'Lire une range',
  'defendre-sa-blinde': 'Défendre sa blinde',
  'sur-relancer': 'Sur-relancer',
  'outs-et-tirages': 'Outs et tirages',
  'cote-du-pot': 'La cote du pot',
  equite: 'L’équité',
  'cote-implicite': 'La cote implicite',
  'compter-les-combos': 'Compter les combinaisons',
  'textures-de-flop': 'Les textures de flop',
  'mise-de-continuation': 'La mise de continuation',
  'rapport-tapis-pot': 'Le rapport tapis-pot',
  'taille-des-mises': 'La taille des mises',
  'miser-pour-la-valeur': 'Miser pour la valeur',
  bluffer: 'Bluffer',
  'attraper-un-bluff': 'Attraper un bluff',
  'turn-et-riviere': 'Turn et rivière',
  'jouer-un-tapis-court': 'Jouer un tapis court',
  's-adapter-aux-profils': 'S’adapter aux profils',
  'theorie-des-tournois': 'Théorie des tournois',
  'mental-et-jeu-responsable': 'Mental et jeu responsable',
};

export const lessonTitle = (id: string): string => TITLES[id as LessonId] || id;

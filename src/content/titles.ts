import type { LessonId } from './catalog.ts';

/** Titres seuls, pour créer des liens sans charger le texte des leçons. Un test les compare aux leçons. */
const TITLES: Record<LessonId, string> = {
  'deroulement-d-une-main': '',
  'classement-des-mains': '',
  positions: '',
  'actions-et-relances': '',
  'choisir-ses-mains': '',
  'lire-une-range': '',
  'defendre-sa-blinde': '',
  'sur-relancer': '',
  'outs-et-tirages': '',
  'cote-du-pot': 'La cote du pot',
  equite: '',
  'cote-implicite': '',
  'compter-les-combos': '',
  'textures-de-flop': '',
  'mise-de-continuation': '',
  'rapport-tapis-pot': '',
  'taille-des-mises': '',
  'miser-pour-la-valeur': '',
  bluffer: '',
  'attraper-un-bluff': '',
  'turn-et-riviere': '',
  'jouer-un-tapis-court': '',
  's-adapter-aux-profils': '',
  'theorie-des-tournois': '',
  'mental-et-jeu-responsable': '',
};

export const lessonTitle = (id: string): string => TITLES[id as LessonId] || id;

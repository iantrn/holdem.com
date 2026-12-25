import type { SceneId } from '../strategy/puzzle.ts';

/** Nom et idée de chaque scénario. L'idée est un principe général : les chiffres du coup la complètent. */
export const SCENE_TEXTS: Record<SceneId, { name: string; idea: string }> = {
  ouverture: {
    name: 'Ouvrir ou se coucher',
    idea: 'Moins il reste de joueurs à parler derrière vous, plus vous pouvez ouvrir de mains. Une main jouable au bouton ne l’est pas toujours en début de parole.',
  },
  'defense-blinde': {
    name: 'Défendre une blinde',
    idea: 'Une partie de la mise est déjà payée, donc la cote est meilleure. En échange, vous jouerez souvent hors de position.',
  },
  'sur-relance': {
    name: 'Répondre à une ouverture',
    idea: 'Une sur-relance gagne le pot tout de suite ou joue un gros pot avec l’initiative. La position de l’ouvreur dit combien de mains il peut abandonner.',
  },
  squeeze: {
    name: 'Squeeze',
    idea: 'L’ouvreur doit craindre le joueur qui a suivi, et celui qui a seulement suivi a rarement une très grosse main. Le pot, lui, a déjà grossi.',
  },
  'face-3-bet': {
    name: 'Face à une sur-relance',
    idea: 'Votre ouverture contenait beaucoup de mains moyennes. Continuez avec celles qui ont la cote ou qui bloquent les meilleures mains adverses.',
  },
  'face-4-bet': {
    name: 'Face à un 4-bet',
    idea: 'Le pot est déjà gros par rapport aux tapis. Quelques combinaisons en plus ou en moins dans la range adverse changent la réponse.',
  },
  'push-fold': {
    name: 'Jouer un tapis court',
    idea: 'Avec un tapis court, une relance engage presque tout. La question devient : combien de fois tout le monde se couche, et que vaut ma main sinon ?',
  },
  icm: {
    name: 'Pression des places payées',
    idea: 'En tournoi, perdre des jetons coûte plus que ne rapporte d’en gagner autant. Payer un tapis demande donc plus d’équité que la simple cote du pot.',
  },
  cbet: {
    name: 'Continuer au flop',
    idea: 'Miser dépend de qui ce flop avantage. Avoir relancé avant le flop ne suffit pas : il faut aussi que la main gagne à faire se coucher.',
  },
  'defense-cbet': {
    name: 'Défendre au flop',
    idea: 'Se coucher trop souvent rendrait n’importe quel bluff rentable. La taille de la mise fixe la part de mains à garder.',
  },
  'check-raise': {
    name: 'Relancer après avoir dit parole',
    idea: 'La relance réunit des mains fortes et des mains qui peuvent encore s’améliorer. Les mains moyennes préfèrent suivre.',
  },
  'face-check-raise': {
    name: 'Face à une relance au flop',
    idea: 'La relance montre de la force, mais aussi des tirages. La cote et la suite possible de votre main décident.',
  },
  barrel: {
    name: 'Miser encore à la turn',
    idea: 'Une deuxième mise raconte une main plus forte. La carte de turn dit laquelle des deux ranges elle aide.',
  },
  'defense-barrel': {
    name: 'Tenir face à une deuxième mise',
    idea: 'La range adverse s’est resserrée, et il reste une mise possible à la rivière. Comptez votre équité, pas seulement le rang de votre main.',
  },
  'semi-bluff': {
    name: 'Semi-bluff',
    idea: 'Un tirage qui mise gagne de deux façons : tout de suite si l’adversaire se couche, plus tard s’il se complète.',
  },
  probe: {
    name: 'Prendre l’initiative à la turn',
    idea: 'L’adversaire n’a pas misé au flop. Sa range contient alors moins de mains très fortes, et le premier à parler peut en profiter.',
  },
  value: {
    name: 'Miser pour être payé',
    idea: 'À la rivière, une mise de valeur doit battre plus de la moitié des mains qui la paient. Battre la moitié de toute la range adverse ne suffit pas.',
  },
  bluff: {
    name: 'Bluffer à la rivière',
    idea: 'Une main qui gagne rarement à l’abattage n’a presque rien à perdre à miser. Le meilleur bluff bloque les mains qui paieraient.',
  },
  'bluff-catch': {
    name: 'Attraper un bluff',
    idea: 'Votre main ne bat que les bluffs. Il suffit qu’ils soient assez nombreux pour la cote offerte, et vos cartes en retirent peut-être.',
  },
  taille: {
    name: 'Choisir la taille',
    idea: 'Une grosse mise demande une range de mains très fortes et de bluffs. Une petite mise se fait payer par davantage de mains.',
  },
  trois: {
    name: 'Rivière à trois joueurs',
    idea: 'Avec deux adversaires, l’un des deux a plus souvent une bonne main. Il faut bluffer moins, et demander plus à une main pour miser ou payer. Approximation, sans effet sur vos statistiques.',
  },
};

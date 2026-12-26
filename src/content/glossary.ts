import type { LessonId } from './catalog.ts';

export interface Term {
  term: string;
  /** Autres noms, dont les termes anglais courants. */
  also?: string[];
  text: string;
  lesson?: LessonId;
}

/** Définitions écrites pour ce projet, par ordre alphabétique. */
export const GLOSSARY: Term[] = [
  {
    term: 'Abattage',
    also: ['showdown'],
    text: 'Moment où les joueurs encore en jeu après la rivière montrent leurs cartes pour désigner le gagnant.',
    lesson: 'deroulement-d-une-main',
  },
  {
    term: 'Adversaire fictif',
    also: ['bot'],
    text: "Joueur géré par l'ordinateur. Tous les adversaires de cette application en sont.",
    lesson: 's-adapter-aux-profils',
  },
  {
    term: 'As haut',
    text: 'Main sans paire dont la plus haute carte est un as.',
    lesson: 'classement-des-mains',
  },
  {
    term: 'Assortie',
    also: ['suited'],
    text: 'Se dit de deux cartes privées de la même couleur. On écrit AKs.',
    lesson: 'lire-une-range',
  },
  {
    term: 'Attraper un bluff',
    also: ['bluff-catch'],
    text: "Suivre avec une main qui ne bat que les bluffs de l'adversaire.",
    lesson: 'attraper-un-bluff',
  },
  {
    term: 'Backdoor',
    also: ['tirage différé'],
    text: 'Tirage qui a besoin du turn et de la rivière pour se compléter.',
    lesson: 'outs-et-tirages',
  },
  {
    term: 'bb',
    also: ['grosse blinde'],
    text: 'Unité de compte : la valeur de la grosse blinde. Un tapis de 100 bb vaut cent fois cette mise.',
    lesson: 'deroulement-d-une-main',
  },
  {
    term: 'Blindes',
    also: ['blinds'],
    text: 'Deux mises obligatoires posées avant la distribution, qui créent un enjeu dans chaque main.',
    lesson: 'deroulement-d-une-main',
  },
  {
    term: 'Bloqueur',
    also: ['blocker'],
    text: "Carte que vous détenez et qui réduit le nombre de combinaisons possibles chez l'adversaire.",
    lesson: 'compter-les-combos',
  },
  {
    term: 'Bluff',
    text: 'Mise avec une main faible, qui gagne surtout si les adversaires se couchent.',
    lesson: 'bluffer',
  },
  {
    term: 'Bouton',
    also: ['BTN', 'dealer'],
    text: 'Place du donneur. Elle parle en dernier à partir du flop, ce qui en fait la meilleure position.',
    lesson: 'positions',
  },
  {
    term: 'Brelan',
    also: ['set', 'trips'],
    text: 'Trois cartes de même rang.',
    lesson: 'classement-des-mains',
  },
  {
    term: 'Charte',
    also: ['chart'],
    text: 'Tableau qui indique quelles mains jouer dans une situation donnée. Elle ne vaut que pour ses hypothèses : nombre de joueurs, tapis, tailles.',
    lesson: 'choisir-ses-mains',
  },
  { term: 'CO', also: ['cutoff'], text: 'Place juste avant le bouton.', lesson: 'positions' },
  {
    term: 'Combinaison',
    also: ['combo'],
    text: 'Un couple précis de deux cartes. AK existe en 16 combinaisons, une paire en 6.',
    lesson: 'compter-les-combos',
  },
  {
    term: 'Connecteurs',
    text: 'Deux cartes de rangs voisins, comme 8 et 7.',
    lesson: 'choisir-ses-mains',
  },
  {
    term: 'Cote du pot',
    also: ['pot odds'],
    text: 'Rapport entre ce que vous devez payer et ce que vous pouvez gagner. Elle donne l’équité minimale pour suivre.',
    lesson: 'cote-du-pot',
  },
  {
    term: 'Cote implicite',
    also: ['implied odds'],
    text: 'Gains supplémentaires espérés aux tours suivants si votre tirage se complète.',
    lesson: 'cote-implicite',
  },
  {
    term: 'Cote implicite inversée',
    also: ['reverse implied odds'],
    text: 'Pertes supplémentaires à craindre quand vous touchez une main qui reste battue.',
    lesson: 'cote-implicite',
  },
  {
    term: 'Couleur',
    also: ['flush'],
    text: 'Cinq cartes de la même enseigne. Désigne aussi l’enseigne elle-même : pique, cœur, carreau, trèfle.',
    lesson: 'classement-des-mains',
  },
  {
    term: 'Dépareillée',
    also: ['offsuit'],
    text: 'Se dit de deux cartes privées de couleurs différentes. On écrit AKo.',
    lesson: 'lire-une-range',
  },
  {
    term: 'Équilibre',
    also: ['GTO', 'Nash'],
    text: 'Ensemble de stratégies où aucun joueur ne gagne à changer la sienne seul. Ici, les solveurs et les puzzles s’en approchent ; les chartes et les conseils à la table restent des règles simples.',
    lesson: 'jouer-un-tapis-court',
  },
  {
    term: 'Équité',
    also: ['equity'],
    text: 'Part du pot que votre main gagnerait en moyenne si toutes les cartes restantes étaient distribuées sans autre mise.',
    lesson: 'equite',
  },
  {
    term: 'Équité de fold',
    also: ['fold equity'],
    text: "Valeur que votre mise tire de la probabilité que l'adversaire se couche.",
    lesson: 'bluffer',
  },
  {
    term: 'EV',
    also: ['espérance de gain', 'expected value'],
    text: 'Gain moyen d’une action si la même situation se répétait un grand nombre de fois, en bb. L’écart entre deux actions dit ce que coûte la moins bonne.',
  },
  {
    term: 'Flop',
    text: 'Les trois premières cartes communes, distribuées ensemble.',
    lesson: 'deroulement-d-une-main',
  },
  {
    term: 'Full',
    also: ['full house'],
    text: 'Un brelan et une paire.',
    lesson: 'classement-des-mains',
  },
  {
    term: 'Grosse blinde',
    also: ['BB', 'big blind'],
    text: 'Place à deux sièges à gauche du bouton, qui mise 1 bb avant la distribution.',
    lesson: 'defendre-sa-blinde',
  },
  { term: 'HJ', also: ['hijack'], text: 'Place deux sièges avant le bouton.', lesson: 'positions' },
  {
    term: 'Hors de position',
    also: ['OOP'],
    text: 'Parler avant son adversaire aux tours qui suivent le flop.',
    lesson: 'positions',
  },
  {
    term: 'ICM',
    text: 'Modèle qui convertit les tapis d’un tournoi en part théorique des prix. Il explique la prudence près des places payées.',
    lesson: 'theorie-des-tournois',
  },
  {
    term: 'Kicker',
    text: 'Carte qui départage deux mains de même catégorie.',
    lesson: 'classement-des-mains',
  },
  {
    term: 'LJ',
    also: ['lojack'],
    text: 'Place trois sièges avant le bouton, aux tables de sept joueurs et plus.',
    lesson: 'positions',
  },
  {
    term: 'MDF',
    also: ['fréquence minimale de défense'],
    text: 'Part de sa range qu’il faut continuer pour qu’un bluff adverse ne soit pas rentable d’office : pot divisé par pot plus mise.',
    lesson: 'attraper-un-bluff',
  },
  {
    term: 'Mise de continuation',
    also: ['c-bet'],
    text: 'Mise au flop du joueur qui a relancé en dernier avant le flop.',
    lesson: 'mise-de-continuation',
  },
  {
    term: 'MP',
    also: ['middle position'],
    text: 'Place quatre sièges avant le bouton, aux tables de huit et neuf joueurs.',
    lesson: 'positions',
  },
  {
    term: 'Nuts',
    also: ['max'],
    text: 'La meilleure main possible sur un tableau donné.',
    lesson: 'textures-de-flop',
  },
  {
    term: 'Outs',
    text: 'Cartes restantes qui améliorent votre main au point de la rendre probablement gagnante.',
    lesson: 'outs-et-tirages',
  },
  {
    term: 'Ouverture',
    also: ['open'],
    text: 'Première relance avant le flop, quand personne n’a encore misé au-delà des blindes.',
    lesson: 'choisir-ses-mains',
  },
  {
    term: 'Parole',
    also: ['check'],
    text: 'Passer son tour sans miser, possible seulement si personne n’a misé.',
    lesson: 'actions-et-relances',
  },
  {
    term: 'Petite blinde',
    also: ['SB', 'small blind'],
    text: 'Place juste à gauche du bouton, qui mise 0,5 bb avant la distribution.',
    lesson: 'positions',
  },
  {
    term: 'Polarisée',
    text: 'Range composée de mains très fortes et de bluffs, avec peu de mains moyennes.',
    lesson: 'taille-des-mises',
  },
  {
    term: 'Position',
    text: 'Place autour de la table par rapport au bouton. Parler après son adversaire est un avantage.',
    lesson: 'positions',
  },
  {
    term: 'Pot annexe',
    also: ['side pot'],
    text: 'Pot séparé formé quand un joueur est à tapis et que les autres continuent à miser. Le joueur à tapis ne peut pas le gagner.',
    lesson: 'actions-et-relances',
  },
  {
    term: 'Quinte',
    also: ['straight'],
    text: 'Cinq cartes de rangs qui se suivent. L’as compte aussi pour 1, dans A-2-3-4-5.',
    lesson: 'classement-des-mains',
  },
  {
    term: 'Range',
    also: ['éventail'],
    text: 'Ensemble des mains qu’un joueur peut avoir dans une situation donnée.',
    lesson: 'lire-une-range',
  },
  {
    term: 'Rapport tapis/pot',
    also: ['SPR'],
    text: 'Tapis effectif divisé par le pot au début du flop. Plus il est bas, plus vite on engage tout.',
    lesson: 'rapport-tapis-pot',
  },
  {
    term: 'Rivière',
    also: ['river'],
    text: 'Cinquième et dernière carte commune.',
    lesson: 'turn-et-riviere',
  },
  {
    term: 'Sous-paire',
    text: 'Paire en main plus basse que la plus haute carte du tableau.',
    lesson: 'classement-des-mains',
  },
  {
    term: 'Sur-relance',
    also: ['3-bet', '4-bet'],
    text: 'Relance d’une relance. Avant le flop, la grosse blinde compte comme première mise, d’où le nom de 3-bet. La relance suivante est un 4-bet.',
    lesson: 'sur-relancer',
  },
  {
    term: 'Surpaire',
    also: ['overpair'],
    text: 'Paire en main plus haute que toutes les cartes du tableau.',
    lesson: 'rapport-tapis-pot',
  },
  {
    term: 'Tableau',
    also: ['board'],
    text: 'Les cartes communes posées au milieu de la table.',
    lesson: 'deroulement-d-une-main',
  },
  {
    term: 'Tapis',
    also: ['stack', 'all-in'],
    text: 'Ce dont un joueur dispose dans la main en cours. « Mettre à tapis » : tout engager.',
    lesson: 'actions-et-relances',
  },
  {
    term: 'Tapis effectif',
    text: 'Le plus petit des tapis en jeu : c’est le maximum que l’un peut perdre contre l’autre.',
    lesson: 'rapport-tapis-pot',
  },
  {
    term: 'Tapis ou fold',
    also: ['push/fold'],
    text: 'Stratégie de tapis court : avant le flop, on met tout ou on se couche.',
    lesson: 'jouer-un-tapis-court',
  },
  {
    term: 'Texture',
    text: 'Caractère d’un tableau. Il est sec s’il offre peu de tirages, connecté ou humide s’il en offre beaucoup.',
    lesson: 'textures-de-flop',
  },
  {
    term: 'Tirage',
    also: ['draw'],
    text: 'Main incomplète qu’une carte peut transformer en quinte ou en couleur.',
    lesson: 'outs-et-tirages',
  },
  {
    term: 'Tirage ventral',
    also: ['gutshot'],
    text: 'Tirage quinte qu’un seul rang complète, soit 4 outs.',
    lesson: 'outs-et-tirages',
  },
  {
    term: 'Top paire',
    text: 'Paire formée avec la plus haute carte du tableau.',
    lesson: 'miser-pour-la-valeur',
  },
  { term: 'Turn', text: 'Quatrième carte commune.', lesson: 'turn-et-riviere' },
  {
    term: 'UTG',
    also: ['under the gun'],
    text: 'Premier joueur à parler avant le flop. La place qui demande les mains les plus solides.',
    lesson: 'positions',
  },
  {
    term: 'UTG+1',
    text: 'Deuxième joueur à parler avant le flop, aux tables de neuf.',
    lesson: 'positions',
  },
  {
    term: 'Valeur',
    also: ['value bet'],
    text: 'Miser pour la valeur : miser en espérant être payé par des mains moins bonnes.',
    lesson: 'miser-pour-la-valeur',
  },
  {
    term: 'Vol des blindes',
    also: ['steal'],
    text: 'Ouverture depuis le CO, le bouton ou la petite blinde, qui gagne souvent les blindes sans voir de flop.',
    lesson: 'defendre-sa-blinde',
  },
];

/** Entrée qui explique un sigle, sous son nom ou parmi ses autres noms. */
export const termFor = (sigle: string): Term | undefined =>
  GLOSSARY.find((g) => g.term === sigle || g.also?.includes(sigle));

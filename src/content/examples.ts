import { parseHandText, type TextHand } from '../domain/text.ts';
import type { HandRecord } from '../domain/record.ts';

/** Main d'exemple commentée. Toutes ont été inventées pour ce projet : aucune ne vient d'une partie réelle. */
export interface ExampleHand {
  id: string;
  hand: TextHand;
  /** Commentaires par numéro d'action (à partir de 0), du point de vue du héros. */
  comments: Record<number, string>;
}

const example = (id: string, text: string, comments: Record<number, string>): ExampleHand => ({
  id,
  hand: parseHandText(text),
  comments,
});

export const EXAMPLES: ExampleHand[] = [
  example(
    'valeur-trois-rues',
    `Titre : Trois mises pour la valeur
Héros : BTN AsKd
Adversaire : BB KhTh
Tableau : Kc 7d 2s 5h 9c
Actions : f f f r2.5 f c / x b1.8 c / x b6 c / x b15 c
Notes : Une paire maximale avec le meilleur kicker, contre un seul joueur, sur un tableau sec.`,
    {
      3: 'As-roi ouvre depuis toutes les places.',
      7: 'Tableau sec : une petite mise suffit, les rois et les sept paient déjà.',
      10: 'La blanche ne change rien. La mise grossit, car les rois plus faibles paient encore.',
      13: 'Aucun tirage n’est rentré. Un roi plus faible paie souvent une dernière fois.',
    },
  ),
  example(
    'abandon-discipline',
    `Titre : Se coucher avec une belle paire
Héros : CO QsQd
Adversaire : BB 8c7c
Tableau : 9c 6h Ts 8s
Actions : f f r2.5 f f c / x b3.5 r12 c / b24 f
Notes : Une surpaire perd vite sa valeur quand le tableau relie tout ce que l’adversaire peut avoir.`,
    {
      2: 'Ouverture évidente.',
      7: 'Le tableau offre beaucoup de tirages : la mise prend de la valeur et fait payer les tirages.',
      9: 'La relance représente des quintes, des brelans, mais aussi des tirages. Payer une fois se défend.',
      11: 'Le huit complète la quinte de tous les sept. Une deuxième grosse mise contient désormais peu de mains que vous battez.',
    },
  ),
  example(
    'semi-bluff-turn',
    `Titre : Le semi-bluff qui se complète
Héros : BTN Jh9h
Adversaire : BB KsQc
Tableau : Kh 8h 3c 7d 2h
Actions : f f f r2.5 f c / x b1.8 c / x b7 c / x b18 c
Notes : Au turn, neuf cœurs et trois dix font douze cartes utiles.`,
    {
      3: 'Valet-neuf assortis ouvre depuis le bouton.',
      7: 'Tirage couleur et initiative : la mise peut gagner tout de suite.',
      10: 'Le sept ajoute un tirage quinte par le ventre. Douze cartes complètent la main, sur 46.',
      13: 'La couleur est rentrée. Miser gros : un roi paie encore, et il a peu de raisons de vous croire.',
    },
  ),
  example(
    'cote-du-pot-river',
    `Titre : Payer sans aimer sa main
Héros : BB QcJc
Adversaire : BTN 7s6s
Tableau : Qs 8d 3s Kd 2h
Actions : f f f r2.5 f c / x b3.5 c / x b8 c / x b12 c
Notes : La question n’est pas « suis-je devant ? », mais « le suis-je assez souvent pour ce prix ? »`,
    {
      5: 'Dame-valet assortis : la charte sur-relance ou paie. Payer garde le pot petit.',
      8: 'Top paire : payer est naturel.',
      11: 'Le roi fait peur, mais les tirages à pique et les quintes ventrales misent encore.',
      14: 'Il faut 12 bb pour un total de 52 bb, soit 23 % d’équité. Les tirages manqués suffisent à atteindre ce chiffre.',
    },
  ),
  example(
    'tapis-court-bouton',
    `Titre : Dix blindes en tête-à-tête
Joueurs : 2
Tapis : 10
Héros : BTN Kd5s
Adversaire : BB Ah8c
Tableau : 5c Jd 9h 3s 2c
Actions : r10 c
Notes : Le résultat ne dit rien de la décision. À cette profondeur, l’équilibre met roi-cinq à tapis.`,
    {
      0: 'La grosse blinde ne suit qu’avec un peu plus d’une main sur trois. Le reste du temps, vous gagnez les blindes.',
    },
  ),
  example(
    'pot-a-trois',
    `Titre : À trois, la prudence paie
Héros : HJ AcKh
Adversaire : BTN KdJc
Adversaire : BB QdJd
Tableau : 8d 5d Ks Td 4c
Actions : f r2.5 f c f c / x b4 c c / x x b14 r45 f f
Notes : Contre deux joueurs, une seule paire supporte moins de mises.`,
    {
      1: 'Ouverture normale.',
      7: 'Top paire contre deux joueurs, avec des tirages possibles : une mise de la moitié du pot fait payer les carreaux.',
      11: 'Le troisième carreau arrive et deux joueurs ont payé. La parole limite les dégâts.',
      14: 'Une mise, puis une relance, avec trois carreaux au tableau : votre paire est presque toujours battue.',
    },
  ),
];

export const exampleById = (id: string): ExampleHand | undefined =>
  EXAMPLES.find((e) => e.id === id);

/** Noms affichés : la position, faute de vrais joueurs. */
export function toRecord(
  hand: TextHand,
  meta: {
    id: string;
    createdAt: number;
    source: HandRecord['source'];
    names: string[];
    tags?: string[];
  },
): HandRecord {
  return {
    schema: 1,
    id: meta.id,
    createdAt: meta.createdAt,
    source: meta.source,
    title: hand.title,
    hero: hand.hero,
    names: meta.names,
    setup: hand.setup,
    actions: hand.actions,
    tags: meta.tags ?? [],
    notes: hand.notes,
  };
}

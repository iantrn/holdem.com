import { cardsToString, parseCards } from './cards.ts';
import { positionOf, type Action } from './hand.ts';
import { formatLine, parseLine, RecordError, type HandSetup } from './record.ts';

/**
 * Format texte des mains, version 1. Documenté dans docs/product/FORMAT-MAINS.md.
 * Une ligne « Clé : valeur » par information, `#` pour un commentaire.
 */
export interface TextHand {
  title: string;
  hero: number;
  setup: HandSetup;
  actions: Action[];
  notes: string;
}

export const TEXT_EXAMPLE = `Titre : Tirage couleur en grosse blinde
Joueurs : 6
Tapis : 100
Héros : BB Ah9h
Adversaire : BTN KsQd
Tableau : 8h 4h Kc 2s 5h
Actions : f f f r2.5 f c / x b2.75 c / x x / b6 c
Notes : Payer était-il rentable au flop ?`;

const KEYS = ['titre', 'joueurs', 'tapis', 'heros', 'adversaire', 'tableau', 'actions', 'notes'];
const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();

const BB = 100;

function amount(text: string, what: string): number {
  const match = /^(\d+(?:[.,]\d+)?)(?:\s*bb)?$/i.exec(text.trim());
  if (!match) throw new RecordError(`${what} : montant illisible « ${text.trim()} »`);
  return Math.round(Number(match[1].replace(',', '.')) * BB);
}

export function parseHandText(source: string): TextHand {
  const fields = new Map<string, string[]>();
  let current = '';
  for (const [i, raw] of source.split(/\r?\n/).entries()) {
    const match = /^\s*([\p{L}]+)\s*:(.*)$/u.exec(raw);
    const key = match ? plain(match[1]) : '';
    if (match && KEYS.includes(key)) {
      current = key;
      fields.set(key, [...(fields.get(key) ?? []), match[2].trim()]);
      continue;
    }
    if (current !== 'notes' && (!raw.trim() || raw.trim().startsWith('#'))) continue;
    // Les notes et les actions peuvent continuer sur les lignes suivantes.
    const list = fields.get(current);
    if (!list || (current !== 'notes' && current !== 'actions'))
      throw new RecordError(`Ligne ${i + 1} non comprise : « ${raw.trim().slice(0, 60)} »`);
    list[list.length - 1] += (current === 'notes' ? '\n' : ' ') + raw.trim();
  }
  const one = (key: string): string => {
    const list = fields.get(key) ?? [];
    if (list.length > 1) throw new RecordError(`« ${key} » apparaît plusieurs fois`);
    return list[0] ?? '';
  };

  const count = one('joueurs') || '6';
  if (!/^[2-6]$/.test(count)) throw new RecordError('Joueurs : indiquez un nombre de 2 à 6');
  const seats = Number(count);
  const names = Array.from({ length: seats }, (_, i) => positionOf(i, 0, seats) as string);
  const seatOf = (name: string): number => {
    const seat = names.indexOf(name.toUpperCase());
    if (seat < 0)
      throw new RecordError(
        `Position « ${name} » inconnue à ${seats} joueurs (${names.join(', ')})`,
      );
    return seat;
  };

  const stacks = new Array<number>(seats).fill(100 * BB);
  for (const part of one('tapis')
    .split(/[,;](?!\d)/)
    .map((p) => p.trim())
    .filter(Boolean)) {
    const match = /^([a-z]+)\s+(.+)$/i.exec(part);
    if (match && names.includes(match[1].toUpperCase()))
      stacks[seatOf(match[1])] = amount(match[2], 'Tapis');
    else stacks.fill(amount(part, 'Tapis'));
  }

  const holes = new Array<string | null>(seats).fill(null);
  const player = (text: string, what: string): number => {
    const [name = '', ...cards] = text.split(/\s+/);
    const seat = seatOf(name);
    if (holes[seat] !== null) throw new RecordError(`${what} : ${names[seat]} est déjà décrit`);
    const list = parseCards(cards.join(''));
    if (list.length && list.length !== 2)
      throw new RecordError(`${what} : une main compte deux cartes`);
    if (list.length) holes[seat] = cardsToString(list);
    return seat;
  };
  if (!fields.has('heros')) throw new RecordError('Ligne « Héros » manquante');
  const hero = player(one('heros'), 'Héros');
  for (const rival of fields.get('adversaire') ?? []) player(rival, 'Adversaire');

  const setup: HandSetup = {
    button: 0,
    smallBlind: BB / 2,
    bigBlind: BB,
    stacks,
    holes,
    board: cardsToString(parseCards(one('tableau'))),
  };
  const actions = parseLine(setup, one('actions').replace(/(\d),(\d)/g, '$1.$2'));
  return { title: one('titre'), hero, setup, actions, notes: one('notes') };
}

const fr = (x: number): string => String(x / BB).replace('.', ',');

/** Inverse de parseHandText. Les places sont décalées pour que le bouton soit la première. */
export function formatHandText(hand: TextHand): string {
  const { setup, actions, hero, title, notes } = hand;
  const seats = setup.stacks.length;
  const order = Array.from({ length: seats }, (_, i) => (setup.button + i) % seats);
  const name = (seat: number) => positionOf(seat, setup.button, seats);
  // Montants ramenés à la convention du format : 1 bb = 100.
  const scale = BB / setup.bigBlind;
  const stacks = setup.stacks.map((s) => Math.round(s * scale));
  const same = stacks.every((s) => s === stacks[0]);
  const lines = [
    `Titre : ${title.replace(/\s+/g, ' ')}`,
    `Joueurs : ${seats}`,
    `Tapis : ${same ? fr(stacks[0]) : order.map((i) => `${name(i)} ${fr(stacks[i])}`).join('; ')}`,
    `Héros : ${name(hero)} ${setup.holes[hero] ?? ''}`.trimEnd(),
  ];
  for (const i of order)
    if (i !== hero && setup.holes[i]) lines.push(`Adversaire : ${name(i)} ${setup.holes[i]}`);
  if (setup.board) lines.push(`Tableau : ${setup.board.match(/../g)!.join(' ')}`);
  lines.push(`Actions : ${formatLine(setup, actions)}`);
  if (notes) {
    // Une ligne de notes qui ressemble à un séparateur ou à un champ serait mal relue : elle est marquée.
    const special = (l: string) =>
      /^\s*-{3,}\s*$/.test(l) || KEYS.includes(plain(/^\s*(\p{L}+)\s*:/u.exec(l)?.[1] ?? ''));
    const safe = notes.split('\n').map((l, i) => (i > 0 && special(l) ? `* ${l.trim()}` : l));
    lines.push(`Notes : ${safe.join('\n')}`);
  }
  return lines.join('\n');
}

/** Sépare un fichier qui contient plusieurs mains, délimitées par une ligne de tirets. */
export const splitHands = (source: string): string[] =>
  source
    .split('\n')
    .reduce<string[][]>(
      (parts, line) => {
        if (/^-{3,}$/.test(line.trim())) parts.push([]);
        else parts[parts.length - 1].push(line);
        return parts;
      },
      [[]],
    )
    .map((lines) => lines.join('\n').trim())
    .filter(Boolean);

/** Réunit plusieurs mains en un texte que `splitHands` sait relire. */
export const joinHands = (hands: readonly string[]): string => hands.join('\n\n---\n\n') + '\n';

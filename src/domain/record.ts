import { cardsToString, parseCards } from './cards.ts';
import {
  applyAction,
  startHand,
  type Action,
  type HandConfig,
  type HandState,
  type Hole,
  type Street,
} from './hand.ts';

/** Description textuelle et versionnée d'une main ou d'un début de main. */
export interface HandSetup {
  button: number;
  smallBlind: number;
  bigBlind: number;
  stacks: number[];
  /** « AsKd », ou null si inconnue. */
  holes: (string | null)[];
  board: string;
}

export const RECORD_SCHEMA = 1;
export type RecordSource = 'bot' | 'manual' | 'import' | 'example';

export interface HandRecord {
  schema: typeof RECORD_SCHEMA;
  id: string;
  createdAt: number;
  source: RecordSource;
  title: string;
  hero: number;
  names: string[];
  setup: HandSetup;
  actions: Action[];
  tags: string[];
  notes: string;
}

export class RecordError extends Error {
  override name = 'RecordError';
}

export function toConfig(setup: HandSetup): HandConfig {
  return {
    button: setup.button,
    smallBlind: setup.smallBlind,
    bigBlind: setup.bigBlind,
    stacks: [...setup.stacks],
    holes: setup.holes.map((h) => {
      if (h === null) return null;
      const cards = parseCards(h);
      if (cards.length !== 2) throw new RangeError(`Une main compte deux cartes : « ${h} »`);
      return cards as unknown as Hole;
    }),
    runout: parseCards(setup.board),
  };
}

export const fromConfig = (c: HandConfig): HandSetup => ({
  button: c.button,
  smallBlind: c.smallBlind,
  bigBlind: c.bigBlind,
  stacks: [...c.stacks],
  holes: c.holes.map((h) => (h ? cardsToString(h) : null)),
  board: cardsToString(c.runout),
});

/** Tous les états de la main : départ, puis un état par action. */
export function replay(setup: HandSetup, actions: readonly Action[]): HandState[] {
  const states = [startHand(toConfig(setup))];
  actions.forEach((action, i) => {
    try {
      states.push(applyAction(states.at(-1)!, action));
    } catch (e) {
      throw new RecordError(`Action ${i + 1} : ${(e as Error).message}`);
    }
  });
  return states;
}

export const actionsOf = (state: HandState): Action[] =>
  state.log.map((e) =>
    e.type === 'bet' || e.type === 'raise' ? { type: e.type, to: e.to } : { type: e.type },
  );

const LETTERS: Record<string, Action['type']> = {
  f: 'fold',
  x: 'check',
  c: 'call',
  b: 'bet',
  r: 'raise',
};

/**
 * Notation compacte : f (se couche), x (parole), c (suit), b3 (mise 3 bb), r7.5 (relance à 7,5 bb).
 * « / » sépare les rues et doit tomber au bon endroit.
 */
export function parseLine(setup: HandSetup, line: string): Action[] {
  const actions: Action[] = [];
  let state = startHand(toConfig(setup));
  let street: Street = state.street;
  for (const token of line.split(/\s+/).filter(Boolean)) {
    if (token === '/') {
      if (state.street === street)
        throw new RecordError(`« / » mal placé après ${actions.length} actions`);
      street = state.street;
      continue;
    }
    if (state.street !== street) throw new RecordError(`« / » attendu avant « ${token} »`);
    const type = LETTERS[token[0]];
    if (!type) throw new RecordError(`Action inconnue : « ${token} »`);
    let action: Action;
    if (type === 'bet' || type === 'raise') {
      if (!/^\d+(\.\d+)?$/.test(token.slice(1)))
        throw new RecordError(`Montant invalide : « ${token} »`);
      action = { type, to: Math.round(Number(token.slice(1)) * setup.bigBlind) };
    } else {
      if (token.length > 1) throw new RecordError(`Action inconnue : « ${token} »`);
      action = { type };
    }
    try {
      state = applyAction(state, action);
    } catch (e) {
      throw new RecordError(
        `« ${token} » (action ${actions.length + 1}) : ${(e as Error).message}`,
      );
    }
    actions.push(action);
  }
  return actions;
}

/** Inverse de parseLine. */
export function formatLine(setup: HandSetup, actions: readonly Action[]): string {
  const letter = { fold: 'f', check: 'x', call: 'c', bet: 'b', raise: 'r' } as const;
  const states = replay(setup, actions);
  return actions
    .map((a, i) => {
      const text = letter[a.type] + ('to' in a ? String(a.to / setup.bigBlind) : '');
      const changes = i > 0 && states[i].street !== states[i - 1].street;
      return changes ? `/ ${text}` : text;
    })
    .join(' ');
}

const isObject = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' && x !== null && !Array.isArray(x);

/** Tableau sans trou : `every` et `map` ignorent les trous, qui passeraient sinon la validation. */
const dense = (x: unknown): x is unknown[] =>
  Array.isArray(x) && x.length <= 1000 && !Array.from(x).includes(undefined);

function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new RecordError(message);
}

/** Un identifiant sert aussi d'adresse : ni barre oblique, ni point d'interrogation, ni dièse. */
export const RECORD_ID = /^[\w:.-]{1,100}$/;

/** Valide une main venant de l'extérieur : forme, cartes, et actions rejouées dans le moteur. */
export function validateRecord(x: unknown): HandRecord {
  check(isObject(x), 'Main illisible');
  check(x.schema === RECORD_SCHEMA, 'Version de main non prise en charge');
  const text = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max;
  check(text(x.id, 100) && RECORD_ID.test(x.id), 'Identifiant invalide');
  check(typeof x.createdAt === 'number' && Math.abs(x.createdAt) <= 8.64e15, 'Date invalide');
  check(['bot', 'manual', 'import', 'example'].includes(x.source as string), 'Origine inconnue');
  check(text(x.title, 200), 'Titre invalide');
  check(text(x.notes, 20_000), 'Notes invalides');
  check(
    dense(x.tags) && x.tags.length <= 50 && x.tags.every((v) => text(v, 50)),
    'Étiquettes invalides',
  );
  const s = x.setup;
  check(isObject(s), 'Configuration manquante');
  check(dense(s.stacks) && s.stacks.every((v) => typeof v === 'number'), 'Tapis invalides');
  check(
    dense(s.holes) && s.holes.every((h) => h === null || text(h, 10)),
    'Cartes privées invalides',
  );
  check(text(s.board, 30), 'Tableau invalide');
  for (const key of ['button', 'smallBlind', 'bigBlind'] as const)
    check(typeof s[key] === 'number', `Champ ${key} invalide`);
  const seats = s.stacks.length;
  check(
    dense(x.names) && x.names.length === seats && x.names.every((v) => text(v, 60)),
    'Noms invalides',
  );
  check(
    Number.isInteger(x.hero) && (x.hero as number) >= 0 && (x.hero as number) < seats,
    'Place du héros invalide',
  );
  check(dense(x.actions) && x.actions.length <= 400, 'Actions invalides');
  // Tout l'affichage compte en centièmes de grosse blinde : les autres unités sont converties.
  const unit = s.bigBlind as number;
  const money = (v: number): number => {
    const scaled = (v * 100) / unit;
    check(
      unit > 0 && Number.isInteger(scaled),
      'Montants impossibles à convertir en grosses blindes',
    );
    return scaled;
  };
  const actions = x.actions.map((a, i): Action => {
    check(isObject(a), `Action ${i + 1} illisible`);
    if (a.type === 'bet' || a.type === 'raise') {
      check(typeof a.to === 'number', `Action ${i + 1} : montant manquant`);
      return { type: a.type, to: money(a.to) };
    }
    check(a.type === 'fold' || a.type === 'check' || a.type === 'call', `Action ${i + 1} inconnue`);
    return { type: a.type };
  });
  const setup: HandSetup = {
    button: s.button as number,
    smallBlind: money(s.smallBlind as number),
    bigBlind: 100,
    stacks: s.stacks.map(money),
    holes: [...s.holes],
    board: s.board,
  };
  try {
    replay(setup, actions);
  } catch (e) {
    throw new RecordError(`Main incohérente. ${(e as Error).message}`);
  }
  return {
    schema: RECORD_SCHEMA,
    id: x.id,
    createdAt: x.createdAt,
    source: x.source as RecordSource,
    title: x.title,
    hero: x.hero as number,
    names: [...x.names],
    setup,
    actions,
    tags: [...x.tags],
    notes: x.notes,
  };
}

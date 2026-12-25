import { cardsToString, parseCards } from './cards.ts';
import {
  legalActions,
  positionOf,
  potTotal,
  price,
  visibleBoard,
  type Action,
  type HandState,
  type LegalActions,
  type Position,
} from './hand.ts';
import { parseLine, replay, type HandSetup } from './record.ts';

export const SCENARIO_SCHEMA = 1;

export const CONCEPTS = [
  'ouverture',
  'defense-blindes',
  'sur-relance',
  'position',
  'cote-du-pot',
  'cote-implicite',
  'tirages',
  'valeur',
  'bluff',
  'bluff-catch',
  'mise-de-continuation',
  'texture',
  'taille-de-mise',
  'spr',
  'tapis-court',
] as const;
export type Concept = (typeof CONCEPTS)[number];

/** best : recommandée. ok : raisonnable. mistake : erreur sous les hypothèses énoncées. */
export type Verdict = 'best' | 'ok' | 'mistake';

export interface ScenarioOption {
  /** Notation compacte : f, x, c, b3, r9. */
  play: string;
  verdict: Verdict;
  why: string;
}

/** Point de décision. Donnée immuable : pot, rue et légalité sont recalculés par le moteur. */
export interface Scenario {
  schema: typeof SCENARIO_SCHEMA;
  id: string;
  title: string;
  difficulty: 1 | 2 | 3 | 4 | 5;
  concepts: Concept[];
  setup: HandSetup;
  hero: number;
  /** Actions jusqu'à la décision, en notation compacte. */
  line: string;
  /** Range adverse supposée, quand l'explication s'appuie sur une équité. */
  villain?: { seat: number; range: string; why: string } | undefined;
  /** Hypothèses propres à ce spot. */
  assumptions: string[];
  objective: string;
  options: ScenarioOption[];
  explanation: string;
  /** Leçons liées. */
  lessons: string[];
}

export interface ResolvedScenario {
  scenario: Scenario;
  state: HandState;
  states: HandState[];
  legal: LegalActions;
  position: Position;
  options: { action: Action; option: ScenarioOption }[];
  pot: number;
  /** Pot que le héros peut disputer s'il suit. Égal à `pot` sauf si son tapis est le plus court. */
  contestedPot: number;
  toCall: number;
  /** Équité nécessaire pour suivre, null si rien à suivre. */
  requiredEquity: number | null;
}

export class ScenarioError extends Error {
  override name = 'ScenarioError';
}

const VERDICTS: readonly Verdict[] = ['best', 'ok', 'mistake'];

/** Rejoue le scénario et refuse toute donnée incohérente. */
export function resolveScenario(s: Scenario): ResolvedScenario {
  const fail = (message: string): never => {
    throw new ScenarioError(`${s.id} : ${message}`);
  };
  if (s.schema !== SCENARIO_SCHEMA) fail(`version ${String(s.schema)} non prise en charge`);
  try {
    const actions = parseLine(s.setup, s.line);
    const states = replay(s.setup, actions);
    const state = states.at(-1)!;
    const legal = legalActions(state);
    if (!legal || legal.seat !== s.hero) return fail("ce n'est pas au héros de parler");
    if (!s.setup.holes[s.hero]) fail('les cartes du héros sont inconnues');
    if (s.setup.holes.some((h, i) => h !== null && i !== s.hero))
      fail('les cartes adverses doivent rester inconnues');
    if (cardsToString(visibleBoard(state)) !== cardsToString(parseCards(s.setup.board)))
      fail('le tableau dépasse la rue de la décision');
    if (s.villain && (s.villain.seat === s.hero || state.folded[s.villain.seat] !== false))
      fail("la range adverse vise une place qui n'est plus dans le coup");
    if (s.options.length < 2) fail('il faut au moins deux options');
    if (!s.options.some((o) => o.verdict === 'best')) fail('aucune option recommandée');
    const line = s.line.trim().replace(/\s*\/$/, '') + (needsSlash(states) ? ' /' : '');
    const options = s.options.map((option) => {
      if (!VERDICTS.includes(option.verdict)) fail(`verdict inconnu : ${String(option.verdict)}`);
      const played = parseLine(s.setup, `${line} ${option.play}`);
      if (played.length !== actions.length + 1)
        fail(`« ${option.play} » doit décrire une seule action`);
      return { action: played.at(-1)!, option };
    });
    if (new Set(options.map((o) => JSON.stringify(o.action))).size !== options.length)
      fail('option en double');
    if (!s.concepts.length || s.concepts.some((c) => !CONCEPTS.includes(c)))
      fail('thème absent ou inconnu');
    if (![1, 2, 3, 4, 5].includes(s.difficulty)) fail('difficulté invalide');
    if (![s.title, s.objective, s.explanation, ...s.options.map((o) => o.why)].every(Boolean))
      fail('texte manquant');
    const pot = potTotal(state);
    const toCall = legal.callAmount;
    const contested = price(state, s.hero, toCall);
    return {
      scenario: s,
      state,
      states,
      legal,
      position: positionOf(s.hero, s.setup.button, s.setup.stacks.length),
      options,
      pot,
      contestedPot: toCall ? contested.pot : pot,
      toCall,
      requiredEquity: toCall ? contested.equity : null,
    };
  } catch (e) {
    if (e instanceof ScenarioError) throw e;
    return fail((e as Error).message);
  }
}

/** Vrai si la décision ouvre une nouvelle rue : la notation attend alors un « / ». */
function needsSlash(states: HandState[]): boolean {
  return states.length > 1 && states.at(-1)!.street !== states.at(-2)!.street;
}

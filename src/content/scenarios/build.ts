import type { Concept, Scenario, ScenarioOption, Verdict } from '../../domain/scenario.ts';
import type { LessonId } from '../catalog.ts';

export interface SpotInput {
  id: string;
  title: string;
  difficulty: Scenario['difficulty'];
  concepts: Concept[];
  /** Cartes du héros. */
  hole: string;
  /** Place du héros. Le bouton est toujours la place 0 : 0 BTN, 1 SB, 2 BB, 3 UTG, 4 HJ, 5 CO. */
  hero: number;
  /** Tapis en bb, 100 par défaut pour tous. */
  stacks?: number[];
  /** Nombre de joueurs, 6 par défaut. À deux : 0 BTN (petite blinde), 1 BB. */
  seats?: number;
  board?: string;
  line: string;
  villain?: Scenario['villain'];
  assumptions?: string[];
  objective: string;
  options: [play: string, verdict: Verdict, why: string][];
  explanation: string;
  lessons: LessonId[];
}

/** Complète un spot avec les conventions communes : blindes 0,5/1 bb, bouton en place 0. */
export function spot(s: SpotInput): Scenario {
  const seats = s.seats ?? s.stacks?.length ?? 6;
  return {
    schema: 1,
    id: s.id,
    title: s.title,
    difficulty: s.difficulty,
    concepts: s.concepts,
    setup: {
      button: 0,
      smallBlind: 50,
      bigBlind: 100,
      stacks: (s.stacks ?? new Array<number>(seats).fill(100)).map((x) => Math.round(x * 100)),
      holes: Array.from({ length: seats }, (_, i) => (i === s.hero ? s.hole : null)),
      board: s.board ?? '',
    },
    hero: s.hero,
    line: s.line,
    villain: s.villain,
    assumptions: s.assumptions ?? [],
    objective: s.objective,
    options: s.options.map(([play, verdict, why]): ScenarioOption => ({ play, verdict, why })),
    explanation: s.explanation,
    lessons: s.lessons,
  };
}

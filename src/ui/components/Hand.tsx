import type { Card } from '../../domain/cards.ts';
import type { Question } from '../../training/question.ts';
import { Cards } from './Card.tsx';

/** Les deux cartes du héros, posées devant un titre. Une question sans main n'en montre pas. */
export function QuestionHand({ question }: { question: Question }) {
  const { scenario, hole } = question;
  const cards: readonly Card[] | string | null | undefined =
    scenario?.setup.holes[scenario.hero] ?? hole;
  return cards ? <Cards cards={cards} size="s" held /> : null;
}

/** Le tableau d'une question courte, sans quoi son titre ne dit pas laquelle c'est. */
export function QuestionBoard({ question }: { question: Question }) {
  return question.scenario || !question.board ? null : <Cards cards={question.board} size="s" />;
}

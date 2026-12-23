import type { Lesson, LessonBlock } from './types.ts';

export interface LessonStep {
  title: string;
  blocks: LessonBlock[];
}

/** Une introduction plus courte que cela est réunie à la partie qui suit. */
const SHORT_INTRO = 3;

/** Découpe une leçon en parties, une par titre. Le quiz n'en fait pas partie. */
export function lessonSteps(lesson: Lesson): LessonStep[] {
  const steps: LessonStep[] = [{ title: '', blocks: [] }];
  for (const block of lesson.blocks) {
    if (block.type === 'title') steps.push({ title: block.text, blocks: [] });
    else steps[steps.length - 1].blocks.push(block);
  }
  const [intro, first, ...rest] = steps;
  if (first && intro.blocks.length < SHORT_INTRO)
    return [{ title: first.title, blocks: [...intro.blocks, ...first.blocks] }, ...rest];
  return [{ ...intro, title: lesson.title }, ...steps.slice(1)];
}

/** Texte complet d'une leçon, pour la recherche. */
export function lessonText(lesson: Lesson): string {
  const parts = [lesson.title, lesson.summary];
  for (const b of lesson.blocks) {
    if (b.type === 'list') parts.push(...b.items);
    else if (b.type === 'check') parts.push(b.question.prompt, b.question.why);
    else if (b.type === 'cards' || b.type === 'range') parts.push(b.caption);
    else if (b.type === 'table') parts.push(b.caption, ...b.head, ...b.rows.flat());
    else parts.push(b.text);
  }
  return parts.join(' ');
}

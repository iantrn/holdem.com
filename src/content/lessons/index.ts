import type { Course, Lesson } from '../types.ts';
import { APPROFONDIR } from './approfondir.ts';
import { BASES } from './bases.ts';
import { CALCULS } from './calculs.ts';
import { POSTFLOP } from './postflop.ts';
import { PREFLOP } from './preflop.ts';

export const COURSES: Course[] = [BASES, PREFLOP, CALCULS, POSTFLOP, APPROFONDIR];
export const LESSONS: Lesson[] = COURSES.flatMap((c) => c.lessons);
export const lessonById = (id: string): Lesson | undefined => LESSONS.find((l) => l.id === id);
export const courseOf = (lessonId: string): Course | undefined =>
  COURSES.find((c) => c.lessons.some((l) => l.id === lessonId));

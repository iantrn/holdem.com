import type { Course, Lesson } from '../types.ts';
import { CALCULS } from './calculs.ts';

export const COURSES: Course[] = [CALCULS];
export const LESSONS: Lesson[] = COURSES.flatMap((c) => c.lessons);
export const lessonById = (id: string): Lesson | undefined => LESSONS.find((l) => l.id === id);
export const courseOf = (lessonId: string): Course | undefined =>
  COURSES.find((c) => c.lessons.some((l) => l.id === lessonId));

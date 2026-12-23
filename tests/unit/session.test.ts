import { describe, expect, it } from 'vitest';
import { generateQuestion } from '../../src/training/generators.ts';
import { recapOf, type Answered } from '../../src/training/session.ts';

const answer = (
  kind: Parameters<typeof generateQuestion>[0],
  seed: string,
  verdict: 'best' | 'mistake',
): Answered => {
  const question = generateQuestion(kind, seed);
  return { question, choice: question.choices.findIndex((c) => c.verdict === verdict) };
};

describe('bilan de séance', () => {
  it('compte le score, liste les questions ratées et classe les thèmes', () => {
    const answers = [
      answer('outs', 'a', 'mistake'),
      answer('cote', 'a', 'mistake'),
      answer('abattage', 'a', 'best'),
      answer('cote', 'b', 'mistake'),
      answer('outs', 'b', 'best'),
    ];
    const recap = recapOf(answers);
    expect([recap.good, recap.done]).toEqual([2, 5]);
    expect(recap.missed.map((q) => q.id)).toEqual(['gen:outs:a', 'gen:cote:a', 'gen:cote:b']);
    expect(recap.toWork).toEqual(['cote-du-pot', 'tirages']);
  });

  it('ne repose qu’une fois une question ratée deux fois', () => {
    const twice = [answer('cote', 'a', 'mistake'), answer('cote', 'a', 'mistake')];
    expect(recapOf(twice).missed).toHaveLength(1);
    expect(recapOf([])).toEqual({ done: 0, good: 0, missed: [], toWork: [] });
  });
});

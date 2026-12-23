import { CONCEPT_LESSON } from '../../content/concepts.ts';
import { lessonTitle } from '../../content/titles.ts';
import type { Concept, Verdict } from '../../domain/scenario.ts';
import { plural, t } from '../i18n.ts';
import { CONCEPT_LABELS } from '../labels.ts';
import { href } from '../router.ts';

/** « 3 décisions relues : 1 recommandée, 1 acceptable, 1 à revoir. » */
export function DecisionCounts({ counts }: { counts: Record<Verdict, number> }) {
  return (
    <>
      {plural(
        counts.best + counts.ok + counts.mistake,
        '{n} décision relue',
        '{n} décisions relues',
      )}
      {'\u00a0:'}{' '}
      {[
        plural(counts.best, '{n} recommandée', '{n} recommandées'),
        plural(counts.ok, '{n} acceptable', '{n} acceptables'),
        t('{n} à revoir', { n: counts.mistake }),
      ].join(', ')}
      .
    </>
  );
}

/** Thèmes à travailler, chacun avec sa leçon. */
export function ToWork({ concepts }: { concepts: readonly Concept[] }) {
  if (!concepts.length) return null;
  return (
    <p>
      {t('À travailler :')}{' '}
      {concepts.map((c, i) => (
        <span key={c}>
          {i > 0 && ', '}
          <a href={href(`/apprendre/${CONCEPT_LESSON[c]}`)}>
            {CONCEPT_LABELS[c]}
            {lessonTitle(CONCEPT_LESSON[c]) !== CONCEPT_LABELS[c] &&
              ` (${lessonTitle(CONCEPT_LESSON[c])})`}
          </a>
        </span>
      ))}
    </p>
  );
}

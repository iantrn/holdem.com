import { useMemo, useState } from 'react';
import { LESSONS } from '../../content/lessons/index.ts';
import { lessonTitle } from '../../content/titles.ts';
import { CONCEPTS, type Concept } from '../../domain/scenario.ts';
import {
  allLessonProgress,
  allRushes,
  attemptsSince,
  getRating,
  recentPuzzles,
} from '../../storage/repo.ts';
import { HISTORY, puzzleTally } from '../../training/puzzles.ts';
import { questionById } from '../../training/bank.ts';
import { QUESTION_KINDS, type QuestionKind } from '../../training/question.ts';
import { PROVISIONAL_COUNT } from '../../training/rating.ts';
import {
  bestRush,
  byWeek,
  groupBy,
  MIN_SAMPLE,
  tally,
  weakConcepts,
  wilson,
  type Attempt,
  type Dimension,
  type Tally,
} from '../../training/stats.ts';
import { marked, tendencies, TENDENCIES, type Tendency } from '../../training/tendencies.ts';
import type { ScreenProps } from '../App.tsx';
import { now } from '../clock.ts';
import { LoadError, Loading, Page } from '../components/Page.tsx';
import { enough, RateBar, rateText } from '../components/Rate.tsx';
import { useData } from '../hooks.ts';
import { num, plural, t } from '../i18n.ts';
import { CONCEPT_LABELS, KIND_LABELS, STREET_LABELS } from '../labels.ts';
import { drillPath, lessonPath } from '../paths.ts';
import { href, navigate } from '../router.ts';

const DAY = 86_400_000;
const PERIODS = {
  '30': t('30 derniers jours'),
  '90': t('90 derniers jours'),
  tout: t('Depuis le début'),
};
type Period = keyof typeof PERIODS;
const WEEKS = 12;

type Row = { key: string; label: string; to: string };
const ROWS: { dimension: Dimension; title: string; column: string; rows: Row[] }[] = [
  {
    dimension: 'concept',
    title: t('Par thème'),
    column: t('Thème'),
    rows: CONCEPTS.map((c: Concept) => ({
      key: c,
      label: CONCEPT_LABELS[c],
      to: drillPath({ concepts: [c] }),
    })),
  },
  {
    dimension: 'street',
    title: t('Par rue'),
    column: t('Rue'),
    rows: (['preflop', 'flop', 'turn', 'river'] as const).map((s) => ({
      key: s,
      label: STREET_LABELS[s],
      to: drillPath({ streets: [s] }),
    })),
  },
  {
    dimension: 'position',
    title: t('Par position'),
    column: t('Position'),
    rows: (['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'] as const).map((p) => ({
      key: p,
      label: p,
      to: drillPath({ positions: [p] }),
    })),
  },
  {
    dimension: 'stack',
    title: t('Par profondeur de tapis'),
    column: t('Tapis effectif'),
    rows: [
      { key: 'court', label: t('Court, 25 bb ou moins'), to: drillPath({ stacks: ['court'] }) },
      { key: 'moyen', label: t('Moyen, 26 à 60 bb'), to: drillPath({ stacks: ['moyen'] }) },
      {
        key: 'profond',
        label: t('Profond, plus de 60 bb'),
        to: drillPath({ stacks: ['profond'] }),
      },
    ],
  },
  {
    dimension: 'kind',
    title: t('Par type d’exercice'),
    column: t('Type'),
    rows: QUESTION_KINDS.map((k: QuestionKind) => ({
      key: k,
      label: KIND_LABELS[k],
      to: drillPath({ kinds: [k] }),
    })),
  },
];

export function Stats({ location }: ScreenProps) {
  const asked = location.query.get('periode');
  const period: Period = asked === '30' || asked === 'tout' ? asked : '90';
  const at = now();
  const from = period === 'tout' ? 0 : at - Number(period) * DAY;
  const { data, error } = useData(`stats-${period}`, async () => ({
    attempts: await attemptsSince(from),
    recent: await attemptsSince(at - WEEKS * 7 * DAY),
    rating: await getRating(),
    lessons: await allLessonProgress(),
    rushes: await allRushes(),
    puzzles: (await recentPuzzles(HISTORY)).filter((p) => p.at >= from),
  }));
  if (error) return <LoadError detail={error} />;
  if (!data) return <Loading />;
  const { attempts, recent, rating, lessons, rushes, puzzles } = data;
  const all = tally(attempts);
  const known = new Set(LESSONS.map((l) => l.id));
  const done = lessons.filter((l) => l.completedAt && known.has(l.id)).length;
  const best = bestRush(rushes);
  const weak = weakConcepts(attempts);
  const breakdown = (r: (typeof ROWS)[number]) => (
    <Breakdown key={r.dimension} {...r} groups={groupBy(attempts, r.dimension)} />
  );
  return (
    <Page
      title={t('Statistiques')}
      intro={t(
        'Vos réponses aux exercices, sur cet appareil. Les quiz des leçons n’y comptent pas.',
      )}
      actions={
        <label>
          {t('Période')}
          <select
            value={period}
            onChange={(e) => navigate(`/statistiques?periode=${e.target.value}`, true)}
          >
            {Object.entries(PERIODS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </label>
      }
    >
      <dl className="donnees bandeau">
        <div>
          <dt>{t('Réponses')}</dt>
          <dd>{num(all.count)}</dd>
        </div>
        {(all.count > 0 || !puzzles.length) && (
          <div>
            <dt>{t('Réussite')}</dt>
            <dd>{rateText(all)}</dd>
          </div>
        )}
        <div>
          <dt>{rating.count < PROVISIONAL_COUNT ? t('Cote provisoire') : t('Cote')}</dt>
          <dd>
            {num(rating.value)} ± {num(1.96 * rating.deviation)}
          </dd>
        </div>
        <div>
          <dt>{t('Leçons terminées')}</dt>
          <dd>{t('{a} sur {b}', { a: done, b: LESSONS.length })}</dd>
        </div>
        {puzzles.length > 0 && (
          <div>
            <dt>{t('Puzzles joués')}</dt>
            <dd>{num(puzzles.length)}</dd>
          </div>
        )}
        {best > 0 && (
          <div>
            <dt>{t('Meilleur Rush')}</dt>
            <dd>{best}</dd>
          </div>
        )}
      </dl>

      {all.count === 0 ? (
        <section className="vide">
          <p>
            {puzzles.length > 0
              ? t('Vous avez joué des puzzles : {x} réussis. Aucun exercice sur cette période.', {
                  x: t('{a} sur {b}', { a: puzzleTally(puzzles).good, b: puzzles.length }),
                })
              : recent.length > 0 || period !== 'tout'
                ? t('Aucune réponse sur cette période.')
                : t('Aucune réponse pour l’instant. Vos résultats apparaîtront après un exercice.')}
          </p>
          <a className="bouton" href={href('/exercices/entrainement')}>
            {t('Faire un exercice')}
          </a>
          {puzzles.length > 0 && (
            <a className="bouton bouton-clair" href={href('/puzzles/bilan')}>
              {t('Voir le bilan des puzzles')}
            </a>
          )}
        </section>
      ) : (
        <>
          <div className="stats-principal">
            <Trend weeks={byWeek(recent, at, WEEKS)} />
            <section>
              <h2>{t('À travailler')}</h2>
              {weak.length ? (
                <ul className="stats-travail">
                  {weak.slice(0, 3).map(({ concept, tally: x }) => (
                    <li key={concept}>
                      <a href={href(drillPath({ concepts: [concept] }))}>
                        {CONCEPT_LABELS[concept]}
                      </a>
                      <span>{rateText(x)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>
                  {all.count < MIN_SAMPLE
                    ? t('Répondez à {n} questions pour obtenir un premier diagnostic.', {
                        n: MIN_SAMPLE,
                      })
                    : t('Aucun thème assez pratiqué n’est nettement en retrait sur cette période.')}
                </p>
              )}
            </section>
          </div>
          <Tendencies attempts={attempts} />
          <div className="stats-colonnes">
            <div>{ROWS.filter((r) => r.dimension === 'concept').map(breakdown)}</div>
            <div>{ROWS.filter((r) => r.dimension !== 'concept').map(breakdown)}</div>
          </div>
        </>
      )}
      <p className="nature">
        {t(
          'Réussite : part des réponses recommandées ou acceptables. Entre parenthèses, l’intervalle de confiance à 95 % (méthode de Wilson). Sous {n} réponses, aucun taux n’est affiché. Une question refaite compte dans la réussite, mais ne change plus la cote. La cote mesure ces exercices, pas votre niveau à une vraie table.',
          { n: MIN_SAMPLE },
        )}
      </p>
    </Page>
  );
}

const TENDENCY_LABELS: Record<Tendency, { title: string; text: string; lesson: string }> = {
  coucher: {
    title: t('Se coucher à tort'),
    text: t('Il fallait suivre ou relancer'),
    lesson: 'attraper-un-bluff',
  },
  suivre: {
    title: t('Suivre à tort'),
    text: t('Il fallait se coucher'),
    lesson: 'cote-du-pot',
  },
  passif: {
    title: t('Rester passif à tort'),
    text: t('Parole ou simple paiement, quand il fallait miser ou relancer'),
    lesson: 'miser-pour-la-valeur',
  },
  agressif: {
    title: t('Miser ou relancer à tort'),
    text: t('Il fallait faire parole, suivre ou se coucher'),
    lesson: 'bluffer',
  },
};

function Tendencies({ attempts }: { attempts: readonly Attempt[] }) {
  const all = useMemo(() => tendencies(attempts, questionById), [attempts]);
  const seen = TENDENCIES.filter((k) => all[k].count > 0);
  if (!seen.length) return null;
  const strong = marked(all);
  const measured = seen.some((k) => all[k].count >= MIN_SAMPLE);
  return (
    <section className="stats-tendances">
      <h2>{t('Sens de vos erreurs')}</h2>
      {measured && (
        <p>
          {strong.length ? (
            <>
              {t('Ce qui ressort :')}{' '}
              {strong.map((k, i) => (
                <span key={k}>
                  {i > 0 && ', '}
                  <strong>{TENDENCY_LABELS[k].title.toLowerCase()}</strong>
                </span>
              ))}
              {'. '}
              {t('À relire :')}{' '}
              <a href={href(lessonPath(TENDENCY_LABELS[strong[0]].lesson))}>
                {lessonTitle(TENDENCY_LABELS[strong[0]].lesson)}
              </a>
            </>
          ) : (
            t('Aucune tendance ne se détache des autres sur cette période.')
          )}
        </p>
      )}
      <table className="tableau-donnees stats-tableau">
        <thead>
          <tr>
            <th scope="col">{t('Erreur')}</th>
            <th scope="col">{t('De 0 à 100 %')}</th>
            <th scope="col">{t('Commise')}</th>
            <th scope="col">{t('Occasions')}</th>
          </tr>
        </thead>
        <tbody>
          {seen.map((k) => {
            const { count, errors } = all[k];
            const x: Tally = { count, good: errors, best: 0, mistakes: 0 };
            return (
              <tr key={k}>
                <th scope="row">
                  {TENDENCY_LABELS[k].title}
                  <span className="stats-precision">{TENDENCY_LABELS[k].text}</span>
                </th>
                <td>
                  {enough(x) ? (
                    <RateBar x={x} />
                  ) : (
                    <span className="nature">{t('trop peu pour conclure')}</span>
                  )}
                </td>
                <td>{enough(x) ? rateText(x) : t('{a} sur {b}', { a: errors, b: count })}</td>
                <td>{num(count)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="nature">
        {t(
          'Décisions de poker seulement : spots, chartes et tapis courts. Une occasion est une question où cette erreur était possible. Une mauvaise taille de mise n’entre dans aucune ligne.',
        )}
      </p>
    </section>
  );
}

const day = (ms: number) =>
  new Date(ms).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });

function Trend({ weeks }: { weeks: ReturnType<typeof byWeek> }) {
  const [table, setTable] = useState(false);
  if (weeks.filter((w) => enough(w.tally)).length < 2)
    return (
      <section>
        <h2>{t('Évolution')}</h2>
        <p>
          {t('Visible après deux semaines d’au moins {n} réponses chacune.', { n: MIN_SAMPLE })}
        </p>
      </section>
    );
  return (
    <section>
      <h2>{t('Évolution de la réussite par semaine')}</h2>
      {table ? (
        <table className="tableau-donnees">
          <thead>
            <tr>
              <th scope="col">{t('Semaine du')}</th>
              <th scope="col">{t('Réussite')}</th>
              <th scope="col">{t('Réponses')}</th>
            </tr>
          </thead>
          <tbody>
            {weeks.map((w) => (
              <tr key={w.from}>
                <th scope="row">{day(w.from)}</th>
                <td>{rateText(w.tally)}</td>
                <td>{num(w.tally.count)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="semaines" aria-hidden="true">
          <div className="semaines-echelle">
            <span>100 %</span>
            <span>50 %</span>
            <span>0 %</span>
          </div>
          <div className="semaines-zone">
            <WeekLine weeks={weeks} />
            <ol className="semaines-trace">
              {weeks.map((w, i) => (
                <li key={w.from}>
                  <WeekMark
                    x={w.tally}
                    alone={![weeks[i - 1], weeks[i + 1]].some((n) => n && enough(n.tally))}
                  />
                  <span className="semaines-date">{day(w.from)}</span>
                  <span className="semaines-bulle">
                    {t('Semaine du {d}', { d: day(w.from) })}
                    <br />
                    {rateText(w.tally)}
                    <br />
                    {plural(w.tally.count, '{n} réponse', '{n} réponses')}
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}
      <div className="actions">
        <button type="button" className="bouton bouton-clair" onClick={() => setTable((x) => !x)}>
          {table ? t('Voir le graphique') : t('Voir les chiffres')}
        </button>
      </div>
    </section>
  );
}

/** Relie les semaines voisines assez fournies. Une semaine vide coupe la ligne : rien n'est supposé. */
function WeekLine({ weeks }: { weeks: ReturnType<typeof byWeek> }) {
  const runs: { x: number; rate: number; low: number; high: number }[][] = [[]];
  weeks.forEach(({ tally: w }, i) => {
    if (!enough(w)) return void runs.push([]);
    const { low, high } = wilson(w.good, w.count);
    runs.at(-1)!.push({ x: i + 0.5, rate: w.good / w.count, low, high });
  });
  const at = (x: number, y: number) => `${x},${100 - 100 * y}`;
  return (
    <svg
      className="semaines-courbe"
      viewBox={`0 0 ${weeks.length} 100`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {runs
        .filter((r) => r.length > 1)
        .map((r) => (
          <g key={r[0].x}>
            <polygon
              points={[
                ...r.map((p) => at(p.x, p.high)),
                ...r.map((p) => at(p.x, p.low)).reverse(),
              ].join(' ')}
            />
            <polyline points={r.map((p) => at(p.x, p.rate)).join(' ')} />
          </g>
        ))}
    </svg>
  );
}

function WeekMark({ x, alone }: { x: Tally; alone: boolean }) {
  if (!enough(x)) return <span className="semaines-colonne" />;
  const { low, high } = wilson(x.good, x.count);
  return (
    <span className="semaines-colonne">
      {alone && (
        <span
          className="semaines-intervalle"
          style={{ bottom: `${low * 100}%`, height: `${(high - low) * 100}%` }}
        />
      )}
      <span className="semaines-point" style={{ bottom: `${(x.good / x.count) * 100}%` }} />
    </span>
  );
}

function Breakdown({
  title,
  column,
  rows,
  groups,
}: {
  title: string;
  column: string;
  rows: Row[];
  groups: Map<string, Tally>;
}) {
  const present = rows.flatMap((r) => {
    const x = groups.get(r.key);
    return x ? [{ ...r, x }] : [];
  });
  if (!present.length) return null;
  return (
    <section>
      <h2>{title}</h2>
      <table className="tableau-donnees stats-tableau">
        <thead>
          <tr>
            <th scope="col">{column}</th>
            <th scope="col">{t('De 0 à 100 %')}</th>
            <th scope="col">{t('Réussite')}</th>
            <th scope="col">{t('Réponses')}</th>
          </tr>
        </thead>
        <tbody>
          {present.map((r) => (
            <tr key={r.key}>
              <th scope="row">
                <a href={href(r.to)}>{r.label}</a>
              </th>
              <td>
                {enough(r.x) ? (
                  <RateBar x={r.x} />
                ) : (
                  <span className="nature">{t('trop peu pour conclure')}</span>
                )}
              </td>
              <td>
                {enough(r.x) ? rateText(r.x) : t('{a} sur {b}', { a: r.x.good, b: r.x.count })}
              </td>
              <td>{num(r.x.count)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

import { useMemo, useState } from 'react';
import { LESSONS } from '../../content/lessons/index.ts';
import { lessonTitle } from '../../content/titles.ts';
import { CONCEPTS, type Concept, type Verdict } from '../../domain/scenario.ts';
import {
  allDecisions,
  allLessonProgress,
  allRushes,
  attemptsSince,
  getPuzzleRatings,
  getRating,
  recentPuzzles,
} from '../../storage/repo.ts';
import {
  DIMENSIONS,
  measure,
  MIN_DECISIONS,
  split,
  weaknesses,
  type By,
  type Decision,
} from '../../training/decisions.ts';
import {
  LAST_ANSWERS,
  MASTERABLE,
  mastery,
  MIN_ANSWERS,
  SOLID_RATE,
  type Mastery,
} from '../../training/mastery.ts';
import { HISTORY } from '../../training/puzzles.ts';
import { questionById } from '../../training/bank.ts';
import { QUESTION_KINDS, type QuestionKind } from '../../training/question.ts';
import { PROVISIONAL_COUNT, type Rating } from '../../training/rating.ts';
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
import { VerdictMark } from '../components/Verdict.tsx';
import { useData } from '../hooks.ts';
import { num, plural, t } from '../i18n.ts';
import { CONCEPT_LABELS, decisionLabel, KIND_LABELS, STREET_LABELS } from '../labels.ts';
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
    history: await attemptsSince(0),
    rating: await getRating(),
    lessons: await allLessonProgress(),
    rushes: await allRushes(),
    puzzles: (await recentPuzzles(HISTORY)).filter((p) => p.at >= from),
    sides: await getPuzzleRatings(),
    calculated: await allDecisions(),
  }));
  if (error) return <LoadError detail={error} />;
  if (!data) return <Loading />;
  const { history, calculated, rating, lessons, rushes, puzzles, sides } = data;
  const attempts = history.filter((a) => a.at >= from);
  const recent = history.filter((a) => a.at >= at - WEEKS * 7 * DAY);
  const decisions = calculated.filter((d) => d.at >= from);
  // L'état ne dépend pas de la période choisie : il décrit les dernières réponses.
  const states = mastery(history, calculated);
  const mastered = [...states.values()].filter((m) => m === 'acquis').length;
  const all = tally(attempts);
  const known = new Set(LESSONS.map((l) => l.id));
  const done = lessons.filter((l) => l.completedAt && known.has(l.id)).length;
  const best = bestRush(rushes);
  const played = decisions.filter((d) => d.source === 'puzzle');
  const duels = decisions.filter((d) => d.source === 'main');
  const breakdown = (r: (typeof ROWS)[number]) => (
    <Breakdown
      key={r.dimension}
      {...r}
      groups={groupBy(attempts, r.dimension)}
      states={r.dimension === 'concept' ? states : undefined}
      graded={
        decisions.length && DIMENSIONS.includes(r.dimension as By)
          ? split(decisions, r.dimension as By)
          : undefined
      }
    />
  );
  return (
    <Page
      title={t('Statistiques')}
      intro={t(
        'Tout ce que vous avez joué sur cet appareil, chaque source à part. Les quiz des leçons n’y comptent pas.',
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
          <dt>{t('Leçons terminées')}</dt>
          <dd>{t('{a} sur {b}', { a: done, b: LESSONS.length })}</dd>
        </div>
        <div>
          <dt>{t('Thèmes acquis')}</dt>
          <dd>{t('{a} sur {b}', { a: mastered, b: MASTERABLE.length })}</dd>
        </div>
        <div>
          <dt>{t('Puzzles joués')}</dt>
          <dd>{num(puzzles.length)}</dd>
        </div>
        {best > 0 && (
          <div>
            <dt>{t('Meilleur Rush')}</dt>
            <dd>{best}</dd>
          </div>
        )}
      </dl>

      {!attempts.length && !puzzles.length && !decisions.length ? (
        <section className="vide">
          <p>
            {recent.length > 0 || period !== 'tout'
              ? t('Aucune réponse sur cette période.')
              : t('Aucune réponse pour l’instant. Vos résultats apparaîtront après un exercice.')}
          </p>
          <a className="bouton" href={href('/exercices/entrainement')}>
            {t('Faire un exercice')}
          </a>
        </section>
      ) : (
        <>
          <div className="stats-principal">
            <div>
              <section>
                <h2>{t('Par source')}</h2>
                <table className="tableau-donnees stats-sources">
                  <thead>
                    <tr>
                      <th scope="col">{t('Source')}</th>
                      <th scope="col">{t('Réussite')}</th>
                      <th scope="col">{t('Réponses')}</th>
                      <th scope="col">{t('Cote')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    <SourceRow
                      name={t('Exercices')}
                      text={t('réponses relues à la main, chartes ou calcul exact')}
                      x={all}
                      ratings={[['', rating]]}
                    />
                    <SourceRow
                      name={t('Puzzles')}
                      text={t('décisions notées par un calcul')}
                      x={tallyOf(played)}
                      ratings={[
                        [t('préflop'), sides.preflop],
                        [t('postflop'), sides.postflop],
                      ]}
                    />
                    {duels.length > 0 && (
                      <SourceRow
                        name={t('Tête-à-tête')}
                        text={t('décisions notées par le solveur')}
                        x={tallyOf(duels)}
                      />
                    )}
                  </tbody>
                </table>
              </section>
              {attempts.length > 0 && <Trend weeks={byWeek(recent, at, WEEKS)} />}
            </div>
            <Work attempts={attempts} decisions={decisions} />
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
          'Réussite : part des réponses recommandées ou acceptables. Les notes relues à la main et les notes calculées ne s’additionnent pas. Un puzzle refait ou joué avec l’indice ne compte pas dans la réussite. Entre parenthèses, l’intervalle de confiance à 95 % (méthode de Wilson). Sous {n} réponses, aucun taux n’est affiché. Une question refaite compte dans la réussite, mais ne change plus la cote. La cote mesure ces exercices, pas votre niveau à une vraie table.',
          { n: MIN_SAMPLE },
        )}
      </p>
    </Page>
  );
}

/** Les décisions notées par un calcul, comptées comme les réponses aux exercices. */
function tallyOf(list: readonly Decision[]): Tally {
  const { count, mistakes } = measure(list);
  const best = list.filter((d) => d.verdict === 'best').length;
  return { count, good: count - mistakes, best, mistakes };
}

function SourceRow({
  name,
  text,
  x,
  ratings = [],
}: {
  name: string;
  text: string;
  x: Tally;
  ratings?: [side: string, rating: Rating][];
}) {
  return (
    <tr>
      <th scope="row">
        {name}
        <span className="stats-precision">{text}</span>
      </th>
      <td data-nom={t('Réussite')}>{rateText(x)}</td>
      <td data-nom={t('Réponses')}>{num(x.count)}</td>
      <td data-nom={t('Cote')}>
        {!ratings.some(([, r]) => r.count > 0) && '–'}
        {ratings
          .filter(([, r]) => r.count > 0)
          .map(([side, r]) => (
            <span key={side} className="stats-cote">
              {num(r.value)} ± {num(1.96 * r.deviation)} {side}{' '}
              {r.count < PROVISIONAL_COUNT && <span className="nature">{t('provisoire')}</span>}
            </span>
          ))}
      </td>
    </tr>
  );
}

/** Au-delà, la liste ne dit plus par où commencer. */
const MOST_WEAK = 3;

/** Où le joueur perd, toutes sources confondues mais chacune nommée. */
function Work({
  attempts,
  decisions,
}: {
  attempts: readonly Attempt[];
  decisions: readonly Decision[];
}) {
  const weak = weakConcepts(attempts).slice(0, MOST_WEAK);
  const costly = weaknesses(decisions).slice(0, MOST_WEAK);
  return (
    <section>
      <h2>{t('À travailler')}</h2>
      {weak.length + costly.length > 0 ? (
        <ul className="stats-travail">
          {weak.map(({ concept, tally: x }) => (
            <li key={concept}>
              <a href={href(drillPath({ concepts: [concept] }))}>{CONCEPT_LABELS[concept]}</a>
              <span>{t('Exercices : {x}', { x: rateText(x) })}</span>
            </li>
          ))}
          {costly.map(({ by, key, measure: m }) => (
            <li key={by + key}>
              <a href={href('/puzzles/faiblesses')}>{decisionLabel(by, key)}</a>
              <span>
                {t('Puzzles et tête-à-tête : {e} erreurs sur {n}, {x} par décision', {
                  e: m.mistakes,
                  n: m.count,
                  x: `−${num(m.loss / 100, 2)} bb`,
                })}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p>
          {attempts.length < MIN_SAMPLE && decisions.length < MIN_DECISIONS
            ? t('Un premier diagnostic demande {n} réponses aux exercices ou {m} aux puzzles.', {
                n: MIN_SAMPLE,
                m: MIN_DECISIONS,
              })
            : t('Aucun thème assez pratiqué n’est nettement en retrait sur cette période.')}
        </p>
      )}
      {decisions.length > 0 && (
        <p>
          <a href={href('/puzzles/bilan')}>{t('Détail des décisions calculées')}</a>
        </p>
      )}
    </section>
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
        <h2>{t('Évolution aux exercices')}</h2>
        <p>
          {t('Visible après deux semaines d’au moins {n} réponses chacune.', { n: MIN_SAMPLE })}
        </p>
      </section>
    );
  return (
    <section>
      <h2>{t('Réussite aux exercices par semaine')}</h2>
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

const STATES: Record<Mastery, [Verdict, string]> = {
  acquis: ['best', t('Acquis')],
  'en-cours': ['ok', t('En cours')],
  renforcer: ['mistake', t('À renforcer')],
};

function State({ of }: { of: Mastery | undefined }) {
  if (!of) return null;
  const [verdict, label] = STATES[of];
  return (
    <span className="stats-precision">
      <VerdictMark verdict={verdict} label={label} />
    </span>
  );
}

const CALCULATED = t('Puzzles et tête-à-tête');

/** Réussite d'une ligne pour une source. */
function Cell({ source, x }: { source: string; x: Tally | undefined }) {
  if (!x?.count)
    return (
      <td className="nature" data-nom={source}>
        {t('aucune réponse')}
      </td>
    );
  return (
    <td data-nom={source}>
      {enough(x) ? (
        <>
          <RateBar x={x} />
          {rateText(x)}
        </>
      ) : (
        t('{a} sur {b}', { a: x.good, b: x.count })
      )}
      <span className="stats-precision">
        {enough(x) ? plural(x.count, '{n} réponse', '{n} réponses') : t('trop peu pour conclure')}
      </span>
    </td>
  );
}

function Breakdown({
  dimension,
  title,
  column,
  rows,
  groups,
  graded,
  states,
}: (typeof ROWS)[number] & {
  groups: Map<string, Tally>;
  /** Décisions notées par un calcul, là où elles se rangent pareil. */
  graded: Map<string, Decision[]> | undefined;
  states: ReadonlyMap<string, Mastery> | undefined;
}) {
  const known = new Set(rows.map((r) => r.key));
  // Le tête-à-tête et les grandes tables ont des places que les exercices n'ont pas.
  const extra = [...(graded?.keys() ?? [])]
    .filter((key) => !known.has(key))
    .sort()
    .map((key): Row => ({ key, label: decisionLabel(dimension as By, key), to: '' }));
  const present = [...rows, ...extra].filter((r) => groups.has(r.key) || graded?.has(r.key));
  if (!present.length) return null;
  return (
    <section>
      <h2>{title}</h2>
      <table className="tableau-donnees stats-sources">
        <thead>
          <tr>
            <th scope="col">{column}</th>
            <th scope="col">{t('Exercices')}</th>
            {graded && <th scope="col">{CALCULATED}</th>}
          </tr>
        </thead>
        <tbody>
          {present.map((r) => (
            <tr key={r.key}>
              <th scope="row">
                {r.to ? <a href={href(r.to)}>{r.label}</a> : r.label}
                <State of={states?.get(r.key)} />
              </th>
              <Cell source={t('Exercices')} x={groups.get(r.key)} />
              {graded && <Cell source={CALCULATED} x={tallyOf(graded.get(r.key) ?? [])} />}
            </tr>
          ))}
        </tbody>
      </table>
      {states && (
        <p className="nature">
          {t(
            'Acquis : au moins {p} de réussite sur vos {n} dernières réponses, même à la borne basse de l’intervalle à 95 %. À renforcer : moins de {p}, même à la borne haute. Il faut {m} réponses différentes dans une même source ; si les deux en ont assez, la plus basse l’emporte. Ces seuils sont une règle heuristique. Trop peu de questions pour juger : {x}.',
            {
              p: `${num(100 * SOLID_RATE)}\u00a0%`,
              n: LAST_ANSWERS,
              x: CONCEPTS.filter((c) => !MASTERABLE.includes(c))
                .map((c) => CONCEPT_LABELS[c])
                .join(', '),
              m: MIN_ANSWERS,
            },
          )}
        </p>
      )}
    </section>
  );
}

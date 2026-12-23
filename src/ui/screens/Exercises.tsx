import { useState } from 'react';
import { CONCEPTS, type Concept } from '../../domain/scenario.ts';
import {
  allRushes,
  countReviews,
  dueReviews,
  getRating,
  newId,
  putItem,
  recentAttempts,
  searchItems,
} from '../../storage/repo.ts';
import {
  allSpots,
  dailyQuestion,
  dayNumber,
  matchingKinds,
  matchingSpots,
  NO_FILTERS,
  questionById,
  type Filters,
} from '../../training/bank.ts';
import { QUESTION_KINDS } from '../../training/question.ts';
import { PROVISIONAL_COUNT } from '../../training/rating.ts';
import { bestRush } from '../../training/stats.ts';
import type { ScreenProps } from '../App.tsx';
import { now } from '../clock.ts';
import { ErrorNote, Page } from '../components/Page.tsx';
import { useData } from '../hooks.ts';
import { date, num, plural, t } from '../i18n.ts';
import { CONCEPT_LABELS, KIND_LABELS, STREET_LABELS, VERDICT_LABELS } from '../labels.ts';
import { drillPath } from '../paths.ts';
import { href, navigate } from '../router.ts';
import { Rush } from './Rush.tsx';
import { Trainer } from './Trainer.tsx';

export const today = (): number => dayNumber(now(), new Date().getTimezoneOffset());

/** Filtres lus dans l'adresse : toute valeur inattendue est ignorée. */
export function parseFilters(source: string | null): Filters {
  let x: unknown;
  try {
    x = JSON.parse(source ?? '{}');
  } catch {
    return NO_FILTERS;
  }
  if (typeof x !== 'object' || x === null) return NO_FILTERS;
  const f = x as Record<string, unknown>;
  const list = <T extends string>(value: unknown, allowed: readonly T[]) =>
    Array.isArray(value) ? allowed.filter((a) => value.includes(a)) : [];
  const level = (value: unknown, fallback: number) =>
    typeof value === 'number' && value >= 1 && value <= 5 ? Math.round(value) : fallback;
  return {
    kinds: list(f.kinds, QUESTION_KINDS),
    concepts: list(f.concepts, CONCEPTS),
    streets: list(f.streets, ['preflop', 'flop', 'turn', 'river']),
    positions: list(f.positions, ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB']),
    stacks: list(f.stacks, ['court', 'moyen', 'profond']),
    minDifficulty: level(f.minDifficulty, 1),
    maxDifficulty: level(f.maxDifficulty, 5),
  };
}

export function Exercises({ location }: ScreenProps) {
  const [, section, arg] = location.segments;
  const back = { to: '/exercices', label: t('Exercices') };
  switch (section) {
    case undefined:
      return <Hub />;
    case 'entrainement':
      return (
        <Page
          title={t('Entraînement adaptatif')}
          back={back}
          intro={t('La difficulté suit votre niveau et insiste sur vos points faibles.')}
        >
          <Trainer mode="adaptatif" filters={NO_FILTERS} />
        </Page>
      );
    case 'serie':
      return (
        <Page title={t('Série personnalisée')} back={back}>
          <Trainer mode="theme" filters={parseFilters(location.query.get('f'))} />
        </Page>
      );
    case 'revision':
      return (
        <Page
          title={t('Révision')}
          back={back}
          intro={t('Les questions ratées reviennent après 1, 3, 7, 16 puis 35 jours.')}
        >
          <Trainer mode="revision" filters={NO_FILTERS} />
        </Page>
      );
    case 'rush':
      return (
        <Page title={t('Rush')} back={back}>
          <Rush />
        </Page>
      );
    case 'defi':
      return <Daily day={arg === undefined ? today() : Number(arg)} />;
    case 'question':
      return <Single id={arg ?? ''} />;
    default:
      return (
        <Page title={t('Exercice introuvable')} back={back}>
          <p>{t('Choisissez une série dans la liste des exercices.')}</p>
        </Page>
      );
  }
}

function Hub() {
  const rating = useData('rating', getRating);
  const due = useData('dues', () => dueReviews(now()));
  const total = useData('reviews', countReviews);
  const rushes = useData('rushes', allRushes);
  const sets = useData('sets', () => searchItems('sets', { limit: 20 }));
  const best = bestRush(rushes.data ?? []);
  const spots = allSpots();
  return (
    <Page title={t('Exercices')}>
      {rating.error && (
        <ErrorNote>
          {t(
            'Vos données locales sont inaccessibles : les réponses ne seront pas enregistrées. {e}',
            {
              e: rating.error,
            },
          )}
        </ErrorNote>
      )}
      <ul className="portes">
        <li className="porte porte-forte">
          <h2>
            <a href={href('/exercices/entrainement')}>{t('Entraînement adaptatif')}</a>
          </h2>
          <p>{t('Questions choisies selon votre niveau et vos points faibles.')}</p>
          {rating.data && (
            <p className="porte-chiffre">
              {rating.data.count === 0
                ? t('Cote de départ : {n}', { n: num(rating.data.value) })
                : rating.data.count < PROVISIONAL_COUNT
                  ? t('Cote provisoire : {n} ± {d}', {
                      n: num(rating.data.value),
                      d: num(1.96 * rating.data.deviation),
                    })
                  : t('Cote : {n} ± {d}', {
                      n: num(rating.data.value),
                      d: num(1.96 * rating.data.deviation),
                    })}
            </p>
          )}
        </li>
        <li className="porte">
          <h2>
            <a href={href('/exercices/defi')}>{t('Défi du jour')}</a>
          </h2>
          <p>{dailyQuestion(today()).title}</p>
        </li>
        <li className="porte">
          <h2>
            <a href={href('/exercices/revision')}>{t('Révision')}</a>
          </h2>
          <p>
            {due.data?.length
              ? plural(
                  due.data.length,
                  '{n} question à revoir maintenant',
                  '{n} questions à revoir maintenant',
                )
              : total.data
                ? plural(
                    total.data,
                    '{n} question prévue plus tard',
                    '{n} questions prévues plus tard',
                  )
                : t('Vos erreurs viendront ici.')}
          </p>
        </li>
        <li className="porte">
          <h2>
            <a href={href('/exercices/rush')}>{t('Rush')}</a>
          </h2>
          <p>
            {best
              ? t('Trois minutes, trois erreurs. Votre meilleur score : {n}.', { n: best })
              : t('Trois minutes, trois erreurs autorisées, difficulté croissante.')}
          </p>
        </li>
      </ul>

      {!!sets.data?.items.length && (
        <section>
          <h2>{t('Vos séries')}</h2>
          <ul className="liens">
            {sets.data.items.map((s) => (
              <li key={s.id}>
                <a href={href(drillPath(s.filters))}>{s.name}</a>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2>{t('Par thème')}</h2>
        <ul className="themes">
          {CONCEPTS.map((c) => {
            const n = spots.filter((q) => q.concepts.includes(c)).length;
            return (
              <li key={c}>
                <a href={href(drillPath({ concepts: [c] }))}>{CONCEPT_LABELS[c]}</a>
                <span>{plural(n, '{n} spot', '{n} spots')}</span>
              </li>
            );
          })}
        </ul>
      </section>
      <Builder />
      <Archive />
    </Page>
  );
}

function Builder() {
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [name, setName] = useState('');
  const [saved, setSaved] = useState('');
  const spots = matchingSpots(filters).length;
  const kinds = matchingKinds(filters).length;
  const empty = !spots && !kinds;
  const toggle = <K extends 'kinds' | 'streets' | 'positions' | 'stacks' | 'concepts'>(
    key: K,
    value: Filters[K][number],
  ) => {
    const list = filters[key] as string[];
    setSaved('');
    setFilters({
      ...filters,
      [key]: list.includes(value) ? list.filter((x) => x !== value) : [...list, value],
    });
  };
  const group = <K extends 'kinds' | 'streets' | 'positions' | 'stacks'>(
    key: K,
    legend: string,
    options: [Filters[K][number], string][],
  ) => (
    <fieldset className="cases">
      <legend>{legend}</legend>
      {options.map(([value, label]) => (
        <label key={value}>
          <input
            type="checkbox"
            checked={(filters[key] as string[]).includes(value)}
            onChange={() => toggle(key, value)}
          />
          {label}
        </label>
      ))}
    </fieldset>
  );
  const save = async () => {
    const at = now();
    await putItem('sets', {
      id: newId(),
      name: name.trim(),
      filters,
      tags: [],
      createdAt: at,
      updatedAt: at,
    });
    setSaved(name.trim());
    setName('');
  };
  return (
    <section>
      <h2>{t('Composer une série')}</h2>
      <form
        className="formulaire"
        onSubmit={(e) => {
          e.preventDefault();
          if (!empty) navigate(drillPath(filters));
        }}
      >
        <div className="colonnes">
          {group(
            'kinds',
            t('Type'),
            QUESTION_KINDS.map((k) => [k, KIND_LABELS[k]]),
          )}
          {group('streets', t('Rue'), Object.entries(STREET_LABELS))}
          {group(
            'positions',
            t('Position'),
            ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'].map((p) => [p, p]),
          )}
          {group('stacks', t('Tapis effectif'), [
            ['court', t('Court, 25 bb ou moins')],
            ['moyen', t('Moyen, 26 à 60 bb')],
            ['profond', t('Profond, plus de 60 bb')],
          ])}
        </div>
        <div className="ligne-champs">
          <label>
            {t('Thème')}
            <select
              value={filters.concepts[0] ?? ''}
              onChange={(e) => {
                setSaved('');
                setFilters({
                  ...filters,
                  concepts: e.target.value ? [e.target.value as Concept] : [],
                });
              }}
            >
              <option value="">{t('Tous')}</option>
              {CONCEPTS.map((c) => (
                <option key={c} value={c}>
                  {CONCEPT_LABELS[c]}
                </option>
              ))}
            </select>
          </label>
          {(['minDifficulty', 'maxDifficulty'] as const).map((key) => (
            <label key={key}>
              {key === 'minDifficulty' ? t('Niveau minimal') : t('Niveau maximal')}
              <select
                value={filters[key]}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setSaved('');
                  setFilters(
                    key === 'minDifficulty'
                      ? {
                          ...filters,
                          minDifficulty: v,
                          maxDifficulty: Math.max(v, filters.maxDifficulty),
                        }
                      : {
                          ...filters,
                          maxDifficulty: v,
                          minDifficulty: Math.min(v, filters.minDifficulty),
                        },
                  );
                }}
              >
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
          ))}
        </div>
        <p role="status">
          {empty
            ? t('Aucun exercice ne correspond à ces critères. Retirez un filtre.')
            : `${plural(spots, '{n} spot écrit', '{n} spots écrits')}, ${plural(kinds, '{n} type de question générée', '{n} types de questions générées')}`}
        </p>
        <div className="actions">
          <button type="submit" className="bouton" disabled={empty}>
            {t('Commencer la série')}
          </button>
          <label>
            {t('Nom de la série')}
            <input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
          </label>
          <button
            type="button"
            className="bouton bouton-clair"
            disabled={empty || !name.trim()}
            onClick={() => void save()}
          >
            {t('Enregistrer la série')}
          </button>
        </div>
        {saved && <p role="status">{t('Série « {name} » enregistrée.', { name: saved })}</p>}
      </form>
    </section>
  );
}

const ARCHIVE_DAYS = 14;
/** Un défi porte un jour de calendrier, pas un instant : aucun fuseau n'intervient. */
const dayDate = (day: number) => date(day * 86_400_000, 'UTC');

function Archive() {
  const attempts = useData('archives', () => recentAttempts(500));
  const answered = new Map(
    (attempts.data ?? []).filter((a) => a.mode === 'defi').map((a) => [a.questionId, a.verdict]),
  );
  return (
    <section>
      <h2>{t('Défis précédents')}</h2>
      <ul className="archives">
        {Array.from({ length: ARCHIVE_DAYS }, (_, i) => today() - 1 - i).map((day) => {
          const q = dailyQuestion(day);
          const verdict = answered.get(q.id);
          return (
            <li key={day}>
              <span>{dayDate(day)}</span>
              <a href={href(`/exercices/defi/${day}`)}>{q.title}</a>
              <span>{verdict ? VERDICT_LABELS[verdict] : t('pas encore fait')}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Daily({ day }: { day: number }) {
  const back = { to: '/exercices', label: t('Exercices') };
  if (!Number.isInteger(day) || day > today() || day < today() - 366)
    return (
      <Page title={t('Défi introuvable')} back={back}>
        <p>{t("Ce défi n'est pas disponible à cette date.")}</p>
      </Page>
    );
  return (
    <Page
      title={day === today() ? t('Défi du jour') : t('Défi du {d}', { d: dayDate(day) })}
      back={back}
    >
      <Trainer mode="defi" filters={NO_FILTERS} only={dailyQuestion(day)} />
    </Page>
  );
}

function Single({ id }: { id: string }) {
  const question = questionById(id);
  return (
    <Page title={t('Exercice')} back={{ to: '/exercices', label: t('Exercices') }}>
      {question ? (
        <Trainer mode="theme" filters={NO_FILTERS} only={question} />
      ) : (
        <ErrorNote>{t("Cet exercice n'existe plus.")}</ErrorNote>
      )}
    </Page>
  );
}

import { useState } from 'react';
import type { Street } from '../../../domain/hand.ts';
import type { Concept } from '../../../domain/scenario.ts';
import { allDecisions } from '../../../storage/repo.ts';
import {
  DIMENSIONS,
  ERROR_KINDS,
  mainError,
  measure,
  measured,
  MIN_DECISIONS,
  recalls,
  split,
  weaknesses,
  weekly,
  type By,
  type ErrorKind,
  type Measure,
} from '../../../training/decisions.ts';
import type { Choice } from '../../../training/puzzles.ts';
import { wilson } from '../../../training/stats.ts';
import { now } from '../../clock.ts';
import { ErrorNote } from '../../components/Page.tsx';
import { useData } from '../../hooks.ts';
import { date, num, pct, t } from '../../i18n.ts';
import { CONCEPT_LABELS, STREET_LABELS } from '../../labels.ts';
import { href } from '../../router.ts';
import '../../styles/stats.css';

const KINDS: Record<ErrorKind, string> = {
  passif: t('Trop passif'),
  agressif: t('Trop agressif'),
  taille: t('Mauvaise taille'),
};
const VIEWS = {
  concept: t('Thème'),
  position: t('Position'),
  street: t('Rue'),
  error: t('Erreur'),
  week: t('Semaine'),
};
const WEEKS = 8;

const label = (by: By, key: string): string => {
  if (by === 'concept') return CONCEPT_LABELS[key as Concept];
  if (by === 'street') return STREET_LABELS[key as Street];
  return key.startsWith('duel-') ? t('{p}, tête-à-tête', { p: key.slice(5) }) : key;
};
const lossText = (m: Measure): string =>
  t('{x} bb ± {d}', { x: num(m.loss / 100, 2), d: num(m.margin / 100, 2) });
function rate(m: Measure): string {
  const { low, high } = wilson(m.mistakes, m.count);
  return t('{r} ({a} à {b})', {
    r: pct(m.mistakes / m.count, 0),
    a: num(100 * low),
    b: pct(high, 0),
  });
}

/** Points faibles et progression, d'après les décisions notées par un calcul. */
export function Progress({ choice }: { choice: Choice }) {
  const [view, setView] = useState<keyof typeof VIEWS>('concept');
  const { data, error } = useData('decisions', allDecisions);
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data) return null;
  const mine = data.filter(
    (d) => choice === 'melange' || (d.street === 'preflop') === (choice === 'preflop'),
  );
  const weak = weaknesses(mine);
  const at = now();
  const due = [...recalls(mine).values()].sort((a, b) => a.due - b.due);
  const all = measure(mine);
  const rows = DIMENSIONS.includes(view as By)
    ? [...split(mine, view as By)]
        .map(([key, list]) => ({ key, name: label(view as By, key), m: measure(list) }))
        .sort((a, b) => b.m.count - a.m.count)
    : weekly(mine, at, WEEKS)
        .map(({ from, measure: m }) => ({
          key: String(from),
          name: t('Depuis le {d}', { d: date(from) }),
          m,
        }))
        .filter((r) => r.m.count);
  return (
    <>
      <section>
        <div className="section-tete">
          <h2>{t('Vos points faibles')}</h2>
          <a className="bouton" href={href('/puzzles/faiblesses')}>
            {t('Travailler mes faiblesses')}
          </a>
        </div>
        {weak.length ? (
          <ul className="liste">
            {weak.map(({ by, key, measure: m }) => (
              <li key={by + key}>
                <div className="liste-texte">
                  <strong>{label(by, key)}</strong>
                  <p>
                    {t('{e} erreurs sur {n} décisions, le plus souvent : {k}.', {
                      e: m.mistakes,
                      n: m.count,
                      k: KINDS[mainError(m)].toLowerCase(),
                    })}
                  </p>
                </div>
                <span className="liste-detail">
                  {t('{x} par décision', { x: `−${num(m.loss / 100, 2)} bb` })}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p>
            {measured(all)
              ? t('Aucun point faible établi pour l’instant.')
              : t('Pas assez de données : {n} sur {min} décisions.', {
                  n: all.count,
                  min: MIN_DECISIONS,
                })}
          </p>
        )}
        {due.length > 0 && (
          <p>
            {t('Thèmes ratés à revoir :')}{' '}
            {due
              .map((c) =>
                c.due <= at
                  ? t('{c} dès maintenant', { c: label('concept', c.questionId) })
                  : t('{c} le {d}', { c: label('concept', c.questionId), d: date(c.due) }),
              )
              .join(', ')}
            .
          </p>
        )}
        <p className="nature">
          {t(
            'Un point faible demande au moins {n} décisions comparables et plus d’une erreur sur dix, même à la borne basse de l’intervalle à 95 % : ce seuil est une règle heuristique. Un puzzle refait ou joué avec l’indice ne compte pas.',
            { n: MIN_DECISIONS },
          )}
        </p>
      </section>
      {all.count > 0 && (
        <section>
          <h2>{t('Progression')}</h2>
          <div className="commandes" role="group" aria-label={t('Regrouper par')}>
            {(Object.keys(VIEWS) as (keyof typeof VIEWS)[]).map((v) => (
              <button key={v} type="button" aria-pressed={v === view} onClick={() => setView(v)}>
                {VIEWS[v]}
              </button>
            ))}
          </div>
          <table className="tableau-donnees progression">
            <thead>
              <tr>
                <th scope="col">{VIEWS[view]}</th>
                <th scope="col">{view === 'error' ? t('Nombre') : t('Décisions')}</th>
                <th scope="col">{view === 'error' ? t('Part des décisions') : t('Erreurs')}</th>
                <th scope="col">{t('Perte d’EV moyenne')}</th>
              </tr>
            </thead>
            <tbody>
              {view === 'error'
                ? ERROR_KINDS.map((k) => {
                    const m = measure(mine.filter((d) => d.error === k));
                    return (
                      <Line
                        key={k}
                        name={KINDS[k]}
                        m={m}
                        part={rate({ ...all, mistakes: m.count })}
                        known={measured(all) && m.count > 1}
                      />
                    );
                  })
                : rows.map(({ key, name, m }) => (
                    <Line key={key} name={name} m={m} part={rate(m)} known={measured(m)} />
                  ))}
            </tbody>
          </table>
          <p className="nature">
            {t(
              'Estimations sur vos décisions, avec leur intervalle à 95 %. La perte compare votre action à la meilleure du calcul, en grosses blindes : solveur après le flop, approximation avant. Trop passif : vous avez engagé moins que la solution. Trop agressif : davantage. Mauvaise taille : miser était juste, pas ce montant.',
            )}
          </p>
        </section>
      )}
    </>
  );
}

function Line({
  name,
  m,
  part,
  known,
}: {
  name: string;
  m: Measure;
  part: string;
  known: boolean;
}) {
  return (
    <tr>
      <th scope="row">{name}</th>
      <td>{num(m.count)}</td>
      {known ? (
        <>
          <td>{part}</td>
          <td>{lossText(m)}</td>
        </>
      ) : (
        <td colSpan={2} className="nature">
          {t('pas assez de données')}
        </td>
      )}
    </tr>
  );
}

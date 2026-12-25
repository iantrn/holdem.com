import { SCENE_TEXTS } from '../../../content/puzzles.ts';
import { allPuzzleRuns, getPuzzleRatings, recentPuzzles } from '../../../storage/repo.ts';
import { isRanked, RANKED, SIDES } from '../../../strategy/puzzle.ts';
import {
  bestRun,
  HISTORY,
  missedPuzzles,
  puzzleTally,
  sideOf,
  type Choice,
} from '../../../training/puzzles.ts';
import { ErrorNote, Loading } from '../../components/Page.tsx';
import { enough, RateBar, rateText } from '../../components/Rate.tsx';
import { useData } from '../../hooks.ts';
import { num, plural, t } from '../../i18n.ts';
import { href } from '../../router.ts';
import { Progress } from './Progress.tsx';
import { CHOICE_LABELS, PuzzleList, ratingText } from '../Puzzles.tsx';

export function Report({ choice, version }: { choice: Choice; version: string }) {
  const { data, error } = useData('bilan-puzzles', async () => ({
    ratings: await getPuzzleRatings(),
    attempts: await recentPuzzles(HISTORY),
    runs: await allPuzzleRuns(),
  }));
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data) return <Loading />;
  const mine = data.attempts.filter(
    (a) => isRanked(a.scene) && (choice === 'melange' || sideOf(a.scene) === choice),
  );
  const missed = missedPuzzles(data.attempts, version, choice);
  const all = puzzleTally(mine);
  const sides = SIDES.filter((s) => choice === 'melange' || s === choice);
  return (
    <>
      <dl className="donnees bandeau">
        {sides.map((s) => (
          <div key={s}>
            <dt>{t('Cote {c}', { c: CHOICE_LABELS[s].toLowerCase() })}</dt>
            <dd>{ratingText(data.ratings[s])}</dd>
          </div>
        ))}
        <div>
          <dt>{t('Puzzles joués')}</dt>
          <dd>{num(all.count)}</dd>
        </div>
        {([3, 5] as const).map((m) => (
          <div key={m}>
            <dt>{t('Meilleure série, {n} minutes', { n: m })}</dt>
            <dd>{bestRun(data.runs, m) || t('aucune')}</dd>
          </div>
        ))}
      </dl>
      <p className="nature">
        {t(
          'La cote suit la méthode Glicko : chaque puzzle compte comme un adversaire dont le niveau, de 1 à 5, vient d’une règle heuristique. L’intervalle couvre 95 %.',
        )}
      </p>
      <section>
        <div className="section-tete">
          <h2>{t('Vos erreurs')}</h2>
          {missed.length > 0 && (
            <a className="bouton" href={href('/puzzles/erreurs')}>
              {plural(missed.length, 'Rejouer {n} erreur', 'Rejouer {n} erreurs')}
            </a>
          )}
        </div>
        {missed.length ? (
          <PuzzleList list={missed.slice(0, 8)} />
        ) : (
          <p>{t('Les puzzles que vous ratez viendront ici. Un puzzle réussi ensuite en sort.')}</p>
        )}
      </section>
      <Progress choice={choice} />
      <section>
        <h2>{t('Réussite par thème')}</h2>
        <ul className="liste">
          {RANKED.filter((s) => sides.includes(s.side)).map((s) => {
            const x = puzzleTally(mine.filter((a) => a.scene === s.id));
            return (
              <li key={s.id}>
                <a className="lien-ligne puzzle-theme" href={href(`/puzzles/theme/${s.id}`)}>
                  {SCENE_TEXTS[s.id].name}
                </a>
                {enough(x) && <RateBar x={x} />}
                <span className="liste-detail">{rateText(x)}</span>
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}

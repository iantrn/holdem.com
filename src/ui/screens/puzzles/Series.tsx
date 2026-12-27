import { useEffect, useRef, useState } from 'react';
import type { Verdict } from '../../../domain/scenario.ts';
import { addPuzzleRun, allPuzzleRuns, newId, recentPuzzles } from '../../../storage/repo.ts';
import {
  bestRun,
  RUN_MINUTES,
  RUN_MISTAKES,
  sideOf,
  type Choice,
  type PuzzleAttempt,
} from '../../../training/puzzles.ts';
import { now } from '../../clock.ts';
import { NextDeal } from '../../components/Deal.tsx';
import { ErrorNote, Failure } from '../../components/Page.tsx';
import { useData } from '../../hooks.ts';
import { date, plural, t } from '../../i18n.ts';
import { CHOICE_LABELS, pickSide, PuzzleList, useDeals } from '../Puzzles.tsx';
import { Player } from './Player.tsx';

interface Props {
  choice: Choice;
  minutes: 3 | 5;
  onMinutes: (n: 3 | 5) => void;
  version: string;
}
interface Result {
  choice: Choice;
  correct: number;
  answered: number;
  reason: string;
  since: number;
}

/** Autant de bonnes réponses que possible en trois ou cinq minutes. La troisième erreur arrête. */
export function Series({ choice, minutes, onMinutes, version }: Props) {
  const [playing, setPlaying] = useState(false);
  const [result, setResult] = useState<Result>();
  const [error, setError] = useState('');
  const runs = useData('series', allPuzzleRuns);
  const played = useData('serie-jouee', () => recentPuzzles(100));
  if (playing)
    return (
      <Running
        choice={choice}
        minutes={minutes}
        version={version}
        onEnd={(r) => {
          setResult(r);
          setPlaying(false);
          if (r.answered)
            addPuzzleRun({
              id: newId(),
              at: now(),
              minutes,
              choice: r.choice,
              correct: r.correct,
              answered: r.answered,
            }).catch((e: Error) => setError(e.message));
        }}
      />
    );
  const best = bestRun(runs.data ?? [], minutes);
  const session: PuzzleAttempt[] = result
    ? (played.data ?? []).filter((a) => a.mode === 'serie' && a.at >= result.since)
    : [];
  return (
    <section>
      {result ? (
        <>
          <h2>{result.reason}</h2>
          <p>
            {plural(result.correct, '{n} puzzle réussi', '{n} puzzles réussis')}{' '}
            {t('sur {n}.', { n: result.answered })}{' '}
            {result.correct > 0 && result.correct >= best && t('C’est votre meilleur score.')}
          </p>
        </>
      ) : (
        <>
          <NextDeal />
          <p>
            {t(
              'Une décision par puzzle. La troisième erreur arrête la série. Lire une correction ne met pas le temps en pause.',
            )}
          </p>
        </>
      )}
      {error && <ErrorNote>{error}</ErrorNote>}
      <div className="actions">
        <div className="commandes" role="group" aria-label={t('Durée')}>
          {RUN_MINUTES.map((m) => (
            <button key={m} type="button" aria-pressed={m === minutes} onClick={() => onMinutes(m)}>
              {t('{n} minutes', { n: m })}
            </button>
          ))}
        </div>
        <button type="button" className="bouton" onClick={() => setPlaying(true)}>
          {result ? t('Recommencer') : t('Démarrer la série')}
        </button>
      </div>
      {session.length > 0 && <PuzzleList list={session} />}
      {!!runs.data?.length && (
        <>
          <h2>{t('Vos dernières séries')}</h2>
          <ul className="liste etroit">
            {runs.data
              .slice(-8)
              .reverse()
              .map((r) => (
                <li key={r.id}>
                  <span className="liste-texte">
                    {date(r.at)}
                    <span>
                      {t('{n} minutes', { n: r.minutes })}, {CHOICE_LABELS[r.choice].toLowerCase()}
                    </span>
                  </span>
                  <span className="liste-detail">
                    {t('{a} sur {b}', { a: r.correct, b: r.answered })}
                  </span>
                </li>
              ))}
          </ul>
        </>
      )}
    </section>
  );
}

function Running({
  choice,
  minutes,
  version,
  onEnd,
}: Omit<Props, 'onMinutes'> & { onEnd: (r: Result) => void }) {
  const [since] = useState(now);
  const endsAt = since + minutes * 60_000;
  const [left, setLeft] = useState(minutes * 60_000);
  const [score, setScore] = useState({ correct: 0, mistakes: 0 });
  // Un type choisi en route vaut pour le puzzle suivant : en changer ne permet pas d'en passer un.
  const { deal, error, next } = useDeals(() => pickSide(choice), 'serie');
  const [started] = useState(choice);
  const [mixed, setMixed] = useState(false);
  if (choice !== started && !mixed) setMixed(true);
  const over = useRef(false);
  const end = (reason: string) => {
    if (over.current) return;
    over.current = true;
    const answered = score.correct + score.mistakes;
    onEnd({ choice: mixed ? 'melange' : choice, correct: score.correct, answered, reason, since });
  };
  const finish = useRef(end);
  useEffect(() => {
    finish.current = end;
  });
  useEffect(() => {
    const timer = setInterval(() => {
      const rest = endsAt - now();
      setLeft(Math.max(0, rest));
      if (rest <= 0) finish.current(t('Temps écoulé'));
    }, 250);
    return () => clearInterval(timer);
  }, [endsAt]);
  const seconds = Math.ceil(left / 1000);
  const lost = score.mistakes >= RUN_MISTAKES;
  const answer = (v: Verdict) =>
    setScore((s) => ({
      correct: s.correct + Number(v !== 'mistake'),
      mistakes: s.mistakes + Number(v === 'mistake'),
    }));
  return (
    <>
      <p className="rush-etat">
        <span role="timer">
          {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
        </span>
        <span>{plural(score.correct, '{n} puzzle réussi', '{n} puzzles réussis')}</span>
        <span>{t('Erreurs : {n} sur 3', { n: score.mistakes })}</span>
      </p>
      {error && <Failure>{error}</Failure>}
      {deal && choice !== 'melange' && sideOf(deal.step.scene) !== choice && (
        <p className="nature" role="status">
          {t('Le type choisi s’applique au puzzle suivant.')}
        </p>
      )}
      {deal && (
        <Player
          key={deal.id}
          id={deal.id}
          first={deal.step}
          mode="serie"
          version={version}
          single
          hints={false}
          takeFocus
          onAnswer={answer}
          next={{
            label: lost ? t('Voir le résultat') : t('Puzzle suivant'),
            run: () => (lost ? end(t('Trois erreurs')) : next()),
          }}
        />
      )}
    </>
  );
}

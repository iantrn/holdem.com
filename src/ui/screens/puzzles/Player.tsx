import { ChevronFirst, ChevronLast, ChevronLeft, ChevronRight, Lightbulb } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { SCENE_TEXTS } from '../../../content/puzzles.ts';
import { potTotal } from '../../../domain/hand.ts';
import type { Verdict } from '../../../domain/scenario.ts';
import { saveDecisions, savePuzzle } from '../../../storage/repo.ts';
import { isRanked, type PuzzleStep } from '../../../strategy/puzzle.ts';
import { decisionOf } from '../../../training/decisions.ts';
import { difficultyOf, type PuzzleAttempt, type PuzzleMode } from '../../../training/puzzles.ts';
import { now } from '../../clock.ts';
import { Icon } from '../../components/Icon.tsx';
import { ErrorNote } from '../../components/Page.tsx';
import { ActionLog, PokerTable } from '../../components/PokerTable.tsx';
import { Sigles } from '../../components/Sigle.tsx';
import { focusOnMount, useKeys } from '../../hooks.ts';
import { bb, pct, t } from '../../i18n.ts';
import { puzzleService } from '../../puzzles.ts';
import { Correction } from './Correction.tsx';
import { formatOf, momentOf, moveText, needBasis } from './words.ts';

interface Props {
  /** Première décision du puzzle. Monter avec une clé par puzzle. */
  first: PuzzleStep;
  mode: PuzzleMode;
  version: string;
  /** Identifiant d'enregistrement, tiré par l'appelant. */
  id: string;
  /** Une seule décision par puzzle, pour les séries. */
  single?: boolean;
  /** Pas d'indice pendant une série. */
  hints?: boolean;
  /** Faux si le joueur a déjà vu la correction : la décision ne dit plus rien de ses points faibles. */
  counted?: boolean | undefined;
  takeFocus?: boolean;
  onAnswer?: (verdict: Verdict) => void;
  /** Bouton qui suit le puzzle, et son action. Absent : le puzzle est seul. */
  next?: { label: string; run: () => void } | undefined;
  /** Contenu sur la ligne du verdict. */
  after?: (attempt: PuzzleAttempt | undefined) => ReactNode;
  /** Sous le puzzle, puis dans « Détails » une fois la réponse donnée. */
  foot?: ReactNode;
}

/** Un puzzle : la table, la décision, la correction, puis la suite du coup. */
export function Player(props: Props) {
  const {
    first,
    mode,
    version,
    id,
    single,
    hints = true,
    counted = true,
    takeFocus,
    next,
    after,
    foot,
  } = props;
  const [step, setStep] = useState(first);
  const [path, setPath] = useState<number[]>([]);
  const [picked, setPicked] = useState<number>();
  const [follow, setFollow] = useState<PuzzleStep>();
  const [frame, setFrame] = useState(first.states.length - 1);
  const [hint, setHint] = useState(false);
  const [saved, setSaved] = useState<PuzzleAttempt>();
  const [error, setError] = useState('');
  const shownAt = useRef(0);
  const attempt = useRef<PuzzleAttempt>(undefined);

  useEffect(() => {
    shownAt.current = performance.now();
    if (!single) puzzleService().current.begin(first);
  }, [first, single]);

  const ask = step.ask!;
  /** Actions proposées, par rang dans la solution : celles que le calcul sait noter. */
  const offered = ask.options.flatMap((o, i) => (o.verdict ? [i] : []));
  const decision = step.states.length - 1;
  // Une fois la réponse donnée, la relecture va jusqu'à la fin connue du coup.
  const states = follow?.states ?? step.states;
  const state = states[Math.min(frame, states.length - 1)];
  const go = (n: number) => setFrame(Math.min(Math.max(n, 0), states.length - 1));

  const answer = (i: number) => {
    const option = ask.options[i];
    const verdict = option?.verdict;
    if (picked !== undefined || !verdict) return;
    setPicked(i);
    setFrame(decision);
    const old = attempt.current;
    const kept: PuzzleAttempt = {
      id,
      at: old?.at ?? now(),
      mode,
      scene: first.scene,
      seed: first.seed,
      version,
      choices: [...(old?.choices ?? []), i],
      verdicts: [...(old?.verdicts ?? []), verdict],
      // La décision la plus dure fait le niveau du puzzle.
      difficulty: Math.max(old?.difficulty ?? 1, difficultyOf(ask)),
      hint: hint || (old?.hint ?? false),
      ms: (old?.ms ?? 0) + performance.now() - shownAt.current,
    };
    attempt.current = kept;
    const failed = (e: unknown) => setError(e instanceof Error ? e.message : String(e));
    savePuzzle(kept).then(setSaved, failed);
    // Un indice lu, un puzzle refait ou une approximation à trois ne se comparent pas au reste.
    if (counted && !kept.hint && isRanked(first.scene))
      saveDecisions([
        { ...decisionOf(step, ask, i), id: `${id}:${kept.choices.length}`, at: now() },
      ]).catch(failed);
    props.onAnswer?.(verdict);
    if (single) return;
    const { current } = puzzleService();
    const more = [...path, option.next];
    current.follow(more).then((s) => {
      setFollow(s);
      // La décision suivante est affichée d'ici peu : ses suites se préparent déjà.
      current.prepare(s, more);
      if (!s.ask) savePuzzle({ ...kept, done: true }).then(setSaved, failed);
    }, failed);
  };
  const goOn = () => {
    if (!follow?.ask || picked === undefined) return;
    setPath([...path, ask.options[picked].next]);
    setStep(follow);
    setFrame(follow.states.length - 1);
    setFollow(undefined);
    setPicked(undefined);
    setHint(false);
    shownAt.current = performance.now();
  };

  // Tant que la suite se calcule, le clavier attend : il ne doit pas la faire sauter.
  const waiting = picked !== undefined && !single && !follow && !error;
  const forward = picked === undefined || waiting ? undefined : follow?.ask ? goOn : next?.run;
  useKeys((key, e) => {
    if (/^[1-9]$/.test(key)) answer(offered[Number(key) - 1]);
    else if (key.toLowerCase() === 'i' && hints && picked === undefined) setHint(true);
    else if (key === 'ArrowLeft') go(frame - 1);
    else if (key === 'ArrowRight') go(frame + 1);
    else if (key === ' ' || key.toLowerCase() === 'n') {
      // Espace garde son rôle habituel sur le bouton qui a le focus.
      const target = e.target instanceof HTMLElement ? e.target : null;
      if (!forward || (key === ' ' && target?.closest('button, a, summary'))) return;
      e.preventDefault();
      forward();
    }
  });

  const here = step.states[decision];
  const { hero, names } = step;
  const nameOf = names.map((n, i) => (i === hero ? t('Vous') : n));
  const ended = follow?.end;
  const last = frame >= states.length - 1;
  const showRival = ended?.type === 'abattage' && last && step.rival;
  const replayable = (
    [
      [ChevronFirst, t('Début'), 0, frame === 0],
      [ChevronLeft, t('Précédent'), frame - 1, frame === 0],
      [ChevronRight, t('Suivant'), frame + 1, last],
      [ChevronLast, t('Fin'), states.length - 1, last],
    ] as const
  ).map(([icon, label, to, off]) => (
    <button key={label} type="button" disabled={off} onClick={() => go(to)} aria-label={label}>
      <Icon of={icon} />
    </button>
  ));
  const history = (
    <div className="puzzle-coup">
      <div className="commandes" role="group" aria-label={t('Revoir le coup')}>
        {replayable}
      </div>
      <ActionLog state={state} hero={hero} names={names} />
    </div>
  );

  return (
    <article className="question puzzle" data-puzzle={`${first.scene}:${first.seed}`}>
      <header className="question-tete">
        <h2
          key={path.length}
          tabIndex={-1}
          ref={takeFocus || path.length ? focusOnMount : undefined}
        >
          {momentOf(step)}
        </h2>
        <div className="etiquettes">
          <span className="etiquette">{formatOf(step)}</span>
          <span className="etiquette etiquette-niveau">
            {t('Niveau {n} sur 5', { n: difficultyOf(ask) })}
          </span>
          {hints && (
            <button
              type="button"
              className="bouton bouton-clair"
              disabled={hint || picked !== undefined}
              onClick={() => setHint(true)}
            >
              <Icon of={Lightbulb} size={16} />
              {t('Indice')}
            </button>
          )}
        </div>
      </header>

      <div className="question-spot">
        <PokerTable
          state={state}
          hero={hero}
          names={nameOf}
          positions={names}
          revealed={showRival ? [showRival.seat] : []}
          winners={last && ended ? ended.winners : []}
        />
      </div>

      <div className="question-reponse">
        <dl className="donnees puzzle-situation">
          <div>
            <dt>{t('Votre position')}</dt>
            <dd>
              <Sigles text={names[hero]} />
            </dd>
          </div>
          <div>
            <dt>{t('Pot')}</dt>
            <dd>{bb(potTotal(here))}</dd>
          </div>
          {ask.call > 0 && (
            <div>
              <dt>{t('À suivre')}</dt>
              <dd>{bb(ask.call)}</dd>
            </div>
          )}
          <div>
            <dt>{t('Votre tapis')}</dt>
            <dd>{bb(here.stacks[hero])}</dd>
          </div>
        </dl>

        {picked === undefined ? (
          <>
            <ol className="choix choix-barre" aria-label={t('Vos choix')}>
              {offered.map((i, rank) => (
                <li key={i}>
                  <button type="button" onClick={() => answer(i)}>
                    <kbd aria-hidden="true">{rank + 1}</kbd>
                    <span>{moveText(ask.options[i], ask, here)}</span>
                  </button>
                </li>
              ))}
            </ol>
            {offered.length < ask.options.length && (
              <p className="nature">
                {t('Suivre n’est pas proposé : ce calcul ne sait pas noter cette action.')}
              </p>
            )}
            {hint && <Hint step={step} />}
            {history}
          </>
        ) : (
          <Correction
            key={path.length}
            step={step}
            picked={picked}
            follow={follow}
            waiting={waiting}
            onContinue={goOn}
            next={next}
            history={history}
            foot={foot}
          >
            {after?.(saved)}
          </Correction>
        )}
        {error && <ErrorNote>{error}</ErrorNote>}
        {picked === undefined && foot}
      </div>
    </article>
  );
}

/** L'idée du scénario et le chiffre utile : de quoi raisonner. Son nom dirait parfois la réponse. */
function Hint({ step }: { step: PuzzleStep }) {
  const need = step.ask?.need;
  return (
    <div
      className="note puzzle-indice"
      role="status"
      ref={(e) => e?.scrollIntoView({ block: 'nearest' })}
    >
      <p>{SCENE_TEXTS[step.scene].idea}</p>
      {need !== undefined && (
        <p>
          {t('Pour suivre, il faut {x} d’équité.', { x: pct(need) })}{' '}
          <span className="nature">{needBasis(step)}</span>
        </p>
      )}
    </div>
  );
}

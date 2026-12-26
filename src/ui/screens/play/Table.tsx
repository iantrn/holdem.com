import { useEffect, useRef, useState } from 'react';
import type { Advice } from '../../../strategy/advice.ts';
import { BOTS, type BotId } from '../../../strategy/bots.ts';
import { duelMove } from '../../../strategy/duel.ts';
import { rngFrom } from '../../../domain/rng.ts';
import {
  legalActions,
  positionOf,
  viewFor,
  type Action,
  type HandState,
} from '../../../domain/hand.ts';
import { fromConfig, replay, type HandSetup } from '../../../domain/record.ts';
import type { Verdict } from '../../../domain/scenario.ts';
import { adviceSeed, judge } from '../../../strategy/review.ts';
import { newId, saveHand } from '../../../storage/repo.ts';
import { now } from '../../clock.ts';
import { ActionBar } from '../../components/ActionBar.tsx';
import { AdvicePanel, LINE_LABELS } from '../../components/AdvicePanel.tsx';
import { DuelReview } from './Duel.tsx';
import { EndReview } from './EndReview.tsx';
import { Outcome, winnersOf } from '../../components/Outcome.tsx';
import { ErrorNote, Page } from '../../components/Page.tsx';
import { VerdictIcon } from '../../components/Verdict.tsx';
import { Volet } from '../../components/Volet.tsx';
import { ActionLog, actionText, PokerTable } from '../../components/PokerTable.tsx';
import { compute } from '../../compute.ts';
import { useAsync, useKeys } from '../../hooks.ts';
import { firstSentence, nbsp, t } from '../../i18n.ts';
import { BASIS_LABELS, VERDICT_LABELS } from '../../labels.ts';
import { href, navigate } from '../../router.ts';
import { studySituation } from '../../study.ts';
import { equityNote, movedOn, type Game } from './game.ts';

interface Feedback {
  action: Action;
  verdict: Verdict;
  why: string;
  sizing: string | null;
  advice: Advice;
}

/** Délai sous lequel une deuxième décision est prise pour un double clic. */
const DOUBLE_CLICK = 300;

/** L'erreur du calcul s'affiche déjà avec l'indice. */
const ignore = () => undefined;

/** Action d'un bot, d'après ses cartes, le tableau visible et les actions passées. */
async function botAction(
  state: HandState,
  past: Action[],
  bot: Game['bots'][number],
  seed: string,
): Promise<{ action: Action; ruled: boolean }> {
  const rules = (by: BotId) =>
    compute('bot', { setup: masked(state), actions: past, bot: by, seed });
  if (bot !== 'solveur') return { action: await rules(bot ?? 'equilibre'), ruled: false };
  const found = await duelMove(studySituation, state, rngFrom(seed), () => rules('equilibre'));
  return { action: found.action, ruled: found.basis === 'heuristique' };
}

/** Ce que voit une place, prêt à être envoyé au calcul. */
const masked = (state: HandState): HandSetup => fromConfig(viewFor(state, state.toAct).config);

export function Table({
  game,
  onChange,
  onNext,
  onQuit,
}: {
  game: Game;
  onChange: (g: Game) => void;
  onNext?: (() => void) | undefined;
  onQuit: () => void;
}) {
  const { setup, hero, bots, mode, seed } = game;
  const duel = bots.includes('solveur');
  const [actions, setActions] = useState(game.actions);
  const [error, setError] = useState('');
  /** Message du calcul qui a échoué pendant le tour d'un bot. */
  const [stuck, setStuck] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [hint, setHint] = useState(false);
  const [reveal, setReveal] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>();
  // Même main dans un autre onglet : suivre celui qui a joué.
  const [seen, setSeen] = useState(game.actions);
  if (seen !== game.actions) {
    setSeen(game.actions);
    if (movedOn(game.actions, actions)) {
      setActions(game.actions);
      setFeedback(undefined);
      setHint(false);
    }
  }
  const states = replay(setup, actions);
  const state = states[states.length - 1];
  const step = actions.length;
  const seats = setup.stacks.length;
  const legal = legalActions(state);
  const myTurn = legal?.seat === hero;
  const done = state.status === 'complete';
  const heroOut = state.folded[hero];
  // La relecture peut finir juste après « Main suivante » : elle ne doit pas ramener l'ancienne main.
  const left = useRef(false);
  const leave = (go: () => void) => () => {
    left.current = true;
    go();
  };
  const saved = useRef(onChange);
  useEffect(() => {
    saved.current = onChange;
  });

  const play = (action: Action, rules = false) => {
    const next = [...actions, action];
    const ruled = rules ? [...(game.ruled ?? []), step] : game.ruled;
    setActions(next);
    setHint(false);
    saved.current({ ...game, actions: next, ruled });
  };

  // Tour d'un bot : il ne reçoit que ses cartes, le tableau visible et les actions.
  const botTurn = legal && !myTurn ? step : null;
  const delay = heroOut ? 60 : game.fast ? 200 : 700;
  const latest = useRef({ play, state, actions });
  useEffect(() => {
    latest.current = { play, state, actions };
  });
  useEffect(() => {
    if (botTurn === null) return;
    let alive = true;
    const { state: s, actions: past } = latest.current;
    const wait = new Promise((r) => setTimeout(r, delay));
    Promise.all([botAction(s, past, bots[s.toAct], `${seed} ${botTurn}`), wait]).then(
      ([{ action, ruled }]) => alive && latest.current.play(action, ruled),
      (e: Error) => alive && setStuck(e.message),
    );
    return () => {
      alive = false;
    };
  }, [botTurn, delay, bots, seed, attempt]);

  const guided = mode === 'guide';
  const asked = useRef<Promise<Advice>>(undefined);
  const advice = useAsync<Advice>(guided && myTurn ? `${seed} ${step}` : null, () => {
    asked.current = compute('advice', {
      setup: masked(state),
      actions,
      seed: adviceSeed(step),
    });
    return asked.current;
  });

  // Le bouton utilisé disparaît avec la décision : le focus passe à ce qui le remplace.
  const acted = useRef(-Infinity);
  const bar = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (acted.current < 0 || document.activeElement !== document.body) return;
    (bar.current ?? end.current)?.focus({ preventScroll: true });
  }, [step, myTurn, done]);

  const act = (action: Action) => {
    const at = performance.now();
    if (at - acted.current < DOUBLE_CLICK) return;
    acted.current = at;
    setFeedback(undefined);
    // L'avis peut arriver après une action rapide : il s'affiche dès qu'il est prêt.
    if (guided)
      void asked.current?.then((a) => {
        const verdict = judge(state, action, a);
        if (verdict) setFeedback({ action, ...verdict, advice: a });
      }, ignore);
    play(action);
  };

  const position = (seat: number) => positionOf(seat, setup.button, seats);
  const nameOf = (seat: number) => {
    const bot = bots[seat] ?? 'equilibre';
    return seat === hero ? t('Vous') : bot === 'solveur' ? t('Solveur') : t(BOTS[bot].name);
  };
  const names = setup.stacks.map((_, i) => nameOf(i));
  const full = (seat: number) =>
    seat === hero ? t('Vous') : `${nameOf(seat)} (${position(seat)})`;
  const last = step > game.given ? state.log.at(-1) : undefined;

  const save = async () => {
    setSaving(true);
    const at = now();
    const id = newId();
    try {
      await saveHand(
        {
          schema: 1,
          id,
          createdAt: at,
          source: 'bot',
          title: game.from
            ? t('Suite : {x}', { x: game.from.title }).slice(0, 200)
            : t('Main contre des bots, {p}', { p: position(hero) }),
          hero,
          names,
          setup,
          actions,
          tags: [t('bots')],
          notes: '',
        },
        at,
      );
      navigate(`/analyser/main/${id}`);
    } catch (e) {
      setSaving(false);
      setError(t('Enregistrement impossible. {e}', { e: (e as Error).message }));
    }
  };

  useKeys((key, event) => {
    if (!done || !onNext || (key !== ' ' && key.toLowerCase() !== 'n')) return;
    // Espace garde son rôle habituel sur le bouton qui a le focus.
    if (
      key === ' ' &&
      event.target instanceof HTMLElement &&
      event.target.closest('button, summary')
    )
      return;
    event.preventDefault();
    leave(onNext)();
  });

  const log = <ActionLog state={state} hero={hero} />;
  return (
    <Page
      title={
        game.from ? game.from.title : duel ? t('Main contre le solveur') : t('Main contre des bots')
      }
      actions={
        !done && (
          <button type="button" className="bouton bouton-clair" onClick={leave(onQuit)}>
            {t('Abandonner la main')}
          </button>
        )
      }
    >
      <div className="jeu">
        <div className="jeu-table">
          <PokerTable
            state={state}
            hero={hero}
            names={names}
            revealed={
              done && (reveal || state.result?.showdown)
                ? setup.holes.flatMap((h, i) => (h && (reveal || !state.folded[i]) ? [i] : []))
                : []
            }
            winners={winnersOf(state)}
          />
          {/* Main finie : le résultat suffit à l'œil. */}
          <p role="status" className={done ? 'sr-only' : 'jeu-etat'}>
            {last && `${actionText(last, last.seat === hero, full(last.seat))}. `}
            {last && !done && game.ruled?.includes(step - 1) && t('Choix heuristique. ')}
            {done ? (
              ''
            ) : myTurn ? (
              <strong>{t('À vous de parler.')}</strong>
            ) : stuck ? (
              ''
            ) : (
              t('Un bot réfléchit…')
            )}
          </p>
          {stuck && (
            <>
              <ErrorNote>{t('Le bot n’a pas pu jouer. {e}', { e: stuck })}</ErrorNote>
              <div className="actions">
                <button
                  type="button"
                  className="bouton"
                  onClick={() => {
                    setStuck('');
                    setAttempt((n) => n + 1);
                  }}
                >
                  {t('Réessayer')}
                </button>
              </div>
            </>
          )}
          {error && <ErrorNote>{error}</ErrorNote>}
          {myTurn && (
            <ActionBar key={step} state={state} legal={legal} onAction={act} keys ref={bar} />
          )}
          <Outcome state={state} hero={hero} nameOf={full} />
          {done && (
            <div
              className="suite"
              role="group"
              aria-label={t('Après la main')}
              ref={end}
              tabIndex={-1}
            >
              {onNext ? (
                <button type="button" className="bouton" onClick={leave(onNext)}>
                  <kbd aria-hidden="true">{t('Espace')}</kbd> {t('Main suivante')}
                </button>
              ) : (
                <a className="bouton" href={href(game.from!.path)} onClick={onQuit}>
                  {t('Revenir à la situation')}
                </a>
              )}
              <details className="autres">
                <summary className="bouton bouton-clair">{t('Autres actions')}</summary>
                <div className="actions">
                  <button
                    type="button"
                    className="bouton bouton-clair"
                    disabled={saving}
                    onClick={() => void save()}
                  >
                    {t('Enregistrer et relire')}
                  </button>
                  <button
                    type="button"
                    className="bouton bouton-clair"
                    onClick={() => {
                      setFeedback(undefined);
                      setReveal(false);
                      const past = actions.slice(0, game.given);
                      setActions(past);
                      // Une donne déjà vue ne dit plus rien du niveau.
                      onChange({
                        ...game,
                        actions: past,
                        ruled: [],
                        notes: undefined,
                        counted: true,
                      });
                    }}
                  >
                    {t('Rejouer la même donne')}
                  </button>
                  <label className="case">
                    <input
                      type="checkbox"
                      checked={reveal}
                      onChange={(e) => {
                        setReveal(e.target.checked);
                        // Cochée à la souris, la case rend le focus : Espace doit passer à la main suivante.
                        if (!e.target.matches(':focus-visible'))
                          end.current?.focus({ preventScroll: true });
                      }}
                    />
                    {t('Montrer toutes les cartes')}
                  </label>
                  <button type="button" className="bouton bouton-clair" onClick={leave(onQuit)}>
                    {t('Changer de table')}
                  </button>
                </div>
              </details>
            </div>
          )}
        </div>
        <aside className="jeu-cote" aria-label={t('Aide et déroulé')}>
          {/* Main finie : la relecture reprend cet avis avec les autres. */}
          {guided && feedback && !done && (
            <section className="avis" data-verdict={feedback.verdict} aria-live="polite">
              <h2>
                <VerdictIcon verdict={feedback.verdict} />
                {LINE_LABELS[feedback.action.type]}
                {'\u00a0:'} {VERDICT_LABELS[feedback.verdict].toLowerCase()}
              </h2>
              <p>
                <span className="etiquette">{BASIS_LABELS[feedback.advice.basis].name}</span>{' '}
                {firstSentence(nbsp(feedback.why))}
              </p>
              <Volet title={t('Pourquoi')} hint={t('équité, taille')}>
                <p>{nbsp(feedback.why)}</p>
                {feedback.sizing && <p>{nbsp(feedback.sizing)}</p>}
                <p className="nature">{equityNote(feedback.advice)}</p>
              </Volet>
            </section>
          )}
          {done &&
            (duel ? (
              <DuelReview
                game={game}
                actions={actions}
                state={state}
                onChange={(g) => {
                  if (!left.current) onChange(g);
                }}
              >
                {log}
              </DuelReview>
            ) : (
              <EndReview game={game} actions={actions} state={state}>
                {log}
              </EndReview>
            ))}
          {guided && myTurn && (
            <section>
              <button
                type="button"
                className="bouton bouton-clair"
                aria-expanded={hint}
                disabled={!advice.data}
                onClick={() => setHint((h) => !h)}
              >
                {hint ? t('Masquer l’indice') : t('Voir un indice')}
              </button>
              {advice.error && <ErrorNote>{advice.error}</ErrorNote>}
              {hint && advice.data && (
                <>
                  <h2>{t('Indice')}</h2>
                  <AdvicePanel advice={advice.data} state={state} />
                </>
              )}
            </section>
          )}
          {!done && (
            <section>
              <h2>{t('Déroulé')}</h2>
              {log}
            </section>
          )}
        </aside>
      </div>
    </Page>
  );
}

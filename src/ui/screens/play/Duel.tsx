import { Fragment, useEffect, type ReactNode } from 'react';
import { positionOf, type Action, type HandState } from '../../../domain/hand.ts';
import { replay } from '../../../domain/record.ts';
import { conceptOf, reviewDuel, type Basis, type DuelNote } from '../../../strategy/duel.ts';
import { recordDuel, type CostlyHand } from '../../../storage/repo.ts';
import { errorKind, positionIn, type Decision } from '../../../training/decisions.ts';
import { now } from '../../clock.ts';
import { ErrorNote } from '../../components/Page.tsx';
import { Cards } from '../../components/Card.tsx';
import { actionText } from '../../components/PokerTable.tsx';
import { VerdictMark } from '../../components/Verdict.tsx';
import { Volet } from '../../components/Volet.tsx';
import { useAsync } from '../../hooks.ts';
import { bb, date, num, pct, t } from '../../i18n.ts';
import { STREET_LABELS } from '../../labels.ts';
import { href } from '../../router.ts';
import { studySituation } from '../../study.ts';
import type { Game } from './game.ts';

const BASES: Record<Basis, [string, string]> = {
  solveur: [
    t('Solveur'),
    t(
      'Équilibre calculé face aux mains que ce bot peut vraiment avoir. Les notes préflop entrent dans vos points faibles. Celles d’après ne valent que contre lui.',
    ),
  ],
  approximation: [
    t('Approximation'),
    t('Calcul incomplet, faute de temps : la note est indicative et ne compte pas.'),
  ],
  heuristique: [
    t('Heuristique'),
    t('Situation hors de ce que le solveur couvre : la décision n’est pas notée.'),
  ],
};

/** Décision d'une main, prête pour les points faibles. */
function toDecision(game: Game, state: HandState, note: DuelNote, at: number): Decision {
  const { options, picked, best } = note;
  const { verdict = 'mistake', loss } = options[picked!];
  const moves = options.map((o) => ({ ...o.action, to: 0, verdict: o.verdict }));
  const names = [0, 1].map((i) => positionOf(i, game.setup.button, 2));
  return {
    id: `${game.seed}-${note.index}`,
    at,
    source: 'main',
    concept: conceptOf(state),
    position: positionIn(names, game.hero),
    street: state.street,
    verdict,
    error: verdict === 'mistake' ? errorKind(moves, picked!, best) : null,
    loss: loss!,
  };
}

const lossOf = (counted: DuelNote[]) =>
  counted.reduce((sum, n) => sum + n.options[n.picked!].loss!, 0);

/** Relit la main et, la première fois, garde ses notes sûres. */
async function review(game: Game, actions: Action[]): Promise<DuelNote[]> {
  if (game.notes) return game.notes;
  const notes = await reviewDuel(studySituation, game.setup, actions, game.hero);
  if (!game.counted) {
    const states = replay(game.setup, actions);
    const at = now();
    const counted = notes.filter((n) => n.counted);
    await recordDuel(
      counted.filter((n) => n.trains).map((n) => toDecision(game, states[n.index], n, at)),
      {
        seed: game.seed,
        at,
        loss: counted.some((n) => n.options[n.picked!].verdict === 'mistake') ? lossOf(counted) : 0,
        setup: game.setup,
        hero: game.hero,
        actions,
        ruled: game.ruled ?? [],
        notes,
      },
    );
  }
  return notes;
}

/** Un calcul partiel penche d'un côté, il ne tranche pas. */
const ROUGH = { best: t('plutôt bon'), ok: '', mistake: t('plutôt une erreur') };

const said = (o: Action) =>
  ({
    fold: t('se coucher'),
    check: t('parole'),
    call: t('suivre'),
    bet: t('miser'),
    raise: t('relancer à'),
  })[o.type] + ('to' in o ? ` ${bb(o.to)}` : '');

function Note({ note }: { note: DuelNote }) {
  const mine = note.picked === null ? undefined : note.options[note.picked];
  if (!note.options.length)
    return (
      <p>
        {note.basis === 'heuristique'
          ? t('Hors de ce que le solveur couvre.')
          : t('La solution n’amène jamais cette main ici.')}
      </p>
    );
  return (
    <p>
      {!mine
        ? t('Cette action n’est pas dans le calcul.')
        : mine.loss === null
          ? t('Le solveur ne chiffre pas cette action.')
          : t('Perte : {x}.', { x: bb(mine.loss) })}{' '}
      {t('Le solveur : {x}.', {
        x: note.options
          .filter((o) => o.play >= 0.005)
          .map((o) => `${said(o.action)} ${pct(o.play, 0)}`)
          .join(', '),
      })}
    </p>
  );
}

export function DuelReview({
  game,
  actions,
  state,
  onChange,
  children,
}: {
  game: Game;
  actions: Action[];
  state: HandState;
  onChange: (g: Game) => void;
  /** Déroulé de la main, pour « Détails ». */
  children: ReactNode;
}) {
  const { data, error } = useAsync(`${game.seed} ${JSON.stringify(actions)}`, () =>
    review(game, actions),
  );
  // La main suivante a pu commencer pendant la relecture : cet écran n'existe alors plus.
  useEffect(() => {
    if (data && !game.notes) onChange({ ...game, actions, counted: true, notes: data });
  }, [data, game, actions, onChange]);
  const counted = data?.filter((n) => n.counted) ?? [];
  const bases = [...new Set(data?.map((n) => n.basis))];
  const ruled = game.ruled?.filter((i) => i < actions.length) ?? [];
  return (
    <section>
      <h2>{t('Vos décisions')}</h2>
      {error && <ErrorNote>{error}</ErrorNote>}
      {!error && (
        <p role="status">
          {!data
            ? t('Relecture en cours…')
            : !data.length
              ? t('Vous n’avez pris aucune décision dans cette main.')
              : counted.length
                ? t('Perte d’EV des décisions sûres : {x}, estimation du solveur.', {
                    x: bb(lossOf(counted)),
                  })
                : t('Aucune décision assez sûre pour compter.')}
        </p>
      )}
      {!!data?.length && (
        <>
          <p>
            {bases.map((b) => (
              <Fragment key={b}>
                <span className="etiquette">{BASES[b][0]}</span>{' '}
              </Fragment>
            ))}
          </p>
          <ol className="liste bilan">
            {data.map((n) => {
              const verdict = n.picked === null ? undefined : n.options[n.picked].verdict;
              return (
                <li key={n.index} data-verdict={verdict}>
                  <details>
                    <summary>
                      {verdict ? (
                        <VerdictMark
                          verdict={verdict}
                          label={n.basis === 'solveur' ? undefined : ROUGH[verdict]}
                        />
                      ) : (
                        <span className="nature">
                          {n.picked !== null && n.options[n.picked].loss !== null
                            ? t('trop incertain pour trancher')
                            : t('non notée')}
                        </span>
                      )}
                      {STREET_LABELS[state.log[n.index].street]}
                      {'\u00a0:'} {actionText(state.log[n.index], true, t('Vous'))}
                    </summary>
                    <Note note={n} />
                  </details>
                </li>
              );
            })}
          </ol>
        </>
      )}
      <Volet title={t('Détails')} hint={t('déroulé, méthode, points faibles')}>
        {children}
        {ruled.length > 0 && (
          <p className="nature">
            {t('Le bot a joué {n} fois par heuristique, hors de ce que le solveur couvre.', {
              n: num(ruled.length),
            })}
          </p>
        )}
        {!!data?.length && (
          <>
            <p className="nature">
              {bases.map((b) => (
                <span key={b}>
                  <strong>{BASES[b][0]}.</strong> {BASES[b][1]}{' '}
                </span>
              ))}
              {t('Le résultat du coup n’entre pas dans ce jugement.')}
            </p>
            <p>
              <a href={href('/puzzles/faiblesses')}>{t('Travailler mes faiblesses')}</a>
            </p>
          </>
        )}
      </Volet>
    </section>
  );
}

/** Mains où les décisions sûres ont le plus coûté. */
export function Costly({
  hands,
  onOpen,
}: {
  hands: CostlyHand[];
  onOpen: (h: CostlyHand) => void;
}) {
  return (
    <section className="profils">
      <h2>{t('Vos mains les plus coûteuses')}</h2>
      {hands.length ? (
        <ul className="liste">
          {hands.map((h) => (
            <li key={h.seed}>
              <button type="button" className="lien-ligne" onClick={() => onOpen(h)}>
                <Cards cards={h.setup.holes[h.hero]!} size="s" held />{' '}
                {t('Perte : {x}', { x: bb(h.loss) })}
              </button>
              <span className="liste-detail">{date(h.at)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p>{t('Elles viendront ici après vos premières mains contre le solveur.')}</p>
      )}
      <p className="nature">
        {t(
          'Perte d’EV des seules décisions notées avec certitude, estimée par le solveur. Le gain ou la perte du coup n’y entre pas.',
        )}
      </p>
    </section>
  );
}

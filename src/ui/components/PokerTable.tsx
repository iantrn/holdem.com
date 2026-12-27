import { Fragment, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import type { Card } from '../../domain/cards.ts';
import {
  positionOf,
  potTotal,
  visibleBoard,
  type HandState,
  type LogEntry,
  type Street,
} from '../../domain/hand.ts';
import { bb, t } from '../i18n.ts';
import { STREET_LABELS } from '../labels.ts';
import { myHand } from '../my-hand.ts';
import { Cards, PlayingCard } from './Card.tsx';
import { Chips } from './Chips.tsx';
import { Sigles } from './Sigle.tsx';

interface Props {
  state: HandState;
  hero: number;
  names?: readonly string[] | undefined;
  /** Positions affichées, quand la table a plus de six places. */
  positions?: readonly string[];
  /** Places dont les cartes sont montrées, en plus du héros. */
  revealed?: readonly number[];
  /** Places gagnantes à mettre en avant. */
  winners?: readonly number[];
}

/** La main du joueur, sous sa plaque et hors du flux : rien ne bouge autour. En abrégé si l'écran est trop étroit. */
function MyHand({ texts: [full, short] }: { texts: [string, string] }) {
  const line = useRef<HTMLParagraphElement>(null);
  const [narrow, setNarrow] = useState(false);
  useLayoutEffect(() => {
    const me = line.current;
    const table = me?.closest('.table');
    if (!me || !table) return;
    // La phrase entière reste mesurable même quand l'abrégé est affiché.
    const fit = () => {
      const wide = Math.max(me.offsetWidth, me.firstElementChild!.scrollWidth + 18);
      setNarrow(wide > table.clientWidth);
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(table);
    return () => watch.disconnect();
  }, [full]);
  return (
    <p className="place-main" ref={line}>
      <span className={narrow ? 'sr-only' : undefined}>
        <span className="sr-only">{t('Votre main :')} </span>
        {full}
      </span>
      {narrow && <span aria-hidden="true">{short}</span>}
    </p>
  );
}

/** Table vue par le héros, toujours en bas. Les places sont à cheval sur le bord du drap. */
export function PokerTable({ state, hero, names, positions, revealed = [], winners = [] }: Props) {
  const seats = state.stacks.length;
  const board = visibleBoard(state);
  // Les places les plus écartées touchent le bord, quel que soit leur nombre.
  const spread = Math.max(
    ...state.stacks.map((_, i) => Math.abs(Math.sin((2 * Math.PI * i) / seats))),
    0.5,
  );
  const collected = potTotal(state) - state.streetBets.reduce((a, b) => a + b, 0);
  return (
    <div className="table" data-seats={seats} data-rue={state.street}>
      <div className="table-centre">
        <div className="table-tableau">
          {Array.from({ length: 5 }, (_, i) =>
            board[i] === undefined ? (
              <span key={i} className="carte carte-m carte-vide" aria-hidden="true" />
            ) : (
              <PlayingCard key={i} card={board[i]} />
            ),
          )}
        </div>
        <p className="table-pot">
          <Chips amount={potTotal(state)} /> {t('Pot')} <strong>{bb(potTotal(state))}</strong>
          {collected > 0 && collected !== potTotal(state) && (
            <span className="table-pot-detail">
              {t('dont {x} aux tours précédents', { x: bb(collected) })}
            </span>
          )}
        </p>
      </div>
      {state.stacks.map((stack, seat) => {
        const offset = (seat - hero + seats) % seats;
        const angle = Math.PI / 2 + (2 * Math.PI * offset) / seats;
        // Les places de côté s'écartent du tableau, qui occupe le milieu.
        const sin = Math.sin(angle);
        // À huit, une place de côté trop haute toucherait sa voisine.
        const up = seats === 8 ? -0.32 : -0.5;
        const y = Math.abs(sin) < 0.5 ? (sin > 0.01 ? 0.5 : up) : sin;
        const style = {
          '--x': (Math.cos(angle) / spread).toFixed(4),
          '--y': y.toFixed(4),
        } as CSSProperties;
        const hole = state.config.holes[seat];
        const show = hole && (seat === hero || revealed.includes(seat));
        const texts = hole && seat === hero && !state.folded[seat] && myHand(hole, board);
        const position = positions?.[seat] ?? positionOf(seat, state.config.button, seats);
        const name = names?.[seat] ?? (seat === hero ? t('Vous') : position);
        const active = state.toAct === seat;
        const classes = [
          'place',
          active && 'place-active',
          state.folded[seat] && 'place-couchee',
          winners.includes(seat) && 'place-gagnante',
          seat === hero && 'place-heros',
          Math.abs(y) < 0.93 && 'place-cote',
          Math.abs(y) < 0.95 && 'place-ecartee',
          y > 0 && y < 0.95 && 'place-basse',
          y > 0.55 && y < 0.95 && 'place-voisine',
          show && 'place-montree',
        ];
        return (
          <div key={seat} className={classes.filter(Boolean).join(' ')} style={style}>
            {!state.folded[seat] && (
              <div className="place-cartes">
                {show ? (
                  <Cards cards={hole} size={seat === hero ? 'm' : 's'} held={seat === hero} />
                ) : (
                  <Cards cards={[null, null]} size="s" />
                )}
              </div>
            )}
            {/* Au doigt ou à la souris seulement : les mêmes sigles s'ouvrent au clavier dans les textes. */}
            <div className="place-plaque" data-sigle={position}>
              <span className="place-nom">
                <span className="place-position">{position}</span>
                {name !== position && <span>{name}</span>}
              </span>
              <span className="place-tapis">
                {state.folded[seat] ? t('couché') : stack === 0 ? t('à tapis') : bb(stack)}
              </span>
              {seat === state.config.button && (
                <span className="bouton-donneur" role="img" aria-label={t('bouton')}>
                  D
                </span>
              )}
            </div>
            {texts && <MyHand texts={texts} />}
            {state.streetBets[seat] > 0 && state.status === 'betting' && (
              <span className="place-mise">
                <span className="sr-only">{t('a engagé')} </span>
                <Chips amount={state.streetBets[seat]} />
                {bb(state.streetBets[seat])}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

const VERBS = {
  fold: ['se couche', 'Vous vous couchez'],
  check: ['dit parole', 'Vous dites parole'],
  call: ['suit', 'Vous suivez'],
  bet: ['mise', 'Vous misez'],
  raise: ['relance à', 'Vous relancez à'],
} as const;

/** Une action en une phrase : « BTN relance à 2,5 bb ». */
export function actionText(entry: LogEntry, isHero: boolean, name: string): string {
  const [other, you] = VERBS[entry.type];
  let amount = '';
  if (entry.type === 'call') amount = ` ${bb(entry.added)}`;
  if (entry.type === 'bet' || entry.type === 'raise') amount = ` ${bb(entry.to)}`;
  return `${isHero ? t(you) : `${name} ${t(other)}`}${amount}${entry.allIn ? ` (${t('tapis')})` : ''}`;
}

/** Déroulé textuel des actions, rue par rue : version lisible sans la table. */
export function ActionLog({
  state,
  hero,
  names,
  current,
  onSelect,
}: {
  state: HandState;
  hero: number;
  names?: readonly string[] | undefined;
  /** Index de l'action mise en avant. */
  current?: number | undefined;
  onSelect?: ((index: number) => void) | undefined;
}) {
  const seats = state.stacks.length;
  const streets = (['preflop', 'flop', 'turn', 'river'] as Street[]).filter(
    (s) => s === 'preflop' || state.log.some((e) => e.street === s) || s === state.street,
  );
  const boardAt: Record<Street, Card[]> = {
    preflop: [],
    flop: state.config.runout.slice(0, 3),
    turn: state.config.runout.slice(3, 4),
    river: state.config.runout.slice(4, 5),
  };
  return (
    <ol className="deroule">
      {streets.map((street) => (
        <li key={street}>
          <span className="deroule-rue">
            {STREET_LABELS[street]}{' '}
            {boardAt[street].length > 0 && <Cards cards={boardAt[street]} size="s" />}
          </span>
          <ol>
            {state.log.map((e, i) => {
              if (e.street !== street) return null;
              const nameOf = (seat: number) =>
                names?.[seat] ?? positionOf(seat, state.config.button, seats);
              // Sans sélection possible, les couchés qui se suivent tiennent sur une ligne.
              const folds = (x: LogEntry | undefined) =>
                !onSelect && x?.type === 'fold' && x.seat !== hero && x.street === street;
              if (folds(e)) {
                if (folds(state.log[i - 1])) return null;
                const run = [e];
                while (folds(state.log[i + run.length])) run.push(state.log[i + run.length]);
                if (run.length > 1)
                  return (
                    <li key={i}>
                      {run.map((x, k) => (
                        <Fragment key={k}>
                          {k > 0 && ', '}
                          <Sigles text={nameOf(x.seat)} />
                        </Fragment>
                      ))}{' '}
                      {t('se couchent')}
                    </li>
                  );
              }
              const text = actionText(e, e.seat === hero, nameOf(e.seat));
              return (
                <li key={i} className={e.seat === hero ? 'deroule-heros' : undefined}>
                  {onSelect ? (
                    <button
                      type="button"
                      aria-current={current === i ? 'step' : undefined}
                      onClick={() => onSelect(i)}
                    >
                      {text}
                    </button>
                  ) : (
                    <Sigles text={text} />
                  )}
                </li>
              );
            })}
          </ol>
        </li>
      ))}
    </ol>
  );
}

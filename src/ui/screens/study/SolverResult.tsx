import { useState } from 'react';
import type { Card } from '../../../domain/cards.ts';
import { cellName, cellOfCards } from '../../../strategy/ranges.ts';
import {
  average,
  cellMix,
  pairWeights,
  summarize,
  type Decision,
  type Problem,
  type Seat,
  type SolverMove,
  type Spot,
} from '../../../strategy/solver.ts';
import type { Line, SolverSession } from '../../../workers/solver-session.ts';
import { Cards, Pip, PlayingCard } from '../../components/Card.tsx';
import { ErrorNote } from '../../components/Page.tsx';
import { RangeGrid, type RangeLayer } from '../../components/RangeGrid.tsx';
import { useAsync } from '../../hooks.ts';
import { bb, num, pct, t } from '../../i18n.ts';
import { cardLabel } from '../../labels.ts';
import { RANKS } from '../../../domain/cards.ts';

const PLAYERS = [t('Hors de position'), t('En position')];
const STREETS = [t('Flop'), t('Turn'), t('Rivière')];

/** Un pas dans l'arbre. `put` : engagé par chacun quand la carte tombe. */
type Step =
  | { type: 'move'; index: number; player: Seat; label: string }
  | { type: 'card'; card: Card; put: number };

function lineOf(steps: Step[]): Line {
  const line: Line = { actions: [], streets: [] };
  for (const s of steps) {
    if (s.type === 'card') line.streets.push({ card: s.card, actions: [] });
    else (line.streets.at(-1)?.actions ?? line.actions).push(s.index);
  }
  return line;
}

/** Tons de la grille : tapis en rouge, puis mises de la plus grosse (foncée) à la plus petite. */
function tonesOf(moves: SolverMove[], isAllIn: (m: SolverMove) => boolean): RangeLayer['tone'][] {
  const bets = moves.filter((m) => m.type === 'bet' && !isAllIn(m)).length;
  const shades = bets === 1 ? (['mise2'] as const) : (['mise1', 'mise2', 'mise3'] as const);
  let rank = 0;
  return moves.map((m) =>
    m.type === 'fold'
      ? 'neutre'
      : m.type !== 'bet'
        ? 'pale'
        : isAllIn(m)
          ? 'alerte'
          : shades[Math.min(rank++, shades.length - 1)],
  );
}

export function SolverResult({
  session,
  problem,
  version,
}: {
  session: SolverSession;
  problem: Problem;
  version: number;
}) {
  const [steps, setSteps] = useState<Step[]>([]);
  const line = lineOf(steps);
  const spot = useAsync(JSON.stringify([version, line]), () => session.look(line));
  const board = [...problem.board, ...line.streets.map((s) => s.card)];
  return (
    <div className="solveur-lecture">
      <h2>{t('Solution')}</h2>
      <ol className="solveur-ligne" aria-label={t('Ligne jouée')}>
        <li>
          <button type="button" disabled={!steps.length} onClick={() => setSteps([])}>
            <Cards cards={problem.board} size="s" />
            <span className="sr-only">{t('Revenir au début')}</span>
          </button>
        </li>
        {steps.map((s, i) => (
          <li key={i}>
            <button
              type="button"
              disabled={i === steps.length - 1}
              onClick={() => setSteps(steps.slice(0, i + 1))}
            >
              {s.type === 'card' ? (
                <PlayingCard card={s.card} size="s" />
              ) : (
                <>
                  <span className="nature">{PLAYERS[s.player]}</span>
                  {s.label}
                </>
              )}
            </button>
          </li>
        ))}
      </ol>
      {steps.length > 0 && (
        <div>
          <button
            type="button"
            className="bouton bouton-clair"
            onClick={() => setSteps(steps.slice(0, -1))}
          >
            {t('Revenir d’un pas')}
          </button>
        </div>
      )}
      {spot.error && <ErrorNote>{spot.error}</ErrorNote>}
      {!spot.data && !spot.error && <p role="status">{t('Lecture du nœud…')}</p>}
      {spot.data && (
        <SpotView
          key={JSON.stringify(line)}
          session={session}
          problem={problem}
          spot={spot.data}
          line={line}
          board={board}
          before={steps.findLast((s) => s.type === 'card')?.put ?? 0}
          version={version}
          onStep={(s) => setSteps([...steps, s])}
        />
      )}
    </div>
  );
}

interface SpotProps {
  session: SolverSession;
  problem: Problem;
  spot: Spot;
  line: Line;
  board: Card[];
  before: number;
  version: number;
  onStep: (s: Step) => void;
}

function SpotView(props: SpotProps) {
  const { spot, board, problem, onStep } = props;
  const pot = problem.pot + spot.put[0] + spot.put[1];
  if (spot.kind === 'action')
    return <DecisionView {...props} decision={spot.decision!} pot={pot} />;
  if (spot.kind === 'chance')
    return (
      <section>
        <h3>{t('Quelle carte tombe ?')}</h3>
        <p>
          {t('{rue}, pot de {x}.', { rue: STREETS[board.length - 2], x: bb(pot) })}{' '}
          {spot.put[0] >= problem.stack && t('Les deux joueurs sont à tapis.')}
        </p>
        <div className="jeu-52" role="group" aria-label={t('Choisir la carte suivante')}>
          {[0, 1, 2, 3].flatMap((suit) =>
            Array.from({ length: 13 }, (_, i) => (12 - i) * 4 + suit).map((c) => (
              <button
                key={c}
                type="button"
                className={['pique', 'coeur', 'carreau', 'trefle'][suit]}
                aria-label={cardLabel(c)}
                disabled={board.includes(c)}
                onClick={() => onStep({ type: 'card', card: c, put: spot.put[0] })}
              >
                {RANKS[c >> 2] === 'T' ? '10' : RANKS[c >> 2]}
                <Pip suit={suit} />
              </button>
            )),
          )}
        </div>
      </section>
    );
  if (spot.kind === 'fold') {
    const winner = spot.put[0] > spot.put[1] ? 0 : 1;
    return (
      <p role="status">
        {t('{x} se couche. {y} remporte le pot.', {
          x: PLAYERS[1 - winner],
          y: PLAYERS[winner],
        })}
      </p>
    );
  }
  return <Showdown {...props} pot={pot} />;
}

function useEquity({ session, spot, line, version }: SpotProps, player: Seat) {
  const equity = useAsync(JSON.stringify([version, line, player]), () =>
    session.equity(player, spot, line),
  );
  const mean = equity.data && average(equity.data, pairWeights(session.hands, spot.reach, player));
  return { byHand: equity.data, mean };
}

function Showdown(props: SpotProps & { pot: number }) {
  const { mean } = useEquity(props, 0);
  return (
    <p role="status">
      {t('Abattage pour {x}.', { x: bb(props.pot) })}{' '}
      {mean !== undefined &&
        t('Équité des ranges arrivées ici : {a} hors de position, {b} en position.', {
          a: pct(mean),
          b: pct(1 - mean),
        })}
    </p>
  );
}

function DecisionView(props: SpotProps & { decision: Decision; pot: number }) {
  const { session, problem, spot, line, board, before, decision, pot, onStep } = props;
  const { player, moves, strategy } = decision;
  const [cell, setCell] = useState<number>();
  const [view, setView] = useState<'jeu' | 'adverse'>('jeu');
  const equity = useEquity(props, player);
  const other = (1 - player) as Seat;
  const facing = spot.put[other] - before;
  const toCall = spot.put[other] - spot.put[player];
  const isAllIn = (m: SolverMove) => m.type === 'bet' && before + m.to >= problem.stack - 0.5;
  const label = (m: SolverMove): string => {
    if (m.type === 'fold') return t('Se coucher');
    if (m.type === 'check') return t('Parole');
    if (m.type !== 'bet') return t('Suivre {x}', { x: bb(toCall) });
    if (isAllIn(m)) return t('Tapis, {x}', { x: bb(m.to) });
    return facing > 0 ? t('Relancer à {x}', { x: bb(m.to) }) : t('Miser {x}', { x: bb(m.to) });
  };
  // Un joueur sans choix n'a pas de nœud : l'arbre passe directement à l'autre.
  const last = line.streets.at(-1)?.actions ?? line.actions;
  const silent = player === 1 && !last.length;
  const tones = tonesOf(moves, isAllIn);
  const summary = summarize(spot, decision, session.hands);
  const own = cellMix(session.hands[player], spot.reach[player], strategy);
  const theirs = cellMix(session.hands[other], spot.reach[other], []);
  // La part colorée d'une case suit la part de la main encore présente dans la range.
  const top = Math.max(...own.presence, 1e-9);
  const topOther = Math.max(...theirs.presence, 1e-9);
  const layers: RangeLayer[] =
    view === 'adverse'
      ? [
          {
            range: theirs.presence.map((x) => x / topOther),
            tone: 'fort',
            label: t('dans la range'),
          },
        ]
      : moves
          .map((m, a) => ({
            range: own.mix[a].map((x, c) => (x * own.presence[c]) / top),
            tone: tones[a],
            label: label(m),
          }))
          .reverse();
  const describe = (c: number) => {
    if (view === 'adverse' || own.presence[c] < 0.001) return null;
    const parts = moves.flatMap((m, a) =>
      own.mix[a][c] >= 0.005 ? [`${label(m)} ${pct(own.mix[a][c], 0)}`] : [],
    );
    return `${cellName(c)}\u00a0: ${parts.join(', ')}`;
  };
  return (
    <section className="solveur-noeud">
      <div>
        <h3>{t('{x} parle', { x: PLAYERS[player] })}</h3>
        <p>
          {t('{rue}, pot de {x}, {y} derrière.', {
            rue: STREETS[board.length - 3],
            x: bb(pot),
            y: bb(problem.stack - spot.put[player]),
          })}{' '}
          {silent &&
            t('Hors de position a dit parole : c’est le seul choix que l’arbre lui laisse.')}
        </p>
        <ul className="solveur-actions" aria-label={t('Actions possibles')}>
          {moves.map((m, a) => (
            <li key={a}>
              <button
                type="button"
                onClick={() => onStep({ type: 'move', index: a, player, label: label(m) })}
              >
                <span className={`pastille pastille-${tones[a]}`} aria-hidden="true" />
                <span>{label(m)}</span>
                <strong>{pct(summary.moves[a].frequency)}</strong>
                <span className="nature">
                  {Number.isNaN(summary.moves[a].gain)
                    ? t('jamais joué')
                    : t('gain moyen {x}', { x: bb(summary.moves[a].gain) })}
                </span>
              </button>
            </li>
          ))}
        </ul>
        <dl className="donnees">
          {([0, 1] as const).map((p) => (
            <div key={p}>
              <dt>{t('Gain moyen, {x}', { x: PLAYERS[p].toLowerCase() })}</dt>
              <dd>{bb(summary.gains[p])}</dd>
            </div>
          ))}
          <div>
            <dt>{t('Équité, {x}', { x: PLAYERS[player].toLowerCase() })}</dt>
            <dd>{equity.mean === undefined ? '…' : pct(equity.mean)}</dd>
          </div>
        </dl>
        <p className="nature">
          {t(
            'Gain moyen à partir de cette décision, en grosses blindes : se coucher vaut 0, le pot déjà constitué compte. Équité exacte contre la range adverse arrivée ici.',
          )}
        </p>
      </div>
      <div className="etude-grille">
        <fieldset className="cases solveur-vue">
          <legend className="sr-only">{t('Range affichée')}</legend>
          <label>
            <input type="radio" checked={view === 'jeu'} onChange={() => setView('jeu')} />
            {t('Stratégie du joueur qui parle')}
          </label>
          <label>
            <input type="radio" checked={view === 'adverse'} onChange={() => setView('adverse')} />
            {t('Range de l’adversaire')}
          </label>
        </fieldset>
        <RangeGrid
          layers={layers}
          selected={cell}
          onSelect={view === 'jeu' ? setCell : undefined}
          describeCell={describe}
          label={view === 'jeu' ? t('Stratégie par main') : t('Range de l’adversaire')}
        />
      </div>
      {view === 'jeu' && (
        <Combinations {...props} cell={cell} labels={moves.map(label)} equity={equity.byHand} />
      )}
    </section>
  );
}

function Combinations({
  session,
  spot,
  decision,
  cell,
  labels,
  equity,
}: SpotProps & {
  decision: Decision;
  cell?: number;
  labels: string[];
  equity?: Float32Array;
}) {
  const { player, strategy, gains } = decision;
  if (cell === undefined)
    return <p>{t('Touchez une case pour voir chaque combinaison et ses gains.')}</p>;
  const rows = session.hands[player].cards.flatMap((h, i) =>
    cellOfCards(h[0], h[1]) === cell && spot.reach[player][i] > 0.0005 ? [i] : [],
  );
  if (!rows.length) return <p>{t('{x} n’est plus dans cette range.', { x: cellName(cell) })}</p>;
  return (
    <div className="solveur-combos" tabIndex={0} role="region" aria-label={t('Combinaisons')}>
      <h3>{cellName(cell)}</h3>
      <table className="tableau-donnees">
        <thead>
          <tr>
            <th scope="col">{t('Main')}</th>
            {labels.map((l) => (
              <th key={l} scope="col">
                {l}
              </th>
            ))}
            <th scope="col">{t('Équité')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((i) => (
            <tr key={i}>
              <th scope="row">
                <Cards cards={[...session.hands[player].cards[i]].reverse()} size="s" />
              </th>
              {labels.map((l, a) => {
                const gain = (gains[a][i] + spot.put[player]) / 100;
                return (
                  <td key={l}>
                    <strong>{pct(strategy[a][i], 0)}</strong>
                    <span className="nature">{Number.isNaN(gain) ? '' : num(gain, 2)}</span>
                  </td>
                );
              })}
              <td>{equity && !Number.isNaN(equity[i]) ? pct(equity[i]) : '…'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="nature">
        {t('Sous chaque fréquence, le gain moyen de l’action en grosses blindes.')}
      </p>
    </div>
  );
}

import { useMemo, useState, type ReactNode } from 'react';
import {
  cellGain,
  combosOf,
  lineState,
  moveTotals,
  nodeDoubts,
  QUALITY,
  rangePlayers,
  rangeSources,
  tableDoubts,
  walkRanges,
  type Doubt,
  type LineState,
  type RangeIndex,
  type RangeSource,
  type RangeStep,
  type RangeWalk,
} from '../../../strategy/range-library.ts';
import { cellCombos, cellName, formatRange } from '../../../strategy/ranges.ts';
import { FORMATS, type Format } from '../../../strategy/situation.ts';
import type { SolverMove } from '../../../strategy/solver.ts';
import { seatName, type TableSetup } from '../../../strategy/table.ts';
import { newId, putItem } from '../../../storage/repo.ts';
import { now } from '../../clock.ts';
import { readCards } from '../../components/CardField.tsx';
import { ErrorNote, Loading } from '../../components/Page.tsx';
import { RangeGrid, RangeLegend, type RangeLayer } from '../../components/RangeGrid.tsx';
import { Share } from '../../components/Share.tsx';
import { useAsync } from '../../hooks.ts';
import { bb, num, pct, t } from '../../i18n.ts';
import { rangeIndex, rangeNode } from '../../range-library.ts';
import { href, navigate } from '../../router.ts';
import '../../styles/solver.css';
import '../../styles/ranges.css';
import { tonesOf } from './SolverResult.tsx';
import { FORMAT_NAMES, Reading } from './TableSolver.tsx';
import { buttonOf, PRESETS, readActs, readForm } from './table-form.ts';

const VIEWS = { strategie: t('Stratégie'), ev: t('EV'), ranges: t('Ranges') };
type View = keyof typeof VIEWS;

/** Ce que l'adresse dit de l'écran : tout y tient, un retour du navigateur défait donc un geste. */
interface Place {
  format: Format;
  players: number;
  stack: number;
  acts: SolverMove[];
  board: string;
  view: View;
}
const START = { players: 9, stack: 10_000 };

function readPlace(query: URLSearchParams): Place {
  const view = query.get('vue') ?? '';
  return {
    format: FORMATS.find((f) => f === query.get('format')) ?? 'cash',
    players: Number(query.get('joueurs')) || START.players,
    stack: Math.round(Number(query.get('tapis')) * 100) || START.stack,
    acts: readActs(query.get('ligne') ?? ''),
    board: query.get('tableau') ?? '',
    view: view in VIEWS ? (view as View) : 'strategie',
  };
}
const letterOf = (m: SolverMove) =>
  m.type === 'bet' ? String(m.to) : { fold: 'f', check: 'x', call: 'c' }[m.type];
export function placePath({ format, players, stack, acts, board, view }: Place): string {
  const query = new URLSearchParams({
    format,
    joueurs: String(players),
    tapis: String(stack / 100),
    ...(acts.length ? { ligne: acts.map(letterOf).join(' ') } : {}),
    ...(board ? { tableau: board } : {}),
    ...(view === 'strategie' ? {} : { vue: view }),
  });
  return `/etudier/ranges?${query.toString()}`;
}

/** Tapis le plus proche, en proportion. */
const nearest = (sources: RangeSource[], stack: number): RangeSource | undefined => {
  const far = (s: RangeSource) => Math.abs(Math.log(s.table.stack / stack));
  return sources.reduce<RangeSource | undefined>(
    (best, s) => (best && far(best) <= far(s) ? best : s),
    undefined,
  );
};

export function RangeLibrary({ query }: { query: URLSearchParams }) {
  const { data: index, error } = useAsync('index', rangeIndex);
  if (error) return <ErrorNote>{error}</ErrorNote>;
  return index ? <Browser index={index} place={readPlace(query)} /> : <Loading />;
}

function Browser({ index, place }: { index: RangeIndex; place: Place }) {
  const go = (patch: Partial<Place>, replace = false) =>
    navigate(placePath({ ...place, ...patch }), replace);
  const formats = FORMATS.filter((f) => rangePlayers(index, f).length > 0);
  const format = formats.includes(place.format) ? place.format : formats[0];
  const seats = rangePlayers(index, format);
  const players = seats.includes(place.players) ? place.players : seats[seats.length - 1];
  const sources = rangeSources(index, format, players);
  const source = nearest(sources, place.stack);
  if (!source) return <p>{t('Aucune table dans la bibliothèque.')}</p>;
  /** Une autre table a d'autres montants : la ligne repart du début. */
  const table = (patch: Partial<Place>) =>
    go({ format, players, stack: source.table.stack, acts: [], board: '', ...patch });
  return (
    <>
      <form className="ranges-choix" onSubmit={(e) => e.preventDefault()}>
        <label>
          {t('Format')}
          <select value={format} onChange={(e) => table({ format: e.target.value as Format })}>
            {formats.map((f) => (
              <option key={f} value={f}>
                {FORMAT_NAMES[f]}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('Joueurs')}
          <select value={players} onChange={(e) => table({ players: Number(e.target.value) })}>
            {seats.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <label>
          {t('Tapis, bb')}
          <select
            value={source.table.stack}
            onChange={(e) => table({ stack: Number(e.target.value) })}
          >
            {sources.map(({ table: { stack } }) => (
              <option key={stack} value={stack}>
                {num(stack / 100)}
              </option>
            ))}
          </select>
        </label>
      </form>
      <Line
        key={`${source.table.id} ${players}`}
        source={source}
        place={{ ...place, format, players, stack: source.table.stack }}
        go={go}
      />
    </>
  );
}

const isAllIn = (m: SolverMove, seat: number, s: LineState) =>
  m.type === 'bet' && m.to >= s.bets[seat] + s.left[seat];
const callOf = (seat: number, s: LineState) => Math.min(s.current - s.bets[seat], s.left[seat]);
function moveText(m: SolverMove, seat: number, s: LineState): string {
  if (m.type === 'fold') return t('Se coucher');
  if (m.type === 'check') return t('Parole');
  if (m.type !== 'bet') return t('Suivre {x}', { x: bb(callOf(seat, s)) });
  return isAllIn(m, seat, s)
    ? t('Tapis, {x}', { x: bb(m.to) })
    : t('Relancer à {x}', { x: bb(m.to) });
}
/** La même action sous le nom d'une position. */
function shortText(m: SolverMove, seat: number, s: LineState): string {
  if (m.type === 'fold') return t('Couché');
  if (m.type === 'check') return t('Parole');
  if (m.type !== 'bet') return t('Suit');
  return isAllIn(m, seat, s) ? t('Tapis') : num(m.to / 100, 2);
}

interface LineProps {
  source: RangeSource;
  place: Place;
  go: (patch: Partial<Place>, replace?: boolean) => void;
}
function Line({ source, place, go }: LineProps) {
  const { players, format, stack, acts, board } = place;
  const names = Array.from({ length: players }, (_, i) => seatName(i, buttonOf(players), players));
  const { prize } = source.table;
  const situation = useMemo(() => {
    const ready = readForm({
      ...PRESETS[format],
      players,
      stacks: String(stack / 100),
      heads: prize ? String(prize / 100) : '',
      // À deux, un sit and go se joue jeton pour jeton.
      ...(format === 'sng' && players === 2 ? { places: '' } : {}),
    });
    if (typeof ready === 'string') throw new Error(ready);
    return ready;
  }, [format, players, stack, prize]);
  const key = JSON.stringify([source.table.id, players, acts]);
  const { data, error } = useAsync(key, () => walkRanges(source, acts, rangeNode));
  // La ligne d'avant reste à l'écran pendant le chargement : rien ne saute.
  const [last, setLast] = useState<RangeWalk>();
  if (data && data !== last) setLast(data);
  const walk = data ?? last;
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!walk) return <Loading />;
  const before = walk.acts;
  const states = before.map((_, k) => lineState(situation.setup, walk.steps, before.slice(0, k)));
  const state = lineState(situation.setup, walk.steps, before);
  const step = walk.end === 'decision' ? walk.steps[before.length] : undefined;
  const play = (list: SolverMove[]) => go({ acts: list, board: '' });
  const inPlay = state.folded.flatMap((f, i) => (f ? [] : [i]));
  const flop = walk.end === 'fini' && inPlay.length > 1;
  const canBet = flop && inPlay.filter((i) => state.left[i] > 0).length > 1;
  return (
    <div className="ranges" aria-busy={!data}>
      <Seats names={names} walk={walk} states={states} state={state} onActs={play} />
      {step && (
        <Decision
          key={step.id}
          step={step}
          state={state}
          walk={walk}
          names={names}
          source={source}
          place={place}
          go={go}
          setup={situation.setup}
          onMove={(m) => play([...before, m])}
        />
      )}
      {!step && (
        <>
          <p role="status">
            {walk.end === 'rare'
              ? t(
                  'Cette suite arrive moins d’une fois sur dix millions de coups : la bibliothèque ne la garde pas.',
                )
              : !flop
                ? t('Le coup est fini : {x} remporte {y}.', {
                    x: names[inPlay[0]],
                    y: bb(state.pot),
                  })
                : canBet
                  ? t('Flop à {n} joueurs, pot de {x}.', { n: inPlay.length, x: bb(state.pot) })
                  : t('Tapis payé : les cartes départagent les joueurs.')}
          </p>
          {canBet ? (
            <details>
              <summary>{t('Ranges d’arrivée au flop')}</summary>
              <Arrivals walk={walk} names={names} seat={inPlay[0]} />
            </details>
          ) : (
            walk.end !== 'rare' && flop && <Arrivals walk={walk} names={names} seat={inPlay[0]} />
          )}
        </>
      )}
      {canBet && (
        <Reading
          situation={{
            ...situation,
            format,
            board: readCards(board) ?? [],
            acts,
            ranges: walk.ranges.map((r) => (r ? [...r] : null)),
          }}
          from={before.length}
          names={names}
          board={board}
          onBoard={(x) => go({ board: x }, true)}
          onActs={(list) => go({ acts: list })}
        />
      )}
    </div>
  );
}

/** Toutes les places, dans l'ordre de parole : un geste y ramène, ou couche tout le monde jusque-là. */
function Seats({
  names,
  walk,
  states,
  state,
  onActs,
}: {
  names: string[];
  walk: RangeWalk;
  states: LineState[];
  state: LineState;
  onActs: (acts: SolverMove[]) => void;
}) {
  const { acts, steps, end } = walk;
  const turn = end === 'decision' ? steps[acts.length].node.seat : -1;
  const spoken = new Set(acts.map((_, k) => steps[k].node.seat));
  const waiting = names.flatMap((_, i) => (i === turn || spoken.has(i) || i < turn ? [] : [i]));
  const folds = (n: number): SolverMove[] => new Array<SolverMove>(n).fill({ type: 'fold' });
  // Au-delà de la première relance, coucher des places d'avance reste permis : elles n'ont pas parlé.
  const reachable = turn >= 0 && !spoken.has(turn);
  return (
    <ol className="ranges-places" aria-label={t('Ligne jouée')}>
      {acts.map((m, k) => {
        const { seat } = steps[k].node;
        const text = shortText(m, seat, states[k]);
        return (
          <li key={k}>
            <button
              type="button"
              className={m.type === 'fold' ? 'ranges-couche' : undefined}
              onClick={() => onActs(acts.slice(0, k))}
              aria-label={t('{x} : {y}. Revenir à sa décision', { x: names[seat], y: text })}
            >
              <strong>{names[seat]}</strong> <span>{text}</span>
            </button>
          </li>
        );
      })}
      {turn >= 0 && (
        <li>
          <span className="ranges-parle" aria-current="step">
            <strong>{names[turn]}</strong>
            <span>{t('À parler')}</span>
          </span>
        </li>
      )}
      {waiting.map((i) => {
        const posted = state.bets[i] ? bb(state.bets[i]) : '';
        // La grosse blinde ne parle pas quand tout le monde s'est couché.
        const last =
          i === names.length - 1 && acts.every((m) => m.type === 'fold') && end !== 'fini';
        return (
          <li key={`a${i}`}>
            <button
              type="button"
              disabled={!reachable || (last && state.current === 100)}
              onClick={() => onActs([...acts, ...folds(waiting.indexOf(i) + 1)])}
              aria-label={t('{x} : coucher les places d’avant et lire sa range', {
                x: posted ? `${names[i]}, ${posted}` : names[i],
              })}
            >
              <strong>{names[i]}</strong> <span>{posted || '\u00a0'}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

const DOUBTS: Record<Doubt, string> = {
  rare: t('Décision très rare : le calcul y a passé peu de temps.'),
  instable: t(
    'Deux calculs indépendants donnent des fréquences différentes. Comparez l’EV des actions avant de vous y fier.',
  ),
  estimee: t('Beaucoup de ces coups finissent à trois ou plus, où la valeur du flop est estimée.'),
  exploitable: t('Une place gagnerait encore à changer de stratégie.'),
  as: t('Des as s’y couchent parfois.'),
  ouvertures: t('Les ouvertures ne s’élargissent pas à chaque place.'),
};

interface DecisionProps extends LineProps {
  step: RangeStep;
  state: LineState;
  walk: RangeWalk;
  names: string[];
  setup: TableSetup;
  onMove: (m: SolverMove) => void;
}
function Decision(props: DecisionProps) {
  const { step, state, walk, names, source, place, go, onMove } = props;
  const { node, range } = step;
  const { seat, moves } = node;
  const [cell, setCell] = useState<number>();
  const totals = useMemo(() => moveTotals(step), [step]);
  const labels = moves.map((m) => moveText(m, seat, state));
  const tones = tonesOf(moves, (m) => isAllIn(m, seat, state));
  const layers: RangeLayer[] = node.play
    .map((row, a) => ({
      range: Array.from(row, (x, c) => x * range[c]),
      tone: tones[a],
      label: labels[a],
    }))
    .reverse();
  // La table et la décision peuvent porter le même doute : une phrase suffit.
  const doubts = [...new Set([...nodeDoubts(node), ...tableDoubts(source.table)])];
  const { view } = place;
  const setView = (next: View) => go({ view: next }, true);
  return (
    <>
      <div className="ranges-tete">
        <div>
          <h2>{t('{x} parle', { x: names[seat] })}</h2>
          <p>
            {t('Pot de {x}, {y} derrière. {n} combinaisons.', {
              x: bb(state.pot),
              y: bb(state.left[seat]),
              n: num(combosOf(range), 0),
            })}
            {source.table.prize !== undefined &&
              ` ${t('Prime de {x} par tête.', { x: bb(source.table.prize) })}`}
          </p>
        </div>
        <div className="onglets" role="group" aria-label={t('Affichage')}>
          {(Object.keys(VIEWS) as View[]).map((v) => (
            <button key={v} type="button" aria-pressed={v === view} onClick={() => setView(v)}>
              {VIEWS[v]}
            </button>
          ))}
        </div>
      </div>
      {doubts.length > 0 && (
        <p className="ranges-doute" role="note">
          <strong>{t('À lire avec prudence.')}</strong> {doubts.map((d) => DOUBTS[d]).join(' ')}
        </p>
      )}
      {view === 'ranges' ? (
        <Arrivals walk={walk} names={names} seat={seat} />
      ) : (
        <div className="ranges-corps">
          <div className="ranges-grille">
            {view === 'ev' ? (
              <Gains step={step} selected={cell} onSelect={setCell} />
            ) : (
              <RangeGrid
                layers={layers}
                selected={cell}
                onSelect={setCell}
                describeCell={(c) => describe(step, labels, c)}
                label={t('Stratégie par main')}
              />
            )}
            <Hand step={step} labels={labels} cell={cell} />
          </div>
          <div className="ranges-actions">
            <ul className="solveur-actions" aria-label={t('Actions possibles')}>
              {moves.map((m, a) => (
                <li key={a}>
                  <button type="button" onClick={() => onMove(m)}>
                    <Share x={totals[a].share} />
                    <span className={`pastille pastille-${tones[a]}`} aria-hidden="true" />
                    <span>{labels[a]}</span>
                    <strong>{pct(totals[a].share)}</strong>
                    <span className="nature">
                      {t('{n} combinaisons', {
                        n: num(totals[a].combos, totals[a].combos < 10 ? 1 : 0),
                      })}
                      {m.type !== 'fold' &&
                        Number.isFinite(totals[a].gain) &&
                        `, EV ${signed(totals[a].gain)}`}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <Copy {...props} labels={labels} />
            <Origin source={source} step={step} />
            <details>
              <summary>{t('Mains de chaque action, en texte')}</summary>
              <RangeLegend layers={layers} />
            </details>
          </div>
        </div>
      )}
    </>
  );
}

/** Arrondi au centième, sans « -0 ». */
const cents = (x: number) => Math.round(x * 100) / 100 + 0;
const signed = (x: number) => (cents(x) > 0 ? '+' : '') + num(cents(x), 2) + '\u00a0bb';

function describe({ node, range }: RangeStep, labels: string[], c: number): string | null {
  if (range[c] < 0.001) return t('{x} : n’arrive pas ici', { x: cellName(c) });
  return `${cellName(c)}\u00a0: ${labels
    .flatMap((l, a) => (node.play[a][c] >= 0.005 ? [`${l} ${pct(node.play[a][c], 0)}`] : []))
    .join(', ')}`;
}

/** Une main : fréquence et gain de chaque action. */
function Hand({
  step: { node, range },
  labels,
  cell,
}: {
  step: RangeStep;
  labels: string[];
  cell: number | undefined;
}) {
  if (cell === undefined)
    return <p className="nature">{t('Touchez une case pour lire la main.')}</p>;
  const combos = cellCombos(cell) * range[cell];
  return (
    <section className="ranges-main" aria-live="polite" aria-label={t('Main choisie')}>
      <p>
        <strong>{cellName(cell)}</strong>{' '}
        {combos < 0.005
          ? t('n’arrive pas ici.')
          : t('{n} combinaisons. Avant le flop, toutes ses couleurs se jouent pareil.', {
              n: num(combos, 1),
            })}
      </p>
      {combos >= 0.005 && (
        <table className="tableau-donnees">
          <thead>
            <tr>
              <th scope="col">{t('Action')}</th>
              <th scope="col">{t('Fréquence')}</th>
              <th scope="col">{t('EV')}</th>
            </tr>
          </thead>
          <tbody>
            {labels.map((l, a) => (
              <tr key={l}>
                <th scope="row">{l}</th>
                <td>{pct(node.play[a][cell], 0)}</td>
                <td>
                  {Number.isNaN(node.gains[a][cell]) ? t('inconnue') : signed(node.gains[a][cell])}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

/** Bornes des paliers de couleur, en part du plus grand gain. */
const STEPS = [0.02, 0.08, 0.2, 0.4, 0.7];
function Gains({
  step: { node, range },
  selected,
  onSelect,
}: {
  step: RangeStep;
  selected: number | undefined;
  onSelect: (c: number) => void;
}) {
  const gains = useMemo(() => Array.from(range, (_, c) => cellGain(node, c)), [node, range]);
  const here = (c: number) => range[c] >= 0.001;
  const top = Math.max(...gains.filter((_, c) => here(c)), 0.01);
  return (
    <>
      <RangeGrid
        layers={[]}
        shade={(c) =>
          here(c) ? STEPS.filter((s) => gains[c] >= s * top).length / STEPS.length : 0
        }
        note={(c) => (here(c) ? num(cents(gains[c]), Math.abs(gains[c]) < 10 ? 2 : 1) : null)}
        selected={selected}
        onSelect={onSelect}
        describeCell={(c) =>
          here(c)
            ? `${cellName(c)}\u00a0: EV ${signed(gains[c])}`
            : t('{x} : n’arrive pas ici', { x: cellName(c) })
        }
        label={t('EV par main')}
      />
      <p className="nature">
        {t('Gain moyen de la main bien jouée, par rapport à l’abandon. De 0 à {x}.', {
          x: signed(top),
        })}
      </p>
    </>
  );
}

/** Range d'arrivée de chaque joueur encore dans le coup. */
function Arrivals({
  walk: { ranges },
  names,
  seat,
}: {
  walk: RangeWalk;
  names: string[];
  seat: number;
}) {
  const [chosen, setChosen] = useState(seat);
  const shown = ranges[chosen] ? chosen : ranges.findIndex(Boolean);
  const range = ranges[shown]!;
  const layers: RangeLayer[] = [{ range: [...range], tone: 'fort', label: names[shown] }];
  return (
    <div className="ranges-corps">
      <div className="ranges-grille">
        <RangeGrid layers={layers} label={t('Range d’arrivée de {x}', { x: names[shown] })} />
      </div>
      <div className="ranges-actions">
        <ul className="solveur-actions" aria-label={t('Joueurs encore dans le coup')}>
          {ranges.map(
            (r, i) =>
              r && (
                <li key={i}>
                  <button type="button" aria-pressed={i === shown} onClick={() => setChosen(i)}>
                    <Share x={combosOf(r) / 1326} />
                    <span aria-hidden="true" />
                    <span>{names[i]}</span>
                    <strong>{pct(combosOf(r) / 1326)}</strong>
                    <span className="nature">
                      {t('{n} combinaisons', { n: num(combosOf(r), 0) })}
                    </span>
                  </button>
                </li>
              ),
          )}
        </ul>
        <details>
          <summary>{t('Mains, en texte')}</summary>
          <RangeLegend layers={layers} />
        </details>
      </div>
    </div>
  );
}

/** Copie dans « Mes ranges », avec l'originale pour comparer plus tard. */
function Copy({ step, place, names, labels, walk }: DecisionProps & { labels: string[] }) {
  const { node, range } = step;
  const played = node.moves.flatMap((m, a) => (m.type === 'fold' ? [] : [a]));
  const [choice, setChoice] = useState('');
  const [error, setError] = useState('');
  const copy = async () => {
    const kept = choice === '' ? played : [Number(choice)];
    const cells = Array.from(range, (w, c) => {
      const x = w * kept.reduce((s, a) => s + node.play[a][c], 0);
      return Math.round(x * 1000) / 1000;
    });
    const text = formatRange(cells);
    const line = walk.acts.flatMap((m, k) =>
      m.type === 'fold'
        ? []
        : [
            `${names[walk.steps[k].node.seat]} ${m.type === 'bet' ? num(m.to / 100, 2) : t('suit')}`,
          ],
    );
    const what = choice === '' ? t('mains jouées') : labels[Number(choice)];
    const name = [
      `${FORMAT_NAMES[place.format]} ${bb(place.stack)}`,
      ...line,
      `${names[node.seat]}, ${what}`,
    ].join(', ');
    const at = now();
    const id = newId();
    try {
      await putItem('ranges', {
        id,
        name: name.slice(0, 100),
        range: text,
        notes: '',
        tags: [],
        source: { path: placePath(place), range: text },
        createdAt: at,
        updatedAt: at,
      });
      navigate(`/etudier/ranges/${id}`);
    } catch (e) {
      setError(t('Copie impossible. {e}', { e: (e as Error).message }));
    }
  };
  return (
    <form
      className="ranges-copie"
      onSubmit={(e) => {
        e.preventDefault();
        void copy();
      }}
    >
      <label>
        {t('Copier dans Mes ranges')}
        <select value={choice} onChange={(e) => setChoice(e.target.value)}>
          <option value="">{t('Toutes les mains jouées')}</option>
          {played.map((a) => (
            <option key={a} value={a}>
              {labels[a]}
            </option>
          ))}
        </select>
      </label>
      <button type="submit" className="bouton bouton-clair">
        {t('Copier')}
      </button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}

/** D'où viennent ces chiffres, et ce que donnent les contrôles. */
function Origin({ source: { table }, step }: { source: RangeSource; step: RangeStep }) {
  const row = (name: string, value: ReactNode) => (
    <div>
      <dt>{name}</dt>
      <dd>{value}</dd>
    </div>
  );
  return (
    <details className="table-fiabilite">
      <summary>{t('Solveur : approximation contrôlée')}</summary>
      <p>
        {t(
          'Calculé par notre solveur, sans aucune range extérieure. Les flops à deux sont résolus un par un sur un échantillon ; à trois et plus, leur valeur est estimée.',
        )}
      </p>
      <dl>
        {row(
          t('Marge d’amélioration'),
          t('{x} par main pour la pire place, dans le jeu calculé (entre {a} et {b}, limite {y})', {
            x: `${num(table.gap, 3)}\u00a0bb`,
            a: num(table.between[0], 3),
            b: num(table.between[1], 3),
            y: `${num(QUALITY.gap, 2)}\u00a0bb`,
          }),
        )}
        {row(
          t('Stabilité'),
          t('{x} d’écart moyen entre deux calculs, {y} pour cette décision', {
            x: pct(table.drift),
            y: pct(step.node.drift, 0),
          }),
        )}
        {row(
          t('Flops estimés'),
          t('{x} des coups à partir d’ici', { x: pct(step.node.guessed, 0) }),
        )}
        {row(
          t('Échantillon'),
          t('{n} flops résolus, {l} lignes', { n: num(table.flops), l: num(table.lines) }),
        )}
        {row(t('Fréquence de la décision'), frequency(step.node.odds))}
        {table.prize !== undefined &&
          row(
            t('Prime'),
            t(
              'celle d’un tournoi où la moitié de l’inscription va aux primes, quand il reste un joueur sur quatre ; les EV comprennent les primes gagnées et à gagner',
            ),
          )}
        {row(
          t('Simplifications'),
          t(
            'une taille par relance, pas d’entrée sans relancer avant les blindes à plus de trois joueurs, un seul suiveur en plus de la grosse blinde',
          ),
        )}
      </dl>
      <p>
        <a href={href('/etudier/table')}>{t('Poser une autre situation au solveur de table')}</a>
      </p>
    </details>
  );
}
const frequency = (odds: number): string =>
  odds > 0.01 ? pct(odds) : t('un coup sur {n}', { n: num(Number((1 / odds).toPrecision(2))) });

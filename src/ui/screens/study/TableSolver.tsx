import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { cardToString } from '../../../domain/cards.ts';
import type { HandState } from '../../../domain/hand.ts';
import { cellName } from '../../../strategy/ranges.ts';
import {
  byCell,
  FORMATS,
  frequencies,
  CELL_OF,
  PAIRS,
  type Answer,
  type Format,
  type Gap,
  type Label,
  type Situation,
} from '../../../strategy/situation.ts';
import type { SolverMove } from '../../../strategy/solver.ts';
import {
  MAX_SEATS,
  sameMove,
  seatName,
  type Replay,
  type TableSetup,
  type TableState,
} from '../../../strategy/table.ts';
import type { Reply } from '../../../workers/study.ts';
import { Share } from '../../components/Share.tsx';
import { CardField, readCards } from '../../components/CardField.tsx';
import { Cards } from '../../components/Card.tsx';
import { ErrorNote } from '../../components/Page.tsx';
import { PokerTable } from '../../components/PokerTable.tsx';
import { RangeGrid, RangeLegend, type RangeLayer } from '../../components/RangeGrid.tsx';
import { bb, num, pct, plural, t } from '../../i18n.ts';
import { openStudy, studySituation } from '../../study.ts';
import '../../styles/solver.css';
import { tonesOf } from './SolverResult.tsx';
import { buttonOf, formOf, PRESETS, readActs, readForm, type TableForm } from './table-form.ts';

export const FORMAT_NAMES: Record<Format, string> = {
  cash: t('Cash'),
  mtt: t('Tournoi'),
  sng: t('Sit and go'),
  spin: t('Spin à trois'),
  ko: t('Tournoi à primes'),
  pko: t('Tournoi à primes progressives'),
};
const STREETS = [t('Préflop'), t('Flop'), t('Turn'), t('Rivière')];
const NEXT_CARDS = [t('Indiquez le flop.'), t('Indiquez le turn.'), t('Indiquez la rivière.')];

/** Ce que vaut chaque réponse, en un mot puis en une phrase. */
const LABELS: Record<Label, [string, string]> = {
  resolu: [
    t('Résolu'),
    t(
      'Calculé à l’instant, toutes les cartes comprises, avec les ranges que donnent les rues d’avant.',
    ),
  ],
  precalcule: [
    t('Précalculé'),
    t('Calculé d’avance pour cette situation ou une proche. L’écart est indiqué plus bas.'),
  ],
  approximation: [
    t('Approximation'),
    t(
      'Calculé sur un jeu simplifié. Quelques points d’écart entre deux fréquences n’y veulent rien dire.',
    ),
  ],
  'sans-garantie': [
    t('Approximation sans garantie'),
    t('À trois joueurs, rien n’assure qu’un calcul approche un équilibre.'),
  ],
  heuristique: [
    t('Heuristique'),
    t('Des règles fondées sur l’équité, sans recherche d’équilibre ni bluff.'),
  ],
  'non-couvert': [t('Non couvert'), t('Aucune méthode ne répond à cette situation.')],
};
const METHODS: Record<Answer['method'], string> = {
  'table-preflop': t('Table préflop apprise à plusieurs joueurs'),
  'duel-preflop': t('Coup entier à deux, résolu d’avance'),
  'table-flop': t('Flop à deux résolu d’avance'),
  duel: t('Calcul en direct à deux'),
  rue: t('Calcul en direct à trois, sur une seule rue'),
  regles: t('Règles d’équité, tirages au hasard'),
};

const depth = (x: number) => num(x, 2);
/** Un écart avec le calcul, en clair. */
function gapText({ kind, from, to }: Gap): string {
  if (kind === 'tapis') return t('tapis de {a} lu à {b}', { a: bb(from), b: bb(to) });
  if (kind === 'profondeur')
    return t('tapis de {a} fois le pot lu à {b} fois', { a: depth(from), b: depth(to) });
  if (kind === 'mise') return t('mise de {a} lue à {b}', { a: bb(from), b: bb(to) });
  if (kind === 'part') return t('mise de {a} % du pot lue à {b} %', { a: num(from), b: num(to) });
  if (kind === 'ante') return t('blindes et antes de {a} lues à {b}', { a: bb(from), b: bb(to) });
  if (kind === 'ranges') return t('ranges différentes à {x}', { x: pct(to - from, 0) });
  if (kind === 'places')
    return t('{a} joueurs, lus comme {b} dont les premiers se couchent', { a: from, b: to });
  if (kind === 'prelevement')
    return t('prélèvement de {a} % lu à {b} %', { a: num(from, 1), b: num(to, 1) });
  if (kind === 'inattendu')
    return t('un geste que ce calcul ne joue presque jamais, sans effet sur la range');
  if (kind === 'estimees') return t('ranges estimées par des règles ou un calcul sans garantie');
  return t('prix du tournoi : ceux de la table peuvent différer');
}

export function TableSolver({ query }: { query: URLSearchParams }) {
  const [form, setForm] = useState<TableForm>(() => formOf(query));
  const [acts, setActs] = useState<SolverMove[]>(() => readActs(query.get('ligne') ?? ''));
  const [board, setBoard] = useState(query.get('tableau') ?? '');
  const change = (patch: Partial<TableForm>) => {
    setForm({ ...form, ...patch });
    // Une autre table : les actions d'avant n'y ont plus de sens.
    setActs([]);
  };
  const ready = readForm(form);
  const cards = readCards(board);
  const situation: Situation | null =
    typeof ready === 'string' || !cards || cards.length > 5
      ? null
      : { ...ready, board: cards, acts };
  const { players } = form;
  const names = Array.from({ length: players }, (_, i) => seatName(i, buttonOf(players), players));
  const text = (label: string, key: keyof TableForm, maxLength = 8) => (
    <label>
      {label}
      <input
        inputMode="decimal"
        value={form[key] as string}
        maxLength={maxLength}
        onChange={(e) => change({ [key]: e.target.value })}
      />
    </label>
  );
  const bounties = form.format === 'ko' || form.format === 'pko';
  return (
    <>
      <form className="formulaire" onSubmit={(e) => e.preventDefault()}>
        <div className="ligne-champs">
          <label>
            {t('Format')}
            <select value={form.format} onChange={(e) => change(PRESETS[e.target.value as Format])}>
              {FORMATS.map((f) => (
                <option key={f} value={f}>
                  {FORMAT_NAMES[f]}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t('Joueurs')}
            <select value={players} onChange={(e) => change({ players: Number(e.target.value) })}>
              {Array.from({ length: MAX_SEATS - 1 }, (_, i) => i + 2).map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          {text(t('Tapis, en bb'), 'stacks', 60)}
        </div>
        <p className="nature">
          {t('Un seul tapis pour tous, ou un par place dans l’ordre : {x}.', {
            x: names.join(', '),
          })}
        </p>
        <details className="solveur-tailles">
          <summary>{t('Blindes, antes, prélèvement et prix')}</summary>
          <div className="ligne-champs">
            {text(t('Petite blinde, en bb'), 'small')}
            {text(t('Ante de chacun, en bb'), 'ante')}
            {text(t('Ante payée par la grosse blinde, en bb'), 'bigAnte')}
            {text(t('Straddles, en bb'), 'straddles', 30)}
            {text(t('Argent mort, en bb'), 'dead')}
          </div>
          <div className="ligne-champs">
            {text(t('Prélèvement, en % du pot'), 'rate')}
            {text(t('Plafond du prélèvement, en bb (vide : aucun)'), 'cap')}
            <label className="case">
              <input
                type="checkbox"
                checked={form.noFlopNoDrop}
                onChange={(e) => change({ noFlopNoDrop: e.target.checked })}
              />
              {t('Aucun prélèvement sans flop')}
            </label>
          </div>
          <div className="ligne-champs">
            {text(t('Prix des places payées, en parts'), 'places', 60)}
            {bounties && text(t('Prime sur chaque tête, en bb'), 'heads', 60)}
          </div>
          <p className="nature">
            {t(
              'Prix vides : chaque jeton vaut autant. Remplis, par exemple « 50 30 20 », ils comptent selon le modèle ICM.',
            )}
          </p>
        </details>
        {typeof ready === 'string' && (
          <p className="champ-erreur" role="alert">
            {ready}
          </p>
        )}
      </form>
      {situation && (
        <Reading
          situation={situation}
          names={names}
          board={board}
          onBoard={setBoard}
          onActs={setActs}
        />
      )}
      {!situation && typeof ready !== 'string' && (
        <CardField label={t('Tableau')} value={board} max={5} onChange={setBoard} />
      )}
      <p className="nature">
        <strong>{t('Pour l’étude, hors table.')}</strong>{' '}
        {t(
          'Aucun équilibre certifié n’est connu au-delà de deux joueurs : chaque réponse dit d’où elle vient et ce qui reste approché.',
        )}
      </p>
    </>
  );
}

interface Studied {
  key: string;
  replay?: Replay;
  reply?: Reply;
  error?: string;
}
/** Suit la situation : un changement arrête le calcul en cours et lance le suivant. */
function useReply(situation: Situation): Studied {
  const key = useDeferredValue(JSON.stringify(situation));
  const [found, setFound] = useState<Studied>({ key: '' });
  useEffect(() => {
    openStudy();
  }, []);
  useEffect(() => {
    const stop = new AbortController();
    const set = (x: Studied) => stop.signal.aborted || setFound(x);
    studySituation(JSON.parse(key) as Situation, {
      signal: stop.signal,
      onReplay: (replay) => set({ key, replay }),
    }).then(
      (reply) => set({ key, replay: reply.replay, reply }),
      (e: unknown) => set({ key, error: e instanceof Error ? e.message : String(e) }),
    );
    return () => stop.abort();
  }, [key]);
  return found;
}

interface ReadingProps {
  situation: Situation;
  /** Actions montrées ailleurs : la ligne d'ici commence après. */
  from?: number;
  names: string[];
  board: string;
  onBoard: (x: string) => void;
  onActs: (acts: SolverMove[]) => void;
}
export function Reading({ situation, from = 0, names, board, onBoard, onActs }: ReadingProps) {
  const found = useReply(situation);
  const { acts, setup } = situation;
  const { replay, reply, error } = found;
  const fresh = found.key === JSON.stringify(situation);
  const state = replay?.states.at(-1);
  // Des actions attendent leur carte quand le tableau raccourcit : elles ne sont pas encore jouées.
  const played = fresh && replay ? replay.states.length - 1 : acts.length;
  const play = (m: SolverMove) => onActs([...acts, m]);
  const known = readCards(board)?.length ?? 0;
  const wanted = state ? state.street + 2 + Number(state.phase === 'carte') : 0;
  return (
    <div className="solveur-lecture">
      <h2>{from ? t('Après le flop') : t('Le coup')}</h2>
      {replay && (
        <ol className="solveur-ligne" aria-label={t('Ligne jouée')}>
          <li>
            <button
              type="button"
              disabled={acts.length === from}
              onClick={() => onActs(acts.slice(0, from))}
            >
              {from ? t('Flop') : t('Début du coup')}
            </button>
          </li>
          {replay.states.slice(0, -1).map(
            (s, i) =>
              i >= from && (
                <li key={i}>
                  <button
                    type="button"
                    disabled={i === acts.length - 1}
                    onClick={() => onActs(acts.slice(0, i + 1))}
                  >
                    <span className="nature">{names[s.toAct]}</span>
                    {found.key && moveText((JSON.parse(found.key) as Situation).acts[i], s)}
                  </button>
                </li>
              ),
          )}
        </ol>
      )}
      {acts.length > from && (
        <div>
          <button
            type="button"
            className="bouton bouton-clair"
            onClick={() => onActs(acts.slice(0, played - 1))}
          >
            {t('Revenir d’un pas')}
          </button>
        </div>
      )}
      {error && fresh && <ErrorNote>{error}</ErrorNote>}
      {state && !error && (
        <section className="solveur-noeud" aria-busy={!reply || !fresh}>
          <div>
            <PokerTable
              state={toHand(state, setup, situation.board)}
              hero={setup.button}
              names={names}
              positions={names}
            />
            {(state.street > 0 || state.phase === 'carte' || known > 0) && (
              <CardField label={t('Tableau')} value={board} max={5} onChange={onBoard} />
            )}
            {state.phase === 'carte' && known < wanted && (
              <p role="status">{NEXT_CARDS[state.street]}</p>
            )}
            {state.phase === 'mises' && (
              <Choices
                key={found.key}
                state={state}
                name={names[state.toAct]}
                answer={reply?.answer ?? null}
                onMove={play}
              />
            )}
            {replay?.end && <End replay={replay} names={names} />}
          </div>
          {state.phase === 'mises' &&
            (reply?.answer ? (
              <Strategy key={found.key} reply={reply} answer={reply.answer} state={state} />
            ) : (
              <p role="status" className="nature">
                {t('Calcul en cours, moins d’une seconde.')}
              </p>
            ))}
        </section>
      )}
    </div>
  );
}

/** État du moteur de règles, sous la forme que dessine la table. */
function toHand(state: TableState, setup: TableSetup, board: number[]): HandState {
  const seats = state.seats;
  const shown = board.slice(0, state.street ? state.street + 2 : 0);
  return {
    config: {
      button: setup.button,
      smallBlind: setup.small,
      bigBlind: setup.big,
      stacks: setup.stacks,
      holes: seats.map(() => null),
      runout: shown,
    },
    street: (['preflop', 'flop', 'turn', 'river'] as const)[state.street],
    status: state.phase === 'mises' || state.phase === 'carte' ? 'betting' : 'complete',
    toAct: state.phase === 'mises' ? state.toAct : -1,
    stacks: seats.map((s) => s.stack),
    streetBets: seats.map((s) => s.bet),
    // L'ante de la table et l'argent mort n'appartiennent à personne : ils complètent le pot.
    contributed: seats.map((s, i) =>
      i ? s.put : s.put + state.pot - seats.reduce((n, x) => n + x.put, 0),
    ),
    folded: seats.map((s) => s.folded),
    currentBet: state.current,
    lastRaise: state.step,
    actedAt: seats.map(() => -1),
    log: [],
    result: null,
  };
}

const isAllIn = (m: SolverMove, s: TableState) =>
  m.type === 'bet' && m.to >= (s.legal.raise?.[1] ?? Infinity);
function moveText(m: SolverMove, s: TableState): string {
  if (m.type === 'fold') return t('Se coucher');
  if (m.type === 'check') return t('Parole');
  if (m.type !== 'bet') return t('Suivre {x}', { x: bb(s.legal.call) });
  if (isAllIn(m, s)) return t('Tapis, {x}', { x: bb(m.to) });
  return s.current > 0 ? t('Relancer à {x}', { x: bb(m.to) }) : t('Miser {x}', { x: bb(m.to) });
}

/** Actions de la réponse avec leur fréquence, puis celles que le jeu permet en plus. */
function Choices({
  state,
  name,
  answer,
  onMove,
}: {
  state: TableState;
  name: string;
  answer: Answer | null;
  onMove: (m: SolverMove) => void;
}) {
  const [amount, setAmount] = useState('');
  const { legal } = state;
  const moves = answer?.moves ?? [];
  const share = answer ? frequencies(answer) : [];
  const forced = answer?.play.length === 1;
  const tones = tonesOf(moves, (m) => isAllIn(m, state));
  const others: SolverMove[] = [
    ...(legal.check ? [{ type: 'check' } as const] : [{ type: 'fold' } as const]),
    ...(legal.check ? [] : [{ type: 'call' } as const]),
    ...(legal.raise ? [{ type: 'bet', to: legal.raise[1] } as const] : []),
  ].filter((m) => !moves.some((x) => sameMove(x, m)));
  const to = Math.round(Number(amount.replace(',', '.')) * 100);
  const allowed =
    !!legal.raise && ((to >= legal.raise[0] && to <= legal.raise[1]) || to === legal.raise[1]);
  return (
    <>
      <h3>{t('{x} parle', { x: name })}</h3>
      <p>
        {t('{rue}, pot de {x}, {y} derrière.', {
          rue: STREETS[state.street],
          x: bb(state.pot),
          y: bb(state.seats[state.toAct].stack),
        })}{' '}
        {forced &&
          t('Ce calcul ne laisse pas miser dans le dernier relanceur : parole est son seul choix.')}
      </p>
      {moves.length > 0 && (
        <ul className="solveur-actions" aria-label={t('Actions possibles')}>
          {moves.map((m, a) => (
            <li key={a}>
              <button type="button" onClick={() => onMove(m)}>
                {!!answer?.play.length && <Share x={share[a]} />}
                <span className={`pastille pastille-${tones[a]}`} aria-hidden="true" />
                <span>{moveText(m, state)}</span>
                <strong>{answer?.play.length ? pct(share[a]) : t('sans avis')}</strong>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="actions">
        {others.map((m) => (
          <button
            key={m.type}
            type="button"
            className="bouton bouton-clair"
            onClick={() => onMove(m)}
          >
            {moveText(m, state)}
          </button>
        ))}
      </div>
      {legal.raise && legal.raise[0] < legal.raise[1] && (
        <form
          className="ligne-champs"
          onSubmit={(e) => {
            e.preventDefault();
            if (allowed) onMove({ type: 'bet', to });
          }}
        >
          <label>
            {t('Autre montant, de {a} à {b}', { a: bb(legal.raise[0]), b: bb(legal.raise[1]) })}
            <input
              inputMode="decimal"
              value={amount}
              maxLength={8}
              onChange={(e) => setAmount(e.target.value)}
            />
          </label>
          <button type="submit" className="bouton bouton-clair" disabled={!allowed}>
            {t('Jouer ce montant')}
          </button>
        </form>
      )}
    </>
  );
}

function Strategy({ reply, answer, state }: { reply: Reply; answer: Answer; state: TableState }) {
  const [cell, setCell] = useState<number>();
  const { moves } = answer;
  const mix = useMemo(() => byCell(answer), [answer]);
  const labels = moves.map((m) => moveText(m, state));
  const tones = tonesOf(moves, (m) => isAllIn(m, state));
  const top = Math.max(...mix.presence, 1e-9);
  const layers: RangeLayer[] = answer.play
    .map((_, a) => ({
      range: mix.mix[a].map((x, c) => (x * mix.presence[c]) / top),
      tone: tones[a],
      label: labels[a],
    }))
    .reverse();
  const describe = (c: number) =>
    mix.presence[c] / top < 0.001
      ? null
      : `${cellName(c)}\u00a0: ${labels
          .flatMap((l, a) => (mix.mix[a][c] >= 0.005 ? [`${l} ${pct(mix.mix[a][c], 0)}`] : []))
          .join(', ')}`;
  return (
    <>
      <div className="etude-grille">
        <Reliability reply={reply} answer={answer} />
        {answer.play.length > 0 && (
          <>
            <RangeGrid
              layers={layers}
              selected={cell}
              onSelect={setCell}
              describeCell={describe}
              label={t('Stratégie par main')}
            />
            <details>
              <summary>{t('Mains de chaque action, en texte')}</summary>
              <RangeLegend layers={layers} />
            </details>
          </>
        )}
      </div>
      {answer.play.length > 0 && <Hands answer={answer} labels={labels} cell={cell} />}
    </>
  );
}

function Hands({
  answer,
  labels,
  cell,
}: {
  answer: Answer;
  labels: string[];
  cell?: number | undefined;
}) {
  if (cell === undefined) return <p>{t('Touchez une case pour lire chaque combinaison.')}</p>;
  // Avant le flop, les gains de la solution servent à noter les mains, pas à cet écran.
  const gains = answer.method === 'duel-preflop' ? null : answer.gains;
  const top = answer.range.reduce((m, x) => Math.max(m, x), 0);
  const rows = PAIRS.flatMap((_, i) =>
    CELL_OF[i] === cell && answer.range[i] > top * 0.0005 && !Number.isNaN(answer.play[0][i])
      ? [i]
      : [],
  );
  if (!rows.length) return <p>{t('{x} n’arrive jamais ici.', { x: cellName(cell) })}</p>;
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
          </tr>
        </thead>
        <tbody>
          {rows.map((i) => (
            <tr key={i}>
              <th scope="row">
                <Cards cards={[...PAIRS[i]].reverse()} size="s" />
                <span className="sr-only">{PAIRS[i].map(cardToString).join(' ')}</span>
              </th>
              {labels.map((l, a) => (
                <td key={l}>
                  <strong>{pct(answer.play[a][i], 0)}</strong>
                  {gains && !Number.isNaN(gains[a][i]) && (
                    <span className="nature">{num(gains[a][i] / 100, 2)}</span>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {gains && (
        <p className="nature">
          {t('Sous chaque fréquence, le gain moyen de l’action en grosses blindes.')}
        </p>
      )}
    </div>
  );
}

/** D'où vient la réponse et ce qu'elle vaut : toujours affiché avant la grille. */
function Reliability({ reply, answer }: { reply: Reply; answer: Answer }) {
  const { abstraction: a, gap, distance, method } = answer;
  const [name, meaning] = LABELS[answer.label];
  const drawn = method === 'rue' || method === 'table-preflop';
  const facts: [string, string][] = [
    [t('Méthode'), METHODS[method]],
    [
      t('Exploitabilité'),
      !gap
        ? t('non mesurée')
        : gap.of === 'pot'
          ? t('{x} du pot, dans le jeu calculé', { x: pct(gap.value, 2) })
          : t('{x} par coup, dans le jeu calculé', { x: bb(gap.value) }),
    ],
    [
      t('Travail'),
      method === 'regles'
        ? plural(answer.iterations, '{n} tirage', '{n} tirages')
        : drawn
          ? t('{n} donnes', { n: num(answer.iterations) })
          : plural(answer.iterations, '{n} itération', '{n} itérations'),
    ],
    [
      t('Temps'),
      t('{x} ms', { x: num(reply.milliseconds) }) +
        (reply.loading >= 1 ? t(', plus {x} ms de chargement', { x: num(reply.loading) }) : ''),
    ],
    [
      t('Simplifications'),
      [
        a.hands === 1326
          ? t('chaque paire de cartes')
          : a.hands === 169
            ? t('169 types de main')
            : t('{n} groupes de mains', { n: a.hands }),
        a.bets.length > 0 &&
          t('mises de {x} du pot', { x: a.bets.map((x) => pct(x, 0)).join(', ') }),
        a.sample?.[0] ? t('{n} turns', { n: a.sample[0] }) : '',
        a.sample?.[1] ? t('{n} rivières', { n: a.sample[1] }) : '',
        a.depth === 'sans-riviere' && t('sans mise à la rivière'),
        a.depth === 'rue' && t('sans mise après cette rue'),
      ]
        .filter(Boolean)
        .join(', '),
    ],
    [
      t('Écart avec le calcul'),
      !distance?.gaps.length
        ? method === 'regles'
          ? t('sans objet, aucune solution n’a servi')
          : t('aucun')
        : distance.gaps.map(gapText).join(' ; '),
    ],
    [
      t('Cartes des joueurs couchés'),
      answer.deadCards ? t('prises en compte') : t('non prises en compte'),
    ],
  ];
  return (
    <section className="table-fiabilite" aria-label={t('Fiabilité')}>
      <p role="status">
        <strong>{name}.</strong> {meaning}
      </p>
      <details>
        <summary>{t('Comment cette réponse est obtenue')}</summary>
        <dl>
          {facts.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      </details>
    </section>
  );
}

/** Fin du coup : pots, mise rendue, prélèvement. */
function End({ replay, names }: { replay: Replay; names: string[] }) {
  const { pots, returned, rake } = replay.end!;
  const state = replay.states.at(-1)!;
  const list = (seats: number[]) => seats.map((i) => names[i]).join(', ');
  return (
    <div role="status" className="solveur-etat">
      <p>
        {state.phase === 'gagne'
          ? t('Le coup est fini : {x} remporte le pot.', { x: list(pots[0]?.seats ?? []) })
          : t('Plus personne n’a de décision à prendre : les cartes départagent les joueurs.')}
      </p>
      <ul className="puces">
        {pots.map((p, i) => (
          <li key={i}>
            {i
              ? t('Pot annexe de {x} : {y}', { x: bb(p.amount), y: list(p.seats) })
              : t('Pot principal de {x} : {y}', { x: bb(p.amount), y: list(p.seats) })}
          </li>
        ))}
        {returned && (
          <li>
            {t('{x} rendus à {y} : personne ne les a suivis', {
              x: bb(returned.amount),
              y: names[returned.seat],
            })}
          </li>
        )}
        {rake > 0 && <li>{t('Prélèvement de {x}', { x: bb(rake) })}</li>}
      </ul>
    </div>
  );
}

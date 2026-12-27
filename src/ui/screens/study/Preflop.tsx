import { useState } from 'react';
import { cardToString } from '../../../domain/cards.ts';
import {
  flopQuestion,
  follow,
  PREFLOP_SPOTS,
  GAIN_ERROR,
  preflopSummary,
  type PreflopMove,
  type PreflopPlace,
  type PreflopSolution,
  type PreflopSpot,
} from '../../../strategy/preflop-solver.ts';
import { cellName } from '../../../strategy/ranges.ts';
import { Share } from '../../components/Share.tsx';
import { CardField, readCards } from '../../components/CardField.tsx';
import { ErrorNote, Loading } from '../../components/Page.tsx';
import { RangeGrid, RangeLegend, type RangeLayer } from '../../components/RangeGrid.tsx';
import { useAsync } from '../../hooks.ts';
import { bb, num, pct, t } from '../../i18n.ts';
import { href, navigate } from '../../router.ts';
import '../../styles/solver.css';
import { tonesOf } from './SolverResult.tsx';

/** Une adresse par solution, chargée à l'ouverture seulement. */
const FILES = import.meta.glob<string>('../../../strategy/data/preflop/*.json', {
  query: '?url',
  import: 'default',
  eager: true,
});
const urlOf = (id: string) => FILES[`../../../strategy/data/preflop/${id}.json`];

const titleOf = (s: PreflopSpot): string =>
  s.group === 'tete-a-tete'
    ? t('Tête-à-tête, {n} bb', { n: num(s.stack / 100) })
    : s.opened
      ? t('{a} ouvre, {b} répond', { a: s.names[0], b: s.names[1] })
      : t('{a} contre {b}, les autres couchés', { a: s.names[0], b: s.names[1] });

export function Preflop({ query }: { query: URLSearchParams }) {
  const spot =
    PREFLOP_SPOTS.find((s) => s.id === query.get('situation')) ??
    PREFLOP_SPOTS.find((s) => s.id === 'tete-a-tete-100')!;
  const { data, error } = useAsync(spot.id, async () => {
    const answer = await fetch(urlOf(spot.id));
    if (!answer.ok) throw new Error(t('Solution introuvable. Rechargez la page.'));
    return (await answer.json()) as PreflopSolution;
  });
  const options = (group: PreflopSpot['group']) =>
    PREFLOP_SPOTS.filter((s) => s.group === group).map((s) => (
      <option key={s.id} value={s.id}>
        {titleOf(s)}
      </option>
    ));
  return (
    <>
      <form className="formulaire" onSubmit={(e) => e.preventDefault()}>
        <label>
          {t('Situation')}
          <select
            value={spot.id}
            onChange={(e) => navigate(`/etudier/preflop?situation=${e.target.value}`, true)}
          >
            <optgroup label={t('Tête-à-tête')}>{options('tete-a-tete')}</optgroup>
            <optgroup label={t('Table de six, tapis de 100 bb')}>{options('table')}</optgroup>
          </select>
        </label>
      </form>
      {error && <ErrorNote>{error}</ErrorNote>}
      {!data && !error && <Loading />}
      {data && <Reader key={spot.id} spot={spot} solution={data} />}
    </>
  );
}

function Reader({ spot, solution }: { spot: PreflopSpot; solution: PreflopSolution }) {
  const [path, setPath] = useState<number[]>([]);
  const at = follow(spot, solution, path);
  const { node } = at;
  const isAllIn = (m: PreflopMove) => m.type === 'bet' && m.to >= spot.stack;
  const nameOf = (m: PreflopMove, put: readonly number[]): string => {
    if (m.type === 'fold') return t('Se coucher');
    if (m.type === 'check') return t('Parole');
    if (m.type === 'call') return t('Suivre {x}', { x: bb(Math.abs(put[0] - put[1])) });
    return isAllIn(m) ? t('Tapis, {x}', { x: bb(m.to) }) : t('Relancer à {x}', { x: bb(m.to) });
  };
  const played = path.map((a, i) => {
    const from = follow(spot, solution, path.slice(0, i)).node;
    return { name: spot.names[from.player!], label: nameOf(from.moves![a], from.put) };
  });
  return (
    <div className="solveur-lecture">
      <h2>{t('Solution')}</h2>
      <ol className="solveur-ligne" aria-label={t('Ligne jouée')}>
        <li>
          <button type="button" disabled={!path.length} onClick={() => setPath([])}>
            {spot.opened ? (
              <>
                <span className="nature">{spot.names[0]}</span>
                {t('Ouvre à {x}', { x: bb(spot.opened.to) })}
              </>
            ) : (
              t('Début du coup')
            )}
          </button>
        </li>
        {played.map((s, i) => (
          <li key={i}>
            <button
              type="button"
              disabled={i === path.length - 1}
              onClick={() => setPath(path.slice(0, i + 1))}
            >
              <span className="nature">{s.name}</span>
              {s.label}
            </button>
          </li>
        ))}
      </ol>
      {path.length > 0 && (
        <div>
          <button
            type="button"
            className="bouton bouton-clair"
            onClick={() => setPath(path.slice(0, -1))}
          >
            {t('Revenir d’un pas')}
          </button>
        </div>
      )}
      {node.kind === 'action' && (
        <Decision
          key={path.join('.')}
          spot={spot}
          at={at}
          names={node.moves!.map((m) => nameOf(m, node.put))}
          tones={tonesOf(node.moves as { type: 'bet'; to: number }[], (m) =>
            isAllIn(m as PreflopMove),
          )}
          onMove={(a) => setPath([...path, a])}
        />
      )}
      {node.kind === 'fold' && (
        <p role="status">
          {t('{x} se couche. {y} remporte le pot.', {
            x: spot.names[node.put[0] < node.put[1] ? 0 : 1],
            y: spot.names[node.put[0] < node.put[1] ? 1 : 0],
          })}
        </p>
      )}
      {node.kind === 'showdown' && (
        <p role="status">
          {t('Les deux joueurs sont à tapis pour un pot de {x}. Les cinq cartes tombent.', {
            x: bb(node.put[0] + node.put[1] + spot.dead),
          })}
        </p>
      )}
      {node.kind === 'flop' && <ToFlop spot={spot} at={at} />}
      <Method spot={spot} solution={solution} />
    </div>
  );
}

function Decision({
  spot,
  at: { node, reach },
  names,
  tones,
  onMove,
}: {
  spot: PreflopSpot;
  at: PreflopPlace;
  names: string[];
  tones: RangeLayer['tone'][];
  onMove: (a: number) => void;
}) {
  const [cell, setCell] = useState<number>();
  const moves = node.moves!;
  const player = node.player!;
  const range = reach[player];
  const top = Math.max(...range, 1e-9);
  const summary = preflopSummary(node, range);
  // La part colorée d'une case suit la part de la main encore présente.
  const layers: RangeLayer[] = moves
    .map((m, a) => ({
      range: range.map((x, c) => ((x / top) * m.play[c]) / 1000),
      tone: tones[a],
      label: names[a],
    }))
    .reverse();
  const describe = (c: number) =>
    range[c] / top < 0.001
      ? null
      : `${cellName(c)}\u00a0: ${moves
          .flatMap((m, a) => (m.play[c] >= 5 ? [`${names[a]} ${pct(m.play[c] / 1000, 0)}`] : []))
          .join(', ')}`;
  return (
    <section className="solveur-noeud">
      <div>
        <h3>{t('{x} parle', { x: spot.names[player] })}</h3>
        <p>
          {t('Pot de {x}, {y} derrière.', {
            x: bb(node.put[0] + node.put[1] + spot.dead),
            y: bb(spot.stack - node.put[player]),
          })}
        </p>
        <ul className="solveur-actions" aria-label={t('Actions possibles')}>
          {moves.map((m, a) => (
            <li key={m.child}>
              <button type="button" onClick={() => onMove(a)}>
                <Share x={summary[a].frequency} />
                <span className={`pastille pastille-${tones[a]}`} aria-hidden="true" />
                <span>{names[a]}</span>
                <strong>{pct(summary[a].frequency)}</strong>
                <span className="nature">
                  {Number.isNaN(summary[a].gain)
                    ? t('jamais joué')
                    : t('gain moyen {x}', { x: bb(Math.round(summary[a].gain)) })}
                </span>
              </button>
            </li>
          ))}
        </ul>
        <div role="status">
          {cell === undefined ? (
            <p>{t('Touchez une case pour lire ses fréquences et ses gains.')}</p>
          ) : range[cell] / top < 0.001 ? (
            <p>{t('{x} n’arrive jamais ici.', { x: cellName(cell) })}</p>
          ) : (
            <table className="tableau-donnees">
              <caption>{cellName(cell)}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('Action')}</th>
                  <th scope="col">{t('Fréquence')}</th>
                  <th scope="col">{t('Gain estimé')}</th>
                </tr>
              </thead>
              <tbody>
                {moves.map((m, a) => (
                  <tr key={m.child}>
                    <th scope="row">{names[a]}</th>
                    <td>{pct(m.play[cell] / 1000, 0)}</td>
                    <td>
                      {m.type === 'fold'
                        ? bb(0)
                        : m.gain[cell] === null
                          ? t('écartée, trop chère')
                          : bb(m.gain[cell] + node.put[player])}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
      <div className="etude-grille">
        <RangeGrid
          layers={layers}
          selected={cell}
          onSelect={setCell}
          describeCell={describe}
          label={t('Stratégie de {x}', { x: spot.names[player] })}
        />
        <details>
          <summary>{t('Mains de chaque action, en texte')}</summary>
          <RangeLegend layers={layers} />
        </details>
      </div>
    </section>
  );
}

/** Un flop au hasard, pour essayer sans réfléchir. */
function anyFlop(): string {
  const cards: number[] = [];
  while (cards.length < 3) {
    const c = Math.floor(Math.random() * 52);
    if (!cards.includes(c)) cards.push(c);
  }
  return cards.map(cardToString).join(' ');
}

function ToFlop({ spot, at }: { spot: PreflopSpot; at: PreflopPlace }) {
  const [board, setBoard] = useState('');
  const question = flopQuestion(spot, at);
  const ready = readCards(board)?.length === 3;
  const link = `/etudier/solveur?${new URLSearchParams({
    tableau: board,
    hors: question.hors,
    en: question.en,
    pot: num(question.pot / 100, 2),
    tapis: num(question.tapis / 100, 2),
    relanceur: question.relanceur,
    resoudre: '1',
  }).toString()}`;
  return (
    <section className="solveur-flop">
      <h3>{t('Le flop arrive')}</h3>
      <p>
        {t('Pot de {x}, {y} derrière. {z} parle en premier.', {
          x: bb(question.pot),
          y: bb(question.tapis),
          z: spot.names[spot.first],
        })}
      </p>
      <CardField label={t('Flop')} value={board} max={3} onChange={setBoard} />
      <div className="actions">
        <button type="button" className="bouton" disabled={!ready} onClick={() => navigate(link)}>
          {t('Résoudre ce flop')}
        </button>
        <button type="button" className="bouton bouton-clair" onClick={() => setBoard(anyFlop())}>
          {t('Tirer un flop')}
        </button>
      </div>
      <p className="nature">
        {t('Le solveur reprend les ranges de cette ligne et répond en une seconde.')}
      </p>
    </section>
  );
}

function Method({ spot, solution }: { spot: PreflopSpot; solution: PreflopSolution }) {
  return (
    <div className="nature">
      <p>
        <strong>{t('Solveur.')}</strong>{' '}
        {t(
          'Équilibre approché du coup entier, calculé d’avance main par main sur {n} flops choisis pour représenter les 22 100. Après le flop, une taille de mise par rue. Écart à l’équilibre de ce jeu, suite du coup comprise : {x} par coup.',
          { n: solution.flops, x: bb(solution.inside) },
        )}
      </p>
      <p>
        {t(
          'Contrôle sur {n} autres flops, tirés au hasard : un adversaire parfait avant le flop gagnerait entre {x} et {y} de plus par coup, en moyenne. Peu de flops contrôlés : l’intervalle est large.',
          {
            n: solution.checked,
            x: bb(Math.max(0, solution.gap[0])),
            y: bb(solution.gap[1]),
          },
        )}{' '}
        {t(
          'Un gain se compte à partir de la décision : se coucher vaut 0. Le gain d’une main est une estimation, à {x} près environ : deux actions plus proches que cela se valent.',
          { x: bb(GAIN_ERROR) },
        )}
      </p>
      {spot.group === 'table' && (
        <p>
          {t(
            'Les autres joueurs sont supposés couchés : les pots à trois ne sont pas résolus, car l’équilibre n’y garantit plus rien.',
          )}{' '}
          {spot.opened && (
            <>
              {t('La range d’ouverture vient des chartes de l’application, pas du solveur.')}{' '}
              <a href={href('/etudier/chartes')}>{t('Voir les chartes')}</a>
            </>
          )}
        </p>
      )}
    </div>
  );
}

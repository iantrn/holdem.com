import { useDeferredValue, useState } from 'react';
import { chartById, openingChart } from '../../../strategy/charts.ts';
import { parseHolding } from '../../../strategy/ranges.ts';
import type { Problem, StreetSizes } from '../../../strategy/solver.ts';
import { CardField, readCards } from '../../components/CardField.tsx';
import { HoldingField, readHolding } from '../../components/HoldingField.tsx';
import { ErrorNote } from '../../components/Page.tsx';
import { useAsync } from '../../hooks.ts';
import { num, pct, t } from '../../i18n.ts';
import {
  estimateProblem,
  memoryLimit,
  refineStudy,
  startStudy,
  stopStudy,
  useStudy,
  type Study,
} from '../../solver.ts';
import '../../styles/solver.css';
import { SolverResult } from './SolverResult.tsx';

const STREETS = [t('Flop'), t('Turn'), t('Rivière')];
/** Tailles au plus par rue : au-delà, l'arbre explose sans que la réponse change beaucoup. */
const MAX_SIZES = 3;

interface Tree {
  bets: [string, string, string];
  raises: [string, string, string];
  allIn: boolean;
  donk: boolean;
  maxRaises: number;
}
const TREES = {
  simple: {
    bets: ['33', '75', '75'],
    raises: ['60', '60', '60'],
    allIn: false,
    donk: false,
    maxRaises: 2,
  },
  normal: {
    bets: ['33 75', '75', '75'],
    raises: ['60', '60', '60'],
    allIn: false,
    donk: false,
    maxRaises: 3,
  },
  detaille: {
    bets: ['33 75', '50 125', '50 125'],
    raises: ['60', '60', '60'],
    allIn: false,
    donk: false,
    maxRaises: 3,
  },
} satisfies Record<string, Tree>;
type TreeName = keyof typeof TREES;

/** « 33 75 » : pourcentages du pot. Vide : pas de mise. `null` si le texte n'est pas compris. */
function readSizes(text: string): number[] | null {
  const parts = text.split(/[\s;%/]+/).filter(Boolean);
  const sizes = parts.map((x) => Number(x.replace(',', '.')) / 100);
  return sizes.length <= MAX_SIZES && sizes.every((x) => x >= 0.1 && x <= 10) ? sizes : null;
}
const readAmount = (text: string): number => Math.round(Number(text.replace(',', '.')) * 100);

export function Solver({ query }: { query: URLSearchParams }) {
  const [board, setBoard] = useState(query.get('tableau') ?? 'Qs Jh 2h');
  const [oop, setOop] = useState(query.get('hors') ?? chartById('bb-face-btn')!.call);
  const [ip, setIp] = useState(query.get('en') ?? openingChart('BTN', 6)!.raise);
  const [pot, setPot] = useState(query.get('pot') ?? '5,5');
  const [stack, setStack] = useState(query.get('tapis') ?? '97,5');
  const [preset, setPreset] = useState<TreeName | 'libre'>('simple');
  const [tree, setTree] = useState<Tree>(TREES.simple);
  const [target, setTarget] = useState(0.005);
  const study = useStudy();

  const cards = readCards(board);
  const amounts = [readAmount(pot), readAmount(stack)];
  const sizes = [0, 1, 2].map((i) => [readSizes(tree.bets[i]), readSizes(tree.raises[i])]);
  const missing =
    !cards || cards.length < 3 || cards.length > 5
      ? t('Indiquez un tableau de 3, 4 ou 5 cartes.')
      : [oop, ip].some((r) => !r.trim() || 'error' in readHolding(r, cards))
        ? t('Complétez les deux ranges.')
        : !(amounts[0] >= 10 && amounts[0] <= 1e6 && amounts[1] >= 0 && amounts[1] <= 1e6)
          ? t('Indiquez un pot et un tapis en grosses blindes.')
          : sizes.some((s) => s.includes(null))
            ? t('Tailles : de 0 à {n} pourcentages du pot par rue, entre 10 et 1 000.', {
                n: MAX_SIZES,
              })
            : '';
  const make = (): Problem => ({
    board: cards!,
    ranges: [parseHolding(oop, cards!), parseHolding(ip, cards!)],
    pot: amounts[0],
    stack: amounts[1],
    sizes: sizes.map(([bets, raises]): StreetSizes => ({
      bets: bets!,
      raises: raises!,
      allIn: tree.allIn,
    })) as Problem['sizes'],
    maxRaises: tree.maxRaises,
    donk: tree.donk,
  });
  const key = missing ? null : JSON.stringify([board, oop, ip, amounts, tree]);
  const size = useAsync(useDeferredValue(key), () => estimateProblem(make()));
  const limit = memoryLimit();
  const heavy = size.data && size.data.megabytes > limit;
  const running = study?.status === 'calcul';
  const edit = (patch: Partial<Tree>) => {
    setTree({ ...tree, ...patch });
    setPreset('libre');
  };
  const editSize = (kind: 'bets' | 'raises', i: number, value: string) => {
    const next: Tree['bets'] = [...tree[kind]];
    next[i] = value;
    edit({ [kind]: next });
  };

  return (
    <>
      <form
        className="formulaire solveur-question"
        onSubmit={(e) => {
          e.preventDefault();
          if (key && size.data && !heavy && !running) void startStudy(key, make(), target);
        }}
      >
        <CardField label={t('Tableau')} value={board} max={5} onChange={setBoard} />
        <div className="ligne-champs">
          <label>
            {t('Pot, en bb')}
            <input
              inputMode="decimal"
              value={pot}
              maxLength={8}
              onChange={(e) => setPot(e.target.value)}
            />
          </label>
          <label>
            {t('Tapis restant, en bb')}
            <input
              inputMode="decimal"
              value={stack}
              maxLength={8}
              onChange={(e) => setStack(e.target.value)}
            />
          </label>
        </div>
        <HoldingField
          label={t('Joueur hors de position (parle en premier)')}
          value={oop}
          board={cards ?? []}
          onChange={setOop}
        />
        <HoldingField
          label={t('Joueur en position')}
          value={ip}
          board={cards ?? []}
          onChange={setIp}
        />
        <div className="ligne-champs">
          <label>
            {t('Tailles de mise')}
            <select
              value={preset}
              onChange={(e) => {
                const name = e.target.value as TreeName | 'libre';
                setPreset(name);
                if (name !== 'libre') setTree(TREES[name]);
              }}
            >
              <option value="simple">{t('Une par rue, le plus rapide')}</option>
              <option value="normal">{t('Deux au flop, une ensuite')}</option>
              <option value="detaille">{t('Deux par rue, le plus long')}</option>
              <option value="libre">{t('Vos tailles')}</option>
            </select>
          </label>
          <label>
            {t('Précision')}
            <select value={target} onChange={(e) => setTarget(Number(e.target.value))}>
              <option value={0.01}>{t('1 % du pot, rapide')}</option>
              <option value={0.005}>{t('0,5 % du pot')}</option>
              <option value={0.0025}>{t('0,25 % du pot, long')}</option>
            </select>
          </label>
        </div>
        <details className="solveur-tailles" open={preset === 'libre' || undefined}>
          <summary>{t('Voir et modifier les tailles')}</summary>
          <p>{t('En pourcentage du pot, séparées par des espaces. Vide : pas de mise.')}</p>
          <div className="solveur-rues">
            {STREETS.map((name, i) => (
              <fieldset key={name}>
                <legend>{name}</legend>
                <label>
                  {t('Mises')}
                  <input
                    value={tree.bets[i]}
                    maxLength={20}
                    aria-invalid={sizes[i][0] === null}
                    onChange={(e) => editSize('bets', i, e.target.value)}
                  />
                </label>
                <label>
                  {t('Relances')}
                  <input
                    value={tree.raises[i]}
                    maxLength={20}
                    aria-invalid={sizes[i][1] === null}
                    onChange={(e) => editSize('raises', i, e.target.value)}
                  />
                </label>
              </fieldset>
            ))}
          </div>
          <label>
            {t('Mises et relances au plus par rue')}
            <select
              value={tree.maxRaises}
              onChange={(e) => edit({ maxRaises: Number(e.target.value) })}
            >
              {[1, 2, 3, 4].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          <label className="case">
            <input
              type="checkbox"
              checked={tree.allIn}
              onChange={(e) => edit({ allIn: e.target.checked })}
            />
            {t('Proposer aussi le tapis à chaque mise')}
          </label>
          <label className="case">
            <input
              type="checkbox"
              checked={tree.donk}
              onChange={(e) => edit({ donk: e.target.checked })}
            />
            {t('Laisser le joueur hors de position miser dans l’agresseur')}
          </label>
        </details>
        <p className={heavy || size.error ? 'champ-erreur' : 'nature'} role="status">
          {missing ||
            size.error ||
            (!size.data
              ? t('Mesure de l’arbre…')
              : heavy
                ? t(
                    'Cet arbre demande {x} Go, au-delà des {y} Go prévus pour cet appareil. Retirez des tailles ou resserrez les ranges.',
                    { x: num(size.data.megabytes / 1000, 1), y: num(limit / 1000, 1) },
                  )
                : t('Mémoire nécessaire : {x} Mo.', {
                    x: num(Math.max(1, size.data.megabytes)),
                  }))}
        </p>
        <div className="actions">
          <button type="submit" className="bouton" disabled={!size.data || heavy || running}>
            {t('Résoudre')}
          </button>
        </div>
      </form>
      {study && <StudyView study={study} changed={key !== study.key} />}
      <p className="nature">
        <strong>{t('Solveur.')}</strong>{' '}
        {t(
          'Équilibre approché du jeu à deux joueurs décrit ci-dessus : ranges, tapis et tailles de mise fixés, sans prélèvement. Toutes les cartes à venir sont énumérées. Hors de ces hypothèses, la réponse peut changer.',
        )}
      </p>
    </>
  );
}

function StudyView({ study, changed }: { study: Study; changed: boolean }) {
  const { progress, session, status, target } = study;
  if (status === 'erreur') return <ErrorNote>{study.error}</ErrorNote>;
  const state = progress && {
    n: num(progress.iterations),
    x: pct(progress.gap, 2),
    s: num(study.seconds, study.seconds < 10 ? 1 : 0),
  };
  return (
    <section className="solveur-reponse" aria-label={t('Solution')}>
      <div role="status" className="solveur-etat">
        {status === 'calcul' ? (
          <p>
            <strong>{t('Calcul en cours.')}</strong>{' '}
            {state
              ? t('Itération {n}, écart de {x} du pot après {s} s.', state)
              : t('Première mesure dans quelques instants.')}{' '}
            {t('Objectif : {x}.', { x: pct(target, 2) })}
          </p>
        ) : (
          state && (
            <p>
              {t(
                'Écart à l’équilibre : {x} du pot, après {n} itérations en {s} s. C’est ce qu’un adversaire parfait gagnerait au plus, en moyenne, contre cette stratégie.',
                state,
              )}
            </p>
          )
        )}
        {changed && status === 'pret' && (
          <p>
            <strong>{t('La question a changé depuis.')}</strong>{' '}
            {t('La solution ci-dessous répond à la précédente.')}
          </p>
        )}
      </div>
      <div className="actions">
        {status === 'calcul' && session && (
          <button type="button" className="bouton bouton-clair" onClick={stopStudy}>
            {t('Arrêter et lire')}
          </button>
        )}
        {status === 'pret' && progress && progress.gap > 0.0005 && (
          <button
            type="button"
            className="bouton bouton-clair"
            onClick={() => void refineStudy(progress.gap > target ? target : progress.gap / 2)}
          >
            {t('Affiner le calcul')}
          </button>
        )}
      </div>
      {status === 'pret' && session && progress && (
        <SolverResult
          key={study.key}
          session={session}
          problem={study.problem}
          version={progress.iterations}
        />
      )}
    </section>
  );
}

import { useDeferredValue, useEffect, useRef, useState } from 'react';
import { chartById, openingChart } from '../../../strategy/charts.ts';
import { parseHolding } from '../../../strategy/ranges.ts';
import type { Problem, Sizing } from '../../../strategy/solver.ts';
import type { Question, QuestionTree, SavedSolution } from '../../../storage/db.ts';
import { getItem } from '../../../storage/repo.ts';
import { CardField, readCards } from '../../components/CardField.tsx';
import { HoldingField, readHolding } from '../../components/HoldingField.tsx';
import { ErrorNote, Loading } from '../../components/Page.tsx';
import { useAsync, useData } from '../../hooks.ts';
import { num, pct, t } from '../../i18n.ts';
import {
  estimateProblem,
  lockStudy,
  memoryLimit,
  openStudy,
  refineStudy,
  startStudy,
  stopStudy,
  useStudy,
  warmUp,
  type Mode,
  type Study,
} from '../../solver.ts';
import '../../styles/solver.css';
import { FLOP_LOSS } from '../../../strategy/solver.ts';
import { SaveSolution, Solutions } from './Solutions.tsx';
import { SolverResult } from './SolverResult.tsx';

/** Écart au-delà duquel une réponse en une seconde ne vaut plus rien, en part du pot. */
const ROUGH = 0.05;
const RAISERS = ['en', 'hors', 'aucun'] as const;
const LEADERS = { hors: 0, en: 1, aucun: null } as const;
const STREETS = [t('Flop'), t('Turn'), t('Rivière')];
const PLAYERS = [t('Hors de position'), t('En position')];
/** Tailles au plus par rue : au-delà, l'arbre explose sans que la réponse change beaucoup. */
const MAX_SIZES = 3;

const tree = (bets: [string, string, string], maxRaises: number): QuestionTree => {
  const raises: [string, string, string] = ['60', '60', '60'];
  return {
    sizes: [
      { bets, raises },
      { bets, raises },
    ],
    split: false,
    allIn: false,
    donk: false,
    maxRaises,
  };
};
const TREES = {
  simple: tree(['33', '75', '75'], 2),
  normal: tree(['33 75', '75', '75'], 3),
  detaille: tree(['33 75', '50 125', '50 125'], 3),
};
type TreeName = keyof typeof TREES;

/** « 33 75 » : pourcentages du pot. Vide : pas de mise. `null` si le texte n'est pas compris. */
function readSizes(text: string): number[] | null {
  const parts = text.split(/[\s;%/]+/).filter(Boolean);
  const sizes = parts.map((x) => Number(x.replace(',', '.')) / 100);
  return sizes.length <= MAX_SIZES && sizes.every((x) => x >= 0.1 && x <= 10) ? sizes : null;
}
const readNumber = (text: string): number => Number(text.replace(',', '.'));
const readAmount = (text: string): number => Math.round(readNumber(text) * 100);

/** Solution enregistrée, ou question neuve. */
export function Solver({ id, query }: { id: string | undefined; query: URLSearchParams }) {
  const saved = useData(`solution-${id ?? ''}`, async () => ({
    item: id ? await getItem('solutions', id) : undefined,
  }));
  if (saved.error) return <ErrorNote>{saved.error}</ErrorNote>;
  if (id && !saved.data) return <Loading />;
  if (id && !saved.data?.item) return <p>{t('Cette solution n’existe plus.')}</p>;
  return <Form key={id ?? 'neuve'} query={query} saved={saved.data?.item} />;
}

function firstQuestion(query: URLSearchParams): Question {
  return {
    board: query.get('tableau') ?? 'Qs Jh 2h',
    oop: query.get('hors') ?? chartById('bb-face-btn')!.call,
    ip: query.get('en') ?? openingChart('BTN', 6)!.raise,
    pot: query.get('pot') ?? '5,5',
    stack: query.get('tapis') ?? '97,5',
    rake: '0',
    cap: '0',
    raiser: RAISERS.find((r) => r === query.get('relanceur')) ?? 'en',
    tree: TREES.simple,
  };
}
const keyOf = (q: Question): string => JSON.stringify(q);

function Form({ query, saved }: { query: URLSearchParams; saved: SavedSolution | undefined }) {
  const [question, setQuestion] = useState<Question>(() => saved?.question ?? firstQuestion(query));
  const [preset, setPreset] = useState<TreeName | 'libre'>(() =>
    saved && JSON.stringify(saved.question.tree) !== JSON.stringify(TREES.simple)
      ? 'libre'
      : 'simple',
  );
  /** 0 : une seconde. Sinon l'écart visé par un calcul complet. */
  const [target, setTarget] = useState(saved?.mode.type === 'complet' ? saved.mode.target : 0);
  const study = useStudy();
  const change = (patch: Partial<Question>) => setQuestion({ ...question, ...patch });
  const { board, oop, ip, pot, stack, rake, cap, tree } = question;

  const cards = readCards(board);
  const amounts = [readAmount(pot), readAmount(stack)];
  const tax = { rate: readNumber(rake) / 100, cap: readAmount(cap) };
  const sizes = tree.sizes.map((p) =>
    [0, 1, 2].map((i) => [readSizes(p.bets[i]), readSizes(p.raises[i])]),
  );
  const missing =
    !cards || cards.length < 3 || cards.length > 5
      ? t('Indiquez un tableau de 3, 4 ou 5 cartes.')
      : [oop, ip].some((r) => !r.trim() || 'error' in readHolding(r, cards))
        ? t('Complétez les deux ranges.')
        : !(amounts[0] >= 10 && amounts[0] <= 1e6 && amounts[1] >= 0 && amounts[1] <= 1e6)
          ? t('Indiquez un pot et un tapis en grosses blindes.')
          : sizes.flat().some((s) => s.includes(null))
            ? t('Tailles : de 0 à {n} pourcentages du pot par rue, entre 10 et 1 000.', {
                n: MAX_SIZES,
              })
            : !(tax.rate >= 0 && tax.rate <= 0.2 && tax.cap >= 0 && tax.cap <= 1e6)
              ? t('Prélèvement : entre 0 et 20 % du pot, avec un plafond en grosses blindes.')
              : '';
  const make = (): Problem => ({
    board: cards!,
    ranges: [parseHolding(oop, cards!), parseHolding(ip, cards!)],
    pot: amounts[0],
    stack: amounts[1],
    sizes: sizes.map((p) =>
      p.map(([bets, raises]) => ({ bets: bets!, raises: raises!, allIn: tree.allIn })),
    ) as unknown as [Sizing, Sizing],
    maxRaises: tree.maxRaises,
    donk: tree.donk,
    // Après le flop, on ne sait pas qui a misé avant : chacun peut miser.
    leader: cards!.length === 3 ? LEADERS[question.raiser] : null,
    rake: tax,
    sample: null,
    locks: [],
  });
  const key = missing ? null : keyOf(question);
  const size = useAsync(useDeferredValue(key), () => estimateProblem(make()));
  const limit = memoryLimit();
  // Un calcul en une seconde ne garde qu'une partie des cartes : il tient toujours en mémoire.
  const heavy = target > 0 && size.data && size.data.megabytes > limit;
  const running = study?.status === 'calcul';
  const mode: Mode = target > 0 ? { type: 'complet', target } : { type: 'seconde' };
  const ready = key && size.data && !heavy && !running;

  useEffect(() => {
    warmUp();
    if (saved?.street && study?.key !== keyOf(saved.question))
      openStudy(keyOf(saved.question), saved.street, saved.mode, saved.seconds);
    // À l'ouverture seulement : ensuite, c'est l'utilisateur qui relance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Lien venu du préflop, d'une main relue ou d'une solution sans résultat : la réponse suit aussitôt.
  const auto = useRef(query.get('resoudre') === '1' || !!(saved && !saved.street));
  useEffect(() => {
    if (!auto.current || !ready) return;
    auto.current = false;
    void startStudy(key, make(), mode);
  });

  const edit = (patch: Partial<QuestionTree>) => {
    change({ tree: { ...tree, ...patch } });
    setPreset('libre');
  };
  const editSize = (player: number, kind: 'bets' | 'raises', i: number, value: string) => {
    edit({
      sizes: tree.sizes.map((s, p) => {
        if (tree.split && p !== player) return s;
        const next: [string, string, string] = [...s[kind]];
        next[i] = value;
        return { ...s, [kind]: next };
      }) as QuestionTree['sizes'],
    });
  };

  return (
    <>
      <form
        className="formulaire solveur-question"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) void startStudy(key, make(), mode);
        }}
      >
        <CardField
          label={t('Tableau')}
          value={board}
          max={5}
          onChange={(x) => change({ board: x })}
        />
        <div className="ligne-champs">
          <label>
            {t('Pot, en bb')}
            <input
              inputMode="decimal"
              value={pot}
              maxLength={8}
              onChange={(e) => change({ pot: e.target.value })}
            />
          </label>
          <label>
            {t('Tapis restant, en bb')}
            <input
              inputMode="decimal"
              value={stack}
              maxLength={8}
              onChange={(e) => change({ stack: e.target.value })}
            />
          </label>
        </div>
        <HoldingField
          label={t('Joueur hors de position (parle en premier)')}
          value={oop}
          board={cards ?? []}
          onChange={(x) => change({ oop: x })}
        />
        <HoldingField
          label={t('Joueur en position')}
          value={ip}
          board={cards ?? []}
          onChange={(x) => change({ ip: x })}
        />
        <div className="ligne-champs">
          <label>
            {t('Tailles de mise')}
            <select
              value={preset}
              onChange={(e) => {
                const name = e.target.value as TreeName | 'libre';
                setPreset(name);
                if (name !== 'libre') change({ tree: TREES[name] });
              }}
            >
              <option value="simple">{t('Une par rue')}</option>
              <option value="normal">{t('Deux au flop, une ensuite')}</option>
              <option value="detaille">{t('Deux par rue')}</option>
              <option value="libre">{t('Vos tailles')}</option>
            </select>
          </label>
          <label>
            {t('Dernier relanceur avant le flop')}
            <select
              value={question.raiser}
              onChange={(e) => change({ raiser: e.target.value as Question['raiser'] })}
            >
              <option value="en">{t('En position')}</option>
              <option value="hors">{t('Hors de position')}</option>
              <option value="aucun">{t('Personne')}</option>
            </select>
          </label>
          <label>
            {t('Précision')}
            <select value={target} onChange={(e) => setTarget(Number(e.target.value))}>
              <option value={0}>{t('Une seconde')}</option>
              <option value={0.01}>{t('À 1 % du pot')}</option>
              <option value={0.005}>{t('À 0,5 % du pot')}</option>
              <option value={0.0025}>{t('À 0,25 % du pot, long')}</option>
            </select>
          </label>
        </div>
        <details className="solveur-tailles" open={preset === 'libre' || undefined}>
          <summary>{t('Tailles, prélèvement et règles de mise')}</summary>
          <p>{t('En pourcentage du pot, séparées par des espaces. Vide : pas de mise.')}</p>
          {tree.sizes.slice(0, tree.split ? 2 : 1).map((s, p) => (
            <div key={p} role="group" aria-label={tree.split ? PLAYERS[p] : t('Deux joueurs')}>
              {tree.split && <h3>{PLAYERS[p]}</h3>}
              <div className="solveur-rues">
                {STREETS.map((name, i) => (
                  <fieldset key={name}>
                    <legend>{name}</legend>
                    <label>
                      {t('Mises')}
                      <input
                        value={s.bets[i]}
                        maxLength={20}
                        aria-invalid={sizes[p][i][0] === null}
                        onChange={(e) => editSize(p, 'bets', i, e.target.value)}
                      />
                    </label>
                    <label>
                      {t('Relances')}
                      <input
                        value={s.raises[i]}
                        maxLength={20}
                        aria-invalid={sizes[p][i][1] === null}
                        onChange={(e) => editSize(p, 'raises', i, e.target.value)}
                      />
                    </label>
                  </fieldset>
                ))}
              </div>
            </div>
          ))}
          <label className="case">
            <input
              type="checkbox"
              checked={tree.split}
              onChange={(e) =>
                edit({
                  split: e.target.checked,
                  sizes: e.target.checked ? tree.sizes : [tree.sizes[0], tree.sizes[0]],
                })
              }
            />
            {t('Donner à chaque joueur ses propres tailles')}
          </label>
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
          <div className="ligne-champs">
            <label>
              {t('Prélèvement, en % du pot')}
              <input
                inputMode="decimal"
                value={rake}
                maxLength={5}
                onChange={(e) => change({ rake: e.target.value })}
              />
            </label>
            <label>
              {t('Plafond du prélèvement, en bb')}
              <input
                inputMode="decimal"
                value={cap}
                maxLength={6}
                onChange={(e) => change({ cap: e.target.value })}
              />
            </label>
          </div>
        </details>
        <p className={missing || heavy || size.error ? 'champ-erreur' : 'nature'} role="status">
          {missing ||
            size.error ||
            (!size.data
              ? t('Mesure de l’arbre…')
              : heavy
                ? t(
                    'Cet arbre demande {x} Go, au-delà des {y} Go prévus pour cet appareil. Retirez des tailles, resserrez les ranges, ou choisissez le calcul en une seconde.',
                    { x: num(size.data.megabytes / 1000, 1), y: num(limit / 1000, 1) },
                  )
                : target > 0
                  ? t('Mémoire nécessaire : {x} Mo.', {
                      x: num(Math.max(1, size.data.megabytes)),
                    })
                  : t('Prêt. Chaque rue se calcule en une seconde au plus.'))}
        </p>
        <div className="actions">
          <button type="submit" className="bouton" disabled={!ready}>
            {t('Résoudre')}
          </button>
        </div>
      </form>
      {study && <StudyView study={study} changed={key !== study.key} />}
      <Solutions />
      <p className="nature">
        <strong>{t('Solveur.')}</strong>{' '}
        {t(
          'Équilibre approché du jeu à deux joueurs décrit ci-dessus : ranges, tapis et tailles de mise fixés. Hors de ces hypothèses, la réponse peut changer.',
        )}
      </p>
    </>
  );
}

function StudyView({ study, changed }: { study: Study; changed: boolean }) {
  const { progress, solution, status, mode, version, before } = study;
  if (status === 'erreur') return <ErrorNote>{study.error}</ErrorNote>;
  const state = progress && {
    n: num(progress.iterations),
    x: pct(progress.gap, 2),
    s: num(study.seconds, study.seconds < 10 ? 1 : 0),
  };
  const sample = solution?.problem.sample;
  const locked = (solution?.problem.locks.length ?? 0) > 0;
  return (
    <section className="solveur-reponse" aria-label={t('Solution')}>
      <div role="status" className="solveur-etat">
        {status === 'calcul' ? (
          mode.type === 'seconde' ? (
            <p>
              <strong>{t('Calcul en cours, une seconde.')}</strong>
            </p>
          ) : (
            <p>
              <strong>{t('Calcul en cours.')}</strong>{' '}
              {state
                ? t('Itération {n}, écart de {x} du pot après {s} s.', state)
                : t('Première mesure dans quelques instants.')}{' '}
              {t('Objectif : {x}.', { x: pct(mode.target, 2) })}
            </p>
          )
        ) : (
          state && (
            <>
              <p>
                {sample
                  ? t(
                      'Réponse en {s} s et {n} itérations, estimée sur {a} turns et {b} rivières par turn. Écart à l’équilibre de ce jeu réduit : {x} du pot.',
                      { ...state, a: sample[0], b: sample[1] },
                    )
                  : t(
                      'Écart à l’équilibre : {x} du pot, après {n} itérations en {s} s. C’est ce qu’un adversaire parfait gagnerait au plus, en moyenne, contre cette stratégie.',
                      state,
                    )}
              </p>
              {mode.type === 'seconde' && progress.gap > ROUGH && (
                <p>
                  <strong>{t('Réponse trop grossière pour s’y fier.')}</strong>{' '}
                  {t(
                    'Cet arbre est trop grand pour une seconde. Retirez des tailles de mise, resserrez les ranges, ou laissez le calcul aller plus loin.',
                  )}
                </p>
              )}
              {sample && (
                <p className="nature">
                  {t(
                    'Mesuré sur {n} flops, bouton contre grosse blinde, toutes cartes énumérées : les décisions de flop trouvées ainsi perdent en moyenne {x} du pot face à une réponse parfaite, {y} au pire.',
                    {
                      n: FLOP_LOSS.flops,
                      x: pct(FLOP_LOSS.mean, 1),
                      y: pct(FLOP_LOSS.worst, 1),
                    },
                  )}
                </p>
              )}
            </>
          )
        )}
        {locked && status === 'pret' && (
          <p>
            <strong>{t('Une décision est imposée.')}</strong>{' '}
            {t(
              'L’adversaire joue sa meilleure réponse : cette solution n’est plus l’équilibre du jeu.',
            )}
          </p>
        )}
        {changed && status === 'pret' && (
          <p>
            <strong>{t('La question a changé depuis.')}</strong>{' '}
            {t('La solution ci-dessous répond à la précédente.')}
          </p>
        )}
      </div>
      <div className="actions">
        {status === 'calcul' && mode.type === 'complet' && progress && (
          <button type="button" className="bouton bouton-clair" onClick={stopStudy}>
            {t('Arrêter et lire')}
          </button>
        )}
        {status === 'pret' &&
          (sample || mode.type === 'complet' || progress!.gap > 0.005) &&
          progress!.gap > 0.0005 && (
            <button
              type="button"
              className="bouton bouton-clair"
              onClick={() => void refineStudy()}
            >
              {sample ? t('Calculer avec toutes les cartes') : t('Affiner le calcul')}
            </button>
          )}
        {locked && status === 'pret' && (
          <button type="button" className="bouton bouton-clair" onClick={() => void lockStudy([])}>
            {t('Revenir à l’équilibre')}
          </button>
        )}
        {status === 'pret' && solution && <SaveSolution key={version} study={study} />}
      </div>
      {status === 'pret' && solution && (
        <SolverResult key={study.key} solution={solution} version={version} before={before} />
      )}
    </section>
  );
}

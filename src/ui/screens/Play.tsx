import { useEffect, useState } from 'react';
import { exampleById, toRecord } from '../../content/examples.ts';
import { scenarioById } from '../../content/scenarios/index.ts';
import { BOARD_SIZE, positionOf, POSITIONS, type Position } from '../../domain/hand.ts';
import { fromConfig, parseLine, replay, type HandRecord } from '../../domain/record.ts';
import { DUEL_STACKS } from '../../strategy/duel.ts';
import { BOT_IDS, type BotId } from '../../strategy/bots.ts';
import { getCostly, getItem, getValue, setValue, type CostlyHand } from '../../storage/repo.ts';
import type { ScreenProps } from '../App.tsx';
import { ErrorNote, LoadError, Loading, Page } from '../components/Page.tsx';
import { SeatPlan } from '../components/SeatPlan.tsx';
import { Volet } from '../components/Volet.tsx';
import { compute } from '../compute.ts';
import { useData } from '../hooks.ts';
import { t } from '../i18n.ts';
import { href, navigate } from '../router.ts';
import { openStudy } from '../study.ts';
import '../styles/play.css';
import { BotCards, BotSelect } from './play/Bots.tsx';
import { Costly } from './play/Duel.tsx';
import {
  placesOf,
  readGame,
  readOptions,
  STACKS,
  TABLES,
  tableText,
  type Game,
  type TableOptions,
} from './play/game.ts';
import { nextGame, newSeed } from './play/deal.ts';
import { Table } from './play/Table.tsx';

const GAME = 'partie';
const OPTIONS = 'table';
const PLACES: Record<Position, string> = {
  UTG: t('UTG, premier à parler'),
  HJ: 'HJ',
  CO: t('CO, juste avant le bouton'),
  BTN: t('BTN, au bouton'),
  SB: t('SB, petite blinde'),
  BB: t('BB, grosse blinde'),
};

export function Play({ location }: ScreenProps) {
  const { query } = location;
  const from = ['spot', 'main', 'exemple'].some((k) => query.has(k));
  const { data, error } = useData('partie', async () => {
    const stored = await getValue<unknown>(GAME);
    const current = readGame(stored);
    if (stored !== undefined && !current) await setValue(GAME, undefined);
    const options = readOptions(await getValue<unknown>(OPTIONS));
    return { current, options, costly: await getCostly() };
  });
  if (error) return <LoadError detail={error} />;
  if (!data) return <Loading />;
  const { current, options, costly } = data;
  const game = current?.game;
  if (from)
    return (
      <FromSpot query={query} options={options} busy={current !== undefined && !current.over} />
    );
  if (game)
    return (
      <Table
        key={game.seed}
        game={game}
        onChange={(g) => void setValue(GAME, g)}
        onNext={game.from ? undefined : async () => setValue(GAME, await nextGame(options, game))}
        onQuit={() => void setValue(GAME, undefined)}
      />
    );
  return <Setup initial={options} costly={costly} />;
}

function ModeFields({
  options,
  patch,
}: {
  options: TableOptions;
  patch: (p: Partial<TableOptions>) => void;
}) {
  return (
    <>
      <fieldset className="cases">
        <legend>{t('Aide')}</legend>
        <label>
          <input
            type="radio"
            name="mode"
            checked={options.mode === 'guide'}
            onChange={() => patch({ mode: 'guide' })}
          />
          {t('Guidé : un indice sur demande, un avis après chaque décision')}
        </label>
        <label>
          <input
            type="radio"
            name="mode"
            checked={options.mode === 'defi'}
            onChange={() => patch({ mode: 'defi' })}
          />
          {t('Défi : aucune aide pendant la main, revue à la fin')}
        </label>
      </fieldset>
      <label className="case">
        <input
          type="checkbox"
          checked={options.fast}
          onChange={(e) => patch({ fast: e.target.checked })}
        />
        {t('Adversaires rapides')}
      </label>
    </>
  );
}

function Setup({ initial, costly }: { initial: TableOptions; costly: CostlyHand[] }) {
  const [options, setOptions] = useState(initial);
  const [error, setError] = useState('');
  const patch = (p: Partial<TableOptions>) => setOptions((o) => ({ ...o, ...p }));
  const { opponents, duel } = options;
  const places = placesOf(duel ? 2 : opponents.length + 1);
  // Le solveur démarre pendant les réglages : sa première action n'attend pas.
  useEffect(() => {
    if (duel) openStudy();
  }, [duel]);
  const reread = ({ seed, setup, hero, actions, ruled, notes }: CostlyHand) =>
    void setValue(GAME, {
      ...{ seed, setup, hero, actions, ruled, notes, given: 0, fast: options.fast },
      bots: setup.stacks.map((_, i) => (i === hero ? null : 'solveur')),
      mode: 'defi',
      counted: true,
    } satisfies Game);
  const start = async (o: TableOptions) => {
    try {
      await setValue(OPTIONS, o);
      await setValue(GAME, await nextGame(o));
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <Page
      title={t('Jouer')}
      intro={t(
        'Des mains complètes contre l’ordinateur. Chaque main repart des mêmes tapis : rien ne s’accumule.',
      )}
    >
      <div className="table-reglages">
        <div className="table-depart">
          <section className="porte-forte">
            <SeatPlan seats={duel ? 2 : opponents.length + 1} />
            <p>{tableText(options)}</p>
            {error && <ErrorNote>{error}</ErrorNote>}
            <button type="button" className="bouton" onClick={() => void start(options)}>
              {t('Distribuer une main')}
            </button>
          </section>
          <section>
            <h2>{t('Tables prêtes')}</h2>
            <ul className="liste">
              {TABLES.map((x) => (
                <li key={x.title}>
                  <SeatPlan seats={x.options.duel ? 2 : (x.options.opponents?.length ?? 0) + 1} />
                  <div className="liste-texte">
                    <button
                      type="button"
                      className="lien-ligne"
                      onClick={() => void start({ ...options, ...x.options })}
                    >
                      {x.title}
                    </button>
                    <p>{x.text}</p>
                  </div>
                </li>
              ))}
            </ul>
          </section>
          <Volet title={t('Régler la table')} hint={t('adversaires, tapis, aide')}>
            <form
              className="formulaire"
              onSubmit={(e) => {
                e.preventDefault();
                void start(options);
              }}
            >
              <label>
                {t('Adversaires')}
                <select
                  value={duel ? 0 : opponents.length}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    if (!n) return patch({ duel: true });
                    patch({
                      duel: false,
                      opponents: Array.from(
                        { length: n },
                        (_, i) => opponents[i] ?? BOT_IDS[i % 5],
                      ),
                    });
                  }}
                >
                  <option value={0}>{t('Le solveur, tête-à-tête')}</option>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n === 1 ? t('1 bot, tête-à-tête') : t('{n} bots', { n })}
                    </option>
                  ))}
                </select>
              </label>
              {!duel &&
                opponents.map((b, i) => (
                  <BotSelect
                    key={i}
                    label={t('Bot {n}', { n: i + 1 })}
                    value={b}
                    onChange={(id) =>
                      patch({ opponents: opponents.map((x, k) => (k === i ? id : x)) })
                    }
                  />
                ))}
              <label>
                {t('Tapis au départ de chaque main')}
                <select
                  value={duel ? options.duelStack : options.stack}
                  onChange={(e) =>
                    patch({ [duel ? 'duelStack' : 'stack']: Number(e.target.value) })
                  }
                >
                  {(duel ? DUEL_STACKS : STACKS).map((s) => (
                    <option key={s} value={s}>
                      {s} bb
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t('Votre place')}
                <select
                  value={options.place && places.includes(options.place) ? options.place : ''}
                  onChange={(e) =>
                    patch({ place: POSITIONS.find((p) => p === e.target.value) ?? null })
                  }
                >
                  <option value="">{t('Elle tourne à chaque main')}</option>
                  {places.map((p) => (
                    <option key={p} value={p}>
                      {t('Toujours {p}', { p: PLACES[p] })}
                    </option>
                  ))}
                </select>
              </label>
              {duel ? (
                <p className="nature">
                  {t(
                    'Il joue la stratégie du solveur et tire ses actions selon leurs fréquences, sans voir vos cartes. Aucune aide pendant la main : chaque décision est notée à la fin. Hors de ce que le solveur couvre, il joue par règles, et c’est signalé.',
                  )}
                </p>
              ) : (
                <>
                  <ModeFields options={options} patch={patch} />
                  <label className="case">
                    <input
                      type="checkbox"
                      checked={options.skip}
                      onChange={(e) => patch({ skip: e.target.checked })}
                    />
                    {t('Passer les mains à coucher d’entrée')}
                  </label>
                </>
              )}
              {(options.skip && !duel) || options.place ? (
                <p className="nature">
                  {t(
                    'Pour décider plus souvent. À une vraie table, la place tourne et la plupart des mains se couchent : ne jugez pas votre patience ici.',
                  )}
                </p>
              ) : null}
              <div className="actions">
                <button type="submit" className="bouton bouton-clair">
                  {t('Jouer avec ces réglages')}
                </button>
              </div>
            </form>
          </Volet>
        </div>
        {duel ? <Costly hands={costly} onOpen={reread} /> : <BotCards />}
      </div>
    </Page>
  );
}

type Source = Pick<HandRecord, 'title' | 'setup' | 'actions' | 'hero'> & { path: string };

async function loadSource(query: URLSearchParams): Promise<Source | null> {
  const spot = scenarioById(query.get('spot') ?? '');
  if (spot)
    return {
      title: spot.title,
      setup: spot.setup,
      actions: parseLine(spot.setup, spot.line),
      hero: spot.hero,
      path: `/exercices/question/spot:${spot.id}`,
    };
  const step = Math.max(0, Number(query.get('etape') ?? 0));
  const example = exampleById(query.get('exemple') ?? '');
  const id = query.get('main');
  const record = example
    ? toRecord(example.hand, { id: example.id, createdAt: 0, source: 'example', names: [] })
    : id
      ? await getItem('hands', id)
      : undefined;
  if (!record) return null;
  const actions = record.actions.slice(0, step);
  return {
    title: record.title,
    setup: record.setup,
    actions,
    hero: record.hero,
    path: `/analyser/${example ? 'exemple' : 'main'}/${record.id}?etape=${step}`,
  };
}

function FromSpot({
  query,
  options: initial,
  busy,
}: {
  query: URLSearchParams;
  options: TableOptions;
  busy: boolean;
}) {
  const { data, error } = useData(`depuis-${query.toString()}`, async () => ({
    source: await loadSource(query),
  }));
  const [options, setOptions] = useState(initial);
  const [bot, setBot] = useState<BotId>('equilibre');
  const [failure, setFailure] = useState('');
  if (error) return <LoadError detail={error} />;
  if (!data) return <Loading />;
  const { source } = data;
  if (!source)
    return (
      <Page title={t('Situation introuvable')} back={{ to: '/jouer', label: t('Jouer') }}>
        <p>{t('Cette main ou cet exercice n’existe plus.')}</p>
      </Page>
    );
  const start = async () => {
    try {
      const { setup, actions, hero } = source;
      const full = await compute('complete', {
        // La carte suivante doit rester une surprise : seul le tableau déjà vu est gardé.
        setup: { ...setup, board: fromConfig(maskBoard(setup, actions)).board },
        actions,
        hero,
        seed: newSeed(),
      });
      const game: Game = {
        seed: newSeed(),
        setup: full,
        actions,
        given: actions.length,
        hero,
        bots: setup.stacks.map((_, i) => (i === hero ? null : bot)),
        mode: options.mode,
        fast: options.fast,
        from: { title: source.title, path: source.path },
      };
      await setValue(GAME, game);
      navigate('/jouer', true);
    } catch (e) {
      setFailure((e as Error).message);
    }
  };
  return (
    <Page
      title={t('Jouer la suite')}
      intro={source.title}
      back={{ to: source.path, label: t('Revenir à la situation') }}
    >
      <form
        className="formulaire"
        onSubmit={(e) => {
          e.preventDefault();
          void start();
        }}
      >
        <p>
          {t(
            'Vous gardez vos cartes et le tableau. Les cartes adverses inconnues sont tirées de la range que leurs actions laissent supposer, et les cartes à venir sont distribuées au hasard.',
          )}
        </p>
        <BotSelect label={t('Style des adversaires')} value={bot} onChange={setBot} />
        <ModeFields options={options} patch={(p) => setOptions((o) => ({ ...o, ...p }))} />
        {busy && (
          <p className="note">
            {t('Vous avez une main en cours.')} <a href={href('/jouer')}>{t('La reprendre')}</a>{' '}
            {t('ou commencer ici, ce qui l’abandonne.')}
          </p>
        )}
        {failure && <ErrorNote>{failure}</ErrorNote>}
        <div className="actions">
          <button type="submit" className="bouton">
            {t('Commencer')}
          </button>
        </div>
      </form>
    </Page>
  );
}

function maskBoard(setup: HandRecord['setup'], actions: HandRecord['actions']) {
  const s = replay(setup, actions).at(-1)!;
  const seen = BOARD_SIZE[s.street];
  return { ...s.config, runout: s.config.runout.slice(0, seen) };
}

export const seatName = (game: Pick<Game, 'setup'>, seat: number): string =>
  positionOf(seat, game.setup.button, game.setup.stacks.length);

import { useState } from 'react';
import { exampleById, toRecord } from '../../content/examples.ts';
import { scenarioById } from '../../content/scenarios/index.ts';
import { positionOf } from '../../domain/hand.ts';
import { fromConfig, parseLine, replay, type HandRecord } from '../../domain/record.ts';
import { deal } from '../../strategy/simulate.ts';
import { BOT_IDS, type BotId } from '../../strategy/bots.ts';
import { getItem, getValue, setValue } from '../../storage/repo.ts';
import type { ScreenProps } from '../App.tsx';
import { randomRng, randomSeed } from '../clock.ts';
import { ErrorNote, LoadError, Loading, Page } from '../components/Page.tsx';
import { compute } from '../compute.ts';
import { useData } from '../hooks.ts';
import { t } from '../i18n.ts';
import { href, navigate } from '../router.ts';
import '../styles/play.css';
import { BotCards, BotSelect } from './play/Bots.tsx';
import { readGame, readOptions, STACKS, type Game, type TableOptions } from './play/game.ts';
import { Table } from './play/Table.tsx';

const GAME = 'partie';
const OPTIONS = 'table';

const newSeed = () => randomSeed().join('-');

/** Nouvelle donne. Le bouton avance d'une place ; les tapis repartent toujours du même montant. */
function newGame(o: TableOptions, previous?: Game): Game {
  const seats = o.opponents.length + 1;
  // La graine de la donne n'est pas gardée : celle de la main, transmise aux bots, ne dit rien des cartes.
  const rng = randomRng();
  const button = previous ? (previous.setup.button + 1) % seats : rng.int(seats);
  const s = deal(new Array<number>(seats).fill(o.stack * 100), button, rng);
  return {
    seed: newSeed(),
    setup: fromConfig(s.config),
    actions: [],
    given: 0,
    hero: 0,
    bots: [null, ...o.opponents],
    mode: o.mode,
    fast: o.fast,
  };
}

export function Play({ location }: ScreenProps) {
  const { query } = location;
  const from = ['spot', 'main', 'exemple'].some((k) => query.has(k));
  const { data, error } = useData('partie', async () => {
    const stored = await getValue<unknown>(GAME);
    const current = readGame(stored);
    if (stored !== undefined && !current) await setValue(GAME, undefined);
    return { current, options: readOptions(await getValue<unknown>(OPTIONS)) };
  });
  if (error) return <LoadError detail={error} />;
  if (!data) return <Loading />;
  const { current, options } = data;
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
        onNext={game.from ? undefined : () => void setValue(GAME, newGame({ ...options }, game))}
        onQuit={() => void setValue(GAME, undefined)}
      />
    );
  return <Setup initial={options} />;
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

function Setup({ initial }: { initial: TableOptions }) {
  const [options, setOptions] = useState(initial);
  const [error, setError] = useState('');
  const patch = (p: Partial<TableOptions>) => setOptions((o) => ({ ...o, ...p }));
  const { opponents } = options;
  const start = async () => {
    try {
      await setValue(OPTIONS, options);
      await setValue(GAME, newGame(options));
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
        <form
          className="formulaire"
          onSubmit={(e) => {
            e.preventDefault();
            void start();
          }}
        >
          <label>
            {t('Adversaires')}
            <select
              value={opponents.length}
              onChange={(e) => {
                const n = Number(e.target.value);
                patch({
                  opponents: Array.from({ length: n }, (_, i) => opponents[i] ?? BOT_IDS[i % 5]),
                });
              }}
            >
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n === 1 ? t('1 bot, tête-à-tête') : t('{n} bots', { n })}
                </option>
              ))}
            </select>
          </label>
          {opponents.map((b, i) => (
            <BotSelect
              key={i}
              label={t('Bot {n}', { n: i + 1 })}
              value={b}
              onChange={(id) => patch({ opponents: opponents.map((x, k) => (k === i ? id : x)) })}
            />
          ))}
          <label>
            {t('Tapis au départ de chaque main')}
            <select
              value={options.stack}
              onChange={(e) => patch({ stack: Number(e.target.value) })}
            >
              {STACKS.map((s) => (
                <option key={s} value={s}>
                  {s} bb
                </option>
              ))}
            </select>
          </label>
          <ModeFields options={options} patch={patch} />
          {error && <ErrorNote>{error}</ErrorNote>}
          <div className="actions">
            <button type="submit" className="bouton">
              {t('Distribuer une main')}
            </button>
          </div>
        </form>
        <BotCards />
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
  const seen = { preflop: 0, flop: 3, turn: 4, river: 5 }[s.street];
  return { ...s.config, runout: s.config.runout.slice(0, seen) };
}

export const seatName = (game: Pick<Game, 'setup'>, seat: number): string =>
  positionOf(seat, game.setup.button, game.setup.stacks.length);

import { useState } from 'react';
import { cardsToString, parseCards } from '../../domain/cards.ts';
import { legalActions, positionOf, type Action, type HandState } from '../../domain/hand.ts';
import { replay, validateRecord, type HandRecord, type HandSetup } from '../../domain/record.ts';
import { newId, saveHand } from '../../storage/repo.ts';
import { now } from '../clock.ts';
import { ActionBar } from '../components/ActionBar.tsx';
import { CardField, readCards } from '../components/CardField.tsx';
import { Outcome, winnersOf } from '../components/Outcome.tsx';
import { ErrorNote } from '../components/Page.tsx';
import { ActionLog, PokerTable } from '../components/PokerTable.tsx';
import { t } from '../i18n.ts';
import { navigate } from '../router.ts';

interface Draft {
  seats: number;
  /** Tapis en bb, par place. Le bouton est la place 0. */
  stacks: string[];
  hero: number;
  holes: string[];
  board: string;
  title: string;
}

const spaced = (cards: string | null) => (cards ?? '').replace(/(..)(?=.)/g, '$1 ');
const SEATS = 6;

function draftFrom(record: HandRecord | undefined): Draft {
  if (!record)
    return {
      seats: 6,
      stacks: new Array<string>(SEATS).fill('100'),
      hero: 0,
      holes: new Array<string>(SEATS).fill(''),
      board: '',
      title: '',
    };
  const { setup } = record;
  const n = setup.stacks.length;
  // Le bouton devient la place 0 : les places restent dans l'ordre.
  const order = Array.from({ length: n }, (_, i) => (setup.button + i) % n);
  const pad = (list: string[], fill: string) => [
    ...list,
    ...new Array<string>(SEATS - n).fill(fill),
  ];
  return {
    seats: n,
    stacks: pad(
      order.map((i) => String(setup.stacks[i] / setup.bigBlind).replace('.', ',')),
      '100',
    ),
    hero: (record.hero - setup.button + n) % n,
    holes: pad(
      order.map((i) => spaced(setup.holes[i])),
      '',
    ),
    board: spaced(setup.board),
    title: record.title ? t('{titre} (variante)', { titre: record.title }) : '',
  };
}

function toSetup(d: Draft): HandSetup {
  const holes = d.holes.slice(0, d.seats).map((h, i) => {
    const cards = parseCards(h);
    if (cards.length !== 0 && cards.length !== 2)
      throw new Error(t('{p} : il faut deux cartes.', { p: positionOf(i, 0, d.seats) }));
    return cards.length ? cardsToString(cards) : null;
  });
  const board = parseCards(d.board);
  if (board.length === 1 || board.length === 2) throw new Error(t('Le flop compte trois cartes.'));
  return {
    button: 0,
    smallBlind: 50,
    bigBlind: 100,
    stacks: d.stacks.slice(0, d.seats).map((s, i) => {
      const value = Math.round(Number(s.replace(',', '.')) * 100);
      if (!s.trim() || !(value >= 100 && value <= 100_000))
        throw new Error(t('Tapis de {p} : entre 1 et 1 000 bb.', { p: positionOf(i, 0, d.seats) }));
      return value;
    }),
    holes,
    board: cardsToString(board),
  };
}

/** Rejoue autant d'actions que possible : un changement de table peut rendre la suite illégale. */
function run(setup: HandSetup, actions: Action[]): { states: HandState[]; kept: Action[] } {
  let kept = actions;
  for (;;) {
    try {
      return { states: replay(setup, kept), kept };
    } catch (e) {
      if (!kept.length) throw e;
      kept = kept.slice(0, -1);
    }
  }
}

const MISSING = { preflop: t('du flop'), flop: t('du turn'), turn: t('de la rivière'), river: '' };

/** Saisie d'une main, ou reprise d'une main existante à une étape donnée. */
export function HandEditor({ from, step = 0 }: { from?: HandRecord; step?: number }) {
  const [draft, setDraft] = useState(() => draftFrom(from));
  const [actions, setActions] = useState<Action[]>(() => from?.actions.slice(0, step) ?? []);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const patch = (p: Partial<Draft>) => setDraft((d) => ({ ...d, ...p }));

  let setup: HandSetup | null = null;
  let problem = '';
  let states: HandState[] = [];
  let kept: Action[] = [];
  try {
    setup = toSetup(draft);
    ({ states, kept } = run(setup, actions));
  } catch (e) {
    problem = (e as Error).message;
  }
  const state = states.at(-1);
  const legal = state && legalActions(state);
  const name = (seat: number) =>
    seat === draft.hero ? t('Vous') : positionOf(seat, 0, draft.seats);
  const usedBy = (skip: number | 'board') => [
    ...draft.holes
      .slice(0, draft.seats)
      .flatMap((h, i) => (i === skip ? [] : (readCards(h) ?? []))),
    ...(skip === 'board' ? [] : (readCards(draft.board) ?? [])),
  ];
  const holeField = (seat: number, label: string) => (
    <CardField
      key={seat}
      label={label}
      value={draft.holes[seat]}
      max={2}
      used={usedBy(seat)}
      onChange={(v) => patch({ holes: draft.holes.map((h, i) => (i === seat ? v : h)) })}
    />
  );

  const save = async () => {
    if (!setup || saving) return;
    setSaving(true);
    setError('');
    try {
      const at = now();
      const record = validateRecord({
        schema: 1,
        id: newId(),
        createdAt: at,
        source: 'manual',
        title:
          draft.title.trim() || t('Main du {p}', { p: positionOf(draft.hero, 0, draft.seats) }),
        hero: draft.hero,
        names: setup.stacks.map((_, i) => positionOf(i, 0, draft.seats)),
        setup,
        actions: kept,
        tags: from ? [t('variante')] : [],
        notes: '',
      });
      await saveHand(record, at);
      navigate(`/analyser/main/${record.id}`);
    } catch (e) {
      setSaving(false);
      setError((e as Error).message);
    }
  };

  return (
    <div className="editeur">
      <section className="formulaire">
        <h2>{t('La table')}</h2>
        <div className="ligne-champs">
          <label>
            {t('Joueurs')}
            <select
              value={draft.seats}
              onChange={(e) => {
                const seats = Number(e.target.value);
                patch({ seats, hero: Math.min(draft.hero, seats - 1) });
                setActions([]);
              }}
            >
              {[2, 3, 4, 5, 6].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          <label>
            {t('Votre position')}
            <select value={draft.hero} onChange={(e) => patch({ hero: Number(e.target.value) })}>
              {Array.from({ length: draft.seats }, (_, i) => (
                <option key={i} value={i}>
                  {positionOf(i, 0, draft.seats)}
                </option>
              ))}
            </select>
          </label>
        </div>
        {holeField(draft.hero, t('Vos cartes'))}
        <CardField
          label={t('Tableau')}
          value={draft.board}
          max={5}
          used={usedBy('board')}
          onChange={(board) => patch({ board })}
        />
        <details>
          <summary>{t('Tapis et cartes adverses')}</summary>
          <div className="editeur-places">
            {Array.from({ length: draft.seats }, (_, i) => (
              <div key={i}>
                <label>
                  {t('Tapis {p}, en bb', { p: positionOf(i, 0, draft.seats) })}
                  <input
                    inputMode="decimal"
                    value={draft.stacks[i]}
                    onChange={(e) =>
                      patch({
                        stacks: draft.stacks.map((s, k) => (k === i ? e.target.value : s)),
                      })
                    }
                  />
                </label>
                {i !== draft.hero &&
                  holeField(i, t('Cartes {p}', { p: positionOf(i, 0, draft.seats) }))}
              </div>
            ))}
          </div>
        </details>
        <label>
          {t('Titre')}
          <input
            value={draft.title}
            maxLength={200}
            onChange={(e) => patch({ title: e.target.value })}
          />
        </label>
      </section>

      <section className="editeur-jeu">
        {problem && <ErrorNote>{problem}</ErrorNote>}
        {state && (
          <>
            <PokerTable
              state={state}
              hero={draft.hero}
              revealed={state.config.holes.flatMap((h, i) => (h ? [i] : []))}
              winners={winnersOf(state)}
            />
            <div role="status" aria-live="polite">
              {legal && (
                <p className="editeur-tour">
                  {legal.seat === draft.hero
                    ? t('À vous : que faites-vous ?')
                    : t('Que fait {nom} ?', { nom: name(legal.seat) })}
                </p>
              )}
              {state.status === 'awaiting-cards' && (
                <p className="note">
                  {t('Ajoutez les cartes {rue} dans « Tableau » pour continuer.', {
                    rue: MISSING[state.street],
                  })}
                </p>
              )}
            </div>
            {legal && (
              <ActionBar
                key={kept.length}
                state={state}
                legal={legal}
                onAction={(a) => setActions([...kept, a])}
              />
            )}
            <Outcome state={state} hero={draft.hero} nameOf={name} />
            <ActionLog state={state} hero={draft.hero} />
          </>
        )}
        {error && <ErrorNote>{error}</ErrorNote>}
        <div className="actions">
          <button
            type="button"
            className="bouton bouton-clair"
            disabled={!kept.length}
            onClick={() => setActions(kept.slice(0, -1))}
          >
            {t('Annuler la dernière action')}
          </button>
          <button
            type="button"
            className="bouton"
            disabled={saving || !setup || !kept.length || !setup.holes[draft.hero]}
            onClick={() => void save()}
          >
            {t('Enregistrer et relire')}
          </button>
        </div>
        {setup && !setup.holes[draft.hero] && (
          <p className="nature">{t('Indiquez vos cartes pour pouvoir enregistrer la main.')}</p>
        )}
      </section>
    </div>
  );
}

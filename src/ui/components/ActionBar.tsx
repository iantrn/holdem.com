import { useState, type Ref } from 'react';
import { potTotal, type Action, type HandState, type LegalActions } from '../../domain/hand.ts';
import { useKeys } from '../hooks.ts';
import { bb, num, t } from '../i18n.ts';
import '../styles/action.css';

interface Props {
  state: HandState;
  legal: LegalActions;
  onAction: (action: Action) => void;
  /** Rappels clavier affichés sur les boutons (F, C, R). */
  keys?: boolean;
  ref?: Ref<HTMLDivElement>;
}

export interface SizePreset {
  label: string;
  to: number;
}

/** Tailles courantes, bornées par les règles. Montants en total engagé sur la rue. */
export function sizePresets(state: HandState, legal: LegalActions): SizePreset[] {
  const range = legal.bet ?? legal.raise;
  if (!range) return [];
  const { bigBlind } = state.config;
  const pot = potTotal(state);
  const clamp = (x: number) => Math.min(range.max, Math.max(range.min, Math.round(x)));
  let sizes: [string, number][];
  if (state.street === 'preflop')
    sizes =
      state.currentBet <= bigBlind
        ? [2, 2.5, 3, 4].map((x) => [`${num(x, 1)} bb`, x * bigBlind])
        : [2.5, 3, 4].map((x) => [`× ${num(x, 1)}`, x * state.currentBet]);
  else {
    // Pot après avoir suivi, base habituelle des tailles de relance.
    const base = pot + legal.callAmount;
    sizes = [
      [t('⅓ du pot'), 1 / 3],
      [t('½ pot'), 1 / 2],
      [t('⅔ du pot'), 2 / 3],
      [t('Pot'), 1],
    ].map(([label, f]) => [label as string, state.currentBet + (f as number) * base]);
  }
  const step = bigBlind / 4;
  const list = sizes
    .map(([label, to]) => ({ label, to: clamp(Math.round(to / step) * step) }))
    .filter((p) => p.to < range.max);
  const unique = list.filter((p, i) => list.findIndex((q) => q.to === p.to) === i);
  return [...unique, { label: t('Tapis'), to: range.max }];
}

const toText = (amount: number, bigBlind: number) =>
  String(Math.round((100 * amount) / bigBlind) / 100).replace('.', ',');

/** Boutons des actions légales. Monter avec une clé qui change à chaque décision. */
export function ActionBar({ state, legal, onAction, keys, ref }: Props) {
  const range = legal.bet ?? legal.raise;
  const presets = sizePresets(state, legal);
  const { bigBlind } = state.config;
  const [text, setText] = useState(() =>
    toText(presets[Math.min(1, presets.length - 1)]?.to ?? 0, bigBlind),
  );
  const value = Math.round(Number(text.replace(',', '.')) * bigBlind);
  const valid =
    range !== null && Number.isFinite(value) && value >= range.min && value <= range.max;
  const wager = () => valid && onAction({ type: legal.bet ? 'bet' : 'raise', to: value });
  useKeys((key) => {
    if (!keys) return;
    const k = key.toLowerCase();
    if (k === 'f' && legal.canFold) onAction({ type: 'fold' });
    else if (k === 'c') onAction({ type: legal.canCheck ? 'check' : 'call' });
    else if (k === 'r') wager();
  });
  const hint = (k: string) => keys && <kbd aria-hidden="true">{k}</kbd>;
  return (
    <div
      className="barre-actions"
      role="group"
      aria-label={t('Actions possibles')}
      ref={ref}
      tabIndex={-1}
    >
      <div className="barre-boutons">
        {legal.canFold && (
          <button
            type="button"
            className="bouton bouton-action"
            onClick={() => onAction({ type: 'fold' })}
          >
            {hint('F')} {t('Se coucher')}
          </button>
        )}
        {legal.canCheck && (
          <button
            type="button"
            className="bouton bouton-action"
            onClick={() => onAction({ type: 'check' })}
          >
            {hint('C')} {t('Parole')}
          </button>
        )}
        {legal.callAmount > 0 && (
          <button
            type="button"
            className="bouton bouton-action"
            onClick={() => onAction({ type: 'call' })}
          >
            {hint('C')}{' '}
            {legal.callIsAllIn
              ? t('Suivre à tapis {x}', { x: bb(legal.callAmount) })
              : t('Suivre {x}', { x: bb(legal.callAmount) })}
          </button>
        )}
        {range && (
          <button type="button" className="bouton bouton-action" disabled={!valid} onClick={wager}>
            {hint('R')}{' '}
            {legal.bet
              ? t('Miser {x}', { x: valid ? bb(value) : '' })
              : t('Relancer à {x}', { x: valid ? bb(value) : '' })}
          </button>
        )}
      </div>
      {range && (
        <div className="barre-tailles">
          <label>
            <span className="barre-libelle">
              {legal.bet ? t('Montant en bb') : t('Total de la relance en bb')}
            </span>
            <input
              inputMode="decimal"
              value={text}
              aria-invalid={!valid}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                wager();
              }}
            />
          </label>
          <div className="barre-presets">
            {presets.map((p) => (
              <button
                key={p.label}
                type="button"
                aria-pressed={value === p.to}
                onClick={() => setText(toText(p.to, bigBlind))}
              >
                {p.label}
              </button>
            ))}
          </div>
          {!valid && (
            <p className="champ-erreur" role="alert">
              {t('Entre {min} et {max}', { min: bb(range.min), max: bb(range.max) })}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

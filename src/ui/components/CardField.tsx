import { useId, useState } from 'react';
import { cardToString, parseCards, RANKS, type Card } from '../../domain/cards.ts';
import { t } from '../i18n.ts';
import { cardLabel } from '../labels.ts';
import { Pip, PlayingCard } from './Card.tsx';
import '../styles/cards-field.css';

interface Props {
  label: string;
  value: string;
  max: number;
  onChange: (value: string) => void;
  /** Cartes déjà prises ailleurs. */
  used?: readonly Card[];
}

export function readCards(value: string): Card[] | null {
  try {
    return parseCards(value);
  } catch {
    return null;
  }
}

const SUIT_CLASS = ['pique', 'coeur', 'carreau', 'trefle'];

/** Saisie de cartes au clavier (« AhKd ») ou en touchant un jeu de 52 cartes. */
export function CardField({ label, value, max, onChange, used = [] }: Props) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const cards = readCards(value);
  const clash = cards?.some((c) => used.includes(c));
  const error =
    cards === null
      ? t('Cartes non reconnues. Exemple : AhKd pour as de cœur et roi de carreau.')
      : cards.length > max
        ? t('{n} cartes au plus', { n: max })
        : clash
          ? t('Cette carte est déjà utilisée ailleurs.')
          : '';
  const toggle = (c: Card) => {
    const list = cards ?? [];
    const next = list.includes(c) ? list.filter((x) => x !== c) : [...list, c].slice(0, max);
    onChange(next.map(cardToString).join(' '));
  };
  return (
    <div className="saisie-cartes">
      <label htmlFor={id}>{label}</label>
      <div className="saisie-cartes-ligne">
        <input
          id={id}
          value={value}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          maxLength={3 * max + 6}
          aria-invalid={error !== ''}
          aria-describedby={error ? `${id}-erreur` : undefined}
          onChange={(e) => onChange(e.target.value)}
        />
        <button
          type="button"
          className="bouton bouton-clair"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
        >
          {open ? t('Fermer') : t('Choisir')}
        </button>
        {cards && cards.length > 0 && !error && (
          <span className="cartes">
            {cards.map((c) => (
              <PlayingCard key={c} card={c} size="s" />
            ))}
          </span>
        )}
      </div>
      {error && (
        <p id={`${id}-erreur`} className="champ-erreur" role="alert">
          {error}
        </p>
      )}
      {open && (
        <div className="jeu-52" role="group" aria-label={t('Choisir : {x}', { x: label })}>
          {[0, 1, 2, 3].flatMap((suit) =>
            Array.from({ length: 13 }, (_, i) => 12 - i).map((rank) => {
              const c = rank * 4 + suit;
              const on = cards?.includes(c) ?? false;
              return (
                <button
                  key={c}
                  type="button"
                  className={SUIT_CLASS[suit]}
                  aria-label={cardLabel(c)}
                  aria-pressed={on}
                  disabled={!on && (used.includes(c) || (cards?.length ?? 0) >= max)}
                  onClick={() => toggle(c)}
                >
                  {RANKS[rank] === 'T' ? '10' : RANKS[rank]}
                  <Pip suit={suit} />
                </button>
              );
            }),
          )}
        </div>
      )}
    </div>
  );
}

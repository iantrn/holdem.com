import { parseCards, RANKS, type Card } from '../../domain/cards.ts';
import { t } from '../i18n.ts';
import { cardLabel } from '../labels.ts';

const SUIT_CLASS = ['pique', 'coeur', 'carreau', 'trefle'];
const PIPS = [
  'M12 2c3 4.4 8.5 7 8.5 11.6a4.3 4.3 0 0 1-7.1 3.2c.2 2.2.9 3.7 2.1 5.2h-7c1.2-1.5 1.9-3 2.1-5.2a4.3 4.3 0 0 1-7.1-3.2C3.5 9 9 6.4 12 2z',
  'M12 21.5C8.4 17.6 2.5 13.7 2.5 8.4A5 5 0 0 1 12 6.2a5 5 0 0 1 9.5 2.2c0 5.3-5.9 9.2-9.5 13.1z',
  'M12 1.5 20.5 12 12 22.5 3.5 12z',
  'M12 2a4.6 4.6 0 0 1 4 6.9 4.6 4.6 0 1 1-2.7 7.5c.2 2.2.9 3.9 2.2 5.6h-7c1.3-1.7 2-3.4 2.2-5.6A4.6 4.6 0 1 1 8 8.9 4.6 4.6 0 0 1 12 2z',
];

export function Pip({ suit, className }: { suit: number; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path d={PIPS[suit]} fill="currentColor" />
    </svg>
  );
}

export type CardSize = 's' | 'm' | 'l';

export function PlayingCard({
  card,
  size = 'm',
}: {
  card: Card | null;
  size?: CardSize | undefined;
}) {
  if (card === null)
    return (
      <span className={`carte carte-${size} carte-dos`} role="img" aria-label={t('carte cachée')} />
    );
  const suit = card & 3;
  const rank = RANKS[card >> 2];
  return (
    <span
      className={`carte carte-${size} ${SUIT_CLASS[suit]}`}
      role="img"
      aria-label={cardLabel(card)}
    >
      <span aria-hidden="true">{rank === 'T' ? '10' : rank}</span>
      <Pip suit={suit} />
      {size === 'l' && <Pip suit={suit} className="carte-enseigne" />}
    </span>
  );
}

export function Cards({
  cards,
  size,
  held,
}: {
  cards: readonly (Card | null)[] | string;
  size?: CardSize | undefined;
  /** La main du joueur : ses deux cartes sont croisées, toutes les autres restent à plat. */
  held?: boolean | undefined;
}) {
  const list = typeof cards === 'string' ? parseCards(cards) : cards;
  return (
    <span className={held ? 'cartes cartes-tenues' : 'cartes'}>
      {list.map((c, i) => (
        <PlayingCard key={i} card={c} size={size} />
      ))}
    </span>
  );
}

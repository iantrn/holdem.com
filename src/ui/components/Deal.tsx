import { parseCards, type Card } from '../../domain/cards.ts';
import { t } from '../i18n.ts';
import { Cards } from './Card.tsx';

/** La donne sur un ruban de feutrine : la main tenue par le joueur, puis le tableau rangé par rue. */
export function Deal({
  hole,
  board,
  notes = [],
}: {
  hole: readonly Card[] | string;
  board: readonly Card[] | string;
  /** Sous les cartes : le nom de la main, le pot. */
  notes?: readonly (string | undefined)[];
}) {
  const all = typeof board === 'string' ? parseCards(board) : board;
  const streets = [all.slice(0, 3), all.slice(3, 4), all.slice(4, 5)];
  return (
    <div className="donne">
      <span className="donne-main" role="group" aria-label={t('Votre main')}>
        <Cards cards={hole} held />
      </span>
      {all.length > 0 && (
        <span className="donne-tableau" role="group" aria-label={t('Tableau')}>
          {streets.map((cards, i) => cards.length > 0 && <Cards key={i} cards={cards} />)}
        </span>
      )}
      <span className="donne-notes">{notes.map((n) => n && <span key={n}>{n}</span>)}</span>
    </div>
  );
}

/** La main qui attend d'être jouée : deux cartes cachées, un tableau vide. */
export function NextDeal() {
  return (
    <div className="donne donne-attente" aria-hidden="true">
      <Cards cards={[null, null]} held />
      <span className="donne-tableau">
        {[[0, 1, 2], [3], [4]].map((street) => (
          <span key={street[0]} className="cartes">
            {street.map((i) => (
              <span key={i} className="carte carte-s carte-vide" />
            ))}
          </span>
        ))}
      </span>
    </div>
  );
}

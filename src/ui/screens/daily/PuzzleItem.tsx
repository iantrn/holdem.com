import { useState } from 'react';
import type { Verdict } from '../../../domain/scenario.ts';
import { newId } from '../../../storage/repo.ts';
import { drawStep, type PuzzleItem as Item } from '../../daily-puzzles.ts';
import { useAsync } from '../../hooks.ts';
import { t } from '../../i18n.ts';
import { Preparing, RatingChange } from '../Puzzles.tsx';
import { Failure } from '../../components/Page.tsx';
import { Player } from '../puzzles/Player.tsx';

interface Props {
  day: number;
  /** Rang dans la séance. */
  at: number;
  item: Item;
  onAnswer: (verdict: Verdict) => void;
  next: { label: string; run: () => void };
  /** Passe une étape qui ne se charge pas. */
  skip: () => void;
}

/** Puzzle d'une séance du jour, avec le mode, la cote et l'enregistrement de son mode d'origine. */
export function PuzzleItem({ day, at, item, onAnswer, next, skip }: Props) {
  const [id] = useState(newId);
  const { data, error } = useAsync(`${day}-${at}`, () => drawStep(day, at, item));
  if (error)
    return (
      <>
        <Failure>{t('Ce puzzle n’a pas pu se charger. {e}', { e: error })}</Failure>
        <div className="actions">
          <button type="button" className="bouton bouton-clair" onClick={skip}>
            {t('Passer cette étape')}
          </button>
        </div>
      </>
    );
  if (!data) return <Preparing />;
  return (
    <Player
      id={id}
      first={data.step}
      mode={data.mode}
      version={data.version}
      counted={data.mode !== 'erreurs'}
      takeFocus={at > 0}
      onAnswer={onAnswer}
      next={next}
      after={(a) => <RatingChange attempt={a} />}
    />
  );
}

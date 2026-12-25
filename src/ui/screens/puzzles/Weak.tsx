import { useEffect, useRef, useState } from 'react';
import { allDecisions, newId } from '../../../storage/repo.ts';
import type { PuzzleStep } from '../../../strategy/puzzle.ts';
import { nextTarget, type Target, type Why } from '../../../training/decisions.ts';
import type { Choice } from '../../../training/puzzles.ts';
import { now, randomRng } from '../../clock.ts';
import { Failure } from '../../components/Page.tsx';
import { t } from '../../i18n.ts';
import { CONCEPT_LABELS } from '../../labels.ts';
import { puzzleService } from '../../puzzles.ts';
import { href } from '../../router.ts';
import { Preparing } from '../Puzzles.tsx';
import { Player } from './Player.tsx';

const REASONS: Record<Why, string> = {
  rappel: t('{c} : raté il y a quelque temps, à revoir aujourd’hui.'),
  faible: t('{c} : un de vos points faibles.'),
  rate: t('{c} : raté depuis peu.'),
  'peu-joue': t('{c} : pas encore de point faible établi, voici un thème que vous jouez peu.'),
};

interface Dealt {
  id: string;
  step: PuzzleStep;
  target: Target;
  rank: number;
}

/** Puzzles tirés des thèmes ratés ou faibles. */
export function Weak({ choice, version }: { choice: Choice; version: string }) {
  const [deal, setDeal] = useState<Dealt>();
  const [error, setError] = useState('');
  const turn = useRef(0);
  const next = () => {
    const mine = ++turn.current;
    const { reserve } = puzzleService();
    const rng = randomRng();
    const run = async () => {
      const target = nextTarget(
        await allDecisions(),
        now(),
        choice,
        reserve.masked,
        () => rng.next(),
        deal?.target.concept,
      );
      const step = await reserve.take(target.scene);
      if (mine !== turn.current) return;
      setDeal((d) => ({ id: newId(), step, target, rank: (d?.rank ?? -1) + 1 }));
    };
    run().catch((e: Error) => mine === turn.current && setError(e.message));
  };
  const start = useRef(next);
  useEffect(() => {
    start.current();
    const turns = turn;
    return () => {
      turns.current++;
      puzzleService().reserve.focus(null);
    };
  }, []);
  if (error) return <Failure>{error}</Failure>;
  if (!deal) return <Preparing />;
  return (
    <>
      <p className="page-intro">
        {t(REASONS[deal.target.why], { c: CONCEPT_LABELS[deal.target.concept] })}{' '}
        <a href={href('/puzzles/bilan')}>{t('Voir mes points faibles')}</a>
      </p>
      <Player
        key={deal.id}
        id={deal.id}
        first={deal.step}
        mode="faiblesses"
        version={version}
        takeFocus={deal.rank > 0}
        next={{ label: t('Puzzle suivant'), run: next }}
      />
    </>
  );
}

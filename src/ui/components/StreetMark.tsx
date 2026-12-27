import { BOARD_SIZE, type Street } from '../../domain/hand.ts';

/** Où l'on en est du tableau : cinq emplacements, remplis jusqu'à la rue, le flop séparé du reste. */
export function StreetMark({ street }: { street: Street }) {
  return (
    <svg className="rue" viewBox="0 0 39 9" aria-hidden="true">
      {[0, 7, 14, 23, 32].map((x, i) => (
        <rect
          key={x}
          x={x + 0.5}
          y="0.5"
          width="6"
          height="8"
          rx="1.25"
          className={i < BOARD_SIZE[street] ? 'rue-posee' : undefined}
        />
      ))}
    </svg>
  );
}

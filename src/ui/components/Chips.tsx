/** Couleurs de jeton d'un cercle, de la plus forte valeur à la plus petite, en centièmes de grosse blinde. */
const VALUES = [
  [10_000, 'noir'],
  [2_500, 'vert'],
  [500, 'rouge'],
  [100, 'blanc'],
] as const;

/** Au-delà, la pile monterait sur les cartes. */
const MOST = 3;

/** Les jetons d'un montant, du plus fort au plus faible : la pile illustre, le nombre écrit à côté compte. */
function chipsFor(amount: number): string[] {
  const pile: string[] = [];
  let rest = amount;
  for (const [value, color] of VALUES)
    while (rest >= value && pile.length < MOST) {
      pile.push(color);
      rest -= value;
    }
  if (rest > 0 && pile.length < MOST) pile.push('bleu');
  return pile;
}

/** Une pile vue de trois quarts, les plus fortes valeurs en bas. */
export function Chips({ amount }: { amount: number }) {
  const pile = chipsFor(amount);
  const height = pile.length * 4 + 7;
  return (
    <svg className="jetons" viewBox={`0 0 20 ${height}`} height={height} aria-hidden="true">
      {pile.map((color, i) => (
        <g key={i} className={`jeton-${color}`} transform={`translate(0 ${height - 11 - i * 4})`}>
          <path className="jeton-corps" d="M.5 3.5v4c0 1.7 4.3 3 9.5 3s9.5-1.3 9.5-3v-4z" />
          <path d="M3.5 5.6v3.5l2.6.8V6.3zM8.7 6.6v3.7h2.6V6.6zM13.9 6.3v3.6l2.6-.8V5.6z" />
          <ellipse className="jeton-corps" cx="10" cy="3.5" rx="9.5" ry="3" />
        </g>
      ))}
    </svg>
  );
}

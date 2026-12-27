/** Remplit sa ligne jusqu'à la part jouée. Le chiffre est écrit à côté. */
export const Share = ({ x }: { x: number }) => (
  <span className="part" aria-hidden="true">
    <span style={{ width: `${x * 100}%` }} />
  </span>
);

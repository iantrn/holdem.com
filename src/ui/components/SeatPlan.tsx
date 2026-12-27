/** Une table vue de haut : autant de places que de joueurs, la vôtre en bas, ivoire. */
export function SeatPlan({ seats }: { seats: number }) {
  return (
    <svg className="plan" viewBox="0 0 72 44" aria-hidden="true">
      <rect className="plan-cuir" x="6" y="5" width="60" height="34" rx="17" />
      <rect className="plan-drap" x="9.5" y="8.5" width="53" height="27" rx="13.5" />
      {Array.from({ length: seats }, (_, i) => {
        const angle = Math.PI / 2 + (i * 2 * Math.PI) / seats;
        return (
          <circle
            key={i}
            className={i ? 'plan-place' : 'plan-place plan-vous'}
            cx={36 + 28 * Math.cos(angle)}
            cy={22 + 15.5 * Math.sin(angle)}
            r="4"
          />
        );
      })}
    </svg>
  );
}

import type { ReactNode } from 'react';
import '../styles/action.css';

/** Ce qui ne presse pas : fermé par défaut, `hint` dit ce qu'on y trouve. */
export function Volet({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <details className="volet">
      <summary>
        {title} {hint && <span className="nature">{hint}</span>}
      </summary>
      <div>{children}</div>
    </details>
  );
}

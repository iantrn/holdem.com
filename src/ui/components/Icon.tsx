import type { LucideIcon } from 'lucide-react';

/** Icône décorative : le mot à côté porte le sens. Une taille et un trait pour toute l'application. */
export function Icon({ of: Shape, size = 18 }: { of: LucideIcon; size?: number }) {
  return <Shape size={size} strokeWidth={1.5} absoluteStrokeWidth aria-hidden="true" />;
}

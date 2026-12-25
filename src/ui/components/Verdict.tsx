import { Check, Minus, X } from 'lucide-react';
import type { Verdict } from '../../domain/scenario.ts';
import { VERDICT_LABELS } from '../labels.ts';
import { Icon } from './Icon.tsx';

const ICONS = { best: Check, ok: Minus, mistake: X };

export function VerdictIcon({ verdict }: { verdict: Verdict }) {
  return <Icon of={ICONS[verdict]} />;
}

/** Un verdict : une icône, un mot, puis seulement une couleur. */
export function VerdictMark({
  verdict,
  label = VERDICT_LABELS[verdict],
}: {
  verdict: Verdict;
  label?: string | undefined;
}) {
  return (
    <span className={`verdict verdict-${verdict}`}>
      <VerdictIcon verdict={verdict} />
      {label}
    </span>
  );
}

import { MIN_SAMPLE, wilson, type Tally } from '../../training/stats.ts';
import { num, pct, t } from '../i18n.ts';
import '../styles/stats.css';

export const enough = (x: Tally): boolean => x.count >= MIN_SAMPLE;

/** Taux et intervalle à 95 %, ou un simple décompte quand l'échantillon est trop petit. */
export function rateText(x: Tally): string {
  if (!x.count) return t('aucune réponse');
  if (!enough(x)) return t('{a} sur {b}, trop peu pour conclure', { a: x.good, b: x.count });
  const { low, high } = wilson(x.good, x.count);
  return t('{r} ({a} à {b})', {
    r: pct(x.good / x.count, 0),
    a: num(100 * low),
    b: pct(high, 0),
  });
}

/** Point et intervalle sur une échelle de 0 à 100 %. Les chiffres sont écrits à côté. */
export function RateBar({ x }: { x: Tally }) {
  if (!enough(x)) return <span className="taux" aria-hidden="true" />;
  const { low, high } = wilson(x.good, x.count);
  return (
    <span className="taux" aria-hidden="true">
      <span
        className="taux-intervalle"
        style={{ left: `${low * 100}%`, width: `${(high - low) * 100}%` }}
      />
      <span className="taux-point" style={{ left: `${(x.good / x.count) * 100}%` }} />
    </span>
  );
}

import report from '../../../strategy/data/bots-report.json' with { type: 'json' };
import { BOT_IDS, BOTS, type BotId } from '../../../strategy/bots.ts';
import { num, pct, t } from '../../i18n.ts';

const LEVELS: Record<BotId, string> = {
  debutant: t('Facile'),
  payeur: t('Facile'),
  prudent: t('Moyen'),
  agressif: t('Difficile'),
  equilibre: t('Difficile'),
};

export function BotSelect({
  label,
  value,
  onChange,
}: {
  label: string;
  value: BotId;
  onChange: (id: BotId) => void;
}) {
  return (
    <label>
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value as BotId)}>
        {BOT_IDS.map((id) => (
          <option key={id} value={id}>
            {t(BOTS[id].name)}, {LEVELS[id].toLowerCase()}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Présentation des profils, avec leur comportement mesuré en simulation. */
export function BotCards() {
  return (
    <section className="profils">
      <h2>{t('Les cinq profils')}</h2>
      <ul className="liste">
        {BOT_IDS.map((id) => {
          const bot = BOTS[id];
          const m = report.profiles[id];
          return (
            <li key={id}>
              <div>
                <h3>
                  {t(bot.name)} <span className="etiquette">{LEVELS[id]}</span>
                </h3>
                <p>{t(bot.summary)}</p>
                <p>{t(bot.tip)}</p>
              </div>
              <dl className="donnees">
                <div>
                  <dt>{t('Mains jouées')}</dt>
                  <dd>{pct(m.entered, 0)}</dd>
                </div>
                <div>
                  <dt>{t('Relance préflop')}</dt>
                  <dd>{pct(m.raised, 0)}</dd>
                </div>
                <div>
                  <dt>{t('Abandonne face à une mise')}</dt>
                  <dd>{pct(m.foldsToBet, 0)}</dd>
                </div>
              </dl>
            </li>
          );
        })}
      </ul>
      <p className="nature">
        {t(
          'Ce sont des programmes à règles, pas des joueurs ni des solveurs. Ils ne voient que leurs cartes et les actions. Chiffres mesurés sur {n} mains simulées entre eux, à 100 bb. Le niveau est une appréciation tirée de leurs résultats : à cinq, l’Équilibré gagne le plus ; en tête-à-tête, l’Agressif le bat.',
          { n: num(report.hands) },
        )}
      </p>
    </section>
  );
}

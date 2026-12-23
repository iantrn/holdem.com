import { useId, useState } from 'react';
import type { Hole } from '../../../domain/hand.ts';
import {
  breakEvenFolds,
  evenSizing,
  hitChance,
  impliedNeeded,
  minimumDefense,
  requiredEquity,
} from '../../../strategy/odds.ts';
import { improvingCards } from '../../../strategy/strength.ts';
import { Cards } from '../../components/Card.tsx';
import { CardField, readCards } from '../../components/CardField.tsx';
import { num, pct, t } from '../../i18n.ts';
import { MADE_LABELS } from '../../labels.ts';

const parse = (s: string): number => (s.trim() ? Number(s.replace(',', '.')) : NaN);
const bbs = (n: number) => `${num(n, 2)} bb`;

function NumberField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  const id = useId();
  const n = parse(value);
  const bad = !(n > 0 && n < 100_000);
  return (
    <div className="champ-nombre">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        inputMode="decimal"
        value={value}
        aria-invalid={bad}
        aria-describedby={bad ? `${id}-e` : undefined}
        onChange={(e) => onChange(e.target.value)}
      />
      {bad && (
        <span id={`${id}-e`} className="champ-erreur">
          {t('Un nombre positif')}
        </span>
      )}
    </div>
  );
}

export function Odds() {
  return (
    <div className="calculs">
      <PotOdds />
      <Outs />
      <StackToPot />
    </div>
  );
}

function PotOdds() {
  const [pot, setPot] = useState('10');
  const [bet, setBet] = useState('5');
  const p = parse(pot);
  const b = parse(bet);
  const ok = p > 0 && b > 0;
  return (
    <section className="formulaire">
      <h2>{t('Cote du pot')}</h2>
      <div className="ligne-champs">
        <NumberField label={t('Pot avant la mise, en bb')} value={pot} onChange={setPot} />
        <NumberField label={t('Mise adverse, en bb')} value={bet} onChange={setBet} />
      </div>
      {ok && (
        <>
          <div role="status">
            <dl className="donnees">
              <div>
                <dt>{t('Équité nécessaire pour suivre')}</dt>
                <dd>{pct(requiredEquity(p, b))}</dd>
              </div>
              <div>
                <dt>{t('Cote')}</dt>
                <dd>{t('{x} contre 1', { x: num((p + b) / b, 2) })}</dd>
              </div>
              <div>
                <dt>{t('Taille de la mise')}</dt>
                <dd>{t('{x} du pot', { x: pct(b / p, 0) })}</dd>
              </div>
              <div>
                <dt>{t('Un bluff gagne si l’adversaire se couche')}</dt>
                <dd>{pct(breakEvenFolds(p, b))}</dd>
              </div>
              <div>
                <dt>{t('Fréquence minimale de défense')}</dt>
                <dd>{pct(minimumDefense(p, b))}</dd>
              </div>
            </dl>
          </div>
          <p>
            {t('{b} à payer pour un pot final de {f} : {b} ÷ {f} = {x}.', {
              b: bbs(b),
              f: bbs(p + 2 * b),
              x: pct(requiredEquity(p, b)),
            })}
          </p>
          <p className="nature">
            {t(
              'Exact, si plus personne ne mise ensuite. La fréquence de défense suppose des bluffs sans équité et un adversaire équilibré : c’est un repère, pas une obligation.',
            )}
          </p>
        </>
      )}
    </section>
  );
}

function Outs() {
  const [hole, setHole] = useState('Ah 9h');
  const [board, setBoard] = useState('8h 4h Kc');
  const [pot, setPot] = useState('8');
  const [bet, setBet] = useState('6');
  const own = readCards(hole) ?? [];
  const cards = readCards(board) ?? [];
  const clash = own.some((c) => cards.includes(c));
  const ready = own.length === 2 && (cards.length === 3 || cards.length === 4) && !clash;
  const groups = ready ? improvingCards(own as unknown as Hole, cards) : [];
  const [off, setOff] = useState<string[]>([]);
  const kept = groups.filter((g) => !off.includes(g.made));
  const outs = kept.reduce((n, g) => n + g.cards.length, 0);
  const unseen = 52 - 2 - cards.length;
  const next = ready ? hitChance(outs, unseen, 1) : 0;
  const both = ready && cards.length === 3 ? hitChance(outs, unseen, 2) : null;
  const p = parse(pot);
  const b = parse(bet);
  return (
    <section className="formulaire">
      <h2>{t('Cartes utiles')}</h2>
      <CardField label={t('Votre main')} value={hole} max={2} used={cards} onChange={setHole} />
      <CardField
        label={t('Flop ou turn')}
        value={board}
        max={4}
        used={own}
        onChange={(v) => {
          setBoard(v);
          setOff([]);
        }}
      />
      {!ready ? (
        <p>{t('Indiquez deux cartes, puis trois ou quatre cartes au tableau.')}</p>
      ) : !groups.length ? (
        <p>{t('Aucune carte n’améliore cette main.')}</p>
      ) : (
        <>
          <fieldset className="outs">
            <legend>
              {t('Cartes comptées. Décochez celles qui ne suffiraient pas à gagner.')}
            </legend>
            {groups.map((g) => (
              <label key={g.made}>
                <input
                  type="checkbox"
                  checked={!off.includes(g.made)}
                  onChange={() =>
                    setOff(
                      off.includes(g.made) ? off.filter((x) => x !== g.made) : [...off, g.made],
                    )
                  }
                />
                <span>
                  {MADE_LABELS[g.made]} ({g.cards.length})
                </span>
                <Cards cards={g.cards} size="s" />
              </label>
            ))}
          </fieldset>
          <div role="status">
            <dl className="donnees">
              <div>
                <dt>{t('Cartes utiles')}</dt>
                <dd>{outs}</dd>
              </div>
              <div>
                <dt>{t('À la prochaine carte')}</dt>
                <dd>{pct(next)}</dd>
              </div>
              {both !== null && (
                <div>
                  <dt>{t('D’ici la rivière')}</dt>
                  <dd>{pct(both)}</dd>
                </div>
              )}
              <div>
                <dt>{both === null ? t('Règle du 2') : t('Règle du 2 et du 4')}</dt>
                <dd>
                  {num(outs * 2)} %{both !== null && ` / ${num(outs * 4)} %`}{' '}
                  <span className="nature">{t('approximation')}</span>
                </dd>
              </div>
            </dl>
          </div>
          <p className="nature">
            {t(
              'Probabilités exactes de voir au moins une de ces cartes parmi {n} cartes non vues. Ce n’est pas une équité : l’adversaire peut aussi s’améliorer, ou être déjà battu.',
              { n: unseen },
            )}
          </p>
          <h3>{t('Gain futur nécessaire')}</h3>
          <div className="ligne-champs">
            <NumberField label={t('Pot avant la mise, en bb')} value={pot} onChange={setPot} />
            <NumberField label={t('Mise à payer, en bb')} value={bet} onChange={setBet} />
          </div>
          {p > 0 && b > 0 && outs > 0 && (
            <p role="status">
              {impliedNeeded(p, b, next) === 0
                ? t('La cote directe suffit : {x} de chances pour {y} nécessaires.', {
                    x: pct(next),
                    y: pct(requiredEquity(p, b)),
                  })
                : t(
                    'Il faut {y}, vous avez {x} à la prochaine carte. Pour compenser, il faudrait gagner en moyenne {g} de plus sur les rues suivantes quand la carte arrive.',
                    {
                      x: pct(next),
                      y: pct(requiredEquity(p, b)),
                      g: bbs(impliedNeeded(p, b, next)),
                    },
                  )}
            </p>
          )}
        </>
      )}
    </section>
  );
}

const SIZES = [0.25, 1 / 3, 0.5, 2 / 3, 0.75, 1, 1.5];

function StackToPot() {
  const [pot, setPot] = useState('6');
  const [stack, setStack] = useState('97');
  const p = parse(pot);
  const s = parse(stack);
  const ok = p > 0 && s > 0;
  const spr = s / p;
  return (
    <section className="formulaire">
      <h2>{t('Rapport tapis/pot et tailles')}</h2>
      <div className="ligne-champs">
        <NumberField label={t('Pot, en bb')} value={pot} onChange={setPot} />
        <NumberField label={t('Tapis effectif, en bb')} value={stack} onChange={setStack} />
      </div>
      {ok && (
        <>
          <div role="status">
            <dl className="donnees">
              <div>
                <dt>{t('Rapport tapis/pot')}</dt>
                <dd>{num(spr, 1)}</dd>
              </div>
              <div>
                <dt>{t('Pour engager le tapis en trois mises égales')}</dt>
                <dd>{t('{x} du pot', { x: pct(evenSizing(p, s, 3), 0) })}</dd>
              </div>
              <div>
                <dt>{t('En deux mises')}</dt>
                <dd>{t('{x} du pot', { x: pct(evenSizing(p, s, 2), 0) })}</dd>
              </div>
            </dl>
          </div>
          <p>
            {spr <= 3
              ? t('Rapport faible : une paire maximale peut souvent engager le tapis.')
              : spr <= 8
                ? t('Rapport moyen : prévoyez dès le flop quelles rues vous miserez.')
                : t('Rapport élevé : pour tout le tapis, visez mieux qu’une paire.')}{' '}
            <span className="nature">{t('Repère heuristique.')}</span>
          </p>
          <div className="defile">
            <table className="tableau-donnees">
              <thead>
                <tr>
                  <th scope="col">{t('Taille')}</th>
                  <th scope="col">{t('Mise')}</th>
                  <th scope="col">{t('Équité pour suivre')}</th>
                  <th scope="col">{t('Bluff rentable si fold')}</th>
                </tr>
              </thead>
              <tbody>
                {SIZES.map((f) => (
                  <tr key={f}>
                    <th scope="row">{pct(f, 0)}</th>
                    <td>{f * p >= s ? t('tapis') : bbs(f * p)}</td>
                    <td>{pct(requiredEquity(p, Math.min(f * p, s)))}</td>
                    <td>{pct(breakEvenFolds(p, Math.min(f * p, s)))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

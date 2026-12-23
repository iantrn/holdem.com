import { useState } from 'react';
import type { EquityResult } from '../../../strategy/equity.ts';
import { CardField, readCards } from '../../components/CardField.tsx';
import { HoldingField, readHolding } from '../../components/HoldingField.tsx';
import { ErrorNote } from '../../components/Page.tsx';
import { compute } from '../../compute.ts';
import { num, pct, t } from '../../i18n.ts';

type Precision = 'auto' | 'rapide' | 'precis';
const SAMPLES: Record<Precision, number> = { auto: 200_000, rapide: 50_000, precis: 1_000_000 };

/** Le résultat garde la question posée : modifier un champ ne laisse pas un chiffre orphelin. */
interface Answer {
  key: string;
  hands: string[];
  board: string;
  seed: string;
  result: EquityResult;
  ms: number;
}

export function Equity({ query }: { query: URLSearchParams }) {
  const [hands, setHands] = useState([
    query.get('main1') ?? 'AhKh',
    query.get('main2') ?? 'QQ+, AKs, AKo',
  ]);
  const [board, setBoard] = useState(query.get('tableau') ?? '');
  const [precision, setPrecision] = useState<Precision>('auto');
  const [seed, setSeed] = useState('1');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [answer, setAnswer] = useState<Answer>();
  const cards = readCards(board) ?? [];
  const valid =
    readCards(board) !== null &&
    [0, 3, 4, 5].includes(cards.length) &&
    hands.every((h) => h.trim() && !('error' in readHolding(h, cards)));
  const key = JSON.stringify([hands, board, precision, seed]);
  const shown = answer?.key === key ? answer : undefined;

  const run = async () => {
    setBusy(true);
    setError('');
    const started = performance.now();
    try {
      const result = await compute('equity', {
        hands,
        board,
        seed,
        samples: SAMPLES[precision],
        ...(precision === 'rapide' ? { method: 'sampled' as const } : {}),
      });
      setAnswer({ key, hands, board, seed, result, ms: performance.now() - started });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="etude etude-large">
      <form
        className="formulaire"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid && !busy) void run();
        }}
      >
        {hands.map((h, i) => (
          <HoldingField
            key={i}
            label={t('Joueur {n}', { n: i + 1 })}
            value={h}
            board={cards}
            onChange={(v) => setHands(hands.map((x, k) => (k === i ? v : x)))}
            action={
              hands.length > 2 && (
                <button
                  type="button"
                  className="bouton bouton-clair"
                  aria-label={t('Retirer le joueur {n}', { n: i + 1 })}
                  onClick={() => setHands(hands.filter((_, k) => k !== i))}
                >
                  {t('Retirer')}
                </button>
              )
            }
          />
        ))}
        {hands.length < 6 && (
          <div>
            <button
              type="button"
              className="bouton bouton-clair"
              onClick={() => setHands([...hands, 'random'])}
            >
              {t('Ajouter un joueur')}
            </button>
          </div>
        )}
        <CardField label={t('Tableau')} value={board} max={5} onChange={setBoard} />
        <div className="ligne-champs">
          <label>
            {t('Précision')}
            <select value={precision} onChange={(e) => setPrecision(e.target.value as Precision)}>
              <option value="auto">{t('Exact si possible, sinon 200 000 tirages')}</option>
              <option value="rapide">{t('50 000 tirages')}</option>
              <option value="precis">{t('Exact si possible, sinon 1 000 000 tirages')}</option>
            </select>
          </label>
          <label>
            {t('Graine des tirages')}
            <input value={seed} maxLength={40} onChange={(e) => setSeed(e.target.value)} />
          </label>
        </div>
        <div className="actions">
          <button type="submit" className="bouton" disabled={!valid || busy}>
            {busy ? t('Calcul en cours…') : t('Calculer')}
          </button>
        </div>
      </form>

      <section aria-live="polite" className="equite-resultat">
        <h2>{t('Résultat')}</h2>
        {error && <ErrorNote>{error}</ErrorNote>}
        {!shown && !error && (
          <p>{t('Renseignez les mains et le tableau, puis lancez le calcul.')}</p>
        )}
        {shown && (
          <>
            <table className="tableau-donnees">
              <thead>
                <tr>
                  <th scope="col">{t('Joueur')}</th>
                  <th scope="col">{t('Équité')}</th>
                  <th scope="col">{t('Gagne')}</th>
                  <th scope="col">{t('Partage')}</th>
                </tr>
              </thead>
              <tbody>
                {shown.result.equity.map((e, i) => (
                  <tr key={i}>
                    <th scope="row">
                      {t('Joueur {n}', { n: i + 1 })}
                      <span className="jauge" aria-hidden="true">
                        <span style={{ width: `${e * 100}%` }} />
                      </span>
                    </th>
                    <td>
                      <strong>{pct(e, 2)}</strong>
                      {shown.result.method === 'sampled' && (
                        <span className="nature">
                          {' '}
                          {t('± {x}', { x: num(shown.result.margin[i] * 100, 2) })}
                        </span>
                      )}
                    </td>
                    <td>{pct(shown.result.win[i], 2)}</td>
                    <td>{pct(shown.result.tie[i], 2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="nature">
              {shown.result.method === 'exact'
                ? t('Exact : {n} situations énumérées en {s} s.', {
                    n: num(shown.result.trials),
                    s: num(shown.ms / 1000, 2),
                  })
                : t(
                    'Estimation : {n} tirages en {s} s, graine « {g} ». La marge est l’intervalle à 95 %, en points : la même graine redonne le même résultat.',
                    { n: num(shown.result.trials), s: num(shown.ms / 1000, 2), g: shown.seed },
                  )}
            </p>
          </>
        )}
      </section>
    </div>
  );
}

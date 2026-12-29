import { useState } from 'react';
import { chartById, CHARTS } from '../../../strategy/charts.ts';
import {
  cellCombos,
  emptyRange,
  formatRange,
  parseRange,
  rangeShare,
  type Range,
} from '../../../strategy/ranges.ts';
import type { SavedRange } from '../../../storage/db.ts';
import {
  deleteItem,
  getItem,
  newId,
  patchItem,
  putItem,
  searchItems,
} from '../../../storage/repo.ts';
import { now } from '../../clock.ts';
import { ErrorNote, Loading } from '../../components/Page.tsx';
import {
  RangeGrid,
  RangePreview,
  RangeLegend,
  type RangeLayer,
} from '../../components/RangeGrid.tsx';
import { TagsField } from '../../components/TagsField.tsx';
import { useData } from '../../hooks.ts';
import { num, pct, t } from '../../i18n.ts';
import { href, navigate } from '../../router.ts';
import '../../styles/library.css';
import { RangeLibrary } from './RangeLibrary.tsx';

export function Ranges({ id, query }: { id: string | undefined; query: URLSearchParams }) {
  if (id === 'nouvelle') {
    const chart = chartById(query.get('charte') ?? '');
    return <Editor initial={chart ? { name: chart.title, range: chart.raise } : undefined} />;
  }
  if (id && id !== MINE) return <Existing id={id} />;
  return (
    <>
      <nav className="onglets" aria-label={t('Ranges')}>
        <a href={href('/etudier/ranges')} aria-current={id ? undefined : 'page'}>
          {t('Bibliothèque')}
        </a>
        <a href={href(`/etudier/ranges/${MINE}`)} aria-current={id ? 'page' : undefined}>
          {t('Mes ranges')}
        </a>
      </nav>
      {id ? <List /> : <RangeLibrary query={query} />}
    </>
  );
}
/** Les ranges peintes ou copiées par la personne. Les identifiants enregistrés sont des UUID. */
const MINE = 'mes-ranges';

function List() {
  const { data, error } = useData('ranges', () => searchItems('ranges', { limit: 200 }));
  return (
    <section>
      <div className="actions">
        <a className="bouton" href={href('/etudier/ranges/nouvelle')}>
          {t('Nouvelle range')}
        </a>
      </div>
      {error && <ErrorNote>{error}</ErrorNote>}
      {!data ? (
        <Loading />
      ) : data.items.length ? (
        <ul className="galerie">
          {data.items.map((r) => {
            const range = parseRange(r.range);
            return (
              <li key={r.id} className="porte-forte">
                <RangePreview layers={[{ range, tone: 'fort', label: r.name }]} />
                <h2>
                  <a className="lien-ligne" href={href(`/etudier/ranges/${r.id}`)}>
                    {r.name}
                  </a>
                </h2>
                <p>
                  {pct(rangeShare(range))} {t('des mains')}
                </p>
              </li>
            );
          })}
        </ul>
      ) : (
        <>
          <RangePreview layers={[]} />
          <p>
            {t('Aucune range enregistrée. Partez d’une grille vide, ou copiez-en une de la')}{' '}
            <a href={href('/etudier/ranges')}>{t('bibliothèque')}</a>.
          </p>
        </>
      )}
    </section>
  );
}

function Existing({ id }: { id: string }) {
  const { data, error } = useData(`range-${id}`, async () => ({
    item: await getItem('ranges', id),
  }));
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data) return <Loading />;
  if (!data.item) return <p>{t('Cette range n’existe plus.')}</p>;
  return <Editor initial={data.item} saved={data.item} />;
}

const WEIGHTS = [1, 0.75, 0.5, 0.25];

/** Part commune et parts propres à chacune, en combinaisons. */
export function compareRanges(a: Range, b: Range) {
  const both = a.map((w, i) => Math.min(w, b[i]));
  const combos = (r: Range) => r.reduce((s, w, i) => s + w * cellCombos(i), 0);
  return {
    both,
    onlyA: a.map((w, i) => w - both[i]),
    onlyB: b.map((w, i) => w - both[i]),
    overlap: combos(both) / Math.max(1, combos(a.map((w, i) => Math.max(w, b[i])))),
  };
}

function Editor({
  initial,
  saved,
}: {
  initial?: { name: string; range: string; notes?: string } | undefined;
  saved?: SavedRange;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [range, setRange] = useState<number[]>(() =>
    initial ? parseRange(initial.range) : emptyRange(),
  );
  const [text, setText] = useState(initial?.range ?? '');
  const [weight, setWeight] = useState(1);
  const source = saved?.source;
  const [other, setOther] = useState('');
  const [message, setMessage] = useState('');
  const [asking, setAsking] = useState(false);
  const list = useData('ranges', () => searchItems('ranges', { limit: 200 }));

  let textError = '';
  try {
    parseRange(text);
  } catch (e) {
    textError = (e as Error).message;
  }
  const change = (next: number[]) => {
    setRange(next);
    setText(formatRange(next));
    setMessage('');
  };
  const rival = other ? parseRange(other) : null;
  const diff = rival && compareRanges(range, rival);
  const layers: RangeLayer[] = diff
    ? [
        { range: diff.both, tone: 'fort', label: t('En commun') },
        { range: diff.onlyA, tone: 'pale', label: t('Seulement la vôtre') },
        { range: diff.onlyB, tone: 'alerte', label: t('Seulement l’autre') },
      ]
    : [{ range, tone: 'fort', label: t('Range') }];
  const empty = range.every((w) => w === 0);

  const save = async () => {
    const at = now();
    const id = saved?.id ?? newId();
    try {
      await putItem('ranges', {
        id,
        name: name.trim(),
        range: formatRange(range),
        notes,
        tags: saved?.tags ?? [],
        ...(source ? { source } : {}),
        createdAt: saved?.createdAt ?? at,
        updatedAt: at,
      });
      setMessage(t('Range enregistrée.'));
      if (!saved) navigate(`/etudier/ranges/${id}`, true);
    } catch (e) {
      setMessage(t('Enregistrement impossible. {e}', { e: (e as Error).message }));
    }
  };

  return (
    <div className="etude">
      <div className="formulaire">
        <label>
          {t('Nom')}
          <input value={name} maxLength={100} onChange={(e) => setName(e.target.value)} />
        </label>
        <label>
          {t('Notation')}
          <textarea
            rows={3}
            value={text}
            spellCheck={false}
            autoCapitalize="off"
            aria-invalid={textError !== ''}
            onChange={(e) => {
              setText(e.target.value);
              setMessage('');
              try {
                setRange(parseRange(e.target.value));
              } catch {
                // Saisie en cours : l'erreur est affichée sous le champ, la grille ne bouge pas.
              }
            }}
          />
        </label>
        {textError && (
          <p className="champ-erreur" role="alert">
            {textError}
          </p>
        )}
        <label>
          {t('Poids peint')}
          <select value={weight} onChange={(e) => setWeight(Number(e.target.value))}>
            {WEIGHTS.map((w) => (
              <option key={w} value={w}>
                {pct(w, 0)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('Comparer avec')}
          <select value={other} onChange={(e) => setOther(e.target.value)}>
            <option value="">{t('Aucune comparaison')}</option>
            {source && <option value={source.range}>{t('L’originale de la bibliothèque')}</option>}
            {list.data?.items
              .filter((r) => r.id !== saved?.id)
              .map((r) => (
                <option key={r.id} value={r.range}>
                  {r.name}
                </option>
              ))}
            <optgroup label={t('Chartes')}>
              {CHARTS.map((c) => (
                <option key={c.id} value={[c.raise, c.call].filter(Boolean).join(', ')}>
                  {c.title}
                </option>
              ))}
            </optgroup>
          </select>
        </label>
        <label>
          {t('Notes')}
          <textarea
            rows={2}
            maxLength={2000}
            value={notes}
            onChange={(e) => {
              setNotes(e.target.value);
              setMessage('');
            }}
          />
        </label>
        {source && (
          <p>
            <a href={href(source.path)}>{t('Ouvrir la décision dans la bibliothèque')}</a>
          </p>
        )}
        {saved && (
          <TagsField
            tags={saved.tags}
            onSave={(tags) =>
              void patchItem('ranges', saved.id, { tags, updatedAt: now() }).then(
                () => setMessage(t('Étiquettes enregistrées.')),
                (e: Error) => setMessage(e.message),
              )
            }
          />
        )}
        <div className="actions">
          <button
            type="button"
            className="bouton"
            disabled={!name.trim() || empty || textError !== ''}
            onClick={() => void save()}
          >
            {t('Enregistrer')}
          </button>
          <button
            type="button"
            className="bouton bouton-clair"
            onClick={() => change(emptyRange())}
          >
            {t('Vider la grille')}
          </button>
          {!empty && (
            <a
              className="bouton bouton-clair"
              href={href(`/etudier/equite?main2=${encodeURIComponent(formatRange(range))}`)}
            >
              {t('Calculer son équité')}
            </a>
          )}
          {saved && (
            <button
              type="button"
              className="bouton bouton-danger"
              onClick={() =>
                asking
                  ? void deleteItem('ranges', saved.id).then(() =>
                      navigate(`/etudier/ranges/${MINE}`, true),
                    )
                  : setAsking(true)
              }
            >
              {asking ? t('Supprimer définitivement') : t('Supprimer')}
            </button>
          )}
        </div>
        <p role="status">{message}</p>
      </div>
      <div className="etude-grille">
        <RangeGrid
          layers={layers}
          label={t('Grille de la range')}
          onPaint={
            diff
              ? undefined
              : (cell, on) => change(range.map((w, i) => (i === cell ? (on ? weight : 0) : w)))
          }
        />
        {diff && (
          <p>
            {t('Recouvrement : {x} des combinaisons présentes dans au moins une des deux.', {
              x: pct(diff.overlap, 0),
            })}{' '}
            {t('Retirez la comparaison pour peindre à nouveau.')}
          </p>
        )}
        <RangeLegend layers={layers} />
        <p className="nature">
          {t('{n} combinaisons sur 1 326.', { n: num(rangeShare(range) * 1326, 1) })}
        </p>
      </div>
    </div>
  );
}

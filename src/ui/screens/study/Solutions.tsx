import { useState } from 'react';
import type { Question } from '../../../storage/db.ts';
import { deleteItem, newId, putItem, searchItems } from '../../../storage/repo.ts';
import { now } from '../../clock.ts';
import { useData } from '../../hooks.ts';
import { t } from '../../i18n.ts';
import { href } from '../../router.ts';
import type { Study } from '../../solver.ts';

/** Enregistre la question et la rue résolue. Les rues suivantes se recalculent à la demande. */
export function SaveSolution({ study }: { study: Study }) {
  const question = JSON.parse(study.key) as Question;
  const [name, setName] = useState<string>();
  const [message, setMessage] = useState('');
  if (message) return <p role="status">{message}</p>;
  if (name === undefined)
    return (
      <button
        type="button"
        className="bouton bouton-clair"
        onClick={() => setName(t('Solution {x}', { x: question.board }))}
      >
        {t('Enregistrer cette solution')}
      </button>
    );
  const save = async () => {
    const at = now();
    try {
      await putItem('solutions', {
        id: newId(),
        name: name.trim(),
        tags: [],
        createdAt: at,
        updatedAt: at,
        question,
        mode: study.mode,
        seconds: study.seconds,
        street: study.solution!.street,
      });
      setMessage(t('Solution enregistrée.'));
    } catch (e) {
      setMessage(t('Enregistrement impossible. {e}', { e: (e as Error).message }));
    }
  };
  return (
    <form
      className="ligne-champs solveur-enregistrer"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) void save();
      }}
    >
      <label>
        {t('Nom de la solution')}
        <input value={name} maxLength={100} onChange={(e) => setName(e.target.value)} />
      </label>
      <button type="submit" className="bouton bouton-clair" disabled={!name.trim()}>
        {t('Enregistrer')}
      </button>
    </form>
  );
}

export function Solutions() {
  const { data } = useData('solutions', () => searchItems('solutions', { limit: 30 }));
  const [asking, setAsking] = useState('');
  if (!data?.items.length) return null;
  return (
    <section className="solveur-solutions" aria-labelledby="solutions">
      <h2 id="solutions">{t('Vos solutions')}</h2>
      <ul className="liste">
        {data.items.map((s) => (
          <li key={s.id} className="solveur-solution">
            <a className="lien-ligne" href={href(`/etudier/solveur/${s.id}`)}>
              {s.name}
            </a>
            <button
              type="button"
              className="bouton bouton-clair"
              aria-label={
                asking === s.id
                  ? t('Supprimer définitivement {x}', { x: s.name })
                  : t('Supprimer {x}', { x: s.name })
              }
              onClick={() =>
                asking === s.id ? void deleteItem('solutions', s.id) : setAsking(s.id)
              }
            >
              {asking === s.id ? t('Supprimer définitivement') : t('Supprimer')}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

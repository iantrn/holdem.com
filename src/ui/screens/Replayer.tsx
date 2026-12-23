import { ChevronFirst, ChevronLast, ChevronLeft, ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { positionOf } from '../../domain/hand.ts';
import { replay, type HandRecord } from '../../domain/record.ts';
import { formatHandText } from '../../domain/text.ts';
import type { DecisionReview, Review } from '../../strategy/review.ts';
import { deleteItem, newId, patchItem, saveHand } from '../../storage/repo.ts';
import { now } from '../clock.ts';
import { AdvicePanel } from '../components/AdvicePanel.tsx';
import { Icon } from '../components/Icon.tsx';
import { Outcome, winnersOf } from '../components/Outcome.tsx';
import { ErrorNote } from '../components/Page.tsx';
import { ActionLog, actionText, PokerTable } from '../components/PokerTable.tsx';
import { TagsField } from '../components/TagsField.tsx';
import { VerdictMark } from '../components/Verdict.tsx';
import { compute } from '../compute.ts';
import { download, fileName } from '../download.ts';
import { useAsync, useDraft, useKeys } from '../hooks.ts';
import { plural, t } from '../i18n.ts';
import { CONCEPT_LABELS, STREET_LABELS, VERDICT_LABELS } from '../labels.ts';
import { lessonTitle } from '../../content/titles.ts';
import { CONCEPT_LESSON } from '../../content/concepts.ts';
import { solverPath } from '../paths.ts';
import { href, navigate } from '../router.ts';

interface Props {
  record: HandRecord;
  initialStep: number;
  comments?: Record<number, string>;
  path: string;
}

/** Lecture rue par rue. L'étape n montre la table après n actions. */
export function Replayer({ record, initialStep, comments, path }: Props) {
  const { setup, actions, hero } = record;
  const states = useMemo(() => replay(setup, actions), [setup, actions]);
  const last = states.length - 1;
  const [step, setStep] = useState(() =>
    Number.isInteger(initialStep) ? Math.min(Math.max(initialStep, 0), last) : 0,
  );
  const [reveal, setReveal] = useState(false);
  const hasCards = setup.holes[hero] !== null;
  const review = useAsync(hasCards ? record.id : null, () =>
    compute('review', { setup, actions, hero }),
  );
  const example = record.source === 'example';
  const state = states[step];
  const seats = setup.stacks.length;
  const nameOf = (seat: number) =>
    seat === hero ? t('Vous') : record.names[seat] || positionOf(seat, setup.button, seats);
  const names = record.names.map((_, i) => nameOf(i));
  const go = (n: number) => setStep(Math.min(Math.max(n, 0), last));
  useKeys((key, e) => {
    const target = { ArrowRight: step + 1, ArrowLeft: step - 1, Home: 0, End: last }[key];
    if (target === undefined) return;
    e.preventDefault();
    go(target);
  });

  const streetStarts = states.flatMap((s, i) =>
    i === 0 || s.street !== states[i - 1].street ? [{ street: s.street, step: i }] : [],
  );
  const showAll = reveal || (step === last && state.result?.showdown);
  const decision = review.data?.decisions.find((d) => d.index === step);
  const comment = comments?.[step];
  const solver = useMemo(() => solverPath(states), [states]);
  const next = actions[step] ? states[step + 1].log.at(-1) : undefined;

  return (
    <div className="lecteur-main">
      <div className="lecteur-table">
        <PokerTable
          state={state}
          hero={hero}
          names={names}
          revealed={showAll ? states[last].config.holes.flatMap((h, i) => (h ? [i] : [])) : []}
          winners={winnersOf(state)}
        />
        <div className="commandes" role="group" aria-label={t('Avancer dans la main')}>
          <button type="button" disabled={step === 0} onClick={() => go(0)}>
            <Icon of={ChevronFirst} />
            {t('Début')}
          </button>
          <button type="button" disabled={step === 0} onClick={() => go(step - 1)}>
            <Icon of={ChevronLeft} />
            {t('Précédent')}
          </button>
          <button
            type="button"
            className="commande-forte"
            disabled={step === last}
            onClick={() => go(step + 1)}
          >
            {t('Suivant')}
            <Icon of={ChevronRight} />
          </button>
          <button type="button" disabled={step === last} onClick={() => go(last)}>
            {t('Fin')}
            <Icon of={ChevronLast} />
          </button>
        </div>
        <div className="commandes" role="group" aria-label={t('Aller à une rue')}>
          {streetStarts.map((s) => (
            <button
              key={s.street}
              type="button"
              aria-pressed={state.street === s.street}
              onClick={() => go(s.step)}
            >
              {STREET_LABELS[s.street]}
            </button>
          ))}
        </div>
        <p role="status" className="lecteur-etat">
          {next
            ? t('Étape {n} sur {total}. Ensuite : {action}.', {
                n: step,
                total: last,
                action: actionText(next, next.seat === hero, nameOf(next.seat)),
              })
            : t('Fin de la main.')}
        </p>
        <Outcome state={state} hero={hero} nameOf={nameOf} />
        <div className="actions">
          <a className="bouton bouton-clair" href={href(`${path}/variante?etape=${step}`)}>
            {t('Essayer une autre ligne')}
          </a>
          {hasCards && !state.folded[hero] && state.status === 'betting' && (
            <a
              className="bouton bouton-clair"
              href={href(`/jouer?${example ? 'exemple' : 'main'}=${record.id}&etape=${step}`)}
            >
              {t('Jouer la suite contre des bots')}
            </a>
          )}
          {solver && (
            <a className="bouton bouton-clair" href={href(solver)}>
              {t('Étudier ce flop au solveur')}
            </a>
          )}
          {setup.holes.some((h, i) => h && i !== hero) && (
            <label className="case">
              <input
                type="checkbox"
                checked={reveal}
                onChange={(e) => setReveal(e.target.checked)}
              />
              {t('Montrer les cartes adverses')}
            </label>
          )}
        </div>
      </div>

      <div className="lecteur-revue">
        <Summary
          review={review.data}
          error={hasCards ? review.error : t('Vos cartes sont inconnues : pas de revue possible.')}
          step={step}
          go={go}
          labelOf={(d) => actionText(states[d.index + 1].log.at(-1)!, true, t('Vous'))}
        />
        {comment && (
          <section>
            <h2>{t('Commentaire')}</h2>
            <p>{comment}</p>
          </section>
        )}
        {decision && (
          <section aria-label={t('Revue de la décision')}>
            <h2>
              {STREET_LABELS[decision.street]}
              {'\u00a0:'} {VERDICT_LABELS[decision.verdict].toLowerCase()}
            </h2>
            {decision.sizing && <p>{decision.sizing}</p>}
            <AdvicePanel advice={decision.advice} state={state} played={decision.played} />
          </section>
        )}
        <section>
          <h2>{t('Déroulé')}</h2>
          <ActionLog
            state={states[last]}
            hero={hero}
            names={names}
            current={step < last ? step : undefined}
            onSelect={go}
          />
        </section>
        <Meta record={record} />
      </div>
    </div>
  );
}

function Summary({
  review,
  error,
  step,
  go,
  labelOf,
}: {
  review?: Review;
  error?: string;
  step: number;
  go: (n: number) => void;
  labelOf: (d: DecisionReview) => string;
}) {
  if (error) return <ErrorNote>{error}</ErrorNote>;
  return (
    <section>
      <h2>{t('Vos décisions')}</h2>
      {!review ? (
        <p role="status">{t('Relecture en cours…')}</p>
      ) : !review.decisions.length ? (
        <p>{t('Vous n’avez pris aucune décision dans cette main.')}</p>
      ) : (
        <>
          <p>
            {plural(review.decisions.length, '{n} décision relue', '{n} décisions relues')}
            {'\u00a0:'}{' '}
            {[
              plural(review.counts.best, '{n} recommandée', '{n} recommandées'),
              plural(review.counts.ok, '{n} acceptable', '{n} acceptables'),
              t('{n} à revoir', { n: review.counts.mistake }),
            ].join(', ')}
            . {t('Le résultat du coup n’entre pas dans ce jugement.')}
          </p>
          <ol className="liste decisions">
            {review.decisions.map((d) => (
              <li key={d.index} data-verdict={d.verdict}>
                <button
                  type="button"
                  aria-current={d.index === step ? 'step' : undefined}
                  onClick={() => go(d.index)}
                >
                  <span>
                    {STREET_LABELS[d.street]}
                    {'\u00a0:'} {labelOf(d)}
                  </span>
                  <VerdictMark verdict={d.verdict} />
                </button>
              </li>
            ))}
          </ol>
          {review.toWork.length > 0 && (
            <p>
              {t('À travailler :')}{' '}
              {review.toWork.map((c, i) => (
                <span key={c}>
                  {i > 0 && ', '}
                  <a href={href(`/apprendre/${CONCEPT_LESSON[c]}`)}>
                    {CONCEPT_LABELS[c]} ({lessonTitle(CONCEPT_LESSON[c])})
                  </a>
                </span>
              ))}
            </p>
          )}
        </>
      )}
    </section>
  );
}

function Meta({ record }: { record: HandRecord }) {
  const notes = useDraft(`main-${record.id}`, record.notes);
  const [copying, setCopying] = useState(false);
  const [message, setMessage] = useState('');
  const [asking, setAsking] = useState(false);
  const saved = record.source !== 'example';
  const store = async (patch: Partial<HandRecord>, done: string) => {
    try {
      await patchItem('hands', record.id, { ...patch, updatedAt: now() });
      if (patch.notes !== undefined) notes.keep(patch.notes);
      setMessage(done);
    } catch (e) {
      setMessage(t('Enregistrement impossible. {e}', { e: (e as Error).message }));
    }
  };
  if (!saved)
    return (
      <section>
        <h2>{t('À propos de cette main')}</h2>
        <p>{record.notes}</p>
        <div className="actions">
          <button
            type="button"
            className="bouton bouton-clair"
            disabled={copying}
            onClick={() => {
              const id = newId();
              setCopying(true);
              void saveHand({ ...record, id, source: 'manual', createdAt: now() }, now()).then(
                () => navigate(`/analyser/main/${id}`),
                (e: Error) => {
                  setCopying(false);
                  setMessage(t('Enregistrement impossible. {e}', { e: e.message }));
                },
              );
            }}
          >
            {t('Copier dans mes mains')}
          </button>
        </div>
        <p role="status">{message}</p>
      </section>
    );
  return (
    <section>
      <h2>{t('Notes')}</h2>
      <label>
        {t('Vos remarques sur cette main')}
        <textarea
          rows={4}
          maxLength={20_000}
          value={notes.value}
          onChange={(e) => {
            notes.set(e.target.value);
            setMessage('');
          }}
        />
      </label>
      <TagsField
        tags={record.tags}
        onSave={(tags) => void store({ tags }, t('Étiquettes enregistrées.'))}
      />
      <div className="actions">
        <button
          type="button"
          className="bouton"
          disabled={!notes.dirty}
          onClick={() => void store({ notes: notes.value }, t('Notes enregistrées.'))}
        >
          {t('Enregistrer les notes')}
        </button>
        <button
          type="button"
          className="bouton bouton-clair"
          onClick={() =>
            download(
              fileName(record.title, 'txt'),
              formatHandText({ ...record, notes: notes.value }),
              'text/plain',
            )
          }
        >
          {t('Exporter en texte')}
        </button>
        {asking ? (
          <>
            <button
              type="button"
              className="bouton bouton-danger"
              onClick={() =>
                void deleteItem('hands', record.id).then(() => navigate('/analyser', true))
              }
            >
              {t('Supprimer définitivement')}
            </button>
            <button type="button" className="bouton bouton-clair" onClick={() => setAsking(false)}>
              {t('Garder la main')}
            </button>
          </>
        ) : (
          <button type="button" className="bouton bouton-danger" onClick={() => setAsking(true)}>
            {t('Supprimer')}
          </button>
        )}
      </div>
      <p role="status">{message}</p>
    </section>
  );
}

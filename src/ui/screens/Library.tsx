import { useState, type ReactNode } from 'react';
import { positionOf, type Street } from '../../domain/hand.ts';
import { formatHandText, joinHands } from '../../domain/text.ts';
import type { Note } from '../../storage/db.ts';
import {
  allTags,
  deleteItem,
  getItem,
  newId,
  patchItem,
  putItem,
  searchItems,
  type LibraryStore,
  type LibraryTypes,
} from '../../storage/repo.ts';
import type { Filters } from '../../training/bank.ts';
import type { ScreenProps } from '../App.tsx';
import { now } from '../clock.ts';
import { Cards } from '../components/Card.tsx';
import { ConfirmButton } from '../components/ConfirmButton.tsx';
import { NextDeal } from '../components/Deal.tsx';
import { ErrorNote, LoadError, Loading, Page } from '../components/Page.tsx';
import { readTags, TagsField } from '../components/TagsField.tsx';
import { download } from '../download.ts';
import { useData, useDraft } from '../hooks.ts';
import { date, plural, t } from '../i18n.ts';
import { CONCEPT_LABELS, KIND_LABELS, STREET_LABELS } from '../labels.ts';
import { drillPath } from '../paths.ts';
import { href, navigate } from '../router.ts';
import '../styles/library.css';

const back = { to: '/bibliotheque/notes', label: t('Notes') };
const PAGE = 30;

/** Résumé lisible des filtres d'une série. */
function describeFilters(f: Filters): string {
  const parts = [
    ...f.concepts.map((c) => CONCEPT_LABELS[c]),
    ...f.kinds.map((k) => KIND_LABELS[k]),
    ...f.streets.map((s) => STREET_LABELS[s as Street]),
    ...f.positions,
    ...f.stacks.map((s) => t('tapis {x}', { x: s })),
  ];
  if (f.minDifficulty > 1 || f.maxDifficulty < 5)
    parts.push(t('niveau {a} à {b}', { a: f.minDifficulty, b: f.maxDifficulty }));
  return parts.join(', ') || t('Tous les exercices');
}

interface Shelf<S extends LibraryStore> {
  store: S;
  label: string;
  title: (x: LibraryTypes[S]) => string;
  path: (x: LibraryTypes[S]) => string;
  before?: (x: LibraryTypes[S]) => ReactNode;
  detail: (x: LibraryTypes[S]) => string;
  empty: string;
  add: { to: string; label: string };
  /** Texte lisible hors de l'application. */
  text: (x: LibraryTypes[S]) => string;
}

const HANDS: Shelf<'hands'> = {
  store: 'hands',
  label: t('Mains'),
  title: (h) => h.title || t('Main sans titre'),
  path: (h) => `/analyser/main/${h.id}`,
  before: (h) => <Cards cards={h.setup.holes[h.hero] ?? [null, null]} size="s" held />,
  detail: (h) => positionOf(h.hero, h.setup.button, h.setup.stacks.length),
  empty: t('Les mains saisies, importées ou jouées contre des bots apparaîtront ici.'),
  add: { to: '/analyser/saisir', label: t('Saisir une main') },
  text: formatHandText,
};
const RANGES: Shelf<'ranges'> = {
  store: 'ranges',
  label: t('Ranges'),
  title: (r) => r.name,
  path: (r) => `/etudier/ranges/${r.id}`,
  detail: (r) => (r.range.length > 60 ? `${r.range.slice(0, 60)}…` : r.range),
  empty: t('Les ranges dessinées dans l’éditeur apparaîtront ici.'),
  add: { to: '/etudier/ranges/nouvelle', label: t('Dessiner une range') },
  text: (r) => [r.name, r.range, r.notes].filter(Boolean).join('\n'),
};
const NOTES: Shelf<'notes'> = {
  store: 'notes',
  label: t('Notes'),
  title: (n) => n.title,
  path: (n) => `/bibliotheque/notes/${n.id}`,
  detail: (n) => (n.body.length > 80 ? `${n.body.slice(0, 80)}…` : n.body),
  empty: t('Gardez ici une règle à retenir ou une question à creuser.'),
  add: { to: '/bibliotheque/notes/nouvelle', label: t('Écrire une note') },
  text: (n) => `${n.title}\n\n${n.body}`,
};
const SETS: Shelf<'sets'> = {
  store: 'sets',
  label: t('Séries'),
  title: (s) => s.name,
  path: (s) => drillPath(s.filters),
  detail: (s) => describeFilters(s.filters),
  empty: t('Les séries composées dans la rubrique Exercices apparaîtront ici.'),
  add: { to: '/exercices', label: t('Composer une série') },
  text: (s) => `${s.name}\n${describeFilters(s.filters)}`,
};

export function Library({ location }: ScreenProps) {
  const [, section = 'mains', id] = location.segments;
  if (section === 'notes' && id) return <NoteScreen id={id} />;
  switch (section) {
    case 'mains':
      return <ShelfScreen section={section} shelf={HANDS} />;
    case 'ranges':
      return <ShelfScreen section={section} shelf={RANGES} />;
    case 'notes':
      return <ShelfScreen section={section} shelf={NOTES} />;
    case 'series':
      return <ShelfScreen section={section} shelf={SETS} />;
    default:
      return (
        <Page
          title={t('Page introuvable')}
          back={{ to: '/bibliotheque', label: t('Bibliothèque') }}
        >
          <p>{t('Choisissez une rubrique de la bibliothèque.')}</p>
        </Page>
      );
  }
}

const TABS = [
  ['mains', t('Mains')],
  ['ranges', t('Ranges')],
  ['notes', t('Notes')],
  ['series', t('Séries')],
] as const;

function ShelfScreen<S extends LibraryStore>({
  section,
  shelf,
}: {
  section: string;
  shelf: Shelf<S>;
}) {
  const { store } = shelf;
  const [text, setText] = useState('');
  const [tag, setTag] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [message, setMessage] = useState('');
  const [open, setOpen] = useState('');
  const { data, error } = useData(JSON.stringify([store, text, tag, limit]), () =>
    searchItems(store, { text, tag, limit }),
  );
  const tags = useData(`etiquettes-${store}`, () => allTags(store));
  const filtering = text.trim() !== '' || tag !== '';
  const exportAll = async () => {
    const { items } = await searchItems(store, { text, tag, limit: Infinity });
    download(`holdem-${section}.txt`, joinHands(items.map(shelf.text)), 'text/plain');
    setMessage(plural(items.length, '{n} élément exporté.', '{n} éléments exportés.'));
  };
  return (
    <Page
      title={t('Bibliothèque')}
      actions={
        <a className="bouton" href={href(shelf.add.to)}>
          {shelf.add.label}
        </a>
      }
    >
      <nav className="onglets" aria-label={t('Contenu de la bibliothèque')}>
        {TABS.map(([path, label]) => (
          <a
            key={path}
            href={href(`/bibliotheque/${path}`)}
            aria-current={path === section ? 'page' : undefined}
          >
            {label}
          </a>
        ))}
      </nav>
      <div className="ligne-champs">
        <label>
          {t('Rechercher')}
          <input
            type="search"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setLimit(PAGE);
            }}
          />
        </label>
        {!!tags.data?.length && (
          <label>
            {t('Étiquette')}
            <select
              value={tag}
              onChange={(e) => {
                setTag(e.target.value);
                setLimit(PAGE);
              }}
            >
              <option value="">{t('Toutes')}</option>
              {tags.data.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
        )}
        <button
          type="button"
          className="bouton bouton-clair"
          disabled={!data?.items.length}
          onClick={() => void exportAll().catch((e: Error) => setMessage(e.message))}
        >
          {filtering ? t('Exporter ces résultats') : t('Exporter en texte')}
        </button>
        <p role="status">{message}</p>
      </div>
      {error && <ErrorNote>{error}</ErrorNote>}
      {!data ? (
        <Loading />
      ) : data.items.length === 0 ? (
        <>
          {!filtering && shelf.store === 'hands' && <NextDeal />}
          <p>{filtering ? t('Aucun résultat pour cette recherche.') : shelf.empty}</p>
        </>
      ) : (
        <ul className="liste rayon">
          {data.items.map((x) => (
            <li key={x.id}>
              <div className="rayon-ligne">
                {shelf.before?.(x)}
                <div className="liste-texte">
                  <a className="lien-ligne" href={href(shelf.path(x))}>
                    {shelf.title(x)}
                  </a>
                  <span>{shelf.detail(x)}</span>
                  {x.tags.length > 0 && (
                    <ul className="etiquettes" aria-label={t('Étiquettes')}>
                      {x.tags.map((y) => (
                        <li key={y} className="etiquette">
                          {y}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <span className="liste-detail rayon-date">{date(x.createdAt)}</span>
                <button
                  type="button"
                  className="bouton bouton-clair"
                  aria-expanded={open === x.id}
                  aria-label={t('Gérer {x}', { x: shelf.title(x) })}
                  onClick={() => setOpen(open === x.id ? '' : x.id)}
                >
                  {t('Gérer')}
                </button>
              </div>
              {open === x.id && (
                <div className="rayon-gestion">
                  <TagsField
                    tags={x.tags}
                    onSave={(next) =>
                      void patchItem(store, x.id, { tags: next, updatedAt: now() } as Partial<
                        LibraryTypes[S]
                      >).catch((e: Error) => setMessage(e.message))
                    }
                  />
                  <ConfirmButton
                    label={t('Supprimer')}
                    question={t('Supprimer « {x} » ?', { x: shelf.title(x) })}
                    confirm={t('Supprimer définitivement')}
                    onConfirm={() =>
                      void deleteItem(store, x.id).then(
                        () => setMessage(t('« {x} » est supprimé.', { x: shelf.title(x) })),
                        (e: Error) => setMessage(e.message),
                      )
                    }
                  />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {data?.more && (
        <div className="actions">
          <button
            type="button"
            className="bouton bouton-clair"
            onClick={() => setLimit(limit + PAGE)}
          >
            {t('Afficher plus')}
          </button>
        </div>
      )}
    </Page>
  );
}

function NoteScreen({ id }: { id: string }) {
  const { data, error } = useData(`note-${id}`, async () => ({
    note: id === 'nouvelle' ? null : await getItem('notes', id),
  }));
  if (error) return <LoadError detail={error} />;
  if (!data) return <Loading />;
  if (data.note === undefined)
    return (
      <Page title={t('Note introuvable')} back={back}>
        <p>{t('Cette note a été supprimée ou l’adresse est incorrecte.')}</p>
      </Page>
    );
  return <NoteEditor note={data.note} />;
}

function NoteEditor({ note }: { note: Note | null }) {
  const draft = `note-${note?.id ?? 'nouvelle'}`;
  const title = useDraft(`${draft}-titre`, note?.title ?? '');
  const body = useDraft(`${draft}-texte`, note?.body ?? '');
  const tags = useDraft(`${draft}-etiquettes`, note?.tags.join(', ') ?? '');
  const [message, setMessage] = useState('');
  const [failure, setFailure] = useState('');
  const save = async () => {
    const at = now();
    try {
      const id = note?.id ?? newId();
      const list = readTags(tags.value);
      await putItem('notes', {
        id,
        title: title.value.trim(),
        body: body.value,
        tags: list,
        createdAt: note?.createdAt ?? at,
        updatedAt: at,
      });
      title.keep(title.value.trim());
      body.keep(body.value);
      tags.keep(list.join(', '));
      setFailure('');
      setMessage(t('Note enregistrée.'));
      if (!note) navigate(`/bibliotheque/notes/${id}`, true);
    } catch (e) {
      setFailure(t('Enregistrement impossible. {e}', { e: (e as Error).message }));
    }
  };
  const edit = (set: (x: string) => void) => (x: string) => {
    set(x);
    setMessage('');
  };
  return (
    <Page title={note ? t('Note') : t('Nouvelle note')} back={back}>
      <form
        className="formulaire fiche-note"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <label>
          {t('Titre')}
          <input
            required
            maxLength={200}
            value={title.value}
            onChange={(e) => edit(title.set)(e.target.value)}
          />
        </label>
        <label>
          {t('Texte')}
          <textarea
            rows={10}
            maxLength={100_000}
            value={body.value}
            onChange={(e) => edit(body.set)(e.target.value)}
          />
        </label>
        <label>
          {t('Étiquettes, séparées par des virgules')}
          <input
            maxLength={500}
            value={tags.value}
            onChange={(e) => edit(tags.set)(e.target.value)}
          />
        </label>
        {failure && <ErrorNote>{failure}</ErrorNote>}
        <p role="status">
          {message ||
            ([title, body, tags].some((x) => x.dirty) && t('Modifications non enregistrées.'))}
        </p>
        <div className="actions">
          <button type="submit" className="bouton" disabled={!title.value.trim()}>
            {t('Enregistrer')}
          </button>
          {note && (
            <ConfirmButton
              label={t('Supprimer')}
              question={t('Supprimer cette note ?')}
              confirm={t('Supprimer définitivement')}
              onConfirm={() =>
                void deleteItem('notes', note.id).then(
                  () => navigate('/bibliotheque/notes', true),
                  (e: Error) => setFailure(e.message),
                )
              }
            />
          )}
        </div>
      </form>
    </Page>
  );
}

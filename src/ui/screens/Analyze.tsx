import { useMemo, useState } from 'react';
import { EXAMPLES, exampleById, toRecord } from '../../content/examples.ts';
import { positionOf } from '../../domain/hand.ts';
import { validateRecord, type HandRecord } from '../../domain/record.ts';
import { parseHandText, splitHands, TEXT_EXAMPLE } from '../../domain/text.ts';
import { getItem, newId, saveHand, searchItems } from '../../storage/repo.ts';
import { BACKUP_FORMAT } from '../../storage/backup.ts';
import type { ScreenProps } from '../App.tsx';
import { now } from '../clock.ts';
import { Cards } from '../components/Card.tsx';
import { ErrorNote, LoadError, Loading, Page, Row } from '../components/Page.tsx';
import { useData } from '../hooks.ts';
import { date, plural, t } from '../i18n.ts';
import { href, navigate } from '../router.ts';
import '../styles/analyze.css';
import { HandEditor } from './HandEditor.tsx';
import { Replayer } from './Replayer.tsx';

const back = { to: '/analyser', label: t('Analyser') };

export function Analyze({ location }: ScreenProps) {
  const [, section, id, action] = location.segments;
  const step = Number(location.query.get('etape') ?? 0);
  switch (section) {
    case undefined:
      return <Hub />;
    case 'saisir':
      return (
        <Page
          title={t('Saisir une main')}
          back={back}
          intro={t('Décrivez la table, puis rejouez les actions dans l’ordre.')}
        >
          <HandEditor />
        </Page>
      );
    case 'importer':
      return <Import />;
    case 'main':
      return <Saved id={id ?? ''} step={step} variant={action === 'variante'} />;
    case 'exemple':
      return <Example id={id ?? ''} step={step} variant={action === 'variante'} />;
    default:
      return (
        <Page title={t('Page introuvable')} back={back}>
          <p>{t('Choisissez une main dans la liste.')}</p>
        </Page>
      );
  }
}

function HandList({
  items,
}: {
  items: { path: string; title: string; hole: string | null; meta: string }[];
}) {
  return (
    <ul className="liste">
      {items.map((h) => (
        <Row
          key={h.path}
          to={h.path}
          title={h.title}
          before={<Cards cards={h.hole ?? [null, null]} size="s" held />}
          detail={h.meta}
        />
      ))}
    </ul>
  );
}

const heroPosition = (r: Pick<HandRecord, 'hero' | 'setup'>) =>
  positionOf(r.hero, r.setup.button, r.setup.stacks.length);

function Hub() {
  const { data, error } = useData('mains-recentes', () => searchItems('hands', { limit: 8 }));
  return (
    <Page
      title={t('Analyser')}
      intro={t('Rejouez une main rue par rue et relisez chacune de vos décisions.')}
      actions={
        <>
          <a className="bouton" href={href('/analyser/saisir')}>
            {t('Saisir une main')}
          </a>
          <a className="bouton bouton-clair" href={href('/analyser/importer')}>
            {t('Importer')}
          </a>
        </>
      }
    >
      {error && <ErrorNote>{error}</ErrorNote>}
      <div className="deux-colonnes">
        <section>
          <h2>{t('Vos mains')}</h2>
          {!data ? (
            <Loading />
          ) : data.items.length ? (
            <HandList
              items={data.items.map((h) => ({
                path: `/analyser/main/${h.id}`,
                title: h.title || t('Main sans titre'),
                hole: h.setup.holes[h.hero],
                meta: `${heroPosition(h)}, ${date(h.createdAt)}`,
              }))}
            />
          ) : (
            <p>{t('Aucune main enregistrée. Saisissez-en une, ou commencez par un exemple.')}</p>
          )}
        </section>
        <section>
          <h2>{t('Mains d’exemple commentées')}</h2>
          <p>{t('Inventées pour cette application : elles ne viennent d’aucune partie réelle.')}</p>
          <HandList
            items={EXAMPLES.map(({ id, hand }) => ({
              path: `/analyser/exemple/${id}`,
              title: hand.title,
              hole: hand.setup.holes[hand.hero],
              meta: heroPosition(hand),
            }))}
          />
        </section>
      </div>
    </Page>
  );
}

function Missing() {
  return (
    <Page title={t('Main introuvable')} back={back}>
      <p>{t('Cette main a été supprimée ou l’adresse est incorrecte.')}</p>
    </Page>
  );
}

function View({
  record,
  step,
  variant,
  comments,
  path,
}: {
  record: HandRecord;
  step: number;
  variant: boolean;
  comments?: Record<number, string> | undefined;
  path: string;
}) {
  if (variant)
    return (
      <Page
        title={t('Essayer une autre ligne')}
        back={{ to: path, label: record.title || t('Main sans titre') }}
        intro={t('La main reprend au moment choisi. L’original reste intact.')}
      >
        <HandEditor from={record} step={step} />
      </Page>
    );
  return (
    <Page title={record.title || t('Main sans titre')} back={back}>
      <Replayer record={record} initialStep={step} comments={comments} path={path} />
    </Page>
  );
}

function Saved({ id, step, variant }: { id: string; step: number; variant: boolean }) {
  const { data, error } = useData(`main-${id}`, async () => ({ hand: await getItem('hands', id) }));
  if (error) return <LoadError detail={error} />;
  if (!data) return <Loading />;
  if (!data.hand) return <Missing />;
  return <View record={data.hand} step={step} variant={variant} path={`/analyser/main/${id}`} />;
}

function Example({ id, step, variant }: { id: string; step: number; variant: boolean }) {
  const example = exampleById(id);
  const record = useMemo(() => {
    if (!example) return null;
    const { hand } = example;
    const seats = hand.setup.stacks.length;
    return toRecord(hand, {
      id,
      createdAt: 0,
      source: 'example',
      names: hand.setup.stacks.map((_, i) => positionOf(i, hand.setup.button, seats)),
    });
  }, [example, id]);
  if (!example || !record) return <Missing />;
  return (
    <View
      record={record}
      step={step}
      variant={variant}
      comments={example.comments}
      path={`/analyser/exemple/${id}`}
    />
  );
}

/** Lit une ou plusieurs mains, en texte ou en JSON exporté par l'application. */
export function readHands(source: string, at: number): HandRecord[] {
  const trimmed = source.trim();
  if (!trimmed) throw new Error(t('Collez une main ou choisissez un fichier.'));
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    let data: unknown;
    try {
      data = JSON.parse(trimmed);
    } catch (e) {
      throw new Error(t('Fichier JSON illisible.'), { cause: e });
    }
    // D'un export complet, seules les mains sont reprises.
    const full = data as { format?: unknown; data?: { hands?: unknown } } | null;
    if (full?.format === BACKUP_FORMAT) data = full.data?.hands;
    const list: unknown[] = Array.isArray(data) ? data : [data];
    if (!list.length) throw new Error(t('Ce fichier ne contient aucune main.'));
    // Nouvel identifiant : un import n'écrase jamais une main existante.
    return list.map((x) => ({ ...validateRecord(x), id: newId() }));
  }
  const parts = splitHands(trimmed);
  return parts.map((part, i) => {
    try {
      const hand = parseHandText(part);
      const seats = hand.setup.stacks.length;
      return validateRecord(
        toRecord(
          { ...hand, title: hand.title || t('Main importée') },
          {
            id: newId(),
            createdAt: at + i,
            source: 'import',
            names: hand.setup.stacks.map((_, k) => positionOf(k, 0, seats)),
          },
        ),
      );
    } catch (e) {
      const message = (e as Error).message;
      throw new Error(parts.length > 1 ? t('Main {n} : {e}', { n: i + 1, e: message }) : message, {
        cause: e,
      });
    }
  });
}

const MAX_FILE = 5_000_000;

function Import() {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(0);
  const submit = async () => {
    setError('');
    setDone(0);
    try {
      const hands = readHands(text, now());
      for (const h of hands) await saveHand(h, now());
      if (hands.length === 1) navigate(`/analyser/main/${hands[0].id}`);
      else setDone(hands.length);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <Page title={t('Importer des mains')} back={back}>
      <div className="deux-colonnes">
        <form
          className="formulaire"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <label>
            {t('Texte de la main')}
            <textarea
              rows={12}
              maxLength={MAX_FILE}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </label>
          <label>
            {t('Ou un fichier .txt ou .json')}
            <input
              type="file"
              accept=".txt,.json,text/plain,application/json"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                if (file.size > MAX_FILE) {
                  setError(t('Fichier trop gros : 5 Mo au plus.'));
                  return;
                }
                void file.text().then(setText);
              }}
            />
          </label>
          {error && <ErrorNote>{error}</ErrorNote>}
          {done > 0 && (
            <p role="status">
              {plural(done, '{n} main importée.', '{n} mains importées.')}{' '}
              <a href={href('/analyser')}>{t('Voir vos mains')}</a>
            </p>
          )}
          <div className="actions">
            <button type="submit" className="bouton" disabled={!text.trim()}>
              {t('Importer')}
            </button>
            <button
              type="button"
              className="bouton bouton-clair"
              onClick={() => setText(TEXT_EXAMPLE)}
            >
              {t('Charger l’exemple')}
            </button>
          </div>
        </form>
        <section>
          <h2>{t('Le format')}</h2>
          <p>
            {t(
              'Une information par ligne. Seuls ce format et les fichiers exportés par l’application sont lus : les historiques des sites de poker ne le sont pas. D’un export complet, seules les mains sont ajoutées ; pour tout restaurer, passez par les Paramètres.',
            )}
          </p>
          <pre className="format">{TEXT_EXAMPLE}</pre>
          <ul className="puces">
            <li>
              {t('Cartes : rang 2 à 9, T, J, Q, K, A, puis s pique, h cœur, d carreau, c trèfle.')}
            </li>
            <li>
              {t(
                'Actions dans l’ordre de parole : f se couche, x parole, c suit, b3 mise 3 bb, r7,5 relance à 7,5 bb. Le signe / ouvre chaque nouvelle rue.',
              )}
            </li>
            <li>{t('Tapis : un montant pour tous, ou « BTN 100; BB 42,5 ».')}</li>
            <li>{t('Pour plusieurs mains, séparez-les par une ligne de trois tirets.')}</li>
          </ul>
        </section>
      </div>
    </Page>
  );
}

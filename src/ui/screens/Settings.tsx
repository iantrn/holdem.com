import { useRef, useState } from 'react';
import { eraseAll, exportAll, importAll, parseBackup } from '../../storage/backup.ts';
import type { Settings } from '../../storage/db.ts';
import { getSettings, saveSettings } from '../../storage/repo.ts';
import { now } from '../clock.ts';
import { Cards } from '../components/Card.tsx';
import { ConfirmButton } from '../components/ConfirmButton.tsx';
import { ErrorNote, LoadError, Loading, Page } from '../components/Page.tsx';
import { download } from '../download.ts';
import { useData } from '../hooks.ts';
import { plural, t } from '../i18n.ts';

type Choice<K extends keyof Settings> = [K, string, [Settings[K], string][]];
const CHOICES: [
  Choice<'theme'>,
  Choice<'textSize'>,
  Choice<'deck'>,
  Choice<'motion'>,
  Choice<'shortcuts'>,
] = [
  [
    'theme',
    t('Thème'),
    [
      ['auto', t('Comme l’appareil')],
      ['clair', t('Clair')],
      ['sombre', t('Sombre')],
    ],
  ],
  [
    'textSize',
    t('Taille du texte'),
    [
      ['normal', t('Normale')],
      ['grand', t('Grande')],
    ],
  ],
  [
    'deck',
    t('Couleurs des cartes'),
    [
      ['quatre', t('Quatre couleurs, une par enseigne')],
      ['deux', t('Deux couleurs, rouge et noir')],
    ],
  ],
  [
    'motion',
    t('Animations'),
    [
      ['auto', t('Comme l’appareil')],
      ['reduit', t('Réduites')],
    ],
  ],
  [
    'shortcuts',
    t('Raccourcis d’une touche'),
    [
      ['actifs', t('Activés : F, C, R, N, Espace et 1 à 9')],
      ['inactifs', t('Désactivés')],
    ],
  ],
];

export function SettingsScreen() {
  const { data, error } = useData('settings', getSettings);
  const [failure, setFailure] = useState('');
  if (error) return <LoadError detail={error} />;
  if (!data) return <Loading />;
  return (
    <Page title={t('Paramètres')}>
      <section>
        <h2>{t('Affichage')}</h2>
        <div className="formulaire">
          <div className="reglages">
            {CHOICES.map(([key, legend, options]) => (
              <fieldset key={key} className="cases">
                <legend>{legend}</legend>
                <div className="reglages-options">
                  {options.map(([value, label]) => (
                    <label key={value}>
                      <input
                        type="radio"
                        name={key}
                        checked={data[key] === value}
                        onChange={() =>
                          void saveSettings({ [key]: value }).catch((e: Error) =>
                            setFailure(e.message),
                          )
                        }
                      />
                      {label}
                    </label>
                  ))}
                  {key === 'deck' && <Cards cards="AsKhQdJc" size="s" />}
                </div>
              </fieldset>
            ))}
          </div>
          {failure && <ErrorNote>{failure}</ErrorNote>}
        </div>
      </section>
      <Data />
    </Page>
  );
}

function Data() {
  const [message, setMessage] = useState('');
  const [failure, setFailure] = useState('');
  const [pending, setPending] = useState<{ name: string; source: string; summary: string }>();
  const file = useRef<HTMLInputElement>(null);
  const run = (work: Promise<unknown>, done: string) =>
    void work.then(
      () => {
        setFailure('');
        setMessage(done);
      },
      (e: Error) => {
        setMessage('');
        setFailure(e.message);
      },
    );
  const save = async () => {
    const backup = await exportAll(new Date(now()));
    download(
      `holdem-solo-${backup.exportedAt.slice(0, 10)}.json`,
      JSON.stringify(backup),
      'application/json',
    );
  };
  const choose = async (f: File | undefined) => {
    setPending(undefined);
    setMessage('');
    if (!f) return;
    try {
      const source = await f.text();
      const data = parseBackup(source);
      setFailure('');
      setPending({
        name: f.name,
        source,
        summary: [
          plural(data.hands.length, '{n} main', '{n} mains'),
          plural(data.ranges.length, '{n} range', '{n} ranges'),
          plural(data.notes.length, '{n} note', '{n} notes'),
          plural(data.attempts.length, '{n} réponse', '{n} réponses'),
        ].join(', '),
      });
    } catch (e) {
      setFailure((e as Error).message);
    }
  };
  return (
    <section>
      <h2>{t('Vos données')}</h2>
      <p>
        {t(
          'Tout est enregistré dans ce navigateur, sans compte ni serveur. Effacer les données de navigation les supprime aussi : gardez un export.',
        )}
      </p>
      {failure && <ErrorNote>{failure}</ErrorNote>}
      <p role="status">{message}</p>
      <div className="formulaire reglages">
        <div>
          <h3>{t('Exporter')}</h3>
          <div>
            <p>
              {t('Un fichier avec vos mains, ranges, notes, séries, réponses, leçons et réglages.')}
            </p>
            <div className="actions">
              <button
                type="button"
                className="bouton bouton-clair"
                onClick={() => run(save(), t('Export téléchargé.'))}
              >
                {t('Exporter mes données')}
              </button>
            </div>
          </div>
        </div>
        <div>
          <h3>{t('Importer')}</h3>
          <div>
            <label>
              {t('Fichier d’export')}
              <input
                ref={file}
                type="file"
                accept="application/json,.json"
                onChange={(e) => void choose(e.target.files?.[0])}
              />
            </label>
            {pending && (
              <>
                <p>{t('{f} contient {x}.', { f: pending.name, x: pending.summary })}</p>
                <ConfirmButton
                  label={t('Remplacer mes données')}
                  question={t('Les données actuelles seront remplacées par celles du fichier.')}
                  confirm={t('Remplacer')}
                  onConfirm={() => {
                    run(importAll(pending.source), t('Données importées.'));
                    setPending(undefined);
                    if (file.current) file.current.value = '';
                  }}
                />
              </>
            )}
          </div>
        </div>
        <div>
          <h3>{t('Tout effacer')}</h3>
          <div>
            <ConfirmButton
              label={t('Effacer toutes mes données')}
              question={t(
                'Mains, notes, progression et réglages seront perdus. Impossible d’annuler.',
              )}
              confirm={t('Tout effacer')}
              onConfirm={() => run(eraseAll(), t('Toutes les données sont effacées.'))}
            />
          </div>
        </div>
      </div>
    </section>
  );
}

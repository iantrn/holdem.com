import { useState } from 'react';
import { t } from '../i18n.ts';

/** Action irréversible en deux temps : le premier clic demande, le second exécute. */
export function ConfirmButton({
  label,
  question,
  confirm,
  onConfirm,
}: {
  label: string;
  question: string;
  confirm: string;
  onConfirm: () => void;
}) {
  const [asking, setAsking] = useState(false);
  if (!asking)
    return (
      <button type="button" className="bouton bouton-danger" onClick={() => setAsking(true)}>
        {label}
      </button>
    );
  return (
    <div className="confirmation" role="group" aria-label={question}>
      <p>{question}</p>
      <div className="actions">
        {/* Le choix sans risque prend le focus. */}
        <button
          type="button"
          className="bouton bouton-clair"
          autoFocus
          onClick={() => setAsking(false)}
        >
          {t('Annuler')}
        </button>
        <button
          type="button"
          className="bouton bouton-danger"
          onClick={() => {
            setAsking(false);
            onConfirm();
          }}
        >
          {confirm}
        </button>
      </div>
    </div>
  );
}

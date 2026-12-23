import { useState } from 'react';
import { t } from '../i18n.ts';

export const readTags = (text: string): string[] =>
  [...new Set(text.split(',').map((x) => x.trim().slice(0, 50)))].filter(Boolean).slice(0, 50);

/** Étiquettes séparées par des virgules, enregistrées en quittant le champ. */
export function TagsField({
  tags,
  onSave,
}: {
  tags: readonly string[];
  onSave: (tags: string[]) => void;
}) {
  // null : rien en cours de saisie, le champ suit les données.
  const [text, setText] = useState<string | null>(null);
  return (
    <label>
      {t('Étiquettes, séparées par des virgules')}
      <input
        value={text ?? tags.join(', ')}
        maxLength={500}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          if (text === null) return;
          const next = readTags(text);
          setText(null);
          if (next.join() !== tags.join()) onSave(next);
        }}
      />
    </label>
  );
}

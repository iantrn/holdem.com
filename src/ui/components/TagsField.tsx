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
  const [text, setText] = useState(tags.join(', '));
  return (
    <label>
      {t('Étiquettes, séparées par des virgules')}
      <input
        value={text}
        maxLength={500}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          const next = readTags(text);
          setText(next.join(', '));
          if (next.join() !== tags.join()) onSave(next);
        }}
      />
    </label>
  );
}

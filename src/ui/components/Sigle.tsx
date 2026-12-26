import { useEffect, useRef, useState } from 'react';
import type { Term } from '../../content/glossary.ts';
import { nbsp, t } from '../i18n.ts';
import { href } from '../router.ts';

const MARK = /(?<![\p{L}\d+])(UTG\+1|UTG|MP|LJ|HJ|CO|BTN|SB|BB|EV|SPR|ICM|MDF|GTO)(?![\p{L}\d+])/u;

/** Texte dont le premier sigle s'explique au toucher. Un seul par texte : le clavier s'y arrête. */
export function Sigles({ text }: { text: string }) {
  const found = MARK.exec(text);
  if (!found) return text;
  const [mark] = found;
  return (
    <>
      {text.slice(0, found.index)}
      <button type="button" className="sigle" data-sigle={mark}>
        {mark}
      </button>
      {text.slice(found.index + mark.length)}
    </>
  );
}

/** Définition du sigle touché, tirée du glossaire. Montée une fois pour toute l'application. */
export function Definition() {
  const box = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState<{ term: Term; left: number; top: number; up: boolean }>();

  useEffect(() => {
    const open = (e: MouseEvent) => {
      const from = (e.target as Element).closest<HTMLElement>('[data-sigle]');
      if (!from) return;
      void import('../../content/glossary.ts').then(({ termFor }) => {
        const term = termFor(from.dataset.sigle!);
        if (!term) return;
        const at = from.getBoundingClientRect();
        // Au-dessus dans la moitié basse : la barre de navigation couvre le bas d'un téléphone.
        const up = at.top > innerHeight / 2;
        setShown({ term, left: at.left, top: scrollY + (up ? at.top : at.bottom), up });
      });
    };
    const close = () => box.current?.hidePopover();
    document.addEventListener('click', open);
    window.addEventListener('hashchange', close);
    return () => {
      document.removeEventListener('click', open);
      window.removeEventListener('hashchange', close);
    };
  }, []);

  useEffect(() => {
    if (!shown) return;
    box.current!.showPopover();
    box.current!.focus({ preventScroll: true });
  }, [shown]);

  const { term, left = 0, top = 0, up } = { ...shown };
  return (
    <div
      ref={box}
      popover="auto"
      tabIndex={-1}
      className="definition"
      data-dessus={up || undefined}
      style={{ left: `min(${left}px, 100vw - 21rem)`, top }}
    >
      {term && (
        <>
          <p>
            <strong>{term.term}</strong>
            {term.also && ` (${term.also.join(', ')})`}
          </p>
          <p>{nbsp(term.text)}</p>
          {term.lesson && (
            <p>
              <a href={href(`/apprendre/${term.lesson}`)}>{t('Lire la leçon')}</a>
            </p>
          )}
        </>
      )}
    </div>
  );
}

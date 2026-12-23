import { useEffect, useRef, type ReactNode } from 'react';
import { t, nbsp } from '../i18n.ts';
import { href } from '../router.ts';

let firstPage = true;

/** En-tête commun : titre du document et focus sur le titre à chaque changement d'écran. */
export function Page({
  title,
  intro,
  back,
  actions,
  children,
}: {
  title: string;
  intro?: ReactNode;
  back?: { to: string; label: string };
  actions?: ReactNode;
  children: ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    document.title = `${title} | Holdem Solo`;
  }, [title]);
  useEffect(() => {
    if (firstPage) firstPage = false;
    else {
      window.scrollTo(0, 0);
      heading.current?.focus({ preventScroll: true });
    }
  }, []);
  return (
    <div className="page">
      <header className="page-tete">
        {back && (
          <a className="retour" href={href(back.to)}>
            {back.label}
          </a>
        )}
        <div className="page-titre">
          <h1 ref={heading} tabIndex={-1}>
            {title}
          </h1>
          {actions && <div className="actions">{actions}</div>}
        </div>
        {intro && <p className="page-intro">{intro}</p>}
      </header>
      {children}
    </div>
  );
}

export function ErrorNote({ children }: { children: ReactNode }) {
  return (
    <p className="note note-erreur" role="alert">
      {children}
    </p>
  );
}

export function Loading() {
  return (
    <p className="chargement" role="status">
      {t('Chargement…')}
    </p>
  );
}

/** Texte de contenu : `**gras**` seulement. */
export function Rich({ text }: { text: string }) {
  return (
    <>
      {nbsp(text)
        .split(/\*\*(.+?)\*\*/g)
        .map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part))}
    </>
  );
}

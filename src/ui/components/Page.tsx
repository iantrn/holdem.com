import { ChevronLeft } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { t, nbsp } from '../i18n.ts';
import { href } from '../router.ts';
import { Icon } from './Icon.tsx';
import { Sigles } from './Sigle.tsx';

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
            <Icon of={ChevronLeft} size={16} />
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

/** Erreur que seul un nouveau chargement de la page peut lever. */
export function Failure({ children }: { children: ReactNode }) {
  return (
    <>
      <ErrorNote>{children}</ErrorNote>
      <p>
        <button type="button" className="bouton" onClick={() => window.location.reload()}>
          {t('Recharger la page')}
        </button>
      </p>
    </>
  );
}

/** Écran entier impossible à lire : la base locale est absente, pleine ou bloquée. */
export function LoadError({ detail }: { detail: string }) {
  return (
    <Page title={t('Données inaccessibles')}>
      <ErrorNote>{t('Le navigateur refuse l’accès aux données de cet appareil.')}</ErrorNote>
      <p>
        {t(
          'Cela arrive en navigation privée, quand le stockage est plein ou quand il est interdit pour ce site. Vérifiez ces réglages, puis rechargez la page.',
        )}
      </p>
      <p className="nature">{t('Message du navigateur : {e}', { e: detail })}</p>
      <div className="actions">
        <button type="button" className="bouton" onClick={() => window.location.reload()}>
          {t('Recharger la page')}
        </button>
      </div>
    </Page>
  );
}

export function Loading() {
  return (
    <p className="chargement" role="status">
      {t('Chargement…')}
    </p>
  );
}

/** Texte de contenu : `**gras**`, et sigles expliqués au toucher sauf dans un bouton (`plain`). */
export function Rich({ text, plain }: { text: string; plain?: boolean }) {
  return (
    <>
      {nbsp(text)
        .split(/\*\*(.+?)\*\*/g)
        .map((part, i) =>
          i % 2 ? <strong key={i}>{part}</strong> : plain ? part : <Sigles key={i} text={part} />,
        )}
    </>
  );
}

/** Ligne du modèle de liste commun : toute la ligne mène à l'élément. */
export function Row({
  to,
  title,
  text,
  before,
  detail,
  as: Heading,
}: {
  to: string;
  title: string;
  text?: ReactNode;
  before?: ReactNode;
  detail?: ReactNode;
  as?: 'h2' | 'h3';
}) {
  const link = (
    <a className="lien-ligne" href={href(to)}>
      {title}
    </a>
  );
  return (
    <li>
      {before}
      <div className="liste-texte">
        {Heading ? <Heading>{link}</Heading> : link}
        {text && <p>{text}</p>}
      </div>
      {detail && <span className="liste-detail">{detail}</span>}
    </li>
  );
}

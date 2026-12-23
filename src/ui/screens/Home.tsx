import { dailyQuestion, dayNumber } from '../../training/bank.ts';
import { dueReviews } from '../../storage/repo.ts';
import { Page } from '../components/Page.tsx';
import { useData } from '../hooks.ts';
import { plural, t } from '../i18n.ts';
import { now } from '../clock.ts';
import { href } from '../router.ts';

export function Home() {
  const day = dayNumber(now(), new Date().getTimezoneOffset());
  const daily = dailyQuestion(day);
  const due = useData('dues', () => dueReviews(now()));
  return (
    <Page
      title={t('Bonjour')}
      intro={t("Apprendre et pratiquer le Texas Hold'em No-Limit, seul, à votre rythme.")}
    >
      <section className="bloc bloc-fort">
        <h2>{t('Défi du jour')}</h2>
        <p>{daily.title}</p>
        <a className="bouton bouton-jaune" href={href('/exercices/defi')}>
          {t('Relever le défi')}
        </a>
      </section>
      {!!due.data?.length && (
        <p>
          <a href={href('/exercices/revision')}>
            {plural(due.data.length, '{n} question à revoir', '{n} questions à revoir')}
          </a>
        </p>
      )}
    </Page>
  );
}

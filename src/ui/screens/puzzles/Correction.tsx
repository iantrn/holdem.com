import { useEffect, useRef, useState, type ReactNode } from 'react';
import { SCENE_LESSON } from '../../../content/concepts.ts';
import { SCENE_TEXTS } from '../../../content/puzzles.ts';
import { lessonTitle } from '../../../content/titles.ts';
import { potTotal, visibleBoard } from '../../../domain/hand.ts';
import type { Verdict } from '../../../domain/scenario.ts';
import {
  isRanked,
  type PuzzleAsk,
  type PuzzleOption,
  type PuzzleStep,
} from '../../../strategy/puzzle.ts';
import { Deal } from '../../components/Deal.tsx';
import { RangeGrid } from '../../components/RangeGrid.tsx';
import { Sigles } from '../../components/Sigle.tsx';
import { VerdictMark } from '../../components/Verdict.tsx';
import { Volet } from '../../components/Volet.tsx';
import { bb, firstSentence, num, pct, t } from '../../i18n.ts';
import { myHand } from '../../my-hand.ts';
import { href } from '../../router.ts';
import { jamsOnly, needBasis, shortMove, signed, solvedBefore } from './words.ts';

const TITLES: Record<Verdict, string> = {
  best: t('Meilleur coup'),
  ok: t('Acceptable'),
  mistake: t('Erreur'),
};

interface Props {
  step: PuzzleStep;
  picked: number;
  /** Suite du coup, une fois calculée. */
  follow?: PuzzleStep | undefined;
  waiting: boolean;
  onContinue: () => void;
  next?: { label: string; run: () => void } | undefined;
  /** De quoi revoir le coup. */
  history: ReactNode;
  /** Sur la ligne du verdict. */
  children?: ReactNode;
  /** Précisions du mode, pour « Détails ». */
  foot?: ReactNode;
}

/** D'abord ce qui sert tout de suite : verdict, meilleur coup, fréquences, bouton. Le reste est dans deux volets. */
export function Correction(props: Props) {
  const { step, picked, follow, waiting, onContinue, next, history, children, foot } = props;
  const result = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const ask = step.ask!;
  const chosen = ask.options[picked];
  const best = ask.options[ask.best];
  const here = step.states.at(-1)!;
  const hole = here.config.holes[step.hero]!;
  const board = visibleBoard(here);
  const played = ask.options[chosen.next];
  // Seules les actions notées ont été proposées.
  const verdict = chosen.verdict!;
  const lesson = SCENE_LESSON[step.scene];
  const { name, idea } = SCENE_TEXTS[step.scene];
  // Un seul bouton à la fois. Pendant le calcul, aucun : il changerait de rôle sous le doigt.
  const main = follow?.ask
    ? { label: t('Continuer la main'), run: onContinue }
    : waiting
      ? undefined
      : next;
  useEffect(() => {
    title.current?.focus({ preventScroll: true });
    // Sur un téléphone, la table remonte hors de l'écran : tout le résultat tient alors dessous.
    const phone = matchMedia('(max-width: 40rem)').matches;
    result.current?.scrollIntoView({ block: phone ? 'start' : 'nearest' });
  }, []);
  const lessonLink = <a href={href(`/apprendre/${lesson}`)}>{lessonTitle(lesson)}</a>;
  return (
    <section
      className="correction puzzle-correction"
      data-verdict={verdict}
      aria-labelledby="puzzle-verdict"
    >
      <div className="puzzle-resultat" ref={result}>
        <div className="puzzle-verdict">
          <h3 id="puzzle-verdict" ref={title} tabIndex={-1}>
            <VerdictMark verdict={verdict} label={TITLES[verdict]} />
          </h3>
          {children}
          <Deal
            hole={hole}
            board={board}
            notes={[myHand(hole, board)?.[0], `${t('Pot')} ${bb(potTotal(here))}`]}
          />
        </div>
        <p>{summary(step, chosen, best, ask.scale)}</p>
        <ul className="frequences" aria-label={t('Fréquence de chaque action dans la solution')}>
          {ask.options.map((o, i) => (
            <li key={i} data-choisi={i === picked || undefined} data-verdict={o.verdict}>
              <span>
                {shortMove(o)}{' '}
                {o.verdict === 'best' && <VerdictMark verdict="best" label={TITLES.best} />}{' '}
                {i === picked && (
                  <span className="nature">
                    <span aria-hidden="true">← </span>
                    {t('vous')}
                  </span>
                )}
                {!o.verdict && <span className="nature">{t('non notée')}</span>}
              </span>
              <span className="frequence" aria-hidden="true">
                <span style={{ width: `${o.play * 100}%` }} />
              </span>
              <span>{pct(o.play, 0)}</span>
            </li>
          ))}
        </ul>
        <p>
          <span className="etiquette">
            {step.side === 'preflop' || !isRanked(step.scene) ? t('Approximation') : t('Solveur')}
          </span>{' '}
          {firstSentence(idea)}
          {/* Après une erreur, la leçon se voit d'emblée ; elle reste aussi dans « Pourquoi ». */}
          {verdict === 'mistake' && (
            <>
              {' '}
              {t('Leçon :')} {lessonLink}
            </>
          )}
        </p>
        <div className="suite">
          {main && (
            <button type="button" className="bouton" onClick={main.run}>
              {main.label}
            </button>
          )}
          <p role="status" className="nature">
            {waiting ? t('Suite du coup en calcul…') : ''}
          </p>
        </div>
      </div>

      <Volet title={t('Pourquoi')} hint={t('équité, range adverse')}>
        <h4>{name}</h4>
        <p>{idea}</p>
        <Figures step={step} ask={ask} />
        <Rivals step={step} ask={ask} />
        <p>
          {t('Pour approfondir :')} {lessonLink}
        </p>
      </Volet>
      <Volet title={t('Détails')} hint={t('EV, pertes, méthode')}>
        <div className="defile">
          <table className="tableau-donnees puzzle-actions">
            <thead>
              <tr>
                <th scope="col">{t('Action')}</th>
                <th scope="col">{t('Fréquence')}</th>
                <th scope="col">
                  <Sigles text={t('EV en bb')} />
                </th>
                <th scope="col">{t('Perte')}</th>
              </tr>
            </thead>
            <tbody>
              {ask.options.map((o, i) => (
                <tr key={i} data-choisi={i === picked || undefined}>
                  <th scope="row">
                    <span>{shortMove(o)}</span>
                    {o.verdict ? (
                      <VerdictMark verdict={o.verdict} label={TITLES[o.verdict]} />
                    ) : (
                      <span className="nature">{t('non notée')}</span>
                    )}
                  </th>
                  <td>{pct(o.play, 0)}</td>
                  <td>{signed(o.gain / 100)}</td>
                  <td>{o.loss > 0 ? pct(o.loss) : '0'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="nature">
          {lossBasis(step, ask)}{' '}
          {ask.call > 0
            ? t('L’EV se compte à partir de « se coucher ».')
            : t('L’EV se compte à partir de maintenant.')}{' '}
          {step.table.startsWith('sng') &&
            t('Ici, c’est une part des prix, comptée en grosses blindes de départ.')}{' '}
          {ask.options.some((o) => !o.verdict) &&
            t(
              'Suivre n’est ni proposé ni noté : ce calcul estime trop mal la suite du coup après le flop.',
            )}
        </p>
        <p className="nature">
          <Basis step={step} ask={ask} />
        </p>
        {follow && chosen.next !== picked && (
          <p>{t('La main suit la solution : {a}.', { a: shortMove(played).toLowerCase() })}</p>
        )}
        {follow?.end && <p>{ending(follow)}</p>}
        {history}
        {next && main !== next && (
          <button type="button" className="bouton bouton-clair" onClick={next.run}>
            {next.label}
          </button>
        )}
        {foot}
      </Volet>
    </section>
  );
}

function summary(
  step: PuzzleStep,
  chosen: PuzzleOption,
  best: PuzzleOption,
  scale: number,
): string {
  if (chosen.verdict === 'best')
    return chosen.play < 0.995 && chosen.play > 0.005
      ? t('La solution joue ainsi {p} du temps avec cette main.', { p: pct(chosen.play, 0) })
      : t('Aucune autre action proposée ne rapporte plus.');
  // Avant le flop, le pot est trop petit pour servir de mesure : la perte se dit en blindes.
  const x =
    step.side === 'preflop' ? bb(chosen.loss * scale) : t('{x} du pot', { x: pct(chosen.loss) });
  const a = shortMove(best).toLowerCase();
  return chosen.verdict === 'ok'
    ? t('Un peu mieux : {a}. Perte : {x}.', { a, x })
    : t('Mieux : {a}. Perte : {x}.', { a, x });
}

function lossBasis(step: PuzzleStep, ask: PuzzleAsk): string {
  if (step.side === 'preflop' && ask.scale > ask.pot - ask.spare)
    return t('Perte en part de {x}, base des petits pots avant le flop.', { x: bb(ask.scale) });
  return ask.spare > 0
    ? t('Perte en part des {x} que vous pouvez gagner.', { x: bb(ask.scale) })
    : t('Perte en part du pot.');
}

function ending(p: PuzzleStep): string {
  const { end, hero, names } = p;
  const pot = bb(p.states.at(-1)!.contributed.reduce((a, b) => a + b, 0));
  if (end?.type === 'suite' && p.side === 'preflop') return t('Fin du puzzle.');
  if (end?.type === 'suite') return t('Fin du puzzle : la suite est trop incertaine.');
  const winners = end?.winners ?? [];
  if (winners.length > 1) return t('Abattage : pot de {x} partagé.', { x: pot });
  const mine = winners[0] === hero;
  const name = names[winners[0]];
  if (end?.type === 'couche')
    return mine
      ? t('L’adversaire se couche : vous gagnez {x}.', { x: pot })
      : t('Vous vous couchez : {nom} gagne {x}.', { nom: name, x: pot });
  return mine
    ? t('Abattage : vous gagnez {x}.', { x: pot })
    : t('Abattage : {nom} gagne {x}.', { nom: name, x: pot });
}

function Figures({ step, ask }: { step: PuzzleStep; ask: PuzzleAsk }) {
  const { need, equity, defend, keeps, blocks, spare } = ask;
  const calculated = t('calculé sur ces mains');
  const rows: [string, string, string][] = [];
  if (need !== undefined) rows.push([t('Équité requise pour suivre'), pct(need), needBasis(step)]);
  if (spare > 0)
    rows.push([t('Mise au-delà de votre tapis'), bb(spare), t('exact, rendue à qui l’a misée')]);
  if (equity !== undefined)
    rows.push([
      ask.rivals.length > 1
        ? t('Votre équité contre les deux ranges')
        : t('Votre équité contre cette range'),
      pct(equity),
      calculated,
    ]);
  if (defend !== undefined && defend > 0)
    rows.push([t('Défense minimale'), pct(defend, 0), t('exact, sans tenir compte des tirages')]);
  if (keeps !== undefined)
    rows.push([t('Part de vos mains qui continue'), pct(keeps, 0), t('dans la solution')]);
  if (blocks)
    rows.push([
      t('Mains que vos cartes retirent'),
      t('{a} de celles qui vous battent, {b} de celles que vous battez', {
        a: pct(blocks[0], 0),
        b: pct(blocks[1], 0),
      }),
      calculated,
    ]);
  if (!rows.length) return null;
  return (
    <dl className="donnees puzzle-chiffres">
      {rows.map(([label, value, basis]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>
            {value} <span className="nature">{basis}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Ce que chaque adversaire encore en jeu peut avoir, d'après la solution. */
function Rivals({ step, ask }: { step: PuzzleStep; ask: PuzzleAsk }) {
  const [shown, setShown] = useState(ask.rivals.length - 1);
  const rival = ask.rivals[shown];
  if (!rival)
    return (
      <p>
        {t(
          'Personne n’a encore montré d’intérêt pour ce pot : toutes les mains restent possibles.',
        )}
      </p>
    );
  const name = step.names[rival.seat];
  return (
    <div className="puzzle-range">
      <h4>{t('Range de {nom}', { nom: name })}</h4>
      {ask.rivals.length > 1 && (
        <div className="commandes" role="group" aria-label={t('Adversaire')}>
          {ask.rivals.map((r, i) => (
            <button
              key={r.seat}
              type="button"
              aria-pressed={i === shown}
              onClick={() => setShown(i)}
            >
              {step.names[r.seat]}
            </button>
          ))}
        </div>
      )}
      <RangeGrid
        label={t('Range de {nom} selon la solution', { nom: name })}
        layers={[{ range: rival.range, tone: 'fort', label: t('présente') }]}
      />
      <p className="nature">
        {t(
          '{n} combinaisons, une fois vos cartes retirées. Une case pleine marque les mains les plus présentes.',
          {
            n: num(rival.combos),
          },
        )}
      </p>
    </div>
  );
}

function Basis({ step, ask }: { step: PuzzleStep; ask: PuzzleAsk }) {
  const rake = step.rake && (
    <>
      {' '}
      {t('Cette table prélève {p} du pot, {x} au plus, dès qu’un flop est joué.', {
        p: pct(step.rake.rate, 0),
        x: bb(step.rake.cap),
      })}
    </>
  );
  if (solvedBefore(step))
    return (
      <>
        <strong>{t('Approximation.')}</strong>{' '}
        {t(
          'Lu dans une solution à deux joueurs calculée d’avance avec 39 flops représentatifs et une taille par relance. Chaque EV est connue à 0,2 bb près.',
        )}{' '}
        {step.names.length > 2 &&
          t('Les autres places se couchent, et l’ouvreur joue la range des chartes.')}
      </>
    );
  if (step.side === 'preflop')
    return (
      <>
        <strong>{t('Approximation.')}</strong>{' '}
        {jamsOnly(step)
          ? t(
              'Gains mesurés par simulation dans un jeu où l’on fait tapis ou l’on se couche, contre des stratégies apprises. Une vraie partie permet aussi une petite relance.',
            )
          : t(
              'Gains mesurés par simulation contre des stratégies apprises, sans jouer le flop carte par carte.',
            )}{' '}
        {t(
          'Aucune solution certifiée n’existe à plus de deux joueurs. Une main dont la note change d’un calcul à l’autre n’est jamais posée.',
        )}
        {rake}
      </>
    );
  if (!isRanked(step.scene))
    return (
      <>
        <strong>{t('Approximation.')}</strong>{' '}
        {t(
          'À trois joueurs, aucun équilibre n’est garanti. Deux apprentissages séparés donnent ici les mêmes notes, et changer seul de stratégie rapporterait au plus {x} du pot. Les ranges d’avant le flop sont écrites à la main.',
          { x: pct(ask.gap ?? 0, 2) },
        )}
        {rake}
      </>
    );
  return (
    <>
      <strong>{t('Solveur.')}</strong>{' '}
      {t('Équilibre à deux joueurs avec une ou deux tailles de mise. Écart mesuré : {x} du pot.', {
        x: pct(ask.gap ?? 0, 2),
      })}{' '}
      {ask.rounds
        ? t('Résolu sur cet appareil en {n} itérations.', { n: num(ask.rounds) })
        : t('Lu dans une table calculée d’avance.')}{' '}
      {t('Les ranges d’avant le flop viennent d’une approximation.')}
      {rake}
    </>
  );
}

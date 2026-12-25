# PHASE FINALE : qualification, corrections et consolidation de holdem.com
Dépôt : iantrn/holdem.com. Branche : nuit.

<quand_commencer>
NE COMMENCE CETTE PHASE QU'APRÈS AVOIR TERMINÉ LE TRAVAIL DÉJÀ EN COURS. Si une tâche, un calcul, un workflow ou un sous-agent tourne encore, ce message ne l'interrompt pas et ne le remplace pas : finis-le, vérifie son résultat, committe-le, puis seulement commence ici. Si le travail précédent ne peut pas aboutir, note pourquoi dans le journal et passe à cette phase.
</quand_commencer>

<autonomie>
Je n'interviendrai jamais. Ne pose aucune question, n'attends aucune validation, n'annonce pas de plan pour approbation, ne termine pas un tour par une proposition. Après un audit, corrige et revérifie sans t'arrêter. Si un choix reste ouvert, prends l'option la plus sûre et note-la dans docs/nuit/DECISIONS.md. Si une action est refusée, contourne sans enfreindre les limites et poursuis le reste.
Anti-boucle : après 3 tentatives différentes en échec sur un même critère, déclare-le non satisfait avec la preuve, retire ou masque ce qui n'est pas fiable, et continue.
</autonomie>

<reprise>
Tu dois pouvoir être coupé à tout instant (limite de 5 h, compaction, redémarrage) et repartir sans moi.
- Première action de la phase : enregistre ce prompt intégralement dans docs/nuit/PROMPT_FINAL.md et committe-le.
- Tiens docs/nuit/JOURNAL.md avec : phase en cours, fait, prochaine action exacte, calculs en cours et commande de reprise.
- Calculs longs : par lots reprenables, avec points de sauvegarde sur disque. Un commit après chaque étape testée.
- À chaque reprise : relis PROMPT_FINAL.md, JOURNAL.md, git status et les processus en cours. Ne recommence pas un calcul terminé et vérifié. Relance seulement ce qui manque.
- Limite de sous-agents simultanés : 5, pour ne pas épuiser le quota inutilement.
</reprise>

<priorites>
Justesse du poker, puis performance, puis propreté du code. N'annonce jamais un test ou une mesure que tu n'as pas exécuté. N'abaisse aucun seuil, n'exclus et ne désactive aucun test, pour quelque raison que ce soit.
</priorites>

<phase_A_audit_des_calculs>
Avant toute modification : dernier commit, git status, journaux de calcul lus en entier, calculs réellement terminés, résultats manquants, erreurs, tables conformes à la version actuelle du générateur. Établis aussi ce que les sessions précédentes ont réellement livré (points faibles, bot, etc.).

A1. 10 000 graines indépendantes par scénario postflop : légalité (cartes, mises, relances, tapis, historiques), pot et gains, filtres de qualité, doublons, stabilité après résolution plus longue. Un tableau par scénario : graines tentées, puzzles acceptés, taux d'acceptation, rejets (écart à l'équilibre, situation trop plate, ligne improbable, main hors range, table manquante), défauts, temps total.

A2. Classification version 3 : meilleur coup = perte d'au plus 0,5 % du pot ; acceptable = perte d'au plus 2 % et fréquence d'au moins 5 % ; erreur = le reste. Vérifie l'écart minimal de 5 % entre meilleure et pire action, les marges de la v3, le seuil de 12 % des gestes postflop et le rejet des fréquences instables. Compare avec des résolutions 10 fois plus longues : notes inchangées, améliorées, dégradées, faux meilleurs coups, fausses erreurs, % de mains touchées, pire erreur. Un accord avec le calcul initial seul ne prouve rien.
Pour tout défaut : cause, correction du moteur ou du filtre, test de régression, cas rejoués, nouvelle validation indépendante. Un scénario qui reste douteux sort du classement.

A3. Natif contre WASM : mêmes graine et version, puzzles identiques (texte, cartes, actions, fréquences, EV, notes, suite de la main). Étends npm run puzzles:compare à toutes les graines de cette qualification, pas à quelques exemples.
</phase_A_audit_des_calculs>

<phase_B_validation_independante>
B1. Kuhn (3 cartes) : l'algorithme doit retrouver la valeur -1/18 pour le premier joueur, sans comparer une constante codée en dur. Vérifie d'abord si le test existe. Si l'architecture l'empêche, explique la limite, écris le test le plus proche et ne prétends pas avoir validé Kuhn.
B2. Jeu polarisé, plusieurs tailles : part de bluffs B/(P+2B), défense minimale P/(P+B), tolérances justifiées.
B3. Règles, contre des références indépendantes du moteur : relance minimale, tapis incomplet, relance refusée, pots annexes, jetons impairs, commission et plafonds, cartes communes et privées, ICM, ordre de parole, conservation des jetons.
</phase_B_validation_independante>

<phase_C_conformite>
Matrice de conformité complète face au cahier des charges : préflop 2 à 9 joueurs ; ICM ; flop, turn, river ; 4 modes ; série 3 ou 5 minutes ; puzzle du jour ; entraînement par concept ; indice ; rejouer les erreurs ; Glicko séparé préflop et postflop ; historique rejouable ; export et import ; hors ligne ; clavier ; dès 360 px.
Postflop à 3 joueurs et plus, actuellement masqué : réexamine. Il était demandé en entraînement non classé, étiqueté "Approximation", sans prétention GTO. Ajoute-le seulement avec une méthode adaptée au multijoueur (pas les résultats heads-up recyclés), sans effet sur Glicko ni sur les statistiques certifiées. Sinon garde-le masqué, explique, et déclare l'exigence non satisfaite. Ne fabrique jamais de solution.
Ne supprime aucune fonctionnalité validée.
</phase_C_conformite>

<phase_D_qualification>
D1. Vérifie les scripts dans package.json puis lance : npm run verify, solver:test, puzzles:compare, bench:puzzles, e2e:navigateurs, et cargo fmt --check, clippy, test --release.
D2. Sur le build de production courant (vérifie que Playwright ne sert pas un ancien aperçu) : classique préflop et postflop, série, puzzle du jour, thème, correction après erreur, historique, export/import, hors ligne après première visite. Sur ordinateur, téléphone 360 px, iPad portrait et paysage ; 2, 6 et 9 joueurs quand c'est applicable.
D3. Captures réelles dans docs/puzzles/captures/ : table préflop, flop et turn, river, correction, grille 13x13, navigation, mobile, table à 9. Ouvre-les et contrôle chevauchements, textes coupés, cartes, jetons, boutons.
</phase_D_qualification>

<phase_E_maintenabilite>
Seulement quand A à D sont stables. Pas de réécriture.
- src/workers/study.ts : séparer orchestration, préflop, postflop, budget, cache, approximations, derrière une façade Study simple.
- solver/src/bin/puzzles.rs : un module par commande (génération, préflop, flops, assemblage, contrôle, audit, recompte), entrée CLI légère.
- src/workers/protocol.ts et compute.worker.ts : remplacer les unknown permissifs par des unions discriminées (tâche, entrée, sortie).
- Activer progressivement noUncheckedIndexedAccess et exactOptionalPropertyTypes, sans conversions de complaisance.
Pour chaque changement : comportement de référence, changement ciblé, tests, sorties numériques identiques avant/après, conservé seulement si le bénéfice est net. Commits séparés des corrections mathématiques. Ne découpe pas un fichier juste pour le raccourcir. Ensuite, relance la phase D.
</phase_E_maintenabilite>

<phase_F_documentation>
Mets à jour docs/puzzles/RAPPORT.md et DECISIONS.md, docs/solver/BASELINE.md, docs/nuit/RAPPORT.md, DECISIONS.md et JOURNAL.md, docs/plan/STATUS.md si obsolète. Aucun placeholder ni contradiction.
Le rapport final contient : architecture du générateur, optimisations, mesures avant/après, performances navigateurs, démarrage à froid, mémoire, poids des tables, scénarios actifs, scénarios masqués et causes, graines par scénario, rejets détaillés, validation de la classification, natif contre WASM, tests indépendants, tests d'interface, limites, commandes exactes.
Une mesure native n'est pas une mesure navigateur. WebKit simulé n'est pas un appareil Apple.
</phase_F_documentation>

<limites>
Uniquement ce dépôt. Commits locaux sur nuit. Aucun push, déploiement, GitHub Actions ni fusion avec main. Aucune dépense. Aucune suppression hors des fichiers que tu as créés. Aucune donnée temporaire de calcul dans le dépôt.
</limites>

<termine_quand>
Chaque critère est soit satisfait avec sa preuve, soit déclaré non satisfait avec sa cause : validations mathématiques, 10 000 graines par scénario, résistance aux résolutions longues, identité natif/WASM, Kuhn, règles, 4 modes en production, hors ligne, inspection visuelle, exigences restantes, aucune régression après refactorisation, npm run verify au vert, rapports cohérents. Vérifie aussi git status, l'historique, la compilation depuis un clone propre, les ressources hors ligne et la concordance fichiers générés / sources.
Termine par un bilan factuel : commit final, tests exécutés et réussis, résultats mathématiques, performances, fonctionnalités livrées, défauts corrigés, limites, exigences non satisfaites. Une compilation qui passe ne suffit pas.
</termine_quand>
<cloud>
Tu tournes dans une session cloud. Ce bloc remplace "aucun push" et "commits locaux uniquement" :
- Pousse sur la branche nuit dès que nécessaire, sans me demander : après chaque commit, avant un long calcul, avant tout risque de coupure (limite d'usage, compaction) et à la fin de chaque phase.
- Uniquement nuit. Jamais main, jamais de force push, pas de fusion, de déploiement ni de GitHub Actions.
- Si un push échoue, réessaie, note l'erreur dans le journal et continue le travail.
- Au moins toutes les 30 minutes, y compris pendant les longs calculs, mets à jour docs/nuit/JOURNAL.md (heure UTC, étape, prochaine action), committe et pousse.
- La machine peut être recréée : tout ce qui est nécessaire pour reprendre doit être sur GitHub.
- Quand la phase est finie, écris PHASE_TERMINEE en première ligne du journal et pousse.
</cloud>

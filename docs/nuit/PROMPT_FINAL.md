# Réalise les propositions de docs/plan/PROPOSITIONS.md

Dépôt iantrn/holdem.com. Autonomie totale : je n'interviens jamais, aucune question, aucune validation, aucun plan à approuver.

(Lancé avec `/autonomous-product-builder ultracode`, le 26 décembre 2026. La demande précédente est dans [PROMPT_QUALIFICATION.md](PROMPT_QUALIFICATION.md).)

<depart>
Si un travail est encore en cours, termine-le, committe et pousse avant de commencer.
Travaille sur la branche nuit, pas sur une nouvelle branche partie de main : le rapport n'est que sur nuit. Intègre d'abord main dans nuit s'il a avancé.
Enregistre ce message dans docs/nuit/PROMPT_FINAL.md, retire PHASE_TERMINEE de docs/nuit/JOURNAL.md, committe et pousse.
</depart>

<budget>
Avant tout ajout, relève le total JavaScript et CSS de 320 à 400 Ko dans docs/architecture/ARCHITECTURE.md et scripts/check-bundle.ts, et note la décision. C'est la seule limite que tu peux relever, à cette seule valeur. Le JavaScript initial reste à 130 Ko, les autres budgets ne changent pas, et chaque nouvel écran est chargé à la demande. Ce bloc l'emporte sur les règles du rapport.
</budget>

<travail>
Les trois prompts de la section 5, leurs règles communes et les fiches de l'annexe A sont le cahier des charges. Ce message l'emporte en cas de contradiction.
Ordre :

1. Étape 1 : idées 3, 1, 2.
2. Étape 2 : idées 4, 5, 6, 7.
3. Étape 3 : idées 8, 9, 10, 11, 12.

Une idée à la fois : implémentée, testée, captures regardées, committée et poussée avant la suivante. Chaque idée laisse l'application utilisable.
Avant de coder une idée, vérifie son constat et ses points marqués [S]. S'ils sont faux, adapte ou abandonne l'idée et dis pourquoi.
</travail>

<arbitrages>
Ne t'arrête jamais pour attendre ma réponse.

- Idée 1 : si moins d'un tiers des décisions postflop reçoit une note sûre, abandonne-la ainsi que la 5, garde la mesure et continue.
- Une idée qui ferait dépasser un budget : allège d'abord sans perte de fonctionnalité. Si cela ne suffit pas, reporte-la et continue avec les autres.
- Critère toujours en échec après 3 approches différentes : annule les changements de cette idée, note-la non satisfaite, continue.
- Choix ouvert : prends le plus simple et réversible, note-le dans docs/nuit/DECISIONS.md.
- Idée 12 : ne corrige une règle heuristique que si le gain se confirme sur des graines neuves et que les 50 spots relus restent justes.

</arbitrages>

<reprise>
Tu peux être coupé à tout moment (limite de 5 h, compaction, machine recréée). Tiens docs/nuit/JOURNAL.md : idée en cours, fait, prochaine action, commande de reprise. Mets-le à jour au moins toutes les 30 minutes et pousse. À la reprise, lis-le avant tout et ne refais pas ce qui est terminé.
</reprise>

<limites>
Push sur nuit dès que nécessaire. Jamais main, jamais de force push, pas de fusion, de publication, de pull request ni de GitHub Actions. Aucun test affaibli, désactivé ou supprimé. Si une fonctionnalité est déplacée ou fusionnée, ses tests la suivent.
</limites>

<termine_quand>
Chaque idée est livrée avec sa preuve, ou reportée avec sa cause. npm run verify et les tests de bout en bout passent, captures à 360 × 740 et 1440 × 900 regardées, STATUS.md et PROPOSITIONS.md à jour. Écris PHASE_TERMINEE en première ligne du journal, pousse, puis donne un tableau : idée, état, preuve, poids avant et après.
</termine_quand>

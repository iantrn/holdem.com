# Solveur de table, 2 à 9 joueurs : rapport final

Écran : « Étudier », puis « Solveur de table » (`#/etudier/table`). Les choix sont expliqués dans `DECISIONS.md`, les mesures dans `BASELINE.md`.

## Ce qui marche

| Situation | Méthode | Étiquette affichée |
|---|---|---|
| Préflop, 3 à 9 joueurs | 18 tables apprises par échantillonnage externe | Approximation, exploitabilité non mesurée |
| Préflop à 2 | Solutions tête-à-tête déjà livrées avec l'application | Approximation, exploitabilité du calcul |
| Flop à 2, dans une table | Flop résolu d'avance, situation la plus proche | Précalculé |
| Flop à 2, hors table | Calcul en direct sur une partie des turns et des rivières | Approximation |
| Turn à 2 | Calcul en direct, arbre choisi selon la vitesse de l'appareil | Résolu si tout est compté et l'écart sous 1 % du pot, sinon Approximation |
| Rivière à 2 | Calcul en direct | Résolu si l'écart est sous 1 % du pot, sinon Approximation |
| 3 joueurs après le flop | CFR sur une rue, 48 groupes de mains | Approximation sans garantie |
| 4 à 9 joueurs après le flop | Règles fondées sur l'équité tirée au sort | Heuristique |
| Straddle, tapis loin de toute table | Règles d'équité | Heuristique |

- **Chaque réponse** donne la stratégie, la méthode, l'étiquette, l'exploitabilité ou « non mesurée », le travail fait, le temps, les simplifications, l'écart avec la situation calculée, et si les cartes des joueurs couchés comptent.
- **Règles** : cash, tournoi, sit and go, spin, tête-à-tête, primes et primes progressives ; tapis inégaux ; blindes, antes, ante de grosse blinde, straddles, argent mort ; pots annexes, mise non suivie, jeton impair ; prélèvement avec plafond, rien sans flop ; ICM.
- **Le calcul tourne dans un worker**, s'arrête à l'échéance et s'abandonne dès qu'une autre question arrive.
- **Hors ligne**, les tables déjà lues servent encore. Une table jamais ouverte demande une connexion, et l'écran le dit.

## Vérifications

| Contrôle | Commande | Résultat |
|---|---|---|
| Tout : style, types, tests, build, budgets, Chromium | `npm run verify` | PASS : 504 tests unitaires, 150 tests dans Chromium, tests Rust |
| Évaluateur contre un second, 133 784 560 mains | `cargo test --release --manifest-path solver/Cargo.toml --test evaluator` | PASS |
| Règles : relance minimale, tapis incomplets, pots annexes, jeton impair, prélèvement, ICM, primes | `… --test table` | PASS |
| Kuhn vaut -1/18, exploitabilité de Leduc vers 0 | `… --test toys` | PASS |
| Abattage rapide égal à la somme naïve, rivières connues, partage en tournoi | `… --test reference` | PASS |
| Natif et WebAssembly identiques | `npm run solver:compare` | PASS, écart relatif de 5,3 × 10⁻⁸ au plus |
| Solveur dans Firefox et WebKit, hors ligne compris | `npm run e2e:navigateurs` | PASS, 32 tests |
| Délais, fluidité, mémoire | `npm run bench:table`, avec `-- --navigateur firefox`, `webkit`, `-- --bride`, `-- --seul` | PASS |
| Autres écrans de l'application | `npm run bench` | PASS |

Une relecture critique, par un agent sans contexte, a trouvé onze défauts. Tous sont corrigés, dix avec un test à eux. Le plus sérieux : un pot partagé en tournoi était mal valorisé, au point de faire coucher la meilleure main.


## Mesures par navigateur

p50 et p99 de la réponse complète, 40 questions par case, machine de 4 cœurs à 2,1 GHz :

| Spot | Chromium | Firefox | WebKit | Chromium ralenti 4,4 fois |
|---|---|---|---|---|
| Préflop à neuf | 23 ms / 42 ms | 20 ms / 35 ms | 31 ms / 48 ms | 68 ms / 131 ms |
| Flop à deux, table | 29 ms / 41 ms | 38 ms / 67 ms | 44 ms / 90 ms | 84 ms / 153 ms |
| Flop à deux, sans table | 643 ms / 669 ms | 649 ms / 667 ms | 652 ms / 683 ms | 659 ms / 697 ms |
| Turn à deux | 664 ms / 713 ms | 670 ms / 706 ms | 682 ms / 710 ms | 741 ms / 864 ms |
| Rivière à deux | 419 ms / 597 ms | 467 ms / 585 ms | 457 ms / 616 ms | 711 ms / 759 ms |
| Flop à trois | 645 ms / 666 ms | 649 ms / 667 ms | 654 ms / 675 ms | 676 ms / 707 ms |
| Turn à trois | 646 ms / 668 ms | 649 ms / 665 ms | 656 ms / 669 ms | 676 ms / 725 ms |
| Flop à quatre | 115 ms / 185 ms | 120 ms / 187 ms | 118 ms / 185 ms | 396 ms / 445 ms |

- **Le p99 reste sous la seconde partout.** La version ralentie n'est pas une mesure sur un vrai téléphone.
- Premier chargement des tables, sans réseau : 330 ms dans Chromium, 1,4 s en version ralentie.
- L'interface reste fluide : la pire image dure 42 ms dans Chromium, 56 ms dans Firefox, 100 ms dans WebKit, 119 ms en version ralentie.
- Mémoire de la page : 475 Mo au plus dans Chromium, pour un budget de 512. Non mesurée dans Firefox et WebKit.


## Tables : couverture et poids

58,6 Mo au total, pour un budget de 100. Première visite sans les tables : 1,8 Mo, pour un budget de 10.

| Préflop | Tapis, en bb | Poids |
|---|---|---|
| Cash, 9 joueurs | 40, 100, 200 | 15,7 Mo pour les 18 tables |
| Tournoi, 9 joueurs | 10, 15, 20, 30, 50, 100 | |
| Sit and go, 9 joueurs | 10, 15, 25 | |
| Spin, 3 joueurs | 10, 15, 25 | |
| Primes, 9 joueurs | 20 ; progressives 20 et 40 | |

De 4 à 8 joueurs, l'application lit la table de neuf, premiers joueurs couchés, et le dit.

| Flop à deux | Flops | Poids | Calcul |
|---|---|---|---|
| Bouton contre grosse blinde, 100 bb | 1 755 sur 1 755 | 7,2 Mo | 27 min, machine partagée |
| Bouton contre grosse blinde, pot sur-relancé, 100 bb | 1 755 sur 1 755 | 9,6 Mo | 10 min |
| Bouton contre grosse blinde, tournoi 30 bb | 1 755 sur 1 755 | 6,3 Mo | 13 min |
| Cutoff contre grosse blinde, 100 bb | 1 755 sur 1 755 | 6,2 Mo | 15 min |
| Bataille de blindes, 100 bb | 1 755 sur 1 755 | 13,7 Mo | 42 min, en deux fois |

**Temps de calcul du jeu de départ : 28 min de préflop et 88 min de flop, soit 1 h 56 sur 4 cœurs.** La fin de la bataille de blindes, demandée ensuite, a pris 19 min de plus. Il faut y ajouter 21 min perdues : un premier calcul des flops écrivait des fichiers vides, faute d'un contrôle au départ. Le programme refuse maintenant ce cas.

**Le reste** : `cd solver && cargo run --release --bin tables -- flop`, puis `npm run tables:pack`.

- Chaque autre situation : 10 à 40 minutes et 6 à 13 Mo. Une table sert rarement deux positions ou deux profondeurs. Depuis le 1er janvier 2027, 60 situations de plus sont résolues, choisies pour couvrir le plus de coups de la bibliothèque de ranges (`docs/nuit/RANGES.md`).
- Ajouter une situation demande une ligne dans `solver/src/bin/tables.rs`.


## Objectifs non atteints

| Objectif | État | Cause |
|---|---|---|
| Version multithread à mémoire partagée | Non faite | GitHub Pages ne permet pas les en-têtes nécessaires. Une équipe de workers séparés la remplace. |
| Couverture du flop | 65 situations, 90 % des coups à deux de la bibliothèque | Cinq à l'origine, 60 ajoutées le 1er janvier 2027 (`docs/nuit/RANGES.md`). Ailleurs, le flop se calcule en direct, avec 5 % d'écart médian. |
| Turn « Résolu » | Presque jamais en 700 ms sur cette machine | Un turn complet demande plusieurs secondes. L'étiquette est alors « Approximation », avec l'écart. |
| Exploitabilité du préflop à 3 joueurs et plus | Non mesurée | Aucune meilleure réponse exacte n'est calculable ici. Une réponse apprise ne gagne rien contre les tables, mais ce n'est qu'une borne basse. |
| Formules relues dans les articles | En partie | Sites fermés par le réseau. DCFR vérifié sur des extraits ; pour l'échantillonnage externe, seul le principe l'est. |
| Vrai téléphone, vrai Safari | Non mesurés | Aucun appareil disponible. |
| Turn et rivière précalculés | Non faits | Le repli est un calcul plus petit, pas une table. |

À savoir aussi :

- À trois joueurs, le calcul s'arrête à la fin de la rue et suppose un abattage : il ne voit pas les mises suivantes.
- À quatre et plus, les seuils des règles viennent du bon sens du poker, pas d'un calcul.
- Après le flop, les cartes des joueurs couchés sont ignorées.
- Une rivière « Résolue » l'est pour les ranges que donnent les rues d'avant, elles-mêmes approchées.


## Déploiement

**Aucun en-tête à configurer** pour la version livrée : elle fonctionne telle quelle sur GitHub Pages.

Une version à mémoire partagée demanderait un hébergeur qui permet ces deux en-têtes, sur la page et sur les scripts des workers :

```
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```

L'application ne charge rien d'un autre site, donc ces en-têtes ne devraient rien casser. **Ce point n'est pas testé**, et cette version n'existe pas.

Les fichiers `public/tables/*.tab` sont déjà compressés : le serveur doit les envoyer tels quels, sans `Content-Encoding`.

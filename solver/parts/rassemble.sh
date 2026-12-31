#!/bin/sh
# Session principale : reprend les tables envoyées par les autres machines, les remet dans `target/bibliotheque`,
# refait `index.json` et pousse. `python3` et les contrôles viennent après, sur toutes les tables.
set -e
cd "$(dirname "$0")/../.."
git pull -q --rebase origin nuit
for j in solver/parts/*.json; do
  [ -e "$j" ] || break
  id=$(basename "$j" .json)
  for t in public/tables/ranges/"$id"-*.tab; do gunzip -c < "$t" > "solver/target/bibliotheque/$(basename "$t")"; done
  cp "$j" solver/target/bibliotheque/
  git rm -qf "$j"
done
npm run -s ranges:pack | tail -1
git add public/tables/ranges
git diff --cached --quiet && exit 0
git commit -qm "Ranges : bibliothèque mise à jour

${SIGNATURE:-}"
git pull -q --rebase origin nuit
git push -q origin nuit

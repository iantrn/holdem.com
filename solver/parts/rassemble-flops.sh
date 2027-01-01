#!/bin/sh
# Session principale : reprend les flops envoyés par les autres machines dans `target/resolutions`, refait
# `index.json` et pousse. Une situation incomplète n'entre pas dans l'index (`scripts/pack-tables.ts`).
set -e
cd "$(dirname "$0")/../.."
git pull -q --rebase origin nuit
for t in public/tables/flop-*.tab; do
  brut="solver/target/resolutions/$(basename "$t")"
  [ -e "$brut" ] || { gunzip -c < "$t" > "$brut.recu" && mv "$brut.recu" "$brut"; }
done
npm run -s tables:pack | tail -1
git add public/tables
git diff --cached --quiet && exit 0
git commit -qm "Flops : index mis à jour

${SIGNATURE:-}"
git pull -q --rebase origin nuit
git push -q origin nuit

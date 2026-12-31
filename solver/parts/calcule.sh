#!/bin/sh
# Une part de la bibliothèque de ranges, sur une machine : `sh solver/parts/calcule.sh 1` lit `solver/parts/1.txt`.
# Deux calculs se partagent la liste. Avec ENVOI=1, chaque table finie part sur `nuit` : ses fichiers compressés dans
# `public/tables/ranges/`, son résumé dans `solver/parts/`. La session principale contrôle puis tient `index.json`.
# Relançable : une table déjà finie ou déjà sur `nuit` est passée. SIGNATURE : dernières lignes des commits.
set -u
cd "$(dirname "$0")/.." || exit 1
out=target/bibliotheque
mkdir -p $out target/resolutions
fini() { [ -e "$out/$1.json" ] || [ -e "../public/tables/ranges/$1-0.tab" ]; }

envoie() {
  # Même compression que `npm run ranges:pack`, qui réécrira ainsi des fichiers identiques.
  for t in "$out/$1"-*.tab; do
    node -e 'const f=require("fs"),z=require("zlib");f.writeFileSync(process.argv[2],z.gzipSync(f.readFileSync(process.argv[1]),{level:9}))' \
      "$t" "../public/tables/ranges/$(basename "$t")" || return 1
  done
  cp "$out/$1.json" parts/ || return 1
  git add "../public/tables/ranges/$1"-*.tab "parts/$1.json"
  git commit -qm "Ranges : table $1 calculée

${SIGNATURE:-}" -- "../public/tables/ranges/$1"-*.tab "parts/$1.json" || return 1
  for k in 1 2 3 4 5 6; do
    git pull -q --rebase origin nuit && git push -q origin HEAD:nuit && return 0
    sleep $((k * 5))
  done
  return 1
}

if [ "${2:-}" = suite ]; then
  while read -r id; do
    fini "$id" || target/release/ranges calculer --fils 4 --id "$id" >> "target/part-$3.log" 2>&1 < /dev/null
    # Aussi après une coupure : une table finie mais jamais envoyée part maintenant.
    [ -n "${ENVOI:-}" ] && [ -e "$out/$id.json" ] || continue
    (
      flock 9
      git cat-file -e "HEAD:public/tables/ranges/$id-0.tab" 2> /dev/null || envoie "$id" || echo "envoi raté : $id"
    ) 9> target/envoi.verrou >> target/envoi.log 2>&1 < /dev/null
  done < "parts/$1.txt"
  exit
fi

cargo build -q --release --bin ranges || exit 1
setsid nohup nice -n 5 sh parts/calcule.sh "$1" suite 1 > /dev/null 2>&1 < /dev/null &
# Le premier calcul d'une machine neuve prépare les équités : le second l'attend.
until [ -e target/resolutions/equites.bin ]; do sleep 5; done
sleep 5
setsid nohup nice -n 5 sh parts/calcule.sh "$1" suite 2 > /dev/null 2>&1 < /dev/null &

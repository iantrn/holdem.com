#!/bin/sh
# Une part des flops, sur une machine : `sh solver/parts/flops.sh 1` calcule les situations nommées dans
# `solver/parts/flops-1.txt`, dans l'ordre. `solver/parts/flops.txt` les décrit (`scripts/couverture-flops.ts`). Avec
# ENVOI=1, chaque situation finie part sur `nuit`, compressée, dans `public/tables/`. La session principale tient
# `index.json`. La liste est relue après chaque situation : un ajout poussé entre-temps est pris. Relançable : un
# fichier déjà fini n'est pas refait. SIGNATURE : dernières lignes des commits.
set -u
cd "$(dirname "$0")/.." || exit 1
out=target/resolutions
mkdir -p $out

envoie() {
  for t in "$out/flop-$1"-[0-9]*.tab; do
    # Même compression que `npm run tables:pack`, qui réécrira ainsi des fichiers identiques.
    node -e 'const f=require("fs"),z=require("zlib");f.writeFileSync(process.argv[2],z.gzipSync(f.readFileSync(process.argv[1]),{level:9}))' \
      "$t" "../public/tables/$(basename "$t")" || return 1
  done
  git add "../public/tables/flop-$1"-[0-9]*.tab
  git commit -qm "Flops : situation $1 résolue

${SIGNATURE:-}" -- "../public/tables/flop-$1"-[0-9]*.tab || return 1
  for k in 1 2 3 4 5 6; do
    git pull -q --rebase origin nuit && git push -q origin HEAD:nuit && return 0
    sleep $((k * 5))
  done
  return 1
}

if [ "${2:-}" = suite ]; then
  vues=" "
  while :; do
    id=""
    for x in $(cat "parts/flops-$1.txt"); do
      case "$vues" in *" $x "*) continue ;; esac
      # Le dernier fichier suffit : ceux d'une situation partent ensemble.
      [ -e "../public/tables/flop-$x-64.tab" ] || { id=$x; break; }
    done
    [ -n "$id" ] || exit 0
    # Un échec n'est pas repris en boucle : relancer le script le reprendra.
    vues="$vues$id "
    target/release/tables flop --liste parts/flops.txt --id "$id" --fils 4 >> target/flops.log 2>&1 < /dev/null
    n=0
    for k in $(seq 0 64); do [ -e "$out/flop-$id-$k.tab" ] && n=$((n + 1)); done
    [ "$n" = 65 ] || { echo "incomplet : $id ($n sur 65)" >> target/envoi.log; continue; }
    [ -n "${ENVOI:-}" ] || continue
    envoie "$id" >> target/envoi.log 2>&1 < /dev/null || echo "envoi raté : $id" >> target/envoi.log
  done
fi

cargo build -q --release --bin tables || exit 1
setsid nohup nice -n 5 sh parts/flops.sh "$1" suite > /dev/null 2>&1 < /dev/null &

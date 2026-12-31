//! Calcule la bibliothèque de ranges. `ranges` sans argument donne les commandes.

use solver::library::{Entry, Plan, checks, entries, solve, write};
use solver::ring::Ring;
use solver::showdowns::Showdowns;
use solver::vector::Field;

const HELP: &str = "\
  ranges liste               situations, et celles déjà calculées
  ranges calculer            calcule celles qui manquent dans target/bibliotheque
      --id cash-9-100        une seule situation, ou un début de nom (--id mtt-9)
      --fils 4
      --effort 1             multiplie le nombre de flops
      --graine 1
      --une                  s'arrête après une table ; code 3 s'il n'en restait pas
  Un calcul interrompu reprend à la première situation sans fichier. Deux lancements se partagent la liste.";
const OUT: &str = "target/bibliotheque";
/// Tables déjà publiées par `npm run ranges:pack` : une autre machine ne les refait pas.
const PACKED: &str = "../public/tables/ranges";

fn text(args: &[String], name: &str) -> Option<String> {
    args.iter().position(|a| a == name).and_then(|i| args.get(i + 1).cloned())
}

/// Prend une situation, sauf si un autre calcul encore vivant l'a prise.
fn take(e: &Entry) -> bool {
    let path = format!("{OUT}/{}.encours", e.id());
    let owner = std::fs::read_to_string(&path).unwrap_or_default();
    if !owner.is_empty() && std::path::Path::new(&format!("/proc/{owner}")).exists() {
        return false;
    }
    std::fs::write(path, std::process::id().to_string()).is_ok()
}

/// Une itération ne coûte rien à deux ou trois joueurs. À neuf, elle prend un quart de seconde.
fn plan(e: &Entry, effort: f64, seed: u64) -> Plan {
    let (rounds, turns, flops) = match e.players {
        // À primes, presque tout se joue à tapis : une petite relance reste si rare que sa valeur bouge avec ses
        // ranges. Des mesures rapprochées la suivent, de longues phases l'en éloignaient (0,07 bb d'écart au lieu de
        // 0,002 à trois joueurs).
        3.. if e.format.ends_with("ko") => {
            ([450, 100], 15, if e.bb > 30 && e.players > 3 { 6000.0 } else { 2500.0 })
        }
        2 => ([6000, 1600], 5, 1200.0),
        3 => ([3000, 800], 5, 1500.0),
        // Petit arbre : des itérations de plus ne coûtent rien et effacent les couchés du début.
        4 | 5 if e.bb <= 30 => ([3000, 800], 5, 2500.0),
        // À fort tapis, plusieurs centaines de lignes vont au flop.
        _ => ([450, 100], 5, if e.bb > 30 { 6000.0 } else { 2500.0 }),
    };
    Plan { rounds, turns, flops: (effort * flops) as usize, seed }
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let only = text(&args, "--id");
    let list: Vec<Entry> = entries()
        .into_iter()
        .filter(|e| {
            only.as_ref().is_none_or(|x| e.id() == *x || e.id().starts_with(&format!("{x}-")))
        })
        .collect();
    let head = |e: &Entry| format!("{OUT}/{}.json", e.id());
    let done = |e: &Entry| {
        [head(e), format!("{PACKED}/{}-0.tab", e.id())]
            .iter()
            .any(|p| std::path::Path::new(p).exists())
    };
    match args.first().map(String::as_str) {
        Some("liste") => {
            for e in &list {
                println!("{} {}", e.id(), if done(e) { "calculée" } else { "" });
            }
        }
        Some("calculer") => {
            std::fs::create_dir_all(OUT).unwrap();
            let threads = text(&args, "--fils").map_or(4, |x| x.parse().expect("--fils"));
            let effort = text(&args, "--effort").map_or(1.0, |x| x.parse().expect("--effort"));
            let seed = text(&args, "--graine").map_or(1, |x| x.parse().expect("--graine"));
            let cards = Showdowns::load("target/resolutions/equites.bin", threads);
            for e in list.iter().filter(|e| only.is_some() || !done(e)) {
                // Relu ici : l'autre calcul a pu la finir entre-temps.
                if (only.is_none() && done(e)) || !take(e) {
                    continue;
                }
                let ring = Ring::new(e.config());
                let mut f = Field::new(&ring, &cards);
                let s = solve(&mut f, &plan(e, effort, seed), threads);
                let c = checks(&f, &s);
                let (text, parts) = write(&f, &s, &c, e);
                for (k, part) in parts.iter().enumerate() {
                    std::fs::write(format!("{OUT}/{}-{k}.tab", e.id()), part).unwrap();
                }
                // En dernier : sa présence dit que la table est finie.
                std::fs::write(head(e), &text).unwrap();
                let _ = std::fs::remove_file(format!("{OUT}/{}.encours", e.id()));
                println!("{text}");
                if args.iter().any(|a| a == "--une") {
                    return;
                }
            }
            if args.iter().any(|a| a == "--une") {
                std::process::exit(3);
            }
        }
        _ => println!("{HELP}"),
    }
}

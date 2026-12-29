//! Calcule la bibliothèque de ranges. `ranges` sans argument donne les commandes.

use solver::leaves::{Effort, Method};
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
  Un calcul interrompu reprend à la première situation sans fichier. Deux lancements se partagent la liste.";
const OUT: &str = "target/bibliotheque";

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

/// Flops de toute la table. À court tapis, peu de coups voient un flop. À deux, chaque ligne pèse lourd dans les
/// gains : il en faut plus. À quatre et plus, une erreur sur une ligne rare compte peu.
fn plan(e: &Entry, effort: f64, seed: u64) -> Plan {
    let full = effort
        * match e.bb {
            ..=12 => 2500.0,
            ..=25 => 6000.0,
            _ => 9000.0,
        }
        * match e.players {
            2 => 2.0,
            3 => 1.0,
            _ => 0.6,
        };
    Plan {
        warm: 150,
        rounds: 30,
        last: 600,
        passes: 20,
        flops: [(0.6 * full) as usize, (0.4 * full) as usize],
        method: Method {
            quick: Effort { keep: [5, 2], rounds: 16 },
            fine: Effort { keep: [12, 6], rounds: 24 },
            every: 12,
        },
        seed,
    }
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
    let done = |e: &Entry| std::path::Path::new(&head(e)).exists();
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
            }
        }
        _ => println!("{HELP}"),
    }
}

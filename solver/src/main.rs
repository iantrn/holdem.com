//! Résolution en ligne de commande. `solver --aide` donne les options.

use solver::cards::{Card, card_name, parse_cards};
use solver::game::Game;
use solver::native::Solver;
use solver::range::parse_range;
use solver::tree::{Betting, Move, Rake, Sizes};
use std::time::Instant;

const HELP: &str = "\
Solveur postflop à deux joueurs.

  solver --tableau \"Qs Jh 2h\" --hors RANGE --en RANGE --pot 5.5 --tapis 97.5

  --tableau   3, 4 ou 5 cartes (couleurs s h d c)
  --hors      range du joueur hors de position : \"22+, A5s-A2s, AKo:0.5\"
  --en        range du joueur en position
  --pot       pot au début, en grosses blindes
  --tapis     tapis effectif restant, en grosses blindes
  --mises     tailles de mise en % du pot, par rue : \"33,75/75/75,150\" (défaut 50/75/75)
  --relances  tailles de relance en % du pot, par rue (défaut 60/60/60)
  --a-tapis   propose aussi le tapis partout
  --donk      permet au joueur hors de position de miser dans l'agresseur
  --prelevement part du pot prélevée, en % (défaut 0), et --plafond en grosses blindes
  --precision écart à l'équilibre visé, en % du pot (défaut 0.5)
  --max       nombre d'itérations au plus (défaut 1000)
  --fils      nombre de fils (défaut : tous les cœurs)
  --mains     détaille la première décision main par main
  --memoire   mémoire permise en Go (défaut 8)";

/// Un centième de grosse blinde, l'unité de l'application.
const BB: f32 = 100.0;

struct Args(Vec<String>);
impl Args {
    fn text(&self, name: &str) -> Option<&str> {
        let i = self.0.iter().position(|a| a.strip_prefix("--") == Some(name))?;
        self.0.get(i + 1).map(String::as_str)
    }
    fn number(&self, name: &str, default: Option<f64>) -> Result<f64, String> {
        match self.text(name) {
            Some(t) => t.parse().map_err(|_| format!("--{name} : nombre attendu.")),
            None => default.ok_or(format!("--{name} manque.")),
        }
    }
    fn needed(&self, name: &str) -> Result<&str, String> {
        self.text(name).ok_or(format!("--{name} manque."))
    }
    /// « 33,75/75/75,150 » : une liste par rue, la dernière vaut pour les suivantes.
    fn streets(&self, name: &str, default: &str) -> Result<[Vec<f32>; 3], String> {
        let lists: Result<Vec<Vec<f32>>, _> = self
            .text(name)
            .unwrap_or(default)
            .split('/')
            .map(|s| {
                s.split(',')
                    .filter(|x| !x.trim().is_empty())
                    .map(|x| x.trim().parse::<f32>().map(|v| v / 100.0))
                    .collect()
            })
            .collect();
        let lists = lists.map_err(|_| format!("--{name} : tailles non comprises."))?;
        Ok([0, 1, 2].map(|i| lists[i.min(lists.len() - 1)].clone()))
    }
}

fn main() {
    if let Err(e) = run() {
        eprintln!("{e}");
        std::process::exit(1);
    }
}

fn run() -> Result<(), String> {
    let args = Args(std::env::args().skip(1).collect());
    let flag = |name: &str| args.0.iter().any(|a| a == name);
    if args.0.is_empty() || flag("--aide") {
        println!("{HELP}");
        return Ok(());
    }
    let board = parse_cards(args.needed("tableau")?).ok_or("--tableau : cartes non comprises.")?;
    let ranges = [parse_range(args.needed("hors")?)?, parse_range(args.needed("en")?)?];
    let bets = args.streets("mises", "50/75/75")?;
    let raises = args.streets("relances", "60")?;
    let betting = Betting {
        pot: args.number("pot", None)? as f32 * BB,
        stack: args.number("tapis", None)? as f32 * BB,
        min_bet: BB,
        sizes: [0, 1].map(|_| {
            [0, 1, 2].map(|i| Sizes {
                bets: bets[i].clone(),
                raises: raises[i].clone(),
                all_in: flag("--a-tapis"),
            })
        }),
        max_raises: 4,
        all_in_from: 0.85,
        donk: flag("--donk"),
        leader: (board.len() == 3).then_some(1),
        rake: Rake {
            rate: args.number("prelevement", Some(0.0))? as f32 / 100.0,
            cap: args.number("plafond", Some(0.0))? as f32 * BB,
        },
    };
    let game = Game::new(&board, &ranges, &betting)?;
    let bytes = game.memory();
    println!(
        "{} et {} mains, {} nœuds, {:.0} Mo",
        game.hands[0].len(),
        game.hands[1].len(),
        game.tree.nodes.len(),
        bytes as f64 / 1e6
    );
    if bytes as f64 > args.number("memoire", Some(8.0))? * 1e9 {
        return Err("Trop de mémoire : retirez des tailles, ou augmentez --memoire.".into());
    }
    let cores = std::thread::available_parallelism().map_or(1, |n| n.get());
    let threads = args.number("fils", Some(cores as f64))? as usize;
    let started = Instant::now();
    let mut solver = Solver::new(game, threads);
    println!("Prêt en {:.1} s", started.elapsed().as_secs_f64());
    let started = Instant::now();
    let target = args.number("precision", Some(0.5))? / 100.0;
    let limit = args.number("max", Some(1000.0))? as u32;
    let (gap, count) = solver.run(target, limit, |i, gap| {
        println!(
            "{i:>5}  écart {:.3} % du pot  {:.1} s",
            gap * 100.0,
            started.elapsed().as_secs_f64()
        );
    });
    let values = solver.values().map(|v| v / BB as f64);
    println!(
        "Écart {:.3} % du pot en {count} itérations. Gain moyen : hors de position {:.3} bb, en position {:.3} bb",
        gap * 100.0,
        values[0],
        values[1]
    );
    let view = solver.look(&[], &[]).ok_or("Aucune décision dans cet arbre.")?;
    let hands = &solver.game.hands[view.player];
    let n = hands.len();
    let weight: f32 = view.reach[view.player].iter().sum();
    let who = ["hors de position", "en position"][view.player];
    println!("\nPremière décision, {who} :");
    for (a, m) in view.moves.iter().enumerate() {
        let part: f32 = (0..n).map(|i| view.strategy[a * n + i] * view.reach[view.player][i]).sum();
        println!("  {:<14} {:>5.1} %", name(m), part / weight * 100.0);
    }
    println!();
    for (i, h) in hands.iter().enumerate().rev().take(if flag("--mains") { n } else { 0 }) {
        let parts: Vec<String> = (0..view.moves.len())
            .map(|a| format!("{:>5.1}", view.strategy[a * n + i] * 100.0))
            .collect();
        println!("{}{}  {}", card_name(h[1] as Card), card_name(h[0]), parts.join(" "));
    }
    Ok(())
}

fn name(m: &Move) -> String {
    match m {
        Move::Fold => "se coucher".into(),
        Move::Check => "parole".into(),
        Move::Call => "suivre".into(),
        Move::Bet(x) => format!("miser {:.2} bb", x / BB),
    }
}

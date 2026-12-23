//! Temps d'une itération et de ses morceaux : `cargo run --release --example profil`.
use solver::cards::parse_cards;
use solver::game::{Game, Ranking};
use solver::native::Solver;
use solver::range::parse_range;
use solver::solve::{fold, showdown};
use solver::tree::{Betting, Kind, Rake, Sizes};
use std::time::Instant;

const OOP: &str = "22-JJ, A2s-AJs, K2s-KJs, Q4s-QJs, J6s-JTs, T6s-T9s, 96s-98s, 85s-87s, 75s-76s, 64s-65s, 53s-54s, 43s, A2o-AJo, K8o-KQo, Q9o-QJo, J9o-JTo, T8o-T9o, 98o, 87o";
const IP: &str = "22+, A2s+, K2s+, Q3s+, J5s+, T6s+, 96s+, 85s+, 75s+, 64s+, 53s+, 43s, A2o+, K7o+, Q8o+, J8o+, T8o+, 97o+, 87o";

fn main() {
    let s = Sizes { bets: vec![0.75], raises: vec![0.6], all_in: false };
    let b = Betting {
        pot: 550.0,
        stack: 9750.0,
        min_bet: 100.0,
        sizes: [[s.clone(), s.clone(), s.clone()], [s.clone(), s.clone(), s]],
        max_raises: 4,
        all_in_from: 0.85,
        donk: false,
        leader: Some(1),
        rake: Rake::default(),
    };
    let ranges = [parse_range(OOP).unwrap(), parse_range(IP).unwrap()];
    let g = Game::new(&parse_cards("Qs Jh 2h 8d 3c").unwrap(), &ranges, &b).unwrap();
    let ranking = Ranking::new(&g, &g.board);
    let mut out = vec![0.0; g.hands[0].len()];
    const N: u32 = 20_000;
    let t = Instant::now();
    for _ in 0..N {
        fold(&g, 0, &g.weights[1], 1.0, &mut out);
    }
    println!("coucher : {:.2} µs", t.elapsed().as_secs_f64() * 1e6 / N as f64);
    let t = Instant::now();
    for _ in 0..N {
        showdown(&g, 0, &ranking, &g.weights[1], 1.0, 2.0, &mut out);
    }
    println!("abattage : {:.2} µs", t.elapsed().as_secs_f64() * 1e6 / N as f64);

    let g = Game::new(&parse_cards("Qs Jh 2h 8d").unwrap(), &ranges, &b).unwrap();
    let count =
        |k: fn(&Kind) -> bool| g.tree.nodes.iter().filter(|n| n.street == 2 && k(&n.kind)).count();
    println!(
        "turn : {} cases ; par rivière : {} décisions, {} fins par abandon, {} abattages",
        g.memory() / 4,
        count(|k| matches!(k, Kind::Action { .. })),
        count(|k| matches!(k, Kind::Fold { .. })),
        count(|k| matches!(k, Kind::Showdown)),
    );
    let mut s = Solver::new(g, 1);
    let t = Instant::now();
    for _ in 0..20 {
        s.iterate();
    }
    println!("itération sur un fil : {:.1} ms", t.elapsed().as_secs_f64() * 50.0);
    for _ in 0..80 {
        s.iterate();
    }
    println!("écart après 100 itérations : {:.3} % du pot", s.exploitability() * 100.0);
}

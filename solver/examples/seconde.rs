//! Ce que coûtent les décisions de flop trouvées en une seconde : `cargo run --release --example seconde`.
//!
//! Sur chaque flop, le calcul réduit donne les décisions de flop d'un joueur. Elles sont imposées à un
//! second calcul, avec toutes les cartes, où l'adversaire et la suite du coup restent libres. La perte est
//! l'écart de gain avec le même calcul sans rien d'imposé.
//! Arguments : nombre de flops, itérations de référence, puis pour chaque réglage à comparer les turns et
//! les rivières gardés et les itérations du calcul réduit. Exemple : `8 60 10 4 42 6 3 90`.
use solver::deal::Random;
use solver::game::Game;
use solver::native::Solver;
use solver::range::parse_range;
use solver::tree::{Betting, Rake, Sizes};

const OOP: &str = "22-JJ, A2s-AJs, K2s-KJs, Q4s-QJs, J6s-JTs, T6s-T9s, 96s-98s, 85s-87s, 75s-76s, 64s-65s, 53s-54s, 43s, A2o-AJo, K8o-KQo, Q9o-QJo, J9o-JTo, T8o-T9o, 98o, 87o";
const IP: &str = "22+, A2s+, K2s+, Q4s+, J6s+, T6s+, 96s+, 85s+, 75s+, 64s+, 53s+, 43s, A2o+, K8o+, Q9o+, J9o+, T9o, 98o";

fn main() {
    let args: Vec<usize> = std::env::args().skip(1).map(|x| x.parse().unwrap()).collect();
    let (flops, full) = (args[0], args[1]);
    let trials: Vec<&[usize]> = args[2..].chunks_exact(3).collect();
    let size = |bet: f32| Sizes { bets: vec![bet], raises: vec![0.6], all_in: false };
    let street = || [size(0.33), size(0.75), size(0.75)];
    let b = Betting {
        pot: 550.0,
        stack: 9750.0,
        min_bet: 100.0,
        sizes: [street(), street()],
        max_raises: 2,
        all_in_from: 0.67,
        donk: false,
        leader: Some(1),
        rake: Rake::default(),
    };
    let ranges = [parse_range(OOP).unwrap(), parse_range(IP).unwrap()];
    let mut random = Random(7);
    let mut losses = vec![vec![]; trials.len()];
    for _ in 0..flops {
        let board = random.board()[..3].to_vec();
        let solve = |keep: Option<[usize; 2]>, count: usize, locked: Option<(&Solver, usize)>| {
            let mut game = Game::new(&board, &ranges, &b).unwrap();
            game.keep = keep;
            let mut s = Solver::new(game, 4);
            if let Some((from, who)) = locked {
                s.lock_from(from, who);
            }
            (0..count).for_each(|_| s.iterate());
            s
        };
        let free = solve(None, full, None).values();
        for (trial, losses) in trials.iter().zip(&mut losses) {
            let small = solve(Some([trial[0], trial[1]]), trial[2], None);
            let loss = [0, 1].map(|p| {
                let forced = solve(None, full, Some((&small, p))).values();
                (free[p] - forced[p]) / b.pot as f64 * 100.0
            });
            println!("{board:?} {trial:?} : {:.2} % et {:.2} % du pot", loss[0], loss[1]);
            losses.push((loss[0] + loss[1]) / 2.0);
        }
    }
    for (trial, losses) in trials.iter().zip(&losses) {
        let mean = losses.iter().sum::<f64>() / losses.len() as f64;
        let worst = losses.iter().fold(0f64, |a, b| a.max(*b));
        println!("{trial:?} : moyenne {mean:.2} %, au pire {worst:.2} %");
    }
}

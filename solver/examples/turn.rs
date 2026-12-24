//! Ce que coûtent au turn les décisions d'un calcul allégé : `cargo run --release --example turn -- 6`.
//!
//! Comme `seconde`, mais depuis le turn, pour choisir l'ordre des réglages de `TURN` dans
//! `src/workers/study.ts`. Les décisions de turn d'un joueur sont imposées à un calcul complet, avec les
//! mêmes mises au turn, toutes les rivières et des mises à la rivière. Argument : nombre de tableaux.
use solver::deal::Random;
use solver::game::Game;
use solver::native::Solver;
use solver::range::parse_range;
use solver::tree::{Betting, Kind, Rake, Sizes};

const OOP: &str = "22-JJ, A2s-AJs, K2s-KJs, Q4s-QJs, J6s-JTs, T6s-T9s, 96s-98s, 85s-87s, 75s-76s, 64s-65s, 53s-54s, 43s, A2o-AJo, K8o-KQo, Q9o-QJo, J9o-JTo, T8o-T9o, 98o, 87o";
const IP: &str = "22+, A2s+, K2s+, Q4s+, J6s+, T6s+, 96s+, 85s+, 75s+, 64s+, 53s+, 43s, A2o+, K8o+, Q9o+, J9o+, T9o, 98o";

/// Réglages : mises au turn, mises à la rivière, rivières gardées.
const TRIALS: [(&[f32], &[f32], Option<usize>); 7] = [
    (&[0.5, 1.0], &[0.75], None),
    (&[0.5, 1.0], &[0.75], Some(24)),
    (&[0.75], &[0.75], None),
    (&[0.75], &[0.75], Some(12)),
    (&[0.75], &[0.75], Some(6)),
    (&[0.5, 1.0], &[], None),
    (&[0.75], &[], None),
];
/// Itérations du calcul allégé.
const COUNTS: [usize; 4] = [12, 25, 50, 100];

fn betting(turn: &[f32], river: &[f32]) -> Betting {
    let size = |bets: &[f32]| Sizes { bets: bets.to_vec(), raises: vec![0.6], all_in: false };
    let river = if river.is_empty() {
        Sizes { bets: vec![], raises: vec![], all_in: false }
    } else {
        size(river)
    };
    let sizes = [size(&[]), size(turn), river];
    Betting {
        pot: 910.0,
        stack: 9570.0,
        min_bet: 100.0,
        sizes: [sizes.clone(), sizes],
        max_raises: 3,
        all_in_from: 0.67,
        donk: true,
        leader: Some(1),
        rake: Rake { rate: 0.05, cap: 300.0 },
    }
}

/// Décisions de turn de `who`, d'un arbre à l'autre : mêmes actions, mais pas les mêmes numéros de nœud.
fn impose(from: &mut Solver, to: &mut Solver, who: usize) {
    from.values();
    let mut todo: Vec<(usize, Vec<usize>)> = vec![(0, vec![])];
    while let Some((id, path)) = todo.pop() {
        let node = &to.game.tree.nodes[id];
        let Kind::Action { player, moves, .. } = &node.kind else { continue };
        if node.street != 1 {
            continue;
        }
        todo.extend(moves.iter().enumerate().map(|(a, m)| (m.1, [&path[..], &[a]].concat())));
        if *player == who {
            let view = from.look(&path, &[]).expect("même arbre au turn");
            to.lock(id, &view.strategy);
        }
    }
}

fn main() {
    let boards: usize = std::env::args().nth(1).map_or(6, |x| x.parse().unwrap());
    let ranges = [parse_range(OOP).unwrap(), parse_range(IP).unwrap()];
    let mut random = Random(11);
    let mut losses = vec![vec![vec![]; COUNTS.len()]; TRIALS.len()];
    let mut size = [0.0; TRIALS.len()];
    for _ in 0..boards {
        let board = random.board()[..4].to_vec();
        let mut free: Vec<(&[f32], [f64; 2])> = vec![];
        for (t, (turn, river, rivers)) in TRIALS.iter().enumerate() {
            let full = || {
                let mut game = Game::new(&board, &ranges, &betting(turn, &[0.75])).unwrap();
                game.wide = true;
                Solver::new(game, 1)
            };
            let run = |mut s: Solver| {
                (0..80).for_each(|_| s.iterate());
                s.values()
            };
            if !free.iter().any(|f| f.0 == *turn) {
                free.push((turn, run(full())));
            }
            let best = free.iter().find(|f| f.0 == *turn).unwrap().1;
            let mut game = Game::new(&board, &ranges, &betting(turn, river)).unwrap();
            game.wide = true;
            game.keep = rivers.map(|r| [0, r]);
            size[t] = game.memory() as f64 / 1e6;
            let mut small = Solver::new(game, 1);
            let mut done = 0;
            for (c, count) in COUNTS.iter().enumerate() {
                (done..*count).for_each(|_| small.iterate());
                done = *count;
                let lost: f64 = [0, 1]
                    .map(|p| {
                        let mut forced = full();
                        impose(&mut small, &mut forced, p);
                        (best[p] - run(forced)[p]) / 910.0 * 100.0
                    })
                    .iter()
                    .sum();
                losses[t][c].push(lost / 2.0);
            }
        }
        eprintln!("{board:?}");
    }
    println!("perte par joueur en part du pot, moyenne puis pire, après {COUNTS:?} itérations");
    for (t, (turn, river, rivers)) in TRIALS.iter().enumerate() {
        let row: Vec<String> = losses[t]
            .iter()
            .map(|l| {
                let mean = l.iter().sum::<f64>() / l.len() as f64;
                format!("{mean:.2} ({:.2})", l.iter().fold(0f64, |a, b| a.max(*b)))
            })
            .collect();
        println!(
            "{turn:?} puis {river:?}, {rivers:?} rivières, {:.0} Mo : {}",
            size[t],
            row.join("  ")
        );
    }
}

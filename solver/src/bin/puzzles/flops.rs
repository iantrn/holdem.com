use crate::args::Args;
use crate::files::{WORK, part};
use solver::formats::Line;
use solver::game::Game;
use solver::native::Solver;
use solver::puzzle::flop::{Head, Spot, decisions, write_flop};
use solver::puzzle::lines;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::Instant;

/// Écart visé, en part du pot, et itérations au plus : le même calcul partout, sans horloge.
const TARGET: f64 = 0.0035;

const LIMIT: u32 = 160;

pub const COUNT: usize = 50;

pub fn head(line: &Line) -> Head {
    let path = format!("{WORK}/{}.tab", line.table);
    lines::head(line, &std::fs::read(&path).unwrap_or_else(|_| panic!("{path} manque : apprendre")))
}

/// Un flop par fichier : un calcul interrompu reprend aux flops qui manquent.
pub fn run(args: &Args) {
    std::fs::create_dir_all(WORK).unwrap();
    let only = args.text("--id");
    let count = args.number("--nombre", COUNT);
    let threads = args.number("--fils", 4);
    let list = lines::lines();
    // Un flop de chaque ligne à tour de rôle : un arrêt laisse des lignes également couvertes.
    let mut jobs = vec![];
    for k in 0..count {
        for line in list.iter().filter(|l| only.as_ref().is_none_or(|x| l.id == x)) {
            let flop = lines::flops(line.id, count)[k];
            if !std::path::Path::new(&part(line.id, &flop)).exists() {
                jobs.push((line, flop));
            }
        }
    }
    let next = AtomicUsize::new(0);
    let started = Instant::now();
    std::thread::scope(|scope| {
        for _ in 0..threads {
            scope.spawn(|| {
                while let Some((line, flop)) = jobs.get(next.fetch_add(1, Ordering::Relaxed)) {
                    let at = Instant::now();
                    let (data, gap, rounds) = solve(&head(line), flop, TARGET, LIMIT);
                    let path = part(line.id, flop);
                    std::fs::write(format!("{path}.part"), &data).unwrap();
                    std::fs::rename(format!("{path}.part"), path).unwrap();
                    println!(
                        "{} {flop:?} : écart {:.3} % du pot en {rounds} itérations, {:.0} s, {} Ko ; {:.0} s depuis le début",
                        line.id,
                        gap * 100.0,
                        at.elapsed().as_secs_f64(),
                        data.len() / 1000,
                        started.elapsed().as_secs_f64()
                    );
                }
            });
        }
    });
}

pub fn solve(head: &Head, flop: &[u8; 3], target: f64, limit: u32) -> (Vec<u8>, f64, u32) {
    let game = Game::new(flop, &head.full(), &head.betting()).unwrap();
    let mut s = Solver::new(game, 1);
    let (gap, rounds) = s.run(target, limit, |_, _| {});
    s.best_values();
    let pot = head.pot;
    let spots: Vec<Spot> = decisions(&s.game.tree)
        .iter()
        .map(|path| {
            let v = s.look(path, &[]).expect("décision du flop");
            let n = s.game.hands[v.player].len();
            // Une main qui n'arrive jamais face à une main adverse compatible n'a pas de gain.
            let gain = |a: usize, i: usize| {
                let x = v.gains[a * n + i] / pot;
                if x.is_finite() { x } else { 0.0 }
            };
            let best: Vec<f32> = (0..n)
                .map(|i| (0..v.moves.len()).map(|a| gain(a, i)).fold(f32::MIN, f32::max))
                .collect();
            let loss = (0..v.moves.len() * n).map(|k| best[k % n] - gain(k / n, k % n)).collect();
            Spot { play: v.strategy, best, loss }
        })
        .collect();
    (write_flop(flop, gap as f32, &spots), gap, rounds)
}

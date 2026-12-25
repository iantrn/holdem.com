use crate::args::Args;
use solver::puzzle::bench;
use std::time::Instant;

pub fn run(_: &Args) {
    let time = |name: &str, f: &dyn Fn() -> f64| {
        let at = Instant::now();
        let x = f();
        println!("{name} : {:.1} ms, contrôle {x:.6}", at.elapsed().as_secs_f64() * 1e3);
    };
    time("évaluateur, 1 M", &|| bench::evaluator(1_000_000));
    time("abattage, 10 000", &|| bench::showdowns(10_000));
    for i in 0..3 {
        time("rivière, 100 itérations", &|| bench::solve(&bench::board(i, 5), 100));
    }
    for i in 0..3 {
        time("turn, 60 itérations", &|| bench::solve(&bench::board(i, 4), 60));
    }
}

use crate::args::Args;
use crate::control::session;
use solver::puzzle::session::{COUNT as SCENES, name};
use std::sync::atomic::{AtomicUsize, Ordering};

/// Turns et rivières recomptés main par main, sans les sommes rapides du solveur.
pub fn run(args: &Args) {
    let only = args.text("--scenario");
    let count = args.number("--graines", 200);
    let from = args.number("--depuis", 2_000_000);
    let mut bad = 0;
    for scene in 0..SCENES {
        if only.as_ref().is_some_and(|x| x != name(scene)) {
            continue;
        }
        let next = AtomicUsize::new(from);
        let rows: Vec<(usize, f32)> = std::thread::scope(|s| {
            let work = || {
                let mut session = session();
                let mut out = vec![];
                loop {
                    let seed = next.fetch_add(1, Ordering::Relaxed);
                    if seed >= from + count {
                        return out;
                    }
                    if session.open(scene, seed as u32).is_err() {
                        continue;
                    }
                    if let Some(row) = session.recount() {
                        out.push((
                            seed,
                            row.iter().map(|[a, b]| (a - b).abs()).fold(0.0, f32::max),
                        ));
                    }
                }
            };
            let all: Vec<_> = (0..args.number("--fils", 4)).map(|_| s.spawn(work)).collect();
            all.into_iter().flat_map(|h| h.join().unwrap()).collect()
        });
        let Some(worst) = rows.iter().max_by(|a, b| a.1.total_cmp(&b.1)) else { continue };
        println!(
            "{} : {} puzzles recomptés, écart le plus grand {:.5} % du pot (graine {})",
            name(scene),
            rows.len(),
            worst.1 * 100.0,
            worst.0
        );
        bad += rows.iter().filter(|r| r.1 > 2e-4 || r.1.is_nan()).count();
    }
    println!("{bad} écarts au-dessus de 0,02 % du pot");
    std::process::exit((bad > 0) as i32);
}

//! Biais d'un calcul de flop selon les turns et rivières gardées : avantage de position, range entière, en part du
//! pot, face au calcul le plus complet sur les mêmes flops. `biais <table> <flops>`.
use solver::{
    deal::TYPES,
    flop_value::Pricer,
    leaves::*,
    library::{entries, learn},
    ring::Ring,
    sampling::Rng,
    showdowns::Showdowns,
    vector::Field,
};
use std::{
    sync::atomic::{AtomicUsize, Ordering::Relaxed},
    thread,
    time::Instant,
};
fn main() {
    let a: Vec<String> = std::env::args().collect();
    let cards = Showdowns::load("target/resolutions/equites.bin", 1);
    let e = entries().into_iter().find(|e| e.id() == a[1]).unwrap();
    let ring = Ring::new(e.config());
    let mut f = Field::new(&ring, &cards);
    learn(&mut f, &mut Pricer::new(None), 1000);
    f.look();
    let list: Vec<Spot> = spots(&f, 2e-5, 0.2).into_iter().take(4).collect();
    let boards = flops(a[2].parse().unwrap(), &mut Rng::new(7));
    let how = |t, r, n| Effort { keep: [t, r], rounds: n };
    let efforts = [
        how(24, 12, 24),
        how(12, 6, 24),
        how(5, 2, 16),
        how(5, 2, 24),
        how(12, 2, 24),
        how(24, 2, 24),
        how(5, 6, 24),
        how(8, 4, 24),
        how(12, 6, 40),
        how(48, 2, 24),
    ];
    let mut base: Vec<Vec<f64>> = vec![];
    for how in efforts {
        let start = Instant::now();
        let next = AtomicUsize::new(0);
        let mut found = vec![(0, 0.0); 0];
        thread::scope(|s| {
            let w: Vec<_> = (0..4)
                .map(|_| {
                    s.spawn(|| {
                        let mut out = vec![];
                        loop {
                            let i = next.fetch_add(1, Relaxed);
                            if i >= list.len() * boards.len() {
                                return out;
                            }
                            let x = solve(
                                &f,
                                &list[i % list.len()],
                                &boards[i / list.len()],
                                (i as f32 * 0.618).fract(),
                                how,
                            );
                            out.push((i, x[1][TYPES][0] / x[1][TYPES][1].max(1e-9)));
                        }
                    })
                })
                .collect();
            w.into_iter().for_each(|w| found.extend(w.join().unwrap()));
        });
        found.sort_by_key(|x| x.0);
        let by: Vec<Vec<f64>> = (0..list.len())
            .map(|l| found.iter().filter(|x| x.0 % list.len() == l).map(|x| x.1).collect())
            .collect();
        if base.is_empty() {
            base = by.clone();
        }
        let text: Vec<String> = (0..list.len())
            .map(|l| {
                let n = boards.len() as f64;
                let d: Vec<f64> = by[l].iter().zip(&base[l]).map(|(x, y)| x - y).collect();
                let m = d.iter().sum::<f64>() / n;
                let v = d.iter().map(|x| (x - m).powi(2)).sum::<f64>() / n;
                format!("{:.3} ({:+.3} ±{:.3})", by[l].iter().sum::<f64>() / n, m, (v / n).sqrt())
            })
            .collect();
        println!(
            "{:?} {} : {:.0} s : {}",
            how.keep,
            how.rounds,
            start.elapsed().as_secs_f64(),
            text.join("  ")
        );
    }
}

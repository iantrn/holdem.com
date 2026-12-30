//! L'équité de la range sur un flop explique-t-elle le hasard de la valeur mesurée ?
//! `cargo run --release --example temoin -- spin-3-25` : variance d'une moyenne de 60 flops tirés par genre.
use solver::deal::TYPES;
use solver::flop_value::Pricer;
use solver::leaves::{FINE, QUICK, flops, split, spots};
use solver::library::{entries, learn};
use solver::ring::Ring;
use solver::sampling::Rng;
use solver::showdowns::Showdowns;
use solver::vector::Field;
use std::sync::Mutex;

const SETS: usize = 24;
const SIZE: usize = 60;
fn main() {
    let id = std::env::args().nth(1).unwrap();
    let cards = Showdowns::load("target/resolutions/equites.bin", 4);
    let e = entries().into_iter().find(|e| e.id() == id).unwrap();
    let ring = Ring::new(e.config());
    let mut f = Field::new(&ring, &cards);
    let mut price = Pricer::new(None);
    learn(&mut f, &mut price, 600);
    f.look();
    let list = spots(&f, 2e-5, 0.2);
    for s in list.iter().take(4) {
        for (name, how, sets) in [("vite", QUICK, SETS), ("fin", FINE, 0)] {
            if sets == 0 {
                continue;
            }
            let jobs: Vec<_> = (0..sets)
                .flat_map(|k| {
                    flops(SIZE, &mut Rng::new(77 + k as u64)).into_iter().map(move |x| (k, x))
                })
                .collect();
            let all = Mutex::new(vec![]);
            std::thread::scope(|t| {
                for w in 0..4 {
                    let (jobs, all, f) = (&jobs, &all, &f);
                    t.spawn(move || {
                        for (n, (k, x)) in jobs.iter().enumerate().skip(w).step_by(4) {
                            let r = split(f, s, x, (n as f32 * 0.618034).fract(), how);
                            all.lock().unwrap().push((*k, r));
                        }
                    });
                }
            });
            let all = all.into_inner().unwrap();
            // Par case : écart, puis équité de la range et de la main, chacun centré ; moindres carrés.
            let report = |p: usize, t: usize| -> [f64; 4] {
                let rows: Vec<(usize, f64, [f64; 2])> = all
                    .iter()
                    .filter(|(_, r)| r[0][p][t][1] > 0.0)
                    .map(|(k, r)| {
                        let q = |u: usize| r[1][p][u][0] / r[1][p][u][1].max(1e-12);
                        (*k, r[0][p][t][0] / r[0][p][t][1], [q(TYPES), q(t)])
                    })
                    .collect();
                let n = rows.len() as f64;
                let my = rows.iter().map(|r| r.1).sum::<f64>() / n;
                let mx = [0, 1].map(|i| rows.iter().map(|r| r.2[i]).sum::<f64>() / n);
                let c = |a: &dyn Fn(&(usize, f64, [f64; 2])) -> f64,
                         b: &dyn Fn(&(usize, f64, [f64; 2])) -> f64| {
                    rows.iter().map(|r| a(r) * b(r)).sum::<f64>()
                };
                let y = |r: &(usize, f64, [f64; 2])| r.1 - my;
                let x0 = |r: &(usize, f64, [f64; 2])| r.2[0] - mx[0];
                let x1 = |r: &(usize, f64, [f64; 2])| r.2[1] - mx[1];
                let b0 = c(&y, &x0) / c(&x0, &x0);
                let b1 = c(&y, &x1) / c(&x1, &x1);
                let d = c(&x0, &x0) * c(&x1, &x1) - c(&x0, &x1).powi(2);
                let both = if t == TYPES || d < 1e-9 {
                    [b0, 0.0]
                } else {
                    [
                        (c(&y, &x0) * c(&x1, &x1) - c(&y, &x1) * c(&x0, &x1)) / d,
                        (c(&y, &x1) * c(&x0, &x0) - c(&y, &x0) * c(&x0, &x1)) / d,
                    ]
                };
                let var = |b: [f64; 2]| {
                    (0..sets)
                        .map(|k| {
                            let l: Vec<f64> = rows
                                .iter()
                                .filter(|r| r.0 == k)
                                .map(|r| y(r) - b[0] * x0(r) - b[1] * x1(r))
                                .collect();
                            (l.iter().sum::<f64>() / l.len().max(1) as f64).powi(2)
                        })
                        .sum::<f64>()
                        / sets as f64
                };
                [var([0.0, 0.0]), var([b0, 0.0]), var([0.0, b1]), var(both)]
            };
            for p in 0..2 {
                let r = report(p, TYPES);
                let mut h = [0.0; 4];
                let mut w = 0.0;
                for t in 0..TYPES {
                    let c = (s.ranges[p].0[t] * cards.combos.0[t]) as f64;
                    if c > 0.05 {
                        let x = report(p, t);
                        (0..4).for_each(|i| h[i] += c * x[i]);
                        w += c;
                    }
                }
                println!(
                    "{name} pot {} joueur {p} : range {:.4} -> {:.4} ; mains {:.4} -> range {:.4}, main {:.4}, deux {:.4}",
                    s.pot,
                    r[0].sqrt(),
                    r[1].sqrt(),
                    (h[0] / w).sqrt(),
                    (h[1] / w).sqrt(),
                    (h[2] / w).sqrt(),
                    (h[3] / w).sqrt()
                );
            }
        }
    }
}

//! Une fois retirée la part qu'explique l'équité, que reste-t-il du hasard d'un flop ?
//! `cargo run --release --example temoin -- spin-3-25 4` : pente, puis variance par ligne, en part du pot.
use solver::deal::TYPES;
use solver::flop_value::Pricer;
use solver::leaves::{FINE, flops, split, spots};
use solver::library::{entries, learn};
use solver::ring::Ring;
use solver::sampling::Rng;
use solver::showdowns::Showdowns;
use solver::vector::Field;
use std::sync::Mutex;

const SETS: usize = 6;
const SIZE: usize = 24;

fn main() {
    let id = std::env::args().nth(1).unwrap();
    let count = std::env::args().nth(2).unwrap().parse().unwrap();
    let cards = Showdowns::load("target/resolutions/equites.bin", 4);
    let e = entries().into_iter().find(|e| e.id() == id).unwrap();
    let ring = Ring::new(e.config());
    let mut f = Field::new(&ring, &cards);
    learn(&mut f, &mut Pricer::new(None), 600);
    f.look();
    println!("{id}");
    for s in spots(&f, 2e-5, 0.2).iter().take(count) {
        let jobs: Vec<_> = (0..SETS)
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
                        let r = split(f, s, x, (n as f32 * 0.618_034).fract(), FINE);
                        all.lock().unwrap().push((*k, r));
                    }
                });
            }
        });
        let all = all.into_inner().unwrap();
        for p in 0..2 {
            // Par main : écart et équité, centrés. Pente commune à toutes les mains, puis à la range entière.
            let list = |t: usize| -> Vec<(usize, f64, f64)> {
                let on = all.iter().filter(|(_, r)| r[0][p][t][1] > 0.0);
                on.map(|(k, r)| (*k, r[0][p][t][0] / r[0][p][t][1], r[1][p][t][0] / r[1][p][t][1]))
                    .collect()
            };
            let middle = |l: Vec<(usize, f64, f64)>| -> Vec<(usize, f64, f64)> {
                let n = l.len().max(1) as f64;
                let (a, b) = l.iter().fold((0.0, 0.0), |(a, b), x| (a + x.1 / n, b + x.2 / n));
                l.into_iter().map(|(k, y, x)| (k, y - a, x - b)).collect()
            };
            let slope = |l: &[(usize, f64, f64)]| {
                let c = |g: &dyn Fn(&(usize, f64, f64)) -> f64| l.iter().map(g).sum::<f64>();
                [c(&|r| r.1 * r.2), c(&|r| r.2 * r.2)]
            };
            let weight = |t: usize| (s.ranges[p].0[t] * cards.combos.0[t]) as f64;
            let hands: Vec<_> = (0..TYPES)
                .filter(|t| weight(*t) > 0.0)
                .map(|t| (weight(t), middle(list(t))))
                .collect();
            let [a, b] = hands.iter().fold([0.0; 2], |[a, b], (w, l)| {
                let [x, y] = slope(l);
                [a + w * x, b + w * y]
            });
            let one = a / b;
            let range = middle(list(TYPES));
            let [a, b] = slope(&range);
            let level = a / b;
            // Variance d'un flop au hasard, puis d'un flop tiré par genre.
            let var = |l: &[(usize, f64, f64)], b: f64| {
                let e = |r: &(usize, f64, f64)| r.1 - b * r.2;
                let plain = l.iter().map(|r| e(r).powi(2)).sum::<f64>() / l.len() as f64;
                let calm = (0..SETS)
                    .map(|k| {
                        let x: Vec<f64> = l.iter().filter(|r| r.0 == k).map(e).collect();
                        (x.iter().sum::<f64>()).powi(2) / x.len().max(1) as f64
                    })
                    .sum::<f64>()
                    / (SETS - 1) as f64;
                [plain, calm]
            };
            let mean = |b: f64| {
                let w: f64 = hands.iter().map(|h| h.0).sum();
                hands
                    .iter()
                    .map(|(w, l)| var(l, b).map(|x| w * x))
                    .fold([0.0; 2], |a, x| [a[0] + x[0], a[1] + x[1]])
                    .map(|x| x / w)
            };
            println!(
                "pot {:5} tapis {:5} joueur {p} : pente main {one:+.2}, range {level:+.2} ; écart type main {:.3?} -> {:.3?} ; range {:.4?} -> main {:.4?}, range {:.4?}",
                s.pot,
                ring.ends[s.end].hand.stacks[s.seats[0]],
                mean(0.0).map(f64::sqrt),
                mean(one).map(f64::sqrt),
                var(&range, 0.0).map(f64::sqrt),
                var(&range, one).map(f64::sqrt),
                var(&range, level).map(f64::sqrt)
            );
        }
    }
}

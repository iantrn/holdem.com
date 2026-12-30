//! Précision de la valeur des flops : apprend une table, mesure ses lignes deux fois sur des flops différents, puis
//! compare à la seconde mesure ce qu'annoncent le réseau, la première mesure, et les deux ensemble.
//!
//! `cargo run --release --example bruit -- cash-9-100 600` : flops par mesure.

use solver::deal::TYPES;
use solver::flop_value::{Pricer, sum};
use solver::leaves::{Measure, measure, shares, spots};
use solver::library::{entries, learn};
use solver::ring::Ring;
use solver::showdowns::{Row, Showdowns};
use solver::vector::Field;

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let [id, flops] = args.as_slice() else { panic!("table, flops") };
    let cards = Showdowns::load("target/resolutions/equites.bin", 4);
    let entry = entries().into_iter().find(|e| e.id() == *id).expect("table inconnue");
    let ring = Ring::new(entry.config());
    let mut f = Field::new(&ring, &cards);
    let mut price = Pricer::new(None);
    learn(&mut f, &mut price, 600);
    f.look();
    let list = spots(&f, 2e-5, 0.2);
    let counts = shares(&list, flops.parse().unwrap(), 2.0, 1);
    let [first, second] = [0, 1].map(|k| measure(&f, &list, &counts, 4, (k + 9) << 50));
    // Par ligne : écart entre les deux mesures, en multiples de l'erreur annoncée ; puis erreur au carré de ce
    // qu'annoncent le réseau, la mesure et les deux ensemble, sans la variance de la seconde mesure.
    let mut ratio = [[0.0f64; 2]; 2];
    let (mut lost, mut total) = ([[0.0f64; 2]; 3], 0.0);
    for (k, s) in list.iter().enumerate() {
        let (a, b, guess) = (first[k].cells(), second[k].cells(), price.guess(&f, s).whole());
        let more = Measure::smooth(&first[k].clone().less(&guess));
        for p in 0..2 {
            let mass = |t: usize| (s.ranges[p].0[t] * cards.combos.0[t]) as f64;
            let whole: f64 = (0..TYPES).map(mass).sum();
            let weight = s.stake as f64;
            total += weight;
            let error = |x: &[f64; 3]| x[2] / x[1];
            let mut raw = Row::of(0.0);
            (0..TYPES).for_each(|t| raw.0[t] = a[p].0[t][0] as f32);
            if counts[k] >= 10 {
                ratio[1][0] += (a[p].1[0] - b[p].1[0]).powi(2);
                ratio[1][1] += error(&a[p].1) + error(&b[p].1);
            }
            for (n, said) in [guess[p], raw, sum(&guess[p], &more[p])].iter().enumerate() {
                let mut level = 0.0;
                for t in 0..TYPES {
                    let (x, y) = (&a[p].0[t], &b[p].0[t]);
                    level += mass(t) / whole * said.0[t] as f64;
                    if x[1] >= 4.0 && y[1] >= 4.0 {
                        if n == 0 {
                            ratio[0][0] += mass(t) / whole * (x[0] - y[0]).powi(2);
                            ratio[0][1] += mass(t) / whole * (error(x) + error(y));
                        }
                        let far = (said.0[t] as f64 - y[0]).powi(2) - 0.55 * error(y);
                        lost[n][0] += mass(t) / whole * weight * far;
                    }
                }
                let far = (level - b[p].1[0]).powi(2) - 0.5 * error(&b[p].1);
                lost[n][1] += weight * far;
            }
        }
        if k < 6 {
            println!(
                "pot {} : {} flops, range {:+.4?} puis {:+.4?}, réseau {:+.4?}",
                s.pot,
                counts[k],
                [a[0].1[0], a[1].1[0]],
                [b[0].1[0], b[1].1[0]],
                [0, 1].map(|p| {
                    let mass = |t: usize| s.ranges[p].0[t] * cards.combos.0[t];
                    let whole: f32 = (0..TYPES).map(mass).sum();
                    (0..TYPES).map(|t| mass(t) / whole * guess[p].0[t]).sum::<f32>()
                })
            );
        }
    }
    println!(
        "variance réelle, part de l'annoncée : main, range {:.2?}",
        ratio.map(|x| x[0] / x[1])
    );
    println!("{:24} {:>8} {:>8}", "erreur, part du pot", "main", "range");
    for (n, name) in ["réseau", "mesure", "réseau et mesure"].iter().enumerate() {
        let root = |x: f64| x.signum() * (x.abs() / total).sqrt();
        println!("  {name:22} {:>8.4} {:>8.4}", root(lost[n][0]), root(lost[n][1]));
    }
}

//! Précision de la valeur des flops : apprend une table, mesure ses lignes deux fois sur des flops différents, puis
//! compare à la seconde mesure ce qu'annoncent le réseau, la première mesure, et les deux ensemble.
//!
//! `cargo run --release --example bruit -- cash-9-100 6000` : flops par mesure.

use solver::deal::TYPES;
use solver::flop_value::{Pricer, sum};
use solver::leaves::{CALM, SPREAD, measure, shares, spots};
use solver::library::{Plan, entries, solve};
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
    solve(&mut f, &Plan { rounds: [300, 100], turns: 1, flops: 10, seed: 5 }, 4);
    let list = spots(&f, 2e-5, 0.2);
    let counts = shares(&list, flops.parse().unwrap(), 4);
    let [first, second] = [0, 1].map(|k| measure(&f, &list, &counts, 4, (k + 9) << 50));
    let mut price = Pricer::new(None);
    // Erreur au carré, sans la variance de la seconde mesure : main par main, puis sur la range entière.
    let mut lost = [[[0.0f64; 2]; 4]; 2];
    let mut total = [0.0; 2];
    // Variance réelle face à celle que donnerait un tirage au hasard : les flops, tirés par genre, varient moins.
    let mut true_ = [[0.0f64; 2]; 4];
    for (k, s) in list.iter().enumerate() {
        let (a, b, guess) = (&first[k][0], &second[k][0], price.guess(&f, s));
        let more = a.clone().less(&guess.quick, &s.ranges, &cards.combos).smooth(SPREAD[0]);
        let group = (k >= 30) as usize;
        for p in 0..2 {
            let n = [10, 40, 150].iter().filter(|x| counts[k] >= **x).count();
            for t in 0..TYPES {
                let ([x, w, v], [y, u, z]) = (a.cells()[p][t], b.cells()[p][t]);
                if w > 0.0 && u > 0.0 {
                    let part = (s.ranges[p].0[t] * cards.combos.0[t]) as f64;
                    true_[n][0] += part * (x / w - y / u).powi(2);
                    true_[n][1] += part * (v / w.powi(2) + z / u.powi(2));
                }
            }
            let mut raw = Row::of(0.0);
            (0..TYPES).for_each(|t| {
                raw.0[t] = (a.cells()[p][t][0] / a.cells()[p][t][1].max(1e-9)) as f32
            });
            let says = [Row::of(0.0), guess.quick[p], raw, sum(&guess.quick[p], &more[p])];
            let whole: f64 =
                (0..TYPES).map(|t| (s.ranges[p].0[t] * cards.combos.0[t]) as f64).sum();
            total[group] += s.stake as f64 * s.pot as f64;
            for (n, said) in says.iter().enumerate() {
                let mut level = 0.0;
                for t in 0..TYPES {
                    let [sum, weight, square] = b.cells()[p][t];
                    let w = (s.ranges[p].0[t] * cards.combos.0[t]) as f64 / whole;
                    level += w * said.0[t] as f64;
                    if weight > 0.0 {
                        let far = (said.0[t] as f64 - sum / weight).powi(2)
                            - CALM * square / weight.powi(2);
                        lost[group][n][0] += w * s.stake as f64 * s.pot as f64 * far;
                    }
                }
                let [sum, weight, square] = b.cells()[p][TYPES];
                let far = (level - sum / weight).powi(2) - CALM * square / weight.powi(2);
                lost[group][n][1] += s.stake as f64 * s.pot as f64 * far;
            }
        }
    }
    println!(
        "variance réelle, moins de 10, 40, 150 flops et plus : {:.2?}",
        true_.map(|x| x[0] / x[1])
    );
    println!("{:24} {:>8} {:>8}", "erreur, part du pot", "main", "range");
    for (g, group) in ["30 lignes principales", "les autres"].iter().enumerate() {
        println!("{group}");
        for (n, name) in ["équité seule", "réseau", "mesure", "réseau et mesure"].iter().enumerate()
        {
            let root = |x: f64| x.signum() * (x.abs() / total[g].max(1e-30)).sqrt();
            println!("  {name:22} {:>8.4} {:>8.4}", root(lost[g][n][0]), root(lost[g][n][1]));
        }
    }
}

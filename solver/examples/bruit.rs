//! Précision des mesures de flops : apprend une table, mesure ses lignes deux fois sur des flops différents,
//! puis compare ce que la première mesure annonce à ce que la seconde trouve, avant et après mise en commun.
//!
//! `cargo run --release --example bruit -- cash-9-100 3000 6000` : flops pour apprendre, puis par mesure.

use solver::deal::TYPES;
use solver::leaves::{CELLS, Effort, Known, Measure, Method, Spot, measure, spots};
use solver::library::{Plan, entries, solve};
use solver::ring::Ring;
use solver::sampling::Rng;
use solver::showdowns::Showdowns;
use solver::vector::Field;

/// Mesure et variance d'une case.
fn cell([sum, weight, square]: &[f64; 3]) -> Option<[f64; 2]> {
    (*weight > 0.0).then(|| [sum / weight, square / weight.powi(2)])
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let [id, learn, test] = args.as_slice() else { panic!("table, flops, flops") };
    let cards = Showdowns::load("target/resolutions/equites.bin", 4);
    let entry = entries().into_iter().find(|e| e.id() == *id).expect("table inconnue");
    let ring = Ring::new(entry.config());
    let mut f = Field::new(&ring, &cards);
    let method = Method {
        quick: Effort { keep: [5, 2], rounds: 16 },
        fine: Effort { keep: [12, 6], rounds: 24 },
        every: 12,
    };
    let flops = [learn.parse().unwrap(), 100];
    solve(&mut f, &Plan { warm: 150, rounds: 15, passes: 40, flops, method, seed: 5 }, 4);
    let list = spots(&f, 2e-5, 0.2);
    let [first, second] = [0, 1].map(|k| {
        let mut known = Known::default();
        let mut rng = Rng::new(77 + k);
        let (some, counts) = known.shares(&list, test.parse().unwrap(), 4, &mut rng);
        measure(&f, &mut known, &some, &counts, 0.0, method, 4, (k + 9) << 50);
        // Seules les mesures des lignes comptent ici : la correction fine est la même pour les deux.
        known.fixes.clear();
        known
    });
    first.apply(&mut f, &list);
    println!("{:28} {:>8} {:>8} {:>10} {:>10}", "erreur, part du pot", "brute", "commune", "range b.", "range c.");
    let part = |name: &str, list: &[Spot]| {
        // Brute puis commune ; mains puis range entière. La variance de la seconde mesure est retirée.
        let (mut sum, mut total) = ([[0.0; 2]; 2], [0.0; 2]);
        for s in list {
            let (Some(a), Some(b)) = (first.lines.get(&s.end), second.lines.get(&s.end)) else {
                continue;
            };
            let alive = &ring.ends[s.end].hand;
            for p in 0..2 {
                let place = (0..entry.players)
                    .filter(|i| !alive.folded[*i])
                    .position(|i| i == s.seats[p])
                    .unwrap();
                let row = |m: &Measure, t: usize| cell(&m.cells()[p][t]);
                let whole: f32 = (0..TYPES).map(|t| s.ranges[p].0[t] * cards.combos.0[t]).sum();
                let mut level = 0.0;
                for t in 0..TYPES {
                    let w = (s.ranges[p].0[t] * cards.combos.0[t] / whole) as f64;
                    let said = f.ends[s.end].extra[place].0[t] as f64;
                    level += w * said;
                    if let (Some([x, _]), Some([y, v])) = (row(a, t), row(b, t)) {
                        let w = w * s.stake as f64 * s.pot as f64;
                        sum[0][0] += w * ((x - y).powi(2) - v);
                        sum[1][0] += w * ((said - y).powi(2) - v);
                        total[0] += w;
                    }
                }
                if let (Some([x, _]), Some([y, v])) = (row(a, CELLS - 1), row(b, CELLS - 1)) {
                    let w = s.stake as f64 * s.pot as f64;
                    sum[0][1] += w * ((x - y).powi(2) - v);
                    sum[1][1] += w * ((level - y).powi(2) - v);
                    total[1] += w;
                }
            }
        }
        let root = |how: usize, what: usize| {
            let x: f64 = sum[how][what] / total[what];
            x.signum() * x.abs().sqrt()
        };
        println!(
            "{name:28} {:>8.4} {:>8.4} {:>10.4} {:>10.4}",
            root(0, 0),
            root(1, 0),
            root(0, 1),
            root(1, 1)
        );
    };
    part("toutes les lignes", &list);
    part("30 lignes principales", &list[..list.len().min(30)]);
    part("les autres", &list[list.len().min(30)..]);
}

//! Exemples pour le réseau qui prédit la valeur d'un flop (`flop_value`). Sans argument, donne les commandes.

use solver::deal::TYPES;
use solver::flop_value::{Pricer, WIDTHS, density, disturb, facts, width};
use solver::leaves::{FINE, Found, QUICK, Spot, flops, solve, spots};
use solver::library::Entry;
use solver::ring::Ring;
use solver::sampling::Rng;
use solver::showdowns::Showdowns;
use solver::vector::Field;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Instant;

const HELP: &str = "\
  valeurs exemples           lignes tirées de tables au hasard, résolues sur de vrais flops
      --graine 1             première table ; une table déjà écrite dans target/exemples est sautée
      --tables 1000
      --fils 4
  Puis : python3 apprentissage/valeurs.py";
const OUT: &str = "target/exemples";
/// Lignes par table et par moment de l'apprentissage ; flops rapides par ligne ; une ligne sur `RARELY` est aussi
/// résolue finement sur un flop. Dans une table, peu de lignes sont mesurées finement : les autres dépendent du réseau.
const LINES: usize = 15;
const FLOPS: usize = 4;
const RARELY: usize = 1;

fn number(name: &str, usual: u64) -> u64 {
    let args: Vec<String> = std::env::args().collect();
    args.iter()
        .position(|a| a == name)
        .and_then(|i| args.get(i + 1))
        .map_or(usual, |x| x.parse().expect("nombre attendu"))
}

/// Une table au hasard : format, joueurs, tapis de 5 à 220 grosses blindes.
fn table(rng: &mut Rng) -> Entry {
    let format = ["cash", "cash", "mtt", "mtt", "spin", "sng", "pko", "ko"][rng.below(8)];
    let players = match format {
        "spin" => 2 + rng.below(2),
        "sng" => 3 + rng.below(4),
        _ => [2, 2, 3, 4, 5, 6, 6, 9][rng.below(8)],
    };
    let (low, high) = match format {
        "cash" => (15f32, 220f32),
        "mtt" => (6.0, 110.0),
        _ => (5.0, 65.0),
    };
    let bb = (low.ln() + rng.unit() * (high / low).ln()).exp().round() as i64;
    Entry { format, players, bb }
}

fn write(out: &mut Vec<u8>, f: &Field, spot: &Spot, quick: &Found, fine: &Found) {
    let mut put = |x: f32| out.extend(x.to_le_bytes());
    let mut facts = facts(f.ring, spot.end, spot.seats);
    (0..2).for_each(|p| facts[WIDTHS + p] = width(&spot.ranges[p], &f.cards.combos));
    facts.into_iter().for_each(&mut put);
    for r in &spot.ranges {
        density(r, &f.cards.combos).0[..TYPES].iter().for_each(|x| put(*x));
    }
    for found in [quick, fine] {
        for k in 0..2 {
            found.iter().for_each(|p| p[..TYPES].iter().for_each(|x| put(x[k] as f32)));
        }
    }
}

fn examples(cards: &Showdowns, seed: u64) -> Vec<u8> {
    let mut rng = Rng::new(seed.wrapping_mul(0x9e37_79b9_7f4a_7c15) | 1);
    let ring = Ring::new(table(&mut rng).config());
    let mut f = Field::new(&ring, cards);
    let mut price = Pricer::new(None);
    let mut out = vec![];
    // Des ranges moyennes, et d'autres telles qu'une itération les joue : le réseau sert aussi pendant l'apprentissage.
    for (rounds, settled) in [(20, true), (40, false), (100, true), (7, false)] {
        for k in 0..rounds {
            // Les réseaux déjà appris rapprochent ces tables de celles qu'ils serviront à calculer.
            if k % 10 == 0 {
                f.settle();
                price.run(&mut f, 1e-6, 0.2);
                f.resume();
            }
            f.iterate();
        }
        if settled {
            f.settle();
        }
        f.gaps();
        let mut list = spots(&f, 1e-6, 0.2);
        // Une ligne importante a plus de chances d'être prise, sans écarter les autres.
        let size = |s: &Spot| s.stake.powf(0.3);
        let mut total: f32 = list.iter().map(size).sum();
        for _ in 0..LINES.min(list.len()) {
            let mut x = rng.unit() * total;
            let i = list.iter().position(|s| {
                x -= size(s);
                x <= 0.0
            });
            let mut spot = list.swap_remove(i.unwrap_or(0));
            total -= size(&spot);
            spot.ranges.iter_mut().for_each(|r| disturb(r, &mut rng));
            let mut quick: Found = [[[0.0; 2]; TYPES + 1]; 2];
            let mut fine = quick;
            let far = rng.below(RARELY * FLOPS);
            for (k, flop) in flops(FLOPS, &mut rng).iter().enumerate() {
                let shift = rng.unit();
                let one = solve(&f, &spot, flop, shift, QUICK);
                let add = |to: &mut Found, x: &Found, by: f64, weight: f64| {
                    for (a, b) in to.iter_mut().flatten().zip(x.iter().flatten()) {
                        *a = [a[0] + by * b[0], a[1] + weight * b[1]];
                    }
                };
                add(&mut quick, &one, 1.0, 1.0);
                if k == far {
                    add(&mut fine, &solve(&f, &spot, flop, shift, FINE), 1.0, 1.0);
                    add(&mut fine, &one, -1.0, 0.0);
                }
            }
            write(&mut out, &f, &spot, &quick, &fine);
        }
        f.resume();
    }
    out
}

fn main() {
    if std::env::args().nth(1).as_deref() != Some("exemples") {
        return println!("{HELP}");
    }
    let (first, count) = (number("--graine", 1), number("--tables", 1000));
    let threads = number("--fils", 4);
    let cards = Showdowns::load("target/resolutions/equites.bin", threads as usize);
    std::fs::create_dir_all(OUT).unwrap();
    let next = AtomicU64::new(first);
    let started = Instant::now();
    std::thread::scope(|s| {
        for _ in 0..threads {
            s.spawn(|| {
                loop {
                    let seed = next.fetch_add(1, Ordering::Relaxed);
                    if seed >= first + count {
                        break;
                    }
                    let path = format!("{OUT}/{seed}.bin");
                    if std::path::Path::new(&path).exists() {
                        continue;
                    }
                    std::fs::write(&path, examples(&cards, seed)).unwrap();
                    println!("{seed} {:.0} s", started.elapsed().as_secs_f64());
                }
            });
        }
    });
}

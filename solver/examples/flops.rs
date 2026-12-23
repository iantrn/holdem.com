//! Choisit les flops représentatifs du calcul préflop : `cargo run --release --example flops -- 40`.
//!
//! On cherche peu de flops et des poids tels que chaque main de départ y trouve, en moyenne, la même
//! équité, la même dispersion et les mêmes textures que sur les 22 100 flops.
use solver::cards::{Card, combo_index};
use solver::deal::{Grouper, TYPES, all_hands, canonical, hand_type};
use std::collections::BTreeMap;
use std::sync::atomic::{AtomicUsize, Ordering};

fn features(g: &mut Grouper, hands: &[[Card; 2]], flop: &[Card; 3]) -> Vec<f64> {
    let p = g.potential(flop);
    let mut sum = vec![[0f64; 4]; TYPES];
    for h in hands.iter().filter(|h| !h.iter().any(|c| flop.contains(c))) {
        let x = p[combo_index(h[0], h[1])][0] as f64;
        let s = &mut sum[hand_type(h[0], h[1])];
        s[0] += 1.0;
        s[1] += x;
        s[2] += (x - 0.5).powi(2);
        s[3] += f64::from(x > 0.75);
    }
    let mut out = vec![];
    for (t, [n, a, b, c]) in sum.into_iter().enumerate() {
        // Une main dont toutes les cartes sont prises n'apprend rien : valeur neutre.
        let n = f64::max(n, 1e-9);
        let combos: f64 = if t / 13 == t % 13 {
            6.0
        } else if t / 13 < t % 13 {
            4.0
        } else {
            12.0
        };
        let w = combos.sqrt();
        out.extend([w * a / n, w * 2.0 * b / n, w * 0.3 * c / n]);
    }
    let ranks: Vec<u8> = flop.iter().map(|c| c >> 2).collect();
    let suits = (0..4).map(|s| flop.iter().filter(|c| *c & 3 == s).count()).max().unwrap();
    let mut distinct = ranks.clone();
    distinct.sort_unstable();
    distinct.dedup();
    let run = distinct.last().unwrap() - distinct[0];
    let mut flag = |x: bool| out.push(f64::from(u8::from(x)) * 2.0);
    flag(suits == 3);
    flag(suits == 2);
    flag(distinct.len() == 2);
    flag(distinct.len() == 1);
    flag(distinct.len() == 3 && run <= 4);
    (0..13).for_each(|r| flag(ranks.contains(&r)));
    out
}

fn main() {
    let count: usize = std::env::args().nth(1).map_or(40, |x| x.parse().unwrap());
    let hands = all_hands();
    let mut shapes: BTreeMap<[Card; 3], f64> = BTreeMap::new();
    for a in 0..52u8 {
        for b in 0..a {
            for c in 0..b {
                *shapes.entry(canonical(&[a, b, c]).0).or_default() += 1.0 / 22_100.0;
            }
        }
    }
    let list: Vec<([Card; 3], f64)> = shapes.into_iter().collect();
    let next = AtomicUsize::new(0);
    let mut rows: Vec<(usize, Vec<f64>)> = std::thread::scope(|s| {
        let work: Vec<_> = (0..4)
            .map(|_| {
                s.spawn(|| {
                    let mut g = Grouper::default();
                    let mut out = vec![];
                    loop {
                        let i = next.fetch_add(1, Ordering::Relaxed);
                        let Some((flop, _)) = list.get(i) else { return out };
                        out.push((i, features(&mut g, &hands, flop)));
                    }
                })
            })
            .collect();
        work.into_iter().flat_map(|w| w.join().unwrap()).collect()
    });
    rows.sort_by_key(|r| r.0);
    let dim = rows[0].1.len();
    let mut goal = vec![0.0; dim];
    for ((_, x), (_, w)) in rows.iter().zip(&list) {
        goal.iter_mut().zip(x).for_each(|(g, x)| *g += w * x);
    }
    // Tout est centré : un poids total différent de 1 se paierait sur une dernière ligne.
    let x: Vec<Vec<f64>> = rows
        .iter()
        .map(|(_, x)| x.iter().zip(&goal).map(|(a, b)| a - b).chain([5.0]).collect())
        .collect();
    let target: Vec<f64> = (0..=dim).map(|i| if i == dim { 5.0 } else { 0.0 }).collect();
    let dot = |a: &[f64], b: &[f64]| a.iter().zip(b).map(|(a, b)| a * b).sum::<f64>();
    let norm: Vec<f64> = x.iter().map(|v| dot(v, v)).collect();
    let mut weight = vec![0.0; x.len()];
    let mut rest = target.clone();
    let settle = |weight: &mut Vec<f64>, rest: &mut Vec<f64>, rounds: usize| {
        for _ in 0..rounds {
            for i in 0..x.len() {
                if weight[i] > 0.0 {
                    let w = (weight[i] + dot(&x[i], rest) / norm[i]).max(1e-4);
                    let d = w - weight[i];
                    rest.iter_mut().zip(&x[i]).for_each(|(r, v)| *r -= d * v);
                    weight[i] = w;
                }
            }
        }
    };
    // Ajoute le flop qui aide le plus, réajuste ; puis échange les moins utiles.
    for round in 0..count * 6 {
        if weight.iter().filter(|w| **w > 0.0).count() == count {
            let least = (0..x.len())
                .filter(|i| weight[*i] > 0.0)
                .min_by(|a, b| {
                    let cost = |i: usize| {
                        let r: Vec<f64> =
                            rest.iter().zip(&x[i]).map(|(r, v)| r + weight[i] * v).collect();
                        dot(&r, &r)
                    };
                    cost(*a).total_cmp(&cost(*b))
                })
                .unwrap();
            rest.iter_mut().zip(&x[least]).for_each(|(r, v)| *r += weight[least] * v);
            weight[least] = 0.0;
            if round == count * 6 - 1 {
                break;
            }
        }
        let gain = |i: usize| {
            let d = dot(&x[i], &rest);
            if weight[i] > 0.0 || d <= 0.0 { 0.0 } else { d * d / norm[i] }
        };
        let best = (0..x.len()).max_by(|a, b| gain(*a).total_cmp(&gain(*b))).unwrap();
        weight[best] = 1e-4;
        rest.iter_mut().zip(&x[best]).for_each(|(r, v)| *r -= 1e-4 * v);
        settle(&mut weight, &mut rest, 60);
    }
    settle(&mut weight, &mut rest, 3000);
    let total: f64 = weight.iter().sum();
    let mut error = 0.0;
    for t in 0..TYPES {
        let e: f64 = weight.iter().zip(&x).map(|(w, x)| w / total * x[3 * t]).sum();
        error += e * e / 1326.0;
    }
    println!("// Écart quadratique moyen sur l'équité d'une main : {:.3} %", error.sqrt() * 100.0);
    for (i, w) in weight.iter().enumerate().filter(|x| *x.1 > 0.0) {
        println!("    ({:?}, {:.5}),", list[i].0, w / total);
    }
}

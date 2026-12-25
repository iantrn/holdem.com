//! Lignes préflop dont les flops sont résolus d'avance. En natif seulement.

use crate::deal::canonical;
use crate::flops::FLOPS;
use crate::formats::{Line, configs, ranges};
use crate::multiway::replay;
use crate::puzzle::flop::Head;
use crate::puzzle::scene::LINES;
use crate::sampling::Rng;
use crate::table::Phase;
use crate::tree::Rake;

pub fn lines() -> Vec<Line> {
    LINES.iter().map(|l| Line { id: l.id, table: l.table, acts: l.acts.to_vec() }).collect()
}

/// Ranges, pot et tapis au flop. `file` : table préflop de la ligne.
pub fn head(line: &Line, file: &[u8]) -> Head {
    let configs = configs();
    let setup = configs.iter().find(|c| c.0.id == line.table).expect("table connue").0.setup;
    let hand = replay(setup, &line.acts).expect("ligne valable");
    assert!(hand.phase == Phase::Deal, "la ligne doit mener au flop");
    let weights = ranges(file, &line.acts, setup.players);
    let seats: Vec<usize> = (1..=setup.players)
        .map(|k| (setup.button + k) % setup.players)
        .filter(|i| !hand.folded[*i])
        .collect();
    assert!(seats.len() == 2, "deux joueurs au flop");
    Head {
        pot: hand.pot() as f32,
        stack: hand.stacks[seats[0]].min(hand.stacks[seats[1]]) as f32,
        leader: seats.iter().position(|s| Some(*s) == hand.leader).expect("un relanceur"),
        rake: Rake { rate: setup.rake.rate as f32, cap: setup.rake.cap as f32 },
        ranges: [0, 1].map(|p| {
            let row = weights[seats[p]];
            let top = row.iter().fold(0f32, |a, b| a.max(*b));
            row.iter().map(|w| w / top).collect()
        }),
    }
}

/// Les 1 755 flops à une permutation des couleurs près, pesés par le nombre de flops réels de chacun.
fn all() -> Vec<([u8; 3], f32)> {
    let mut found = std::collections::BTreeMap::new();
    for a in 0..52 {
        for b in a + 1..52 {
            for c in b + 1..52 {
                *found.entry(canonical(&[a, b, c]).0).or_insert(0.0) += 1.0;
            }
        }
    }
    found.into_iter().collect()
}

/// `count` flops d'une ligne : d'abord ceux de la liste représentative, dans un ordre propre à la ligne, puis
/// d'autres tirés selon leur fréquence réelle. En demander plus ne change pas les premiers.
pub fn flops(line: &str, count: usize) -> Vec<[u8; 3]> {
    let seed = line.bytes().fold(41u64, |s, b| s.wrapping_mul(131).wrapping_add(b as u64));
    let mut rng = Rng::new(seed);
    let mut left: Vec<_> = FLOPS.to_vec();
    let mut more = all();
    more.retain(|f| !left.iter().any(|x| canonical(&x.0).0 == f.0));
    (0..count.min(left.len() + more.len()))
        .map(|_| {
            if left.is_empty() {
                left = std::mem::take(&mut more);
            }
            let mut x = rng.unit() * left.iter().map(|f| f.1).sum::<f32>();
            let i = left.iter().position(|f| {
                x -= f.1;
                x < 0.0
            });
            left.swap_remove(i.unwrap_or(left.len() - 1)).0
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lists_are_nested_and_without_repeats() {
        let every = all();
        assert_eq!(every.len(), 1755);
        assert_eq!(every.iter().map(|f| f.1).sum::<f32>(), 22100.0);
        for line in lines() {
            let long = flops(line.id, 120);
            for count in [25, 39, 60] {
                assert_eq!(flops(line.id, count), long[..count]);
            }
            let shapes: std::collections::BTreeSet<_> =
                long.iter().map(|f| canonical(f).0).collect();
            assert_eq!(shapes.len(), 120);
        }
    }
}

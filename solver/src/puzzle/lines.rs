//! Lignes préflop dont les flops sont résolus d'avance. En natif seulement.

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

/// `count` flops d'une ligne, tirés de la liste représentative : d'autres pour chaque ligne.
pub fn flops(line: &str, count: usize) -> Vec<[u8; 3]> {
    let seed = line.bytes().fold(41u64, |s, b| s.wrapping_mul(131).wrapping_add(b as u64));
    let mut rng = Rng::new(seed);
    let mut left: Vec<_> = FLOPS.to_vec();
    (0..count.min(left.len()))
        .map(|_| {
            let mut x = rng.unit() * left.iter().map(|f| f.1).sum::<f32>();
            let i = left.iter().position(|f| {
                x -= f.1;
                x < 0.0
            });
            left.swap_remove(i.unwrap_or(left.len() - 1)).0
        })
        .collect()
}

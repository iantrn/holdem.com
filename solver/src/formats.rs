//! Situations préflop calculées d'avance, et lecture des fichiers de travail. En natif seulement.

use crate::deal::TYPES;
use crate::prize::{Bounty, Prizes};
use crate::ring::{Config, LEVELS, Ring};
use crate::sampling::Trainer;
use crate::table::{Act, MAX, Setup, TableRake};
use std::time::Instant;

/// Situations, et millions de donnes de chacune.
pub fn configs() -> Vec<(Config, usize)> {
    let mut out = vec![];
    let mut add = |format: &str, players: usize, bb: i64, millions: usize| {
        let mut s = Setup::even(players, bb * 100, 50, 100);
        s.button = if players == 3 { 0 } else { players - 3 };
        let mut prizes = None;
        // Valeur d'un tapis, puis prime sur chaque tête : autant que le tapis, comme un tournoi qui met
        // la moitié de l'inscription dans les primes. Gains comptés en grosses blindes.
        let value = bb as f64;
        let bounty = |kind| {
            Some(Prizes {
                places: vec![value * players as f64],
                kind,
                heads: std::array::from_fn(|i| if i < players { value } else { 0.0 }),
            })
        };
        match format {
            "cash" => s.rake = TableRake { rate: 0.05, cap: 300, no_flop_no_drop: true },
            "mtt" => s.big_ante = 100,
            "sng" => {
                let total = value * players as f64;
                prizes = Some(Prizes {
                    places: vec![0.5 * total, 0.3 * total, 0.2 * total],
                    kind: Bounty::None,
                    heads: [0.0; MAX],
                });
            }
            "ko" | "pko" => {
                s.big_ante = 100;
                prizes =
                    bounty(if format == "ko" { Bounty::Knockout } else { Bounty::Progressive });
            }
            _ => {}
        }
        out.push((
            Config {
                id: format!("{format}-{bb}"),
                setup: s,
                prizes,
                limps: true,
                jams: false,
                crowd: 2,
                shove: 25,
            },
            millions,
        ));
    };
    for (bb, m) in [(100, 20), (200, 12), (40, 35)] {
        add("cash", 9, bb, m);
    }
    for (bb, m) in [(20, 60), (30, 50), (50, 30), (100, 20), (15, 60), (10, 60)] {
        add("mtt", 9, bb, m);
    }
    for (bb, m) in [(10, 50), (15, 50), (25, 50)] {
        add("sng", 9, bb, m);
    }
    for bb in [10, 15, 25] {
        add("spin", 3, bb, 60);
    }
    for (format, bb) in [("pko", 20), ("pko", 40), ("ko", 20)] {
        add(format, 9, bb, if bb > 30 { 30 } else { 50 });
    }
    out
}

fn bytes(list: &[f32]) -> Vec<u8> {
    list.iter().flat_map(|x| x.to_le_bytes()).collect()
}
fn floats(data: &[u8]) -> impl Iterator<Item = f32> + '_ {
    data.chunks_exact(4).map(|c| f32::from_le_bytes(c.try_into().unwrap()))
}

/// Point de reprise : paquets faits, état du hasard, regrets, moyennes.
fn save(path: &str, done: usize, t: &Trainer) {
    let mut out = (done as u64).to_le_bytes().to_vec();
    out.extend(t.rng.0.to_le_bytes());
    out.extend(bytes(&t.regret));
    out.extend(bytes(&t.average));
    // Un arrêt pendant l'écriture ne doit pas abîmer le point précédent.
    let part = format!("{path}.part");
    std::fs::write(&part, out).unwrap();
    std::fs::rename(part, path).unwrap();
}
fn restore(path: &str, t: &mut Trainer) -> Option<usize> {
    let data = std::fs::read(path).ok()?;
    let word = |i: usize| u64::from_le_bytes(data[8 * i..8 * i + 8].try_into().unwrap());
    let cells = t.regret.len();
    if data.len() != 16 + 8 * cells {
        return None;
    }
    t.rng.0 = word(1);
    t.regret.iter_mut().zip(floats(&data[16..])).for_each(|(a, b)| *a = b);
    t.average.iter_mut().zip(floats(&data[16 + 4 * cells..])).for_each(|(a, b)| *a = b);
    Some(word(0) as usize)
}

/// Tête-à-tête des puzzles : le bouton paie la petite blinde. Quatre de ces cinq tapis ont aussi une solution
/// dans l'écran « Solveur préflop », calculée autrement : tests/unit/puzzles.test.ts compare les deux.
pub fn duels() -> Vec<(Config, usize)> {
    [8].map(|bb| {
        let setup = Setup::even(2, bb * 100, 50, 100);
        (
            Config {
                id: format!("duel-{bb}"),
                setup,
                prizes: None,
                limps: true,
                jams: false,
                crowd: 2,
                shove: 25,
            },
            40,
        )
    })
    .to_vec()
}

/// Paquets d'une résolution : après chacun, le passé pèse un peu moins.
const BATCHES: usize = 100;

/// Stratégies apprises sur `millions` de donnes, en reprenant au dernier point enregistré dans `file`.
pub fn learned(ring: &Ring, seed: u64, millions: usize, file: &str) -> Trainer {
    let caches = ring.caches();
    let mut t = ring.trainer(seed);
    let mut done = restore(file, &mut t).unwrap_or(0);
    let mut saved = Instant::now();
    while done < BATCHES {
        ring.learn(&mut t, millions * 1_000_000 / BATCHES, &caches);
        done += 1;
        let keep = done as f32 / (done + 1) as f32;
        t.discount(keep, keep);
        if saved.elapsed().as_secs() > 60 || done == BATCHES {
            save(file, done, &t);
            saved = Instant::now();
        }
    }
    t
}

/// Une ligne préflop dont on résout tous les flops.
pub struct Line {
    pub id: &'static str,
    /// Table préflop d'où viennent les ranges.
    pub table: &'static str,
    pub acts: Vec<Act>,
}

/// Ligne à neuf : `folds` joueurs se couchent, le suivant ouvre, les autres se couchent jusqu'à la grosse
/// blinde, puis `rest`.
pub fn opened(id: &'static str, table: &'static str, folds: usize, to: i64, rest: &[Act]) -> Line {
    let mut acts = vec![Act::Fold; folds];
    acts.push(Act::To(to));
    acts.extend(vec![Act::Fold; 7 - folds]);
    acts.extend(rest);
    Line { id, table, acts }
}

/// Ranges d'une ligne, lues dans un fichier de `Ring::write` : poids par type de main, par place.
pub fn ranges(data: &[u8], line: &[Act], players: usize) -> Vec<[f32; TYPES]> {
    let int = |at: usize| u32::from_le_bytes(data[at..at + 4].try_into().unwrap());
    let mut at = 8 + int(4) as usize;
    let count = int(at) as usize;
    at += 4;
    // Joueur, puis pour chaque action son genre, son montant et le nœud suivant.
    let mut nodes = vec![];
    for _ in 0..count {
        let (player, n) = (data[at] as usize, data[at + 1] as usize);
        at += 2;
        let moves: Vec<(u8, u32, i32)> = (0..n)
            .map(|a| (data[at + 9 * a], int(at + 9 * a + 1), int(at + 9 * a + 5) as i32))
            .collect();
        at += 9 * n;
        nodes.push((player, moves));
    }
    let mut starts = vec![];
    for (_, moves) in &nodes {
        starts.push(at);
        at += moves.len() * TYPES;
    }
    let mut out = vec![[1.0; TYPES]; players];
    let mut id = 0;
    for m in line {
        let (player, moves) = &nodes[id];
        let a = moves
            .iter()
            .position(|(kind, to, _)| match m {
                Act::Fold => *kind == 0,
                Act::Check => *kind == 1,
                Act::Call => *kind == 2,
                Act::To(x) => *kind == 3 && *to as i64 == *x,
            })
            .expect("ligne absente de la table préflop");
        let row = &data[starts[id] + a * TYPES..][..TYPES];
        out[*player].iter_mut().zip(row).for_each(|(w, x)| *w *= *x as f32 / LEVELS);
        id = moves[a].2.max(0) as usize;
    }
    out
}

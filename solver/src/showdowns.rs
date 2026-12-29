//! Équités avant le flop, type de main contre un ou deux types de mains : calculées une fois sur des
//! tableaux tirés au sort, puis relues sur le disque.

use crate::cards::{Card, evaluate_cards};
use crate::deal::{TYPES, hand_type};
use crate::sampling::Rng;
use std::thread;

/// Largeur d'une ligne : les 169 types, complétés pour le calcul vectoriel.
pub const WIDE: usize = 176;

/// Une valeur par type de main.
#[derive(Clone, Copy, Debug)]
#[repr(align(32))]
pub struct Row(pub [f32; WIDE]);
impl Row {
    pub fn of(x: f32) -> Row {
        let mut r = Row([0.0; WIDE]);
        r.0[..TYPES].fill(x);
        r
    }
}

pub struct Showdowns {
    /// Combinaisons de chaque type : 6, 4 ou 12.
    pub combos: Row,
    /// `meet[u].0[t]` : probabilité qu'un adversaire tienne `u` quand je tiens `t`.
    pub meet: Vec<Row>,
    /// La même, multipliée par l'équité de `t`.
    pub win: Vec<Row>,
    /// La même, multipliée par la probabilité d'un partage.
    pub tie: Vec<Row>,
    /// `three[t][j].0[k]` : probabilité que deux adversaires tiennent `j` et `k`, multipliée par ma part.
    pub three: Vec<Row>,
    /// La même probabilité, seule : les deux adversaires se prennent aussi des cartes l'un à l'autre.
    pub pair: Vec<Row>,
}

/// Nombre de tableaux tirés pour les équités à deux, puis de donnes pour celles à trois.
const BOARDS: usize = 60_000;
const DEALS: usize = 160_000;

impl Showdowns {
    pub fn load(file: &str, threads: usize) -> Showdowns {
        let size = 2 * TYPES * TYPES + TYPES * TYPES * TYPES;
        let data: Vec<f32> = match std::fs::read(file) {
            Ok(b) if b.len() == 4 * size => {
                b.chunks_exact(4).map(|c| f32::from_le_bytes(c.try_into().unwrap())).collect()
            }
            _ => {
                let mut all = duels(BOARDS, threads);
                all.extend(trios(DEALS, threads));
                let bytes: Vec<u8> = all.iter().flat_map(|x| x.to_le_bytes()).collect();
                std::fs::write(format!("{file}.part"), bytes).unwrap();
                std::fs::rename(format!("{file}.part"), file).unwrap();
                all
            }
        };
        Showdowns::from(&data)
    }

    /// Équités grossières, pour les tests.
    #[cfg(test)]
    pub fn rough() -> Showdowns {
        let mut all = duels(800, 2);
        all.extend(trios(3000, 2));
        Showdowns::from(&all)
    }

    fn from(data: &[f32]) -> Showdowns {
        let hands = by_type();
        let mut combos = Row([0.0; WIDE]);
        let zero = vec![Row([0.0; WIDE]); TYPES];
        let (mut meet, mut win, mut tie) = (zero.clone(), zero.clone(), zero);
        let (equity, rest) = data.split_at(TYPES * TYPES);
        let (split, three) = rest.split_at(TYPES * TYPES);
        for t in 0..TYPES {
            combos.0[t] = hands[t].len() as f32;
            for u in 0..TYPES {
                let [a, b] = hands[t][0];
                let free = hands[u].iter().filter(|h| !h.contains(&a) && !h.contains(&b)).count();
                let p = free as f32 / 1225.0;
                meet[u].0[t] = p;
                win[u].0[t] = p * equity[t * TYPES + u];
                tie[u].0[t] = p * split[t * TYPES + u];
            }
        }
        let pair = pairs(&hands);
        let mut won = pair.clone();
        for (row, share) in won.iter_mut().zip(three.chunks_exact(TYPES)) {
            row.0.iter_mut().zip(share).for_each(|(p, s)| *p *= s);
        }
        Showdowns { combos, meet, win, tie, three: won, pair }
    }
}

pub fn by_type() -> Vec<Vec<[Card; 2]>> {
    let mut out = vec![vec![]; TYPES];
    crate::multiway::combos().for_each(|h| out[hand_type(h[0], h[1])].push(h));
    out
}

/// Probabilité que deux adversaires tiennent `j` et `k` quand je tiens `t`, comptée sur toutes les mains.
fn pairs(hands: &[Vec<[Card; 2]>]) -> Vec<Row> {
    let bits: Vec<Vec<u64>> =
        hands.iter().map(|l| l.iter().map(|h| 1 << h[0] | 1 << h[1]).collect()).collect();
    let mut out = vec![Row([0.0; WIDE]); TYPES * TYPES];
    for t in 0..TYPES {
        let mine = bits[t][0];
        for j in 0..TYPES {
            let row = &mut out[t * TYPES + j].0;
            for x in bits[j].iter().filter(|x| *x & mine == 0) {
                for (k, list) in bits.iter().enumerate() {
                    row[k] += list.iter().filter(|y| *y & (mine | x) == 0).count() as f32;
                }
            }
            row.iter_mut().for_each(|p| *p /= 1225.0 * 1128.0);
        }
    }
    out
}

fn board(rng: &mut Rng) -> ([Card; 5], u64) {
    let mut used = 0u64;
    let cards = std::array::from_fn(|_| {
        loop {
            let c = rng.below(52) as Card;
            if used >> c & 1 == 0 {
                used |= 1 << c;
                return c;
            }
        }
    });
    (cards, used)
}

/// Équité, puis probabilité de partage, de chaque type contre chaque type : toutes les paires de mains
/// possibles sur chaque tableau.
fn duels(boards: usize, threads: usize) -> Vec<f32> {
    let parts: Vec<Vec<[u64; 3]>> = thread::scope(|s| {
        let work: Vec<_> = (0..threads)
            .map(|n| {
                s.spawn(move || {
                    let mut rng = Rng::new(900 + n as u64);
                    let mut out = vec![[0u64; 3]; TYPES * TYPES];
                    for _ in 0..boards / threads {
                        let (cards, used) = board(&mut rng);
                        let mut list: Vec<(u32, u64, usize)> = crate::multiway::combos()
                            .map(|h| (h, 1u64 << h[0] | 1 << h[1]))
                            .filter(|(_, b)| b & used == 0)
                            .map(|(h, b)| {
                                let force = evaluate_cards(cards.into_iter().chain(h));
                                (force, b, hand_type(h[0], h[1]))
                            })
                            .collect();
                        list.sort_unstable();
                        for (i, (f, b, t)) in list.iter().enumerate() {
                            for (g, c, u) in &list[..i] {
                                if b & c == 0 {
                                    // Gagnées, partagées, comptées.
                                    let even = (f == g) as u64;
                                    let x = &mut out[t * TYPES + u];
                                    x[0] += 1 - even;
                                    x[1] += even;
                                    x[2] += 1;
                                    let y = &mut out[u * TYPES + t];
                                    y[1] += even;
                                    y[2] += 1;
                                }
                            }
                        }
                    }
                    out
                })
            })
            .collect();
        work.into_iter().map(|w| w.join().unwrap()).collect()
    });
    let sum = |i: usize| -> [f64; 3] {
        std::array::from_fn(|k| parts.iter().map(|p| p[i][k]).sum::<u64>() as f64)
    };
    let cells: Vec<[f64; 3]> = (0..TYPES * TYPES).map(sum).collect();
    let equity = cells.iter().map(|[w, t, n]| ((w + t / 2.0) / n.max(1.0)) as f32);
    let split = cells.iter().map(|[_, t, n]| (t / n.max(1.0)) as f32);
    equity.chain(split).collect()
}

/// Part moyenne du pot de chaque type contre chaque paire de types.
fn trios(deals: usize, threads: usize) -> Vec<f32> {
    let hands = by_type();
    let size = TYPES * TYPES;
    let parts: Vec<[Vec<Row>; 2]> = thread::scope(|s| {
        let work: Vec<_> = (0..threads)
            .map(|n| {
                let hands = &hands;
                s.spawn(move || {
                    let mut rng = Rng::new(7000 + n as u64);
                    let zero = vec![Row([0.0; WIDE]); size];
                    let (mut sum, mut count) = (zero.clone(), zero);
                    // Trois tirages de chaque type, un par joueur : deux d'entre eux peuvent tenir la même main
                    // en d'autres couleurs.
                    let mut force = [[0u32; TYPES]; 3];
                    let mut bits = [[0u64; TYPES]; 3];
                    // `free[p][t].0[u]` : 1 si les deux mains tirées n'ont aucune carte commune, pour les paires
                    // de joueurs 0 et 1, 0 et 2, 1 et 2.
                    let mut free = vec![vec![Row([0.0; WIDE]); TYPES]; 3];
                    for _ in 0..deals / threads {
                        let (cards, used) = board(&mut rng);
                        for p in 0..3 {
                            for t in 0..TYPES {
                                let h = hands[t][rng.below(hands[t].len())];
                                let b = 1u64 << h[0] | 1 << h[1];
                                // Une main qui touche le tableau ne se compte pas : ses bits heurtent tout.
                                bits[p][t] = if b & used == 0 { b } else { u64::MAX };
                                force[p][t] = evaluate_cards(cards.into_iter().chain(h));
                            }
                        }
                        for (p, [x, y]) in [[0, 1], [0, 2], [1, 2]].into_iter().enumerate() {
                            for t in 0..TYPES {
                                for u in 0..TYPES {
                                    free[p][t].0[u] = (bits[x][t] & bits[y][u] == 0) as u32 as f32;
                                }
                            }
                        }
                        for t in 0..TYPES {
                            let mine = force[0][t];
                            let mut above = Row([0.0; WIDE]);
                            let mut even = Row([0.0; WIDE]);
                            for u in 0..TYPES {
                                above.0[u] = (mine > force[2][u]) as u32 as f32;
                                even.0[u] = (mine == force[2][u]) as u32 as f32;
                            }
                            for j in (0..TYPES).filter(|j| free[0][t].0[*j] > 0.0) {
                                let [a, b] = match mine.cmp(&force[1][j]) {
                                    std::cmp::Ordering::Greater => [1.0, 0.5],
                                    std::cmp::Ordering::Equal => [0.5, 1.0 / 3.0],
                                    _ => [0.0, 0.0],
                                };
                                let c = &mut count[t * TYPES + j].0;
                                let s = &mut sum[t * TYPES + j].0;
                                let (x, y) = (&free[1][t].0, &free[2][j].0);
                                for k in 0..WIDE {
                                    let ok = x[k] * y[k];
                                    c[k] += ok;
                                    s[k] += ok * (a * above.0[k] + b * even.0[k]);
                                }
                            }
                        }
                    }
                    [sum, count]
                })
            })
            .collect();
        work.into_iter().map(|w| w.join().unwrap()).collect()
    });
    let total = |which: usize, tj: usize, k: usize| -> f32 {
        parts.iter().map(|p| p[which][tj].0[k]).sum()
    };
    let mut out = Vec::with_capacity(size * TYPES);
    for tj in 0..size {
        let (t, j) = (tj / TYPES, tj % TYPES);
        for k in 0..TYPES {
            // Les deux adversaires jouent le même rôle : leurs mesures se réunissent.
            let n = total(1, tj, k) + total(1, t * TYPES + k, j);
            let s = total(0, tj, k) + total(0, t * TYPES + k, j);
            out.push(if n > 0.0 { s / n } else { 0.0 });
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shares_add_up() {
        let s = Showdowns::rough();
        let near = |a: f32, b: f32| assert!((a - b).abs() < 0.03, "{a} au lieu de {b}");
        for (t, u) in [(0, 14), (1, 100), (30, 30)] {
            near(s.win[u].0[t] / s.meet[u].0[t] + s.win[t].0[u] / s.meet[t].0[u], 1.0);
        }
        // AA contre KK : 82 %.
        near(s.win[14].0[0] / s.meet[14].0[0], 0.82);
        assert_eq!(s.combos.0[..TYPES].iter().sum::<f32>(), 1326.0);
        // Contre moi, toutes les paires de mains adverses font 1, et mes as n'en laissent qu'une à deux joueurs.
        let all: f32 = s.pair[..TYPES].iter().flat_map(|r| r.0).sum();
        assert!((all - 1.0).abs() < 1e-3, "{all}");
        assert_eq!(s.pair[0].0[0], 0.0);
        // À trois aussi, les parts font 1, même quand deux joueurs tiennent la même main : dames, puis AK
        // dépareillé deux fois.
        let share = |t: usize, j: usize, k: usize| {
            s.three[t * TYPES + j].0[k] / s.pair[t * TYPES + j].0[k]
        };
        let (queens, ace_king) = (28, 13);
        near(share(queens, ace_king, ace_king) + 2.0 * share(ace_king, queens, ace_king), 1.0);
        assert!(share(ace_king, queens, ace_king) > 0.1);
    }
}

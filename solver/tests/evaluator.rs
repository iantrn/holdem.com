//! Évaluateur comparé à un second, écrit autrement, sur toutes les mains de sept cartes.

use solver::cards::evaluate;
use std::thread;

const HANDS: u64 = 133_784_560;

/// Rang d'une main de cinq cartes, écrit au plus simple : hauteurs groupées par nombre d'exemplaires.
fn simple(cards: [u8; 5]) -> [u8; 6] {
    let mut count = [0u8; 13];
    cards.iter().for_each(|c| count[(c >> 2) as usize] += 1);
    let mut groups: Vec<(u8, u8)> =
        (0..13).filter(|r| count[*r] > 0).map(|r| (count[r], r as u8)).collect();
    groups.sort_unstable_by(|a, b| b.cmp(a));
    let flush = cards.iter().all(|c| c & 3 == cards[0] & 3);
    let mut ranks: Vec<u8> = groups.iter().map(|g| g.1).collect();
    let wheel = ranks == [12, 3, 2, 1, 0];
    let straight = groups.len() == 5 && (ranks[0] - ranks[4] == 4 || wheel);
    if wheel {
        ranks = vec![3, 2, 1, 0, 0];
    }
    let shape: Vec<u8> = groups.iter().map(|g| g.0).collect();
    let category = match (&shape[..], straight, flush) {
        (_, true, true) => 8,
        ([4, 1], ..) => 7,
        ([3, 2], ..) => 6,
        (_, false, true) => 5,
        (_, true, false) => 4,
        ([3, 1, 1], ..) => 3,
        ([2, 2, 1], ..) => 2,
        ([2, 1, 1, 1], ..) => 1,
        _ => 0,
    };
    let mut key = [0; 6];
    key[0] = category;
    key[1..=ranks.len()].copy_from_slice(&ranks);
    key
}

fn binomial(n: usize, k: usize) -> usize {
    (0..k).fold(1, |x, i| x * (n - i) / (i + 1))
}

#[test]
fn every_seven_card_hand_matches_a_second_evaluator() {
    // Place d'une combinaison triée c0 < c1 < ... : somme des C(ci, i + 1).
    let mut place = [[0u32; 52]; 5];
    for (k, row) in place.iter_mut().enumerate() {
        for (c, x) in row.iter_mut().enumerate() {
            *x = if c > k { binomial(c, k + 1) as u32 } else { 0 };
        }
    }
    let count = binomial(52, 5);
    let mut keys = vec![[0u8; 6]; count];
    let mut fast = vec![0u32; count];
    let mut total = 0;
    for e in 4..52u8 {
        for d in 3..e {
            for c in 2..d {
                for b in 1..c {
                    for a in 0..b {
                        let cards = [a, b, c, d, e];
                        let at: u32 = (0..5).map(|k| place[k][cards[k] as usize]).sum();
                        keys[at as usize] = simple(cards);
                        let mut suits = [0; 4];
                        cards.iter().for_each(|x| suits[(x & 3) as usize] |= 1 << (x >> 2));
                        fast[at as usize] = evaluate(suits);
                        total += 1;
                    }
                }
            }
        }
    }
    assert_eq!(total, count);
    let mut classes = keys.clone();
    classes.sort_unstable();
    classes.dedup();
    assert_eq!(classes.len(), 7462, "nombre connu de forces différentes");
    let class: Vec<u16> =
        keys.iter().map(|k| classes.binary_search(k).unwrap() as u16).collect();
    // Les deux évaluateurs rangent les mains de cinq cartes dans le même ordre.
    let mut value = vec![0u32; classes.len()];
    for (c, f) in class.iter().zip(&fast) {
        assert!(value[*c as usize] == 0 || value[*c as usize] == *f);
        value[*c as usize] = *f;
    }
    assert!(value.windows(2).all(|w| w[0] < w[1]));

    // Sept cartes : la meilleure des 21 mains de cinq cartes.
    let skip: Vec<[usize; 5]> = (0..7)
        .flat_map(|x| (x + 1..7).map(move |y| (x, y)))
        .map(|(x, y)| {
            let mut kept = (0..7).filter(|i| *i != x && *i != y);
            std::array::from_fn(|_| kept.next().unwrap())
        })
        .collect();
    let (place, class, value, skip) = (&place, &class, &value, &skip);
    let threads = thread::available_parallelism().map_or(1, |n| n.get());
    let seen: u64 = thread::scope(|s| {
        let work: Vec<_> = (0..threads)
            .map(|t| {
                s.spawn(move || {
                    let mut seen = 0u64;
                    let mut h = [0u8; 7];
                    for g in 6..52u8 {
                        for f in (5..g).filter(|f| (*f as usize + g as usize) % threads == t) {
                            for e in 4..f {
                                for d in 3..e {
                                    for c in 2..d {
                                        for b in 1..c {
                                            for a in 0..b {
                                                h = [a, b, c, d, e, f, g];
                                                let best = skip.iter().map(|k| {
                                                    let at: u32 = (0..5)
                                                        .map(|i| place[i][h[k[i]] as usize])
                                                        .sum();
                                                    class[at as usize]
                                                });
                                                let best = best.max().unwrap();
                                                let mut suits = [0; 4];
                                                h.iter().for_each(|x| {
                                                    suits[(x & 3) as usize] |= 1 << (x >> 2)
                                                });
                                                assert!(
                                                    evaluate(suits) == value[best as usize],
                                                    "{h:?}"
                                                );
                                                seen += 1;
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                    assert!(h[6] > 0);
                    seen
                })
            })
            .collect();
        work.into_iter().map(|w| w.join().unwrap()).sum()
    });
    assert_eq!(seen, HANDS);
}

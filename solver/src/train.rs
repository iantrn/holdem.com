//! Apprentissage du coup entier sur un ordinateur : les suites sont réparties entre les fils.

use crate::cards::{COMBOS, Card};
use crate::deal::{Deal, Grouper, HANDS, Random, TYPES};
use crate::whole::{Gains, Kind, Mode, River, Store, Walk, Whole};
use std::thread;

pub struct Trainer {
    pub game: Whole,
    pub trunk: Store,
    /// Données des suites, par fil, avec leur rang.
    groups: Vec<Vec<(usize, Store)>>,
    groupers: Vec<Grouper>,
    random: Random,
    /// Tableaux joués depuis le début.
    pub boards: u64,
}

/// Tableaux tirés entre deux mises à jour du tronc.
pub const BATCH: usize = 8;

/// Probabilité de départ de chaque main d'un joueur.
fn start(game: &Whole, deal: &Deal, player: usize) -> Vec<f32> {
    deal.group[0].iter().map(|t| game.rules.ranges[player][*t as usize]).collect()
}

/// Répartit les suites : la plus grosse au moins chargé.
pub fn share(sizes: &[usize], count: usize) -> Vec<Vec<usize>> {
    let mut order: Vec<usize> = (0..sizes.len()).collect();
    order.sort_by_key(|i| (std::cmp::Reverse(sizes[*i]), *i));
    let mut load = vec![(0, vec![]); count.max(1)];
    for i in order {
        let least = load.iter_mut().min_by_key(|x| x.0).unwrap();
        least.0 += sizes[i];
        least.1.push(i);
    }
    load.into_iter().map(|x| x.1).collect()
}

impl Trainer {
    pub fn new(game: Whole, threads: usize, seed: u64) -> Trainer {
        let sizes: Vec<usize> = game.rests.iter().map(|r| r.nodes.len()).collect();
        let groups = share(&sizes, threads)
            .into_iter()
            .map(|g| g.into_iter().map(|i| (i, Store::new(&game.rests[i]))).collect())
            .collect();
        Trainer {
            trunk: Store::new(&game.trunk),
            groups,
            groupers: (0..threads.max(1)).map(|_| Grouper::default()).collect(),
            random: Random(seed),
            boards: 0,
            game,
        }
    }

    pub fn store(&self, rest: usize) -> &Store {
        &self.groups.iter().flatten().find(|x| x.0 == rest).unwrap().1
    }

    pub fn deals(&mut self, count: usize) -> Vec<Deal> {
        let boards: Vec<[Card; 5]> = (0..count).map(|_| self.random.board()).collect();
        let threads = self.groupers.len();
        // Sans suite après le flop, les groupes ne servent à rien.
        let bare = self.game.rests.is_empty();
        let mut out: Vec<Option<Deal>> = vec![None; count];
        thread::scope(|s| {
            let mut slots: Vec<Vec<(usize, &mut Option<Deal>)>> =
                (0..threads).map(|_| vec![]).collect();
            for (i, o) in out.iter_mut().enumerate() {
                slots[i % threads].push((i, o));
            }
            for (grouper, slots) in self.groupers.iter_mut().zip(slots) {
                let boards = &boards;
                s.spawn(move || {
                    for (i, o) in slots {
                        let none = [0; COMBOS];
                        *o = Some(if bare {
                            grouper.finish(boards[i], &none, &none)
                        } else {
                            grouper.deal(boards[i])
                        });
                    }
                });
            }
        });
        out.into_iter().map(Option::unwrap).collect()
    }

    pub fn learn(&mut self) {
        let deals = self.deals(BATCH);
        self.boards += BATCH as u64;
        // Poids croissant avec le temps : les premières stratégies, mauvaises, s'effacent.
        let weight = (self.boards / BATCH as u64) as f32;
        for player in 0..2 {
            self.pass(&deals, player, Mode::Learn(weight), None);
        }
    }

    pub fn pass(
        &mut self,
        deals: &[Deal],
        player: usize,
        mode: Mode,
        mut gains: Option<&mut Gains>,
    ) {
        let game = &self.game;
        let count = game.rests.len() * HANDS;
        let mut flops = vec![vec![0f32; count]; deals.len()];
        let mut out = vec![0f32; HANDS];
        let mut scratch = Walk::scratch(&game.trunk);
        for (deal, f) in deals.iter().zip(&mut flops) {
            let flops = Some((&mut f[..], false));
            let river = &mut River::default();
            Walk { game, part: &game.trunk, deal, player, mode, flops, gains: None, river }.run(
                0,
                &mut self.trunk,
                &start(game, deal, 1 - player),
                &mut out,
                &mut scratch,
            );
        }
        let parts: Vec<Vec<f32>> = thread::scope(|s| {
            let flops = &flops;
            let work: Vec<_> =
                self.groups
                    .iter_mut()
                    .map(|group| {
                        s.spawn(move || {
                            let mut out = vec![0f32; group.len() * deals.len() * HANDS];
                            let mut rows = out.chunks_exact_mut(HANDS);
                            let mut river = River::default();
                            for (rest, store) in group {
                                let part = &game.rests[*rest];
                                let mut scratch = Walk::scratch(part);
                                for (deal, f) in deals.iter().zip(flops) {
                                    let reach = &f[*rest * HANDS..][..HANDS];
                                    let river = &mut river;
                                    let (flops, gains) = (None, None);
                                    Walk { game, part, deal, player, mode, flops, gains, river }
                                        .run(0, store, reach, rows.next().unwrap(), &mut scratch);
                                }
                            }
                            out
                        })
                    })
                    .collect();
            work.into_iter().map(|w| w.join().unwrap()).collect()
        });
        for (group, part) in self.groups.iter().zip(&parts) {
            let mut rows = part.chunks_exact(HANDS);
            for (rest, _) in group {
                for f in &mut flops {
                    f[rest * HANDS..][..HANDS].copy_from_slice(rows.next().unwrap());
                }
            }
        }
        for (deal, f) in deals.iter().zip(&mut flops) {
            let flops = Some((&mut f[..], true));
            let gains = gains.as_deref_mut();
            let river = &mut River::default();
            Walk { game, part: &game.trunk, deal, player, mode, flops, gains, river }.run(
                0,
                &mut self.trunk,
                &start(game, deal, 1 - player),
                &mut out,
                &mut scratch,
            );
        }
    }

    /// Gain moyen de chaque action préflop, estimé sur `count` tableaux tirés au hasard.
    pub fn price(&mut self, count: usize) -> [Gains; 2] {
        let mut out = [Gains::new(&self.game.trunk), Gains::new(&self.game.trunk)];
        for _ in 0..count.div_ceil(BATCH) {
            let deals = self.deals(BATCH);
            for (player, gains) in out.iter_mut().enumerate() {
                self.pass(&deals, player, Mode::Average, Some(gains));
            }
        }
        out
    }

    /// Remplace la stratégie préflop, par exemple par celle du calcul main par main.
    pub fn replace_preflop(&mut self, plays: &[Vec<[f64; TYPES]>]) {
        for (id, play) in plays.iter().enumerate() {
            let Kind::Action { moves, at, .. } = &self.game.trunk.nodes[id].kind else { continue };
            for (a, row) in play.iter().enumerate() {
                for (t, x) in row.iter().enumerate() {
                    self.trunk.average[at + t * moves.len() + a] = *x as f32;
                }
            }
        }
    }

    /// Fréquences préflop d'un nœud : une ligne de 169 types par action.
    pub fn preflop(&self, id: usize) -> Vec<Vec<f32>> {
        let Kind::Action { moves, at, .. } = &self.game.trunk.nodes[id].kind else { return vec![] };
        let k = moves.len();
        let mut out = vec![0.0; TYPES * k];
        crate::whole::frequencies(&self.trunk.average[*at..][..TYPES * k], k, &mut out);
        (0..k).map(|a| out.iter().skip(a).step_by(k).copied().collect()).collect()
    }
}

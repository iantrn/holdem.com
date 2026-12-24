//! Le coup entier, main par main : le préflop et un jeu de flops représentatifs résolus ensemble.
//!
//! Chaque façon d'arriver au flop ouvre, sur chaque flop représentatif, un problème complet pour le solveur
//! d'après flop. À chaque itération, le préflop leur envoie les ranges du moment et reçoit le gain de chaque
//! main. Aucune main n'est regroupée ; seules les cartes à venir sont échantillonnées, toujours les mêmes.

use crate::cards::Card;
use crate::deal::{Deal, Grouper, HANDS, Random, TYPES, all_hands, hand_type};
use crate::flops::Flops;
use crate::game::Game;
use crate::native::Solver;
use crate::solve::{Mode, fold};
use crate::tree::{Betting, Move, Rake, Sizes};
use crate::whole::{Kind, Node, Rules, Whole};
use std::sync::Mutex;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::thread;

type Types = [f64; TYPES];

/// Part de chaque décision jouée au hasard parmi les actions étudiées. Sans elle, une main n'arriverait
/// jamais après l'action qu'elle ne choisit pas : sa suite ne serait pas apprise, et son gain serait faux.
const SLIP: f64 = 0.003;

/// Mises d'après flop qui prolongent le nœud préflop `node`. Le solveur d'après flop nomme 0 le joueur qui
/// parle le premier, d'où `p ^ first`.
pub fn betting(rules: &Rules, node: &Node, leader: Option<usize>) -> Betting {
    Betting {
        pot: node.put[0] + node.put[1] + rules.dead,
        stack: rules.stack - node.put[0],
        min_bet: rules.min_bet,
        sizes: [rules.sizes.clone(), rules.sizes.clone()],
        max_raises: rules.max_raises,
        all_in_from: rules.all_in_from,
        donk: false,
        leader: leader.map(|p| p ^ rules.first),
        rake: rules.rake,
    }
}

/// Dernier relanceur à chaque nœud du tronc.
pub fn leaders(game: &Whole) -> Vec<Option<usize>> {
    let mut out = vec![game.rules.opened.map(|_| 0); game.trunk.nodes.len()];
    for (id, node) in game.trunk.nodes.iter().enumerate() {
        let Kind::Action { player, moves, .. } = &node.kind else { continue };
        for (m, child) in moves {
            out[*child] = if let Move::Bet(_) = m { Some(*player) } else { out[id] };
        }
    }
    out
}

/// Paires de mains sans carte commune, par types, et ce qu'elles donnent à l'abattage.
pub struct Matchups {
    pairs: Vec<Types>,
    /// Une égalité compte 1, une victoire 2.
    won: Vec<Types>,
}

impl Matchups {
    /// Compte exact des paires ; victoires estimées sur `boards` tableaux.
    pub fn new(boards: usize, threads: usize, seed: u64) -> Matchups {
        let hands = all_hands();
        let mut pairs = vec![[0.0; TYPES]; TYPES];
        for a in &hands {
            for b in hands.iter().filter(|b| !a.contains(&b[0]) && !a.contains(&b[1])) {
                pairs[hand_type(a[0], a[1])][hand_type(b[0], b[1])] += 1.0;
            }
        }
        let mut random = Random(seed);
        let list: Vec<[Card; 5]> = (0..boards).map(|_| random.board()).collect();
        let parts: Vec<[Vec<Types>; 2]> = thread::scope(|s| {
            let work: Vec<_> = list
                .chunks(boards.div_ceil(threads))
                .map(|list| s.spawn(move || Matchups::count(list)))
                .collect();
            work.into_iter().map(|w| w.join().unwrap()).collect()
        });
        let won = (0..TYPES)
            .map(|t| {
                std::array::from_fn(|u| {
                    let sum = |k: usize| parts.iter().map(|p| p[k][t][u]).sum::<f64>();
                    if sum(1) > 0.0 { pairs[t][u] * sum(0) / sum(1) } else { pairs[t][u] }
                })
            })
            .collect();
        Matchups { pairs, won }
    }

    fn count(boards: &[[Card; 5]]) -> [Vec<Types>; 2] {
        let mut out = [vec![[0.0; TYPES]; TYPES], vec![[0.0; TYPES]; TYPES]];
        let mut grouper = Grouper::default();
        let none = vec![0; crate::cards::COMBOS];
        let mut value = vec![0f32; HANDS];
        for board in boards {
            let deal: Deal = grouper.finish(*board, &none, &none);
            for u in 0..TYPES {
                let reach: Vec<f32> =
                    deal.group[0].iter().map(|t| f32::from(*t as usize == u)).collect();
                for (k, [lose, swing]) in [[0.0, 1.0], [1.0, 0.0]].into_iter().enumerate() {
                    crate::whole::showdown(&deal, &reach, lose, swing, &mut value);
                    for (t, v) in deal.group[0].iter().zip(&value) {
                        out[k][*t as usize][u] += *v as f64;
                    }
                }
            }
        }
        out
    }

    pub fn pairs(&self, a: usize, b: usize) -> f64 {
        self.pairs[a][b]
    }
    pub fn won(&self, a: usize, b: usize) -> f64 {
        self.won[a][b]
    }

    fn sum(table: &[Types], reach: &Types) -> Types {
        std::array::from_fn(|t| table[t].iter().zip(reach).map(|(x, r)| x * r).sum())
    }
}

/// Un flop représentatif au bout d'une ligne préflop.
struct Spot {
    /// Nœud du tronc.
    leaf: usize,
    weight: f64,
    solver: Mutex<Solver>,
}

/// Regrets et moyenne d'un nœud préflop, par action puis par type.
struct Cell {
    regret: Vec<Types>,
    average: Vec<Types>,
    /// Actions gardées. Les autres perdent trop pour être étudiées.
    open: Vec<[bool; TYPES]>,
}

pub struct Joint<'a> {
    game: &'a Whole,
    matchups: &'a Matchups,
    cells: Vec<Cell>,
    spots: Vec<Spot>,
    /// Correction par feuille, joueur et type : un jeu de quelques flops bloque certaines mains plus que
    /// d'autres.
    fix: Vec<[Types; 2]>,
    /// Part du pot de chaque type contre chaque autre, sans aucune mise, sur les tirages gardés.
    sampled: Vec<Types>,
    /// Mains de départ possibles à chaque nœud, par joueur.
    support: Vec<[Types; 2]>,
    threads: usize,
    pub iterations: u32,
}

/// Part du pot de chaque type contre chaque autre quand personne ne mise, sur les flops représentatifs et
/// les tirages gardés, par paire de mains.
fn checked_down(flops: &Flops, threads: usize, keep: [usize; 2]) -> Vec<Types> {
    let none = || Sizes { bets: vec![], raises: vec![], all_in: false };
    let street = || [none(), none(), none()];
    let betting = Betting {
        pot: 1.0,
        stack: 1.0,
        min_bet: 1.0,
        sizes: [street(), street()],
        max_raises: 0,
        all_in_from: 1.0,
        donk: false,
        leader: None,
        rake: Rake::default(),
    };
    let all = vec![1.0; crate::cards::COMBOS];
    let next = AtomicUsize::new(0);
    let parts: Vec<Vec<Types>> = thread::scope(|s| {
        let work: Vec<_> = (0..threads)
            .map(|_| {
                s.spawn(|| {
                    let mut out = vec![[0.0; TYPES]; TYPES];
                    while let Some((flop, weight)) = flops.get(next.fetch_add(1, Ordering::Relaxed))
                    {
                        let mut game =
                            Game::new(flop, &[all.clone(), all.clone()], &betting).unwrap();
                        game.keep = Some(keep);
                        let mut solver = Solver::new(game, 1);
                        for u in 0..TYPES {
                            let g = &mut solver.game;
                            for (w, h) in g.weights[1].iter_mut().zip(&g.hands[1]) {
                                *w = f32::from(hand_type(h[0], h[1]) == u);
                            }
                            let value = solver.by_hand(0, Mode::Average);
                            for (v, h) in value.iter().zip(&solver.game.hands[0]) {
                                out[hand_type(h[0], h[1])][u] += (*v * *weight) as f64;
                            }
                        }
                    }
                    out
                })
            })
            .collect();
        work.into_iter().map(|w| w.join().unwrap()).collect()
    });
    (0..TYPES).map(|t| std::array::from_fn(|u| parts.iter().map(|p| p[t][u]).sum())).collect()
}

impl<'a> Joint<'a> {
    /// `keep` : turns, puis rivières par turn, gardés pour chaque flop. `open(nœud)[action][type]` : actions à étudier.
    pub fn new(
        game: &'a Whole,
        matchups: &'a Matchups,
        threads: usize,
        flops: &Flops,
        keep: [usize; 2],
        open: impl Fn(usize) -> Vec<[bool; TYPES]>,
    ) -> Joint<'a> {
        let nodes = &game.trunk.nodes;
        let leader = leaders(game);
        let mut support = vec![[[0.0; TYPES]; 2]; nodes.len()];
        for p in 0..2 {
            support[0][p] = std::array::from_fn(|t| f64::from(game.rules.ranges[p][t] > 0.0));
        }
        let mut cells = vec![];
        for (id, node) in nodes.iter().enumerate() {
            let Kind::Action { player, moves, .. } = &node.kind else {
                cells.push(Cell { regret: vec![], average: vec![], open: vec![] });
                continue;
            };
            let open = open(id);
            for (a, (_, child)) in moves.iter().enumerate() {
                support[*child] = support[id];
                for t in 0..TYPES {
                    support[*child][*player][t] *= f64::from(open[a][t]);
                }
            }
            let blank = vec![[0.0; TYPES]; moves.len()];
            cells.push(Cell { regret: blank.clone(), average: blank, open });
        }
        let hands = all_hands();
        let mut jobs = vec![];
        for (leaf, node) in nodes.iter().enumerate() {
            if !matches!(node.kind, Kind::Flop { .. }) {
                continue;
            }
            let betting = betting(&game.rules, node, leader[leaf]);
            for (flop, weight) in flops {
                let range = |place: usize| -> Vec<f32> {
                    let own = &support[leaf][place ^ game.rules.first];
                    hands.iter().map(|[a, b]| own[hand_type(*a, *b)] as f32).collect()
                };
                // Une ligne que personne ne joue n'a rien à résoudre.
                let Ok(mut small) = Game::new(flop, &[range(0), range(1)], &betting) else {
                    continue;
                };
                small.keep = Some(keep);
                jobs.push((leaf, *weight as f64, small));
            }
        }
        // Les plus longs d'abord : les fils finissent ensemble.
        jobs.sort_by_key(|j| std::cmp::Reverse(j.2.memory()));
        let spots: Vec<Spot> = jobs
            .into_iter()
            .map(|(leaf, weight, small)| Spot {
                leaf,
                weight,
                solver: Mutex::new(Solver::new(small, 1)),
            })
            .collect();
        let mut fix = vec![[[0.0; TYPES]; 2]; nodes.len()];
        for s in &spots {
            let solver = s.solver.lock().unwrap();
            for (p, fix) in fix[s.leaf].iter_mut().enumerate() {
                let q = p ^ game.rules.first;
                let mut met = vec![0f32; solver.game.hands[q].len()];
                fold(&solver.game, q, &solver.game.weights[1 - q], 1.0, &mut met);
                for (h, m) in solver.game.hands[q].iter().zip(&met) {
                    fix[hand_type(h[0], h[1])] += s.weight * *m as f64;
                }
            }
        }
        for (leaf, fix) in fix.iter_mut().enumerate() {
            for (p, fix) in fix.iter_mut().enumerate() {
                let all = Matchups::sum(&matchups.pairs, &support[leaf][1 - p]);
                for (f, a) in fix.iter_mut().zip(&all) {
                    *f = if *f > 0.0 { a / *f } else { 0.0 };
                }
            }
        }
        let sampled = checked_down(flops, threads, keep);
        Joint { game, matchups, cells, spots, fix, sampled, support, threads, iterations: 0 }
    }

    /// Mémoire des problèmes d'après flop, en Mo.
    pub fn megabytes(&self) -> u64 {
        self.spots.iter().map(|s| s.solver.lock().unwrap().game.memory()).sum::<u64>() / 1_000_000
    }

    /// Stratégie d'un nœud : une ligne par action.
    pub fn strategy(&self, id: usize, learn: bool) -> Vec<Types> {
        let cell = &self.cells[id];
        let mut out = if learn { cell.regret.clone() } else { cell.average.clone() };
        for t in 0..TYPES {
            let total: f64 = out.iter().map(|row| row[t].max(0.0)).sum();
            let open = cell.open.iter().filter(|o| o[t]).count() as f64;
            for (row, o) in out.iter_mut().zip(&cell.open) {
                row[t] = match (o[t], total > 0.0) {
                    (false, _) => 0.0,
                    (true, true) => row[t].max(0.0) / total,
                    (true, false) => 1.0 / open,
                };
            }
        }
        out
    }

    /// La même stratégie, avec sa petite part de hasard.
    fn slip(&self, id: usize, play: &[Types]) -> Vec<Types> {
        let open = &self.cells[id].open;
        let row = |(play, own): (&Types, &[bool; TYPES])| -> Types {
            std::array::from_fn(|t| {
                let count = open.iter().filter(|o| o[t]).count() as f64;
                (1.0 - SLIP) * play[t] + SLIP * f64::from(own[t]) / count
            })
        };
        play.iter().zip(open).map(row).collect()
    }

    /// Une passe pour un joueur. Rend ses gains par nœud et par type, additionnés sur les mains adverses.
    fn pass(&mut self, player: usize, mode: Mode) -> (Vec<Types>, Vec<Types>) {
        let nodes = &self.game.trunk.nodes;
        let rules = &self.game.rules;
        let learn = matches!(mode, Mode::Learn(_));
        let mut plays: Vec<Vec<Types>> =
            (0..nodes.len()).map(|id| self.strategy(id, learn)).collect();
        let mut reach = vec![[[0.0; TYPES]; 2]; nodes.len()];
        for p in 0..2 {
            reach[0][p] = std::array::from_fn(|t| rules.ranges[p][t] as f64);
        }
        for (id, node) in nodes.iter().enumerate() {
            let Kind::Action { player: p, moves, .. } = &node.kind else { continue };
            let slipped = self.slip(id, &plays[id]);
            for ((_, child), play) in moves.iter().zip(&slipped) {
                reach[*child] = reach[id];
                reach[*child][*p].iter_mut().zip(play).for_each(|(r, f)| *r *= f);
            }
            // L'apprentissage se juge sur la stratégie visée ; une mesure, sur celle qui est jouée.
            if !learn {
                plays[id] = slipped;
            }
        }
        let mut value = vec![[0.0; TYPES]; nodes.len()];
        for (s, part) in self.spots.iter().zip(self.answers(player, mode, &reach)) {
            value[s.leaf].iter_mut().zip(&part).for_each(|(v, x)| *v += s.weight * x);
        }
        for id in (0..nodes.len()).rev() {
            let node = &nodes[id];
            let theirs = &reach[id][1 - player];
            match &node.kind {
                Kind::Flop { .. } => {
                    let met = Matchups::sum(&self.matchups.pairs, theirs);
                    // Sans mise, la part du pot de chaque main est connue : on compense ce que les
                    // tirages gardés lui donnent en trop ou en moins. Les deux joueurs jouent toujours
                    // le même jeu, à somme nulle, avec les bonnes équités.
                    let share = Matchups::sum(&self.matchups.won, theirs);
                    let drawn = Matchups::sum(&self.sampled, theirs);
                    let pot = (node.put[0] + node.put[1] + rules.dead) as f64;
                    for (t, v) in value[id].iter_mut().enumerate() {
                        let fix = self.fix[id][player][t];
                        *v = *v * fix - node.put[player] as f64 * met[t]
                            + pot * (share[t] / 2.0 - drawn[t] * fix);
                    }
                }
                Kind::Fold { loser } => {
                    let gain = self.game.fold_gain(node, *loser, player) as f64;
                    value[id] = Matchups::sum(&self.matchups.pairs, theirs).map(|x| x * gain);
                }
                Kind::Showdown => {
                    let [lose, swing] = self.game.showdown_gain(node).map(|x| x as f64);
                    let met = Matchups::sum(&self.matchups.pairs, theirs);
                    let won = Matchups::sum(&self.matchups.won, theirs);
                    value[id] = std::array::from_fn(|t| lose * met[t] + swing * won[t]);
                }
                Kind::Action { player: p, moves, .. } => {
                    let mut out = [0.0; TYPES];
                    for (t, o) in out.iter_mut().enumerate() {
                        let rows = moves.iter();
                        *o = if *p != player {
                            rows.map(|m| value[m.1][t]).sum()
                        } else if mode == Mode::Best {
                            rows.enumerate()
                                .filter(|(a, _)| self.cells[id].open[*a][t])
                                .map(|(_, m)| value[m.1][t])
                                .fold(f64::MIN, f64::max)
                        } else {
                            rows.enumerate().map(|(a, m)| value[m.1][t] * plays[id][a][t]).sum()
                        };
                    }
                    value[id] = out;
                    if let (Mode::Learn(n), true) = (mode, *p == player) {
                        self.learn(id, n, moves, &value, &plays[id], &reach[id][player]);
                    }
                }
            }
        }
        (value, reach.into_iter().map(|r| r[1 - player]).collect())
    }

    /// Mêmes facteurs d'oubli qu'après le flop.
    fn learn(
        &mut self,
        id: usize,
        n: u32,
        moves: &[(Move, usize)],
        value: &[Types],
        play: &[Types],
        own: &Types,
    ) {
        let n = (n - 1) as f64;
        let up = n.powf(1.5) / (n.powf(1.5) + 1.0);
        let keep = (n / (n + 1.0)).powi(3);
        let cell = &mut self.cells[id];
        for (a, (_, child)) in moves.iter().enumerate() {
            for t in (0..TYPES).filter(|t| cell.open[a][*t]) {
                let r = &mut cell.regret[a][t];
                *r = *r * if *r > 0.0 { up } else { 0.5 } + value[*child][t] - value[id][t];
                let s = &mut cell.average[a][t];
                *s = *s * keep + own[t] * play[a][t];
            }
        }
    }

    /// Gains après chaque flop représentatif, par type, dans l'ordre de `spots`.
    fn answers(&self, player: usize, mode: Mode, reach: &[[Types; 2]]) -> Vec<Types> {
        let next = AtomicUsize::new(0);
        let q = player ^ self.game.rules.first;
        let mut out = vec![[0.0; TYPES]; self.spots.len()];
        let parts: Vec<Vec<(usize, Types)>> = thread::scope(|s| {
            let work: Vec<_> = (0..self.threads)
                .map(|_| {
                    s.spawn(|| {
                        let mut out = vec![];
                        loop {
                            let i = next.fetch_add(1, Ordering::Relaxed);
                            let Some(spot) = self.spots.get(i) else { return out };
                            let mut solver = spot.solver.lock().unwrap();
                            let g = &mut solver.game;
                            for p in 0..2 {
                                let from = &reach[spot.leaf][p ^ self.game.rules.first];
                                for (w, h) in g.weights[p].iter_mut().zip(&g.hands[p]) {
                                    *w = from[hand_type(h[0], h[1])] as f32;
                                }
                            }
                            let mut sum = [0.0; TYPES];
                            // Personne en face : rien à gagner ni à apprendre.
                            if solver.game.weights[1 - q].iter().any(|w| *w > 0.0) {
                                let value = solver.by_hand(q, mode);
                                for (v, h) in value.iter().zip(&solver.game.hands[q]) {
                                    sum[hand_type(h[0], h[1])] += *v as f64;
                                }
                            }
                            out.push((i, sum));
                        }
                    })
                })
                .collect();
            work.into_iter().map(|w| w.join().unwrap()).collect()
        });
        for (i, sum) in parts.into_iter().flatten() {
            out[i] = sum;
        }
        out
    }

    pub fn iterate(&mut self) {
        self.iterations += 1;
        for p in 0..2 {
            self.pass(p, Mode::Learn(self.iterations));
        }
    }

    /// Gain moyen de chaque joueur, puis le même s'il répond parfaitement à l'autre, sur ces flops.
    pub fn check(&mut self) -> [[f64; 2]; 2] {
        let ranges = &self.game.rules.ranges;
        let own = [0, 1].map(|p| -> Types { std::array::from_fn(|t| ranges[p][t] as f64) });
        let met = Matchups::sum(&self.matchups.pairs, &own[1]);
        let pairs: f64 = met.iter().zip(&own[0]).map(|(m, w)| m * w).sum();
        [Mode::Average, Mode::Best].map(|mode| {
            [0, 1].map(|p| {
                let value = self.pass(p, mode).0[0];
                value.iter().zip(&own[p]).filter(|x| *x.1 > 0.0).map(|(v, w)| v * w).sum::<f64>()
                    / pairs
            })
        })
    }

    /// Gain moyen de chaque action préflop par type, compté depuis le début du coup. `None` : écartée, ou
    /// adversaire absent.
    pub fn gains(&mut self) -> Vec<Vec<Vec<Option<f64>>>> {
        let sides = [0, 1].map(|p| self.pass(p, Mode::Average));
        let nodes = &self.game.trunk.nodes;
        (0..nodes.len())
            .map(|id| {
                let Kind::Action { player, moves, .. } = &nodes[id].kind else { return vec![] };
                let (value, theirs) = &sides[*player];
                let met = Matchups::sum(&self.matchups.pairs, &theirs[id]);
                let row = |(a, m): (usize, &(Move, usize))| {
                    (0..TYPES)
                        .map(|t| {
                            let known = self.support[m.1][*player][t] > 0.0
                                && self.cells[id].open[a][t]
                                && met[t] > 1e-9;
                            known.then(|| value[m.1][t] / met[t])
                        })
                        .collect()
                };
                moves.iter().enumerate().map(row).collect()
            })
            .collect()
    }
}

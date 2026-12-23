//! Contrôle du coup entier par une meilleure réponse sans regroupement.
//!
//! L'adversaire parfait voit ses cartes et le tableau exacts, connaît la stratégie jouée, et y répond main
//! par main. Tous les turns et toutes les rivières sont énumérés ; seuls les flops sont échantillonnés, et
//! l'écart est encadré. Quand l'adversaire choisit ses décisions préflop sur une moitié des flops et compte
//! ses gains sur l'autre, il choisit un peu mal : borne basse. Quand il choisit et compte sur les mêmes
//! flops, il semble les deviner : borne haute.

use crate::cards::{COMBOS, Card, combo_index};
use crate::deal::{Deal, Grouper, HANDS, Random, TYPES, hand_type};
use crate::game::Game;
use crate::joint::{betting, leaders};
use crate::native::Solver;
use crate::solve;
use crate::train::Trainer;

use crate::whole::{
    Kind, MAX_MOVES, Mode, Node, Part, River, Store, Walk, Whole, frequencies, slice,
};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::thread;

/// Carte à venir, cartes équivalentes par échange de couleurs.
struct Next {
    card: Card,
    twins: Vec<(Card, [u8; 4])>,
}
fn runouts(board: &[Card]) -> Vec<Next> {
    let ranks = |s: u8| board.iter().filter(|c| *c & 3 == s).fold(0u16, |m, c| m | 1 << (c >> 2));
    let mut out: Vec<Next> = vec![];
    for c in (0..52u8).filter(|c| !board.contains(c)) {
        let suit = c & 3;
        let lead = (0..=suit).find(|s| ranks(*s) == ranks(suit)).unwrap();
        let mut swap = [0, 1, 2, 3];
        swap.swap(lead as usize, suit as usize);
        let card = c & !3 | lead;
        match out.iter_mut().find(|n| n.card == card) {
            Some(n) => n.twins.push((c, swap)),
            None => out.push(Next { card, twins: vec![(c, swap)] }),
        }
    }
    out
}

struct Street {
    board: Vec<Card>,
    group: Vec<u8>,
    family: usize,
    next: Vec<(Next, Street)>,
    /// À la rivière.
    deal: Option<Deal>,
}

struct Answer<'a> {
    game: &'a Whole,
    part: &'a Part,
    store: &'a mut Store,
    player: usize,
    mode: Mode,
    hands: &'a [[Card; 2]],
    scratch: Vec<f32>,
    river: River,
}

impl Answer<'_> {
    /// Gains au nœud `id` sur la rue `s`, dans l'ordre de `combo_index`.
    fn run(&mut self, id: usize, s: &Street, reach: &[f32]) -> Vec<f32> {
        let part = self.part;
        let node = &part.nodes[id];
        let street = s.board.len() - 2;
        let mut out = vec![0f32; COMBOS];
        if let Some(deal) = &s.deal {
            let theirs: Vec<f32> = deal.index.iter().map(|i| reach[*i as usize]).collect();
            let mut value = vec![0f32; HANDS];
            let mode = self.mode;
            let (game, player, river) = (self.game, self.player, &mut self.river);
            Walk { game, part, deal, player, mode, flops: None, gains: None, river }.run(
                id,
                self.store,
                &theirs,
                &mut value,
                &mut self.scratch,
            );
            deal.index.iter().zip(&value).for_each(|(i, v)| out[*i as usize] = *v);
            return out;
        }
        if node.street > street || matches!(node.kind, Kind::Showdown) {
            let chance = 1.0 / (48 - s.board.len()) as f32;
            for (next, below) in &s.next {
                let theirs: Vec<f32> = reach
                    .iter()
                    .zip(self.hands)
                    .map(|(r, h)| if h.contains(&next.card) { 0.0 } else { *r })
                    .collect();
                let value = self.run(id, below, &theirs);
                for (_, swap) in &next.twins {
                    let map = |c: Card| c & !3 | swap[c as usize & 3];
                    for (o, [a, b]) in out.iter_mut().zip(self.hands) {
                        *o += chance * value[combo_index(map(*a), map(*b))];
                    }
                }
            }
            return out;
        }
        match &node.kind {
            Kind::Fold { loser } => {
                let gain = self.game.fold_gain(node, *loser, self.player);
                fold(self.hands, &s.board, reach, gain, &mut out);
            }
            Kind::Action { player, moves, at } => {
                let k = moves.len();
                let mut table = vec![0f32; 169 * MAX_MOVES];
                let range = slice(s.family, street, *at, k);
                let table = &mut table[..range.len()];
                frequencies(&self.store.average[range], k, table);
                let f = |i: usize, a: usize| table[s.group[i] as usize * k + a];
                for (a, (_, child)) in moves.iter().enumerate() {
                    if *player == self.player {
                        let value = self.run(*child, s, reach);
                        for (i, (o, v)) in out.iter_mut().zip(&value).enumerate() {
                            *o = match self.mode {
                                Mode::Best if a == 0 => *v,
                                Mode::Best => o.max(*v),
                                _ => *o + v * f(i, a),
                            };
                        }
                    } else {
                        let theirs: Vec<f32> =
                            reach.iter().enumerate().map(|(i, r)| r * f(i, a)).collect();
                        let value = self.run(*child, s, &theirs);
                        out.iter_mut().zip(&value).for_each(|(o, v)| *o += v);
                    }
                }
            }
            _ => unreachable!("nœud du tronc"),
        }
        out
    }
}

fn fold(hands: &[[Card; 2]], board: &[Card], reach: &[f32], gain: f32, out: &mut [f32]) {
    let mut total = 0f64;
    let mut by_card = [0f64; 52];
    for (r, h) in reach.iter().zip(hands) {
        total += *r as f64;
        h.iter().for_each(|c| by_card[*c as usize] += *r as f64);
    }
    for ((o, r), h) in out.iter_mut().zip(reach).zip(hands) {
        if !h.iter().any(|c| board.contains(c)) {
            let free = total + *r as f64 - by_card[h[0] as usize] - by_card[h[1] as usize];
            *o = free as f32 * gain;
        }
    }
}

fn street(grouper: &mut Grouper, board: &[Card]) -> Street {
    if board.len() == 5 {
        let none = vec![0; COMBOS];
        let deal = grouper.finish(board.try_into().unwrap(), &none, &none);
        return Street {
            board: board.to_vec(),
            group: vec![],
            family: 0,
            next: vec![],
            deal: Some(deal),
        };
    }
    let group = if board.len() == 3 { grouper.flop(board) } else { grouper.groups(board) };
    let next = runouts(board)
        .into_iter()
        .map(|n| {
            let mut full = board.to_vec();
            full.push(n.card);
            let s = street(grouper, &full);
            (n, s)
        })
        .collect();
    Street { family: crate::deal::family(board), board: board.to_vec(), group, next, deal: None }
}

pub struct Audit {
    pub flops: usize,
    /// Gain moyen de chaque joueur avec les stratégies calculées, en centièmes de grosse blinde.
    pub values: [f64; 2],
    /// Gain moyen de chaque joueur s'il répond parfaitement à l'autre : bornes basse et haute.
    pub best: [[f64; 2]; 2],
}
impl Audit {
    /// Ce que gagne en plus un adversaire parfait, en moyenne sur les deux places : bornes basse et haute.
    pub fn gap(&self) -> [f64; 2] {
        self.best.map(|b| (b[0] + b[1] - self.values[0] - self.values[1]) / 2.0)
    }
}

/// Poids total des paires de mains sans carte commune, entre elles ni avec le flop.
fn compatible(hands: &[[Card; 2]], ranges: &[Vec<f32>; 2], flop: &[Card]) -> f64 {
    let weight = |p: usize, h: &[Card; 2]| {
        if h.iter().any(|c| flop.contains(c)) {
            return 0.0;
        }
        ranges[p][hand_type(h[0], h[1])] as f64
    };
    let mut total = 0.0;
    let mut by_card = [0f64; 52];
    for h in hands {
        total += weight(1, h);
        h.iter().for_each(|c| by_card[*c as usize] += weight(1, h));
    }
    let free =
        |h: &[Card; 2]| total + weight(1, h) - by_card[h[0] as usize] - by_card[h[1] as usize];
    hands.iter().map(|h| weight(0, h) * free(h)).sum()
}

/// Une valeur par type de main à chaque fin de tronc : `[flop][joueur][mode][feuille]`.
type Leaves = Vec<[f64; TYPES]>;

/// Qui joue après le flop.
#[derive(Clone, Copy, PartialEq)]
pub enum After {
    /// La solution elle-même, avec ses mains regroupées.
    Grouped,
    /// Le solveur d'après flop, mains distinctes, avec ce nombre d'itérations : ce que fait
    /// l'application. L'écart ne porte alors que sur les décisions préflop.
    Solved(u32),
}

/// Turns, et rivières par turn, gardés pour résoudre un flop.
const KEEP: [usize; 2] = [16, 6];

/// Résout la fin du coup `node` sur un flop. Gains de chaque joueur dans l'ordre de `combo_index`, comptés
/// depuis le début du coup et additionnés sur les mains adverses.
fn solved(
    game: &Whole,
    node: &Node,
    leader: Option<usize>,
    reach: &[[f32; TYPES]; 2],
    flop: &[Card],
    iterations: u32,
) -> [Vec<f32>; 2] {
    let rules = &game.rules;
    // Le solveur d'après flop nomme 0 le joueur qui parle le premier.
    let place = |p: usize| p ^ rules.first;
    let betting = betting(rules, node, leader);
    // Une main absente garde un poids infime : son gain dit ce que rapporterait un écart de stratégie.
    let range = |p: usize| -> Vec<f32> {
        let weight = |[a, b]: &[Card; 2]| reach[place(p)][hand_type(*a, *b)].max(1e-6);
        crate::deal::all_hands().iter().map(weight).collect()
    };
    let mut small = Game::new(flop, &[range(0), range(1)], &betting).expect("flop jouable");
    small.keep = Some(KEEP);
    let mut solver = Solver::new(small, 1);
    (0..iterations).for_each(|_| solver.iterate());
    [0, 1].map(|player| {
        let p = place(player);
        let played = solver.by_hand(p, solve::Mode::Average);
        // Sans stratégie apprise, une main absente répond au mieux.
        let best = solver.by_hand(p, solve::Mode::Best);
        let g = &solver.game;
        let mut met = vec![0f32; COMBOS];
        let mut theirs = vec![0f32; COMBOS];
        for (h, w) in g.hands[1 - p].iter().zip(&g.weights[1 - p]) {
            theirs[combo_index(h[0], h[1])] = *w;
        }
        fold(&crate::deal::all_hands(), flop, &theirs, 1.0, &mut met);
        let mut out = vec![0f32; COMBOS];
        for (i, h) in g.hands[p].iter().enumerate() {
            let c = combo_index(h[0], h[1]);
            let value = if g.weights[p][i] < 0.01 { best[i] } else { played[i] };
            out[c] = value - node.put[player] * met[c];
        }
        out
    })
}

pub fn audit(
    trainer: &mut Trainer,
    after: After,
    flops: usize,
    threads: usize,
    seed: u64,
) -> Audit {
    let mut random = Random(seed);
    let list: Vec<[Card; 3]> =
        (0..flops).map(|_| random.board()[..3].try_into().unwrap()).collect();
    let game = &trainer.game;
    let hands = crate::deal::all_hands();
    let trunk = &game.trunk;
    // Probabilité d'arrivée de chaque joueur à chaque nœud du tronc, par type.
    let mut reach = vec![[[1f32; TYPES]; 2]; trunk.nodes.len()];
    let leader = leaders(game);
    for p in 0..2 {
        reach[0][p].copy_from_slice(&game.rules.ranges[p]);
    }
    for id in 0..trunk.nodes.len() {
        let Kind::Action { player, moves, .. } = &trunk.nodes[id].kind else { continue };
        let f = trainer.preflop(id);
        for (a, (_, child)) in moves.iter().enumerate() {
            reach[*child] = reach[id];
            for t in 0..TYPES {
                reach[*child][*player][t] *= f[a][t];
            }
        }
    }
    let modes = [Mode::Average, Mode::Best];
    let next = AtomicUsize::new(0);
    // Par moitié des flops, puis gains moyens et meilleures réponses, par joueur.
    let blank = || vec![vec![[0f64; TYPES]; trunk.nodes.len()]; 8];
    let trainer = &*trainer;
    let parts: Vec<Vec<Leaves>> = thread::scope(|s| {
        let work: Vec<_> = (0..threads)
            .map(|_| {
                s.spawn(|| {
                    let mut grouper = Grouper::default();
                    let mut sum = blank();
                    // Une copie de la moyenne par fil : le parcours emprunte les données en écriture.
                    let mut stores: Vec<Store> = (0..game.rests.len())
                        .map(|r| Store {
                            regret: vec![],
                            average: trainer.store(r).average.clone(),
                        })
                        .collect();
                    loop {
                        let i = next.fetch_add(1, Ordering::Relaxed);
                        let Some(flop) = list.get(i) else { return sum };
                        let place = street(&mut grouper, flop);
                        for (id, node) in trunk.nodes.iter().enumerate() {
                            if let (Kind::Flop { .. }, After::Solved(n)) = (&node.kind, after) {
                                let value = solved(game, node, leader[id], &reach[id], flop, n);
                                for (player, value) in value.iter().enumerate() {
                                    for ([a, b], v) in hands.iter().zip(value) {
                                        let t = hand_type(*a, *b);
                                        // Le solveur joue déjà au mieux : les deux modes se valent.
                                        for m in 0..2 {
                                            let slot = 4 * (i % 2) + 2 * m + player;
                                            sum[slot][id][t] += *v as f64;
                                        }
                                    }
                                }
                                continue;
                            }
                            for player in 0..2 {
                                let theirs: Vec<f32> = hands
                                    .iter()
                                    .map(|[a, b]| {
                                        let free = !flop.contains(a) && !flop.contains(b);
                                        let r = reach[id][1 - player][hand_type(*a, *b)];
                                        if free { r } else { 0.0 }
                                    })
                                    .collect();
                                for (m, mode) in modes.into_iter().enumerate() {
                                    let mut fresh = Store { regret: vec![], average: vec![] };
                                    let (part, store, from) = match &node.kind {
                                        Kind::Action { .. } => continue,
                                        Kind::Flop { rest } => {
                                            (&game.rests[*rest], &mut stores[*rest], 0)
                                        }
                                        _ if m == 1 => continue,
                                        _ => (trunk, &mut fresh, id),
                                    };
                                    let scratch = Walk::scratch(part);
                                    let value = Answer {
                                        game,
                                        part,
                                        store,
                                        player,
                                        mode,
                                        hands: &hands,
                                        scratch,
                                        river: River::default(),
                                    }
                                    .run(from, &place, &theirs);
                                    for ([a, b], v) in hands.iter().zip(&value) {
                                        sum[4 * (i % 2) + 2 * m + player][id][hand_type(*a, *b)] +=
                                            *v as f64;
                                    }
                                }
                            }
                        }
                    }
                })
            })
            .collect();
        work.into_iter().map(|w| w.join().unwrap()).collect()
    });
    let mut sum = blank();
    for part in &parts {
        for (s, p) in sum.iter_mut().zip(part) {
            for (x, y) in s.iter_mut().zip(p) {
                x.iter_mut().zip(y).for_each(|(x, y)| *x += y);
            }
        }
    }
    const ALL: usize = 2;
    // Remontée du tronc sur les flops d'une moitié, ou sur tous. `best` : meilleure réponse après le flop ; avant le
    // flop aussi si `choose` donne la moitié sur laquelle choisir, par type de main.
    let climb = |player: usize, half: usize, best: bool, choose: Option<usize>| -> f64 {
        let leaf = |half: usize, id: usize| {
            let mode = usize::from(best && matches!(trunk.nodes[id].kind, Kind::Flop { .. }));
            let of = |half: usize| &sum[4 * half + 2 * mode + player][id];
            if half < ALL { *of(half) } else { std::array::from_fn(|t| of(0)[t] + of(1)[t]) }
        };
        // Gains sur la moitié où l'on choisit, puis sur celle où l'on compte.
        let mut value = vec![[[0f64; TYPES]; 2]; trunk.nodes.len()];
        for id in (0..trunk.nodes.len()).rev() {
            let Kind::Action { player: p, moves, .. } = &trunk.nodes[id].kind else {
                value[id] = [leaf(choose.unwrap_or(half), id), leaf(half, id)];
                continue;
            };
            let f = trainer.preflop(id);
            for t in 0..TYPES {
                let of = |c: usize| [value[c][0][t], value[c][1][t]];
                let picked = if *p == player && choose.is_some() {
                    let first = |x: &[f64; 2], y: &[f64; 2]| x[0].total_cmp(&y[0]);
                    moves.iter().map(|m| of(m.1)).max_by(first).unwrap()
                } else {
                    moves.iter().enumerate().fold([0.0; 2], |sum, (a, (_, child))| {
                        let weight = if *p == player { f[a][t] as f64 } else { 1.0 };
                        let v = of(*child);
                        [sum[0] + weight * v[0], sum[1] + weight * v[1]]
                    })
                };
                value[id][0][t] = picked[0];
                value[id][1][t] = picked[1];
            }
        }
        let mine = &game.rules.ranges[player];
        value[0][1].iter().zip(mine).map(|(v, w)| v * *w as f64).sum()
    };
    let share: f64 = list.iter().map(|f| compatible(&hands, &game.rules.ranges, f)).sum();
    let both = |f: &dyn Fn(usize, usize) -> f64| [0, 1].map(|p| (f(p, 0) + f(p, 1)) / share);
    Audit {
        flops,
        values: both(&|p, half| climb(p, half, false, None)),
        best: [
            both(&|p, half| climb(p, half, true, Some(1 - half))),
            [0, 1].map(|p| climb(p, ALL, true, Some(ALL)) / share),
        ],
    }
}

//! Fabrique des rivières à trois joueurs pour les puzzles. Le calcul est celui du solveur de table
//! (`multiway`, échantillonnage externe) ; chaque réponse est ensuite jugée en énumérant toutes les mains
//! adverses. À trois, un petit gain possible ne prouve pas un équilibre : d'où deux apprentissages
//! indépendants, qui doivent donner la même note.
//!
//! Situation : le bouton ouvre à 2,5 bb à 100 bb, les deux blindes suivent. Les ranges d'avant le flop sont
//! écrites à la main ; celles de la rivière sont ce qu'il en reste après le flop et la turn, résolus une rue
//! à la fois.

use crate::cards::{COMBOS, Card, combo_index, evaluate_cards};
use crate::multiway::{GROUPS, Menu, Street, combos, replay};
use crate::puzzle::grade::{GAP, Grade, SPREAD, grade, sure};
use crate::puzzle::post::{RARE_SPOT, rare};
use crate::puzzle::text::act;
use crate::puzzle::three::{BUTTON, LINE, RAKE, STACK};
use crate::range::parse_range;
use crate::sampling::{Node, Rng};
use crate::table::{Act, Hand, MAX, Phase, Setup, TableRake};
use crate::tree::Move;

type Holding = ([Card; 2], f32, u32);
type Reach = [Vec<f32>; 3];

/// Bouton, petite blinde, grosse blinde : un choix courant à 100 bb, montré tel quel dans la correction.
const RANGES: [&str; 3] = [
    "22+,A2s+,K7s+,Q8s+,J8s+,T8s+,97s+,87s,76s,65s,54s,A7o+,KTo+,QTo+,JTo",
    "22-TT,A2s-AJs,KTs+,QTs+,JTs,T9s,98s,87s,76s,AJo,KQo",
    "22-99,A2s-ATs,K8s-KQs,Q9s+,J9s+,T8s+,98s,87s,76s,65s,54s,A9o-AJo,KTo+,QTo+,JTo",
];
/// Actions du flop, puis de la turn, avant la rivière : tout le monde dit parole, ou le bouton mise au flop.
const BEFORE: [[&[usize]; 2]; 2] = [[&[0, 0, 0], &[0, 0, 0]], [&[0, 0, 1, 1, 1], &[0, 0, 0]]];

struct Trio {
    street: Street,
    /// Cartes, poids et force de chaque main, par joueur.
    hands: [Vec<Holding>; 3],
}

fn clash(a: &[Card; 2], b: &[Card; 2]) -> bool {
    a.iter().any(|c| b.contains(c))
}

impl Trio {
    /// Somme, pour chaque main de `me`, de `f(sa main, les deux autres)` pesée par `reach`.
    fn sum(&self, me: usize, reach: &Reach, f: &dyn Fn([u32; 3]) -> f64) -> Vec<f64> {
        let [p, q] = [(me + 1) % 3, (me + 2) % 3];
        let live = |x: usize| -> Vec<(&Holding, f64)> {
            let all = self.hands[x].iter().zip(&reach[x]);
            all.filter(|(_, w)| **w > 1e-6).map(|(h, w)| (h, *w as f64)).collect()
        };
        let (one, two) = (live(p), live(q));
        // Les forces, rangées par place : 1 pour la plus faible des trois.
        let mut known = [[[f64::NAN; 4]; 4]; 4];
        for a in 1..4u32 {
            for b in 1..4u32 {
                for c in 1..4u32 {
                    let mut by_seat = [0; 3];
                    (by_seat[me], by_seat[p], by_seat[q]) = (a, b, c);
                    known[a as usize][b as usize][c as usize] = f(by_seat);
                }
            }
        }
        self.hands[me]
            .iter()
            .map(|(mine, _, x)| {
                let mut sum = 0.0;
                for ((a, _, y), wa) in one.iter().filter(|h| !clash(mine, &h.0.0)) {
                    for ((b, _, z), wb) in &two {
                        if !clash(mine, b) && !clash(a, b) {
                            let rank = |v: u32| {
                                1 + (*x < v) as usize + (*y < v) as usize + (*z < v) as usize
                            };
                            sum += wa * wb * known[rank(*x)][rank(*y)][rank(*z)];
                        }
                    }
                }
                sum
            })
            .collect()
    }

    /// Gain de chaque main de `me` depuis le nœud `id`, compté du début de la rue. Les autres suivent leur
    /// stratégie moyenne ; `me` aussi, ou au mieux main par main si `best`.
    fn worth(&self, id: usize, me: usize, best: bool, reach: &Reach) -> Vec<f64> {
        let hand = &self.street.hands[id];
        if hand.phase != Phase::Betting {
            return self.end(hand, me, reach);
        }
        let (who, play) = self.street.look(id).unwrap();
        let gains: Vec<Vec<f64>> = (0..self.street.moves[id].len())
            .map(|a| self.worth(self.kid(id, a), me, best, &self.after(who, &play, a, me, reach)))
            .collect();
        let mix = |i: usize| match (who == me, best) {
            (false, _) => gains.iter().map(|g| g[i]).sum(),
            (true, true) => gains.iter().map(|g| g[i]).fold(f64::NEG_INFINITY, f64::max),
            (true, false) => {
                (0..gains.len()).map(|a| gains[a][i] * self.share(who, &play, a, i) as f64).sum()
            }
        };
        (0..self.hands[me].len()).map(mix).collect()
    }
    fn kid(&self, id: usize, a: usize) -> usize {
        match &self.street.tree.nodes[id] {
            Node::Act { kids, .. } => kids[a] as usize,
            Node::End(_) => unreachable!(),
        }
    }
    fn share(&self, who: usize, play: &[f32], a: usize, i: usize) -> f32 {
        let [x, y] = self.hands[who][i].0;
        play[a * COMBOS + combo_index(x, y)]
    }
    /// Poids après l'action `a` de `who`. Ceux de `me` ne bougent pas : il joue ce qu'il veut.
    fn after(&self, who: usize, play: &[f32], a: usize, me: usize, reach: &Reach) -> Reach {
        let mut next = reach.clone();
        if who != me {
            let shares = (0..next[who].len()).map(|i| self.share(who, play, a, i));
            let shares: Vec<f32> = shares.collect();
            next[who].iter_mut().zip(shares).for_each(|(w, s)| *w *= s);
        }
        next
    }
    fn end(&self, hand: &Hand, me: usize, reach: &Reach) -> Vec<f64> {
        let mut end = *hand;
        if end.phase == Phase::Deal {
            end.phase = Phase::Runout;
        }
        let seats = &self.street.seats;
        self.sum(me, reach, &|ranks| {
            let mut forces = [0; MAX];
            (0..3).for_each(|p| forces[seats[p]] = ranks[p]);
            let s = seats[me];
            (end.settle(&forces).unwrap().stacks[s] - self.street.hands[0].stacks[s]) as f64
        })
    }
}

/// Une main à une décision : fréquence et perte de chaque action, gain de la meilleure, équité, poids.
struct Line {
    moves: Vec<(f32, f32)>,
    best: f64,
    equity: f64,
    weight: f64,
}

struct Point {
    log: Vec<(u8, Act)>,
    hero: usize,
    pot: i64,
    call: i64,
    moves: Vec<Act>,
    reach: Reach,
    lines: Vec<Line>,
}

fn bets(m: &Act) -> Move {
    if let Act::To(x) = m { Move::Bet(*x as f32) } else { Move::Check }
}

impl Trio {
    fn new(street: Street, ranges: &[Vec<f32>; 3], board: &[Card]) -> Trio {
        let hands = ranges.each_ref().map(|r| {
            combos()
                .zip(r)
                .filter(|(h, w)| **w > 0.0 && !h.iter().any(|c| board.contains(c)))
                .map(|(h, w)| (h, *w, evaluate_cards(board.iter().chain(&h).copied())))
                .collect()
        });
        Trio { street, hands }
    }
    fn full(&self) -> Reach {
        std::array::from_fn(|p| self.hands[p].iter().map(|h| h.1).collect())
    }
    /// Ce que le joueur qui y gagne le plus gagnerait à changer seul de stratégie, en part du pot.
    fn gap(&self) -> f64 {
        let full = self.full();
        let gain = |me: usize| {
            let mass = self.sum(me, &full, &|_| 1.0);
            let mean =
                |v: Vec<f64>| v.iter().zip(&full[me]).map(|(x, w)| x * *w as f64).sum::<f64>();
            let (best, own) = (self.worth(0, me, true, &full), self.worth(0, me, false, &full));
            (mean(best) - mean(own)) / mean(mass)
        };
        (0..3).map(gain).fold(0.0, f64::max) / self.street.hands[0].pot() as f64
    }
    /// Décision après `path`. `None` si le coup y est fini, ou si la ligne est trop rare pour être sûre.
    fn point(&self, path: &[usize]) -> Option<Point> {
        self.decision(path, true)
    }
    /// Toutes les mains de celui qui parle après `path`, même si la ligne est rare.
    fn lines(&self, path: &[usize]) -> Vec<Line> {
        self.decision(path, false).map_or(vec![], |p| p.lines)
    }
    fn decision(&self, path: &[usize], common: bool) -> Option<Point> {
        let id = self.street.follow(path)?;
        let (me, play) = self.street.look(id)?;
        // `reach` : poids après la ligne ; `free` : le même, sauf pour celui qui décide.
        let (mut reach, mut free) = (self.full(), self.full());
        let (mut log, mut odds) = (vec![], 1.0);
        for (k, a) in path.iter().enumerate() {
            let at = self.street.follow(&path[..k]).unwrap();
            let (who, play) = self.street.look(at).unwrap();
            let before: f32 = reach[who].iter().sum();
            reach = self.after(who, &play, *a, 3, &reach);
            free = self.after(who, &play, *a, me, &free);
            let share = reach[who].iter().sum::<f32>() / before.max(1e-9);
            odds *= share;
            let floor = rare(self.street.moves[at].iter().map(bets));
            if common && (share < floor || odds < RARE_SPOT) {
                return None;
            }
            log.push((2, self.street.moves[at][*a]));
        }
        let hand = &self.street.hands[id];
        let mass = self.sum(me, &free, &|_| 1.0);
        let won = self.sum(me, &free, &|r| {
            let top = *r.iter().max().unwrap();
            if r[me] == top { 1.0 / r.iter().filter(|x| **x == top).count() as f64 } else { 0.0 }
        });
        let gains: Vec<Vec<f64>> = (0..self.street.moves[id].len())
            .map(|a| self.worth(self.kid(id, a), me, true, &free))
            .collect();
        let lines = (0..mass.len()).map(|i| {
            let best = gains.iter().map(|g| g[i]).fold(f64::NEG_INFINITY, f64::max);
            let loss = |g: &Vec<f64>| ((best - g[i]) / mass[i] / hand.pot() as f64) as f32;
            Line {
                moves: (gains.iter().enumerate())
                    .map(|(a, g)| (self.share(me, &play, a, i), loss(g)))
                    .collect(),
                best: best / mass[i],
                equity: won[i] / mass[i],
                weight: reach[me][i] as f64 * mass[i],
            }
        });
        Some(Point {
            log,
            hero: me,
            pot: hand.pot(),
            call: hand.legal()?.call,
            moves: self.street.moves[id].clone(),
            lines: lines.collect(),
            reach,
        })
    }
}

/// Vrai si la note de chaque action tient et si se tromper coûte assez.
fn firm(l: &Line) -> bool {
    l.moves.iter().all(|m| sure(m.1, m.0, false)) && l.moves.iter().any(|m| m.1 >= SPREAD)
}
fn notes(l: &Line) -> Vec<Grade> {
    l.moves.iter().map(|m| grade(m.1, m.0)).collect()
}

/// Donnes apprises : par rue avant la rivière, puis à la rivière.
pub const EARLY: u32 = 1_000_000;
pub const LATE: u32 = 16_000_000;
const PARTS: u32 = 40;

struct Start {
    board: [Card; 5],
    hand: Hand,
    log: Vec<(u8, Act)>,
    ranges: [Vec<f32>; 3],
}

fn learn(
    hand: Hand,
    board: &[Card],
    ranges: &[Vec<f32>; 3],
    seed: u64,
    deals: u32,
) -> Option<Street> {
    let menu = Menu { bets: vec![0.75], raises: vec![1.0], max_raises: 2 };
    let all = ranges.each_ref().map(|r| &r[..]);
    // À la rivière, chaque main joue pour elle-même. Réunies par force, celles qui bloquent une couleur et les
    // autres jouaient pareil : changer seul de stratégie rapportait alors de 1 à 3 % du pot, contre 0,2 %.
    let count = if board.len() == 5 { COMBOS } else { GROUPS };
    let mut s = Street::grouped(hand, board, &all, &menu, &[], None, (seed, count)).ok()?;
    for _ in 0..PARTS {
        s.step(deals / PARTS).ok()?;
    }
    Some(s)
}

/// Rivière numéro `k` : tableau au hasard, et ranges après les deux premières rues.
fn start(k: u32) -> Option<Start> {
    let mut rng = Rng::new(k as u64 + 1);
    let mut board: Vec<Card> = vec![];
    while board.len() < 5 {
        let c = rng.below(52) as Card;
        if !board.contains(&c) {
            board.push(c);
        }
    }
    let mut setup = Setup::even(9, STACK, 50, 100);
    setup.button = BUTTON as usize;
    setup.rake = TableRake { rate: RAKE[0] as f64, cap: RAKE[1] as i64, no_flop_no_drop: true };
    let mut hand = replay(setup, &LINE).ok()?;
    let mut ranges = RANGES.map(|r| parse_range(r).unwrap());
    let mut log = vec![];
    for (street, path) in BEFORE[k as usize % BEFORE.len()].iter().enumerate() {
        hand.next_street().ok()?;
        let s = learn(hand, &board[..3 + street], &ranges, 1, EARLY)?;
        for (i, a) in path.iter().enumerate() {
            let at = s.follow(&path[..i])?;
            let (who, play) = s.look(at)?;
            let row = &play[a * COMBOS..][..COMBOS];
            ranges[who].iter_mut().zip(row).for_each(|(w, p)| *w *= p);
            log.push((street as u8, s.moves[at][*a]));
            hand.act(s.moves[at][*a]).ok()?;
        }
    }
    hand.next_street().ok()?;
    // Une main que la ligne n'emmène presque jamais ici ne compte plus.
    for r in &mut ranges {
        let top = r.iter().fold(0f32, |a, b| a.max(*b));
        r.iter_mut().for_each(|w| *w = if *w < 0.01 * top { 0.0 } else { *w / top });
    }
    Some(Start { board: board.try_into().unwrap(), hand, log, ranges })
}

impl Start {
    fn solve(&self, seed: u64, deals: u32) -> Option<Trio> {
        let street = learn(self.hand, &self.board, &self.ranges, seed, deals)?;
        Some(Trio::new(street, &self.ranges, &self.board))
    }
}

/// Ce que donne une rivière : décisions gardées, écrites pour `three::Rivers`, et ce qui a été écarté.
#[derive(Default)]
pub struct Made {
    pub spots: Vec<Vec<u8>>,
    pub rows: usize,
    /// Écart au-dessus du seuil, dans l'un des deux apprentissages.
    pub loose: bool,
    pub gap: f64,
    /// Mains notées sûres une fois, mais pas deux fois pareil.
    pub shaky: usize,
}

/// Suites d'actions de l'arbre, la plus courte d'abord.
fn paths(s: &Street) -> Vec<Vec<usize>> {
    let mut out = vec![vec![]];
    let mut at = 0;
    while at < out.len() {
        let id = s.follow(&out[at]).unwrap();
        for a in 0..s.moves[id].len() {
            let next = [&out[at][..], &[a]].concat();
            if s.look(s.follow(&next).unwrap()).is_some() {
                out.push(next);
            }
        }
        at += 1;
    }
    out
}

fn hands() -> [Vec<[Card; 2]>; 3] {
    RANGES.map(|r| {
        let r = parse_range(r).unwrap();
        combos().zip(r).filter(|x| x.1 > 0.0).map(|x| x.0).collect()
    })
}

/// Début du fichier des rivières : les mains de chacun, puis le nombre de décisions.
pub fn head(spots: usize) -> Vec<u8> {
    let mut out = vec![];
    for h in hands() {
        out.extend((h.len() as u16).to_le_bytes());
        out.extend(h.iter().flatten());
    }
    out.extend((spots as u16).to_le_bytes());
    out
}

pub fn make(k: u32) -> Option<Made> {
    let start = start(k)?;
    let two = [start.solve(1, LATE)?, start.solve(2, LATE)?];
    let gap = two[0].gap().max(two[1].gap());
    let mut out = Made { gap, loose: gap > GAP as f64, ..Made::default() };
    if out.loose {
        return Some(out);
    }
    for path in paths(&two[0].street) {
        let (Some(a), Some(b)) = (two[0].point(&path), two[1].point(&path)) else { continue };
        let top = a.lines.iter().map(|l| l.weight).fold(0.0, f64::max);
        let mut rows = vec![];
        for (i, (x, y)) in a.lines.iter().zip(&b.lines).enumerate() {
            // Plus rare que cela dans la range : même règle qu'à deux joueurs.
            if x.weight < 0.05 * top || x.weight.is_nan() || !firm(x) {
                continue;
            }
            if !firm(y) || notes(x) != notes(y) {
                out.shaky += 1;
                continue;
            }
            rows.push((i, x));
        }
        if rows.is_empty() {
            continue;
        }
        out.rows += rows.len();
        out.spots.push(write(&start, &two[0], &a, &rows, gap, top));
    }
    Some(out)
}

fn write(s: &Start, t: &Trio, p: &Point, rows: &[(usize, &Line)], gap: f64, top: f64) -> Vec<u8> {
    let mut out = s.board.to_vec();
    let short = |out: &mut Vec<u8>, x: f64| out.extend((x.round() as u16).to_le_bytes());
    let put = |out: &mut Vec<u8>, a: &Act| {
        let (kind, to) = act(a);
        out.push(kind as u8);
        out.extend((to as u16).to_le_bytes());
    };
    let log = [&s.log[..], &p.log].concat();
    out.push(log.len() as u8);
    for (street, a) in &log {
        out.push(*street);
        put(&mut out, a);
    }
    out.push(p.hero as u8);
    [p.pot as f64, p.call as f64, gap * 1e5].into_iter().for_each(|x| short(&mut out, x));
    out.push(p.moves.len() as u8);
    p.moves.iter().for_each(|a| put(&mut out, a));
    for (who, list) in hands().iter().enumerate() {
        let most = p.reach[who].iter().fold(0f32, |a, b| a.max(*b));
        out.extend(list.iter().map(|h| {
            let i = t.hands[who].iter().position(|x| x.0 == *h);
            i.map_or(0, |i| (p.reach[who][i] / most * 255.0).round() as u8)
        }));
    }
    out.extend((rows.len() as u16).to_le_bytes());
    for (i, l) in rows {
        out.extend(t.hands[p.hero][*i].0);
        out.push((l.weight / top * 255.0).round().max(1.0) as u8);
        short(&mut out, l.equity * 1e3);
        // Compté depuis maintenant : ce que le joueur a mis dans la rue est déjà au pot.
        let own = t.street.hands[0].stacks[t.street.seats[p.hero]] - stack(t, p);
        out.extend((((l.best + own as f64) * 10.0).round() as i32).to_le_bytes());
        for (play, loss) in &l.moves {
            short(&mut out, *play as f64 * 1e3);
            short(&mut out, (*loss as f64 * 1e4).min(65_535.0));
        }
    }
    out
}

/// Tapis du héros au moment de décider.
fn stack(t: &Trio, p: &Point) -> i64 {
    let mut hand = t.street.hands[0];
    p.log.iter().for_each(|(_, a)| hand.act(*a).unwrap());
    hand.stacks[t.street.seats[p.hero]]
}

/// Contrôle d'une rivière gardée : troisième apprentissage, au hasard différent et `times` fois plus long.
/// Mains comparées, dont note changée, dont meilleur coup devenu erreur, et écart de ce dernier calcul.
pub fn again(k: u32, times: u32) -> Option<([f64; 3], f64)> {
    let start = start(k)?;
    let two = [start.solve(1, LATE)?, start.solve(2, LATE)?];
    if two.iter().any(|t| t.gap() > GAP as f64) {
        return None;
    }
    let long = start.solve(3, LATE * times)?;
    let mut out = [0.0; 3];
    for path in paths(&long.street) {
        let (Some(a), Some(b)) = (two[0].point(&path), two[1].point(&path)) else { continue };
        // La ligne peut être devenue rare : ses notes comptent quand même.
        let c = long.lines(&path);
        for ((x, y), z) in a.lines.iter().zip(&b.lines).zip(&c) {
            if x.weight.is_nan() || !firm(x) || !firm(y) || notes(x) != notes(y) {
                continue;
            }
            let pairs: Vec<_> = notes(x).into_iter().zip(notes(z)).collect();
            out[0] += x.weight;
            if pairs.iter().any(|(x, z)| (*x == Grade::Wrong) != (*z == Grade::Wrong)) {
                out[1] += x.weight;
            }
            if pairs.contains(&(Grade::Best, Grade::Wrong)) {
                out[2] += x.weight;
            }
        }
    }
    Some((out, long.gap()))
}

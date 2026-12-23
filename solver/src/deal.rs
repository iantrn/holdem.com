//! Un tableau tiré au hasard et ce que chaque main y vaut, rue par rue.
//!
//! Avant le flop, les mains sont distinguées par leurs 169 types. Ensuite elles sont regroupées : même
//! famille de tableaux, force proche, potentiel proche. C'est la seule simplification des cartes.

use crate::cards::{COMBOS, Card, combo_index, evaluate};
use std::collections::HashMap;

/// Mains de deux cartes compatibles avec un tableau de cinq cartes.
pub const HANDS: usize = 1081;
pub const TYPES: usize = 169;

/// Familles de tableaux et groupes de mains par famille : préflop, flop, turn, rivière.
pub const FAMILIES: [usize; 4] = [1, 18, 12, 18];
pub const GROUPS: [usize; 4] = [TYPES, 96, 96, 50];

/// Type de main, rangé comme la grille de l'application : as en haut, assorties au-dessus.
pub fn hand_type(a: Card, b: Card) -> usize {
    let (h, l) = ((a >> 2).max(b >> 2) as usize, (a >> 2).min(b >> 2) as usize);
    if a & 3 == b & 3 { (12 - h) * 13 + 12 - l } else { (12 - l) * 13 + 12 - h }
}

/// Toutes les mains, dans l'ordre de `combo_index`.
pub fn all_hands() -> Vec<[Card; 2]> {
    (1..52u8).flat_map(|b| (0..b).map(move |a| [a, b])).collect()
}

/// Générateur SplitMix64 : la même graine redonne les mêmes tableaux.
pub struct Random(pub u64);
impl Random {
    pub fn draw(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9e37_79b9_7f4a_7c15);
        let mut z = self.0;
        z = (z ^ z >> 30).wrapping_mul(0xbf58_476d_1ce4_e5b9);
        z = (z ^ z >> 27).wrapping_mul(0x94d0_49bb_1331_11eb);
        z ^ z >> 31
    }
    pub fn below(&mut self, n: usize) -> usize {
        (((self.draw() >> 32) * n as u64) >> 32) as usize
    }
    pub fn board(&mut self) -> [Card; 5] {
        let mut out = [52; 5];
        for i in 0..5 {
            out[i] = loop {
                let c = self.below(52) as Card;
                if !out[..i].contains(&c) {
                    break c;
                }
            };
        }
        out
    }
}

fn masks(board: &[Card]) -> [u32; 4] {
    let mut m = [0; 4];
    for c in board {
        m[*c as usize & 3] |= 1 << (c >> 2);
    }
    m
}

/// Force de chaque main sur un tableau complet, puis tri. Les mains bloquées n'y sont pas.
fn ranked(hands: &[[Card; 2]], board: &[Card], out: &mut Vec<u64>) {
    let base = masks(board);
    let dead = board.iter().fold(0u64, |m, c| m | 1 << c);
    out.clear();
    for (i, [a, b]) in hands.iter().enumerate() {
        if dead >> a & 1 | dead >> b & 1 != 0 {
            continue;
        }
        let mut m = base;
        m[*a as usize & 3] |= 1 << (a >> 2);
        m[*b as usize & 3] |= 1 << (b >> 2);
        out.push((evaluate(m) as u64) << 16 | i as u64);
    }
    out.sort_unstable();
}

/// Équité de chaque main contre une main au hasard sur un tableau complet. `f` reçoit (main, équité).
fn strengths(hands: &[[Card; 2]], sorted: &[u64], mut f: impl FnMut(usize, f32)) {
    // 990 mains adverses possibles : on compte deux fois les mains battues, une fois les égalités.
    let mut below = 0i32;
    let mut by_card = [0i32; 52];
    for group in sorted.chunk_by(|x, y| x >> 16 == y >> 16) {
        let hand = |x: &u64| (*x & 0xffff) as usize;
        let count = group.len() as i32;
        let mut tied = [0i32; 52];
        for x in group {
            let [a, b] = hands[hand(x)];
            tied[a as usize] += 1;
            tied[b as usize] += 1;
        }
        for x in group {
            let [a, b] = hands[hand(x)];
            let (a, b) = (a as usize, b as usize);
            let beaten = below - by_card[a] - by_card[b];
            // Elle-même comptée dans `count`, et retirée deux fois par ses cartes.
            let equal = count - tied[a] - tied[b] + 1;
            f(hand(x), (2 * beaten + equal) as f32 / 1980.0);
        }
        below += count;
        for x in group {
            let [a, b] = hands[hand(x)];
            by_card[a as usize] += 1;
            by_card[b as usize] += 1;
        }
    }
}

/// Famille d'un tableau : couleurs, paires, hauteur ou suite.
pub fn family(board: &[Card]) -> usize {
    let m = masks(board);
    let suited = m.iter().map(|x| x.count_ones()).max().unwrap() as usize;
    let any = m.iter().fold(0, |x, y| x | y);
    let paired = (any.count_ones() as usize) < board.len();
    let run = {
        let w = any << 1 | any >> 12 & 1;
        (0..10).map(|i| (w >> i & 31).count_ones()).max().unwrap() as usize
    };
    match board.len() {
        3 => {
            let top = 31 - any.leading_zeros();
            let height = if top == 12 { 2 } else { usize::from(top >= 9) };
            (suited - 1) * 6 + usize::from(paired) * 3 + height
        }
        4 => (suited.max(2) - 2) * 4 + usize::from(paired) * 2 + usize::from(run >= 3),
        _ => (suited.max(2) - 2).min(2) * 6 + usize::from(paired) * 3 + run.clamp(2, 4) - 2,
    }
}

/// Groupe d'après la force moyenne à la rivière et son écart-type, qui mesure le potentiel.
fn group(mean: f32, spread: f32) -> u16 {
    const WIDTH: usize = 24;
    let strength = ((mean * WIDTH as f32) as usize).min(WIDTH - 1);
    let potential = [0.13, 0.2, 0.27].iter().filter(|x| spread > **x).count();
    (strength * 4 + potential) as u16
}
/// À la rivière, plus fin en haut : c'est là que se décident les gros pots.
fn river_group(strength: f32) -> u16 {
    let x = 0.5 * strength + 0.5 * strength.powi(3);
    ((x * GROUPS[3] as f32) as usize).min(GROUPS[3] - 1) as u16
}

/// Calcule les groupes des mains. Garde ceux des flops déjà vus : ils demandent 1 176 tableaux.
pub struct Grouper {
    pub hands: Vec<[Card; 2]>,
    flops: HashMap<[Card; 3], Vec<u8>>,
    sorted: Vec<u64>,
}

impl Default for Grouper {
    fn default() -> Self {
        Grouper { hands: all_hands(), flops: HashMap::new(), sorted: vec![] }
    }
}

impl Grouper {
    /// Groupe de chaque main sur un flop ou un turn, dans l'ordre de `combo_index`.
    pub fn groups(&mut self, board: &[Card]) -> Vec<u8> {
        self.potential(board).into_iter().map(|[mean, spread]| group(mean, spread) as u8).collect()
    }

    /// Équité de chaque main contre une main au hasard : moyenne et écart-type sur les tableaux complets.
    pub fn potential(&mut self, board: &[Card]) -> Vec<[f32; 2]> {
        let mut sum = vec![[0f32; 3]; COMBOS];
        let mut full = [0; 5];
        full[..board.len()].copy_from_slice(board);
        let deck: Vec<Card> = (0..52).filter(|c| !board.contains(c)).collect();
        let hands = &self.hands;
        let sorted = &mut self.sorted;
        let mut add = |full: &[Card; 5]| {
            ranked(hands, full, sorted);
            strengths(hands, sorted, |i, x| {
                let s = &mut sum[i];
                s[0] += 1.0;
                s[1] += x;
                s[2] += x * x;
            });
        };
        for (i, a) in deck.iter().enumerate() {
            full[board.len()] = *a;
            if board.len() == 4 {
                add(&full);
            } else {
                for b in &deck[..i] {
                    full[4] = *b;
                    add(&full);
                }
            }
        }
        sum.iter()
            .map(|[n, x, y]| {
                let mean = x / n.max(1.0);
                [mean, (y / n.max(1.0) - mean * mean).max(0.0).sqrt()]
            })
            .collect()
    }

    /// Groupes sur un flop, calculés une fois pour tous les flops de même forme.
    pub fn flop(&mut self, flop: &[Card]) -> Vec<u8> {
        let (shape, suits) = canonical(flop);
        if !self.flops.contains_key(&shape) {
            let g = self.groups(&shape);
            self.flops.insert(shape, g);
        }
        let known = &self.flops[&shape];
        let map = |c: Card| c & !3 | suits[c as usize & 3];
        self.hands.iter().map(|[a, b]| known[combo_index(map(*a), map(*b))]).collect()
    }

    pub fn deal(&mut self, board: [Card; 5]) -> Deal {
        let flop = self.flop(&board[..3]);
        let turn = self.groups(&board[..4]);
        self.finish(board, &flop, &turn)
    }

    /// Assemble les données d'un tableau. `flop`, `turn` : groupes dans l'ordre de `combo_index`.
    pub fn finish(&mut self, board: [Card; 5], flop: &[u8], turn: &[u8]) -> Deal {
        let mut sorted = std::mem::take(&mut self.sorted);
        ranked(&self.hands, &board, &mut sorted);
        // Le groupe ne dépend que du rang : les groupes sont alors des tranches de mains.
        let mut order: Vec<(u16, u16)> = vec![];
        let mut ties = vec![0];
        for same in sorted.chunk_by(|x, y| x >> 16 == y >> 16) {
            let middle = order.len() as f32 + same.len() as f32 / 2.0;
            let g = river_group(middle / HANDS as f32);
            order.extend(same.iter().map(|x| (g, *x as u16)));
            ties.push(order.len() as u16);
        }
        self.sorted = sorted;
        let hands: Vec<[Card; 2]> = order.iter().map(|x| self.hands[x.1 as usize]).collect();
        let pick = |g: &[u8]| order.iter().map(|x| g[x.1 as usize] as u16).collect::<Vec<u16>>();
        let mut cuts = vec![0; GROUPS[3] + 1];
        for x in &order {
            cuts[x.0 as usize + 1] += 1;
        }
        for g in 0..GROUPS[3] {
            cuts[g + 1] += cuts[g];
        }
        Deal {
            cuts,
            group: [
                hands.iter().map(|[a, b]| hand_type(*a, *b) as u16).collect(),
                pick(flop),
                pick(turn),
                order.iter().map(|x| x.0).collect(),
            ],
            family: [0, family(&board[..3]), family(&board[..4]), family(&board)],
            index: order.iter().map(|x| x.1).collect(),
            ties,
            hands,
        }
    }
}

/// Échange les couleurs pour ramener un flop à une forme unique. Rend aussi la nouvelle couleur de chacune.
pub fn canonical(flop: &[Card]) -> ([Card; 3], [u8; 4]) {
    let mut best = ([52; 3], [0; 4]);
    for a in 0..4u8 {
        for b in (0..4).filter(|b| *b != a) {
            for c in (0..4).filter(|c| *c != a && *c != b) {
                let suits = [a, b, c, 6 - a - b - c];
                let mut cards = [0, 1, 2].map(|i| flop[i] & !3 | suits[flop[i] as usize & 3]);
                cards.sort_unstable();
                if cards < best.0 {
                    best = (cards, suits);
                }
            }
        }
    }
    best
}

/// Un tableau prêt à jouer. Les mains vont de la plus faible à la plus forte à la rivière.
#[derive(Clone)]
pub struct Deal {
    pub hands: Vec<[Card; 2]>,
    /// Rang de chaque main dans `combo_index`.
    pub index: Vec<u16>,
    /// Groupe de chaque main, par rue.
    pub group: [Vec<u16>; 4],
    /// Famille du tableau, par rue.
    pub family: [usize; 4],
    /// Début de chaque tranche de mains à égalité, puis la fin.
    pub ties: Vec<u16>,
    /// Début de chaque groupe de rivière, puis la fin : ces groupes sont des tranches de mains.
    pub cuts: Vec<u16>,
}

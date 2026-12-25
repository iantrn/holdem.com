//! Tables de flop des puzzles : flops résolus jusqu'à la rivière, toutes cartes comptées, avec la fréquence
//! et la perte de chaque action. Écrites en natif par `puzzles flops`, lues dans le navigateur.

use crate::cards::Card;
use crate::deal::{TYPES, hand_type};
use crate::game::Game;
use crate::tree::{Betting, Kind, Move, Rake, Sizes, Tree};

pub const MAGIC: &[u8; 4] = b"HPF1";
/// Pas des fréquences, des pertes et des gains : 1/250, 1/5000 du pot, 1/500 du pot.
const PLAYS: f32 = 250.0;
const LOSSES: f32 = 5000.0;
const GAINS: f32 = 500.0;
/// Une main cent fois plus rare que la plus fréquente n'entre pas dans le calcul.
pub const RARE: f32 = 0.01;

/// Mises de l'arbre des tables. Le joueur 0 parle le premier ; `leader` a relancé en dernier.
pub fn betting(pot: f32, stack: f32, leader: usize, rake: Rake) -> Betting {
    let size = |bets: &[f32]| Sizes { bets: bets.to_vec(), raises: vec![0.6], all_in: false };
    let street = || [size(&[0.33, 0.75]), size(&[0.75]), size(&[0.75])];
    Betting {
        pot,
        stack,
        min_bet: 100.0,
        sizes: [street(), street()],
        max_raises: 3,
        all_in_from: 0.67,
        donk: false,
        leader: Some(leader),
        rake,
    }
}

/// Décisions du flop, dans l'ordre de l'arbre : le même en écriture et en lecture.
pub fn decisions(tree: &Tree) -> Vec<Vec<usize>> {
    let mut out = vec![];
    let mut todo = vec![(0, vec![])];
    while let Some((id, path)) = todo.pop() {
        let node: &crate::tree::Node = &tree.nodes[id];
        let Kind::Action { moves, .. } = &node.kind else { continue };
        for (a, m) in moves.iter().enumerate().rev() {
            todo.push((m.1, [&path[..], &[a]].concat()));
        }
        out.push(path);
    }
    out
}

/// Ce qui vaut pour tous les flops d'une ligne.
#[derive(Clone)]
pub struct Head {
    pub pot: f32,
    pub stack: f32,
    pub leader: usize,
    pub rake: Rake,
    /// Poids de chaque type de main, le plus grand à 1 ; hors de position d'abord.
    pub ranges: [Vec<f32>; 2],
}
impl Head {
    pub fn betting(&self) -> Betting {
        betting(self.pot, self.stack, self.leader, self.rake)
    }
    /// Poids de chaque paire de cartes.
    pub fn full(&self) -> [Vec<f32>; 2] {
        [0, 1].map(|p| {
            crate::multiway::combos()
                .map(|h| self.ranges[p][hand_type(h[0], h[1])])
                .map(|w| if w < RARE { 0.0 } else { w })
                .collect()
        })
    }
}

/// Une décision d'un flop : une ligne par action, une colonne par main.
pub struct Spot {
    pub play: Vec<f32>,
    /// Gain de la meilleure action, en part du pot, compté depuis le flop.
    pub best: Vec<f32>,
    /// Ce que coûte chaque action par rapport à la meilleure, en part du pot.
    pub loss: Vec<f32>,
}

pub struct Table {
    pub head: Head,
    pub flops: Vec<[Card; 3]>,
    /// Écart à l'équilibre de chaque flop, en part du pot.
    pub gaps: Vec<f32>,
    data: Vec<u8>,
    starts: Vec<usize>,
}

pub fn write_head(h: &Head) -> Vec<u8> {
    let mut out = MAGIC.to_vec();
    for x in [h.pot, h.stack, h.leader as f32, h.rake.rate, h.rake.cap] {
        out.extend(x.to_le_bytes());
    }
    h.ranges.iter().flatten().for_each(|x| out.extend(x.to_le_bytes()));
    out
}

/// Un flop résolu : ses cartes, son écart, puis chaque décision. `spots` suit `decisions`.
pub fn write_flop(flop: &[Card; 3], gap: f32, spots: &[Spot]) -> Vec<u8> {
    let mut out = flop.to_vec();
    out.push(0);
    out.extend(gap.to_le_bytes());
    for s in spots {
        out.extend(s.play.iter().map(|x| (x * PLAYS).round() as u8));
        for x in &s.best {
            out.extend(((x * GAINS).round().clamp(-32767.0, 32767.0) as i16).to_le_bytes());
        }
        for x in &s.loss {
            out.extend(((x * LOSSES).round().min(65535.0) as u16).to_le_bytes());
        }
    }
    let mut block = (out.len() as u32).to_le_bytes().to_vec();
    block.extend(out);
    block
}

impl Table {
    pub fn read(data: Vec<u8>) -> Result<Table, String> {
        let bad = || "Table de flops illisible.".to_string();
        if data.get(..4) != Some(MAGIC) {
            return Err(bad());
        }
        let float = |at: usize| -> Option<f32> {
            Some(f32::from_le_bytes(data.get(at..at + 4)?.try_into().ok()?))
        };
        let row = |at: usize, n: usize| -> Option<Vec<f32>> {
            (0..n).map(|i| float(at + 4 * i)).collect()
        };
        let first = row(4, 5).ok_or_else(bad)?;
        let ranges = [0, 1].map(|p| row(24 + 4 * TYPES * p, TYPES));
        let [Some(a), Some(b)] = ranges else { return Err(bad()) };
        let head = Head {
            pot: first[0],
            stack: first[1],
            leader: first[2] as usize & 1,
            rake: Rake { rate: first[3], cap: first[4] },
            ranges: [a, b],
        };
        let (mut flops, mut gaps, mut starts) = (vec![], vec![], vec![]);
        let mut at = 24 + 8 * TYPES;
        while at < data.len() {
            let size = data.get(at..at + 4).ok_or_else(bad)?;
            let size = u32::from_le_bytes(size.try_into().unwrap()) as usize;
            let cards = data.get(at + 4..at + 7).ok_or_else(bad)?;
            if size < 8 || at + 4 + size > data.len() || cards.iter().any(|c| *c > 51) {
                return Err(bad());
            }
            flops.push([cards[0], cards[1], cards[2]]);
            gaps.push(float(at + 8).ok_or_else(bad)?);
            starts.push(at + 12);
            at += 4 + size;
        }
        Ok(Table { head, flops, gaps, data, starts })
    }

    /// Mains et arbre d'un flop, sans rien résoudre.
    pub fn game(&self, flop: usize) -> Result<Game, String> {
        Game::new(&self.flops[flop], &self.head.full(), &self.head.betting())
    }

    /// Décision atteinte par `path`.
    pub fn spot(&self, flop: usize, game: &Game, path: &[usize]) -> Option<Spot> {
        let mut at = self.starts[flop];
        for p in decisions(&game.tree) {
            let (player, moves) = seen(game, &p)?;
            let n = game.hands[player].len();
            let cells = n * moves.len();
            if p == path {
                let play =
                    self.data.get(at..at + cells)?.iter().map(|x| *x as f32 / PLAYS).collect();
                let best = self.data.get(at + cells..at + cells + 2 * n)?;
                let loss = self.data.get(at + cells + 2 * n..at + 3 * cells + 2 * n)?;
                let pair = |b: &[u8]| [b[0], b[1]];
                return Some(Spot {
                    play,
                    best: best
                        .chunks_exact(2)
                        .map(|b| i16::from_le_bytes(pair(b)) as f32 / GAINS)
                        .collect(),
                    loss: loss
                        .chunks_exact(2)
                        .map(|b| u16::from_le_bytes(pair(b)) as f32 / LOSSES)
                        .collect(),
                });
            }
            at += 3 * cells + 2 * n;
        }
        None
    }
}

/// Joueur et actions au bout de `path`, dans la première rue de l'arbre.
pub fn seen(game: &Game, path: &[usize]) -> Option<(usize, Vec<Move>)> {
    let mut id = 0;
    for a in path {
        let Kind::Action { moves, .. } = &game.tree.nodes[id].kind else { return None };
        id = moves.get(*a)?.1;
    }
    let Kind::Action { player, moves, .. } = &game.tree.nodes[id].kind else { return None };
    Some((*player, moves.iter().map(|m| m.0).collect()))
}

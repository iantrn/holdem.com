//! Données d'un problème : mains des deux joueurs, tableau, symétries de couleurs, mémoire nécessaire.

use crate::cards::{COMBOS, Card, combo_index, evaluate_cards};
use crate::order::sort_by;
use crate::tree::{Betting, Rake, Tree};

pub const NONE: u16 = u16::MAX;
/// Échanges de couleurs possibles, `swap_id` donne le rang de chacun.
const SWAPS: [(u8, u8); 6] = [(0, 1), (0, 2), (0, 3), (1, 2), (1, 3), (2, 3)];

fn swap_card(c: Card, (x, y): (u8, u8)) -> Card {
    let suit = c & 3;
    let other = if suit == x {
        y
    } else if suit == y {
        x
    } else {
        suit
    };
    c - suit + other
}

pub struct Game {
    pub board: Vec<Card>,
    pub tree: Tree,
    pub pot: f32,
    pub rake: Rake,
    /// Mains de chaque joueur, joueur hors de position d'abord.
    pub hands: [Vec<[Card; 2]>; 2],
    pub weights: [Vec<f32>; 2],
    /// Indice de la même main chez l'adversaire, `NONE` si elle manque.
    pub same: [Vec<u16>; 2],
    /// Permutation des mains par échange de couleurs, vide si une range n'est pas symétrique.
    swapped: [Vec<Vec<u16>>; 6],
    /// Nombre de cartes gardées au turn puis à la rivière, `None` : toutes.
    pub keep: Option<[usize; 2]>,
    /// Départ des cartes gardées, entre 0 et 1. Sans lui, ce sont toujours les mêmes hauteurs : à changer d'un
    /// flop à l'autre dès qu'on fait une moyenne par main sur plusieurs flops.
    pub shift: Option<f32>,
    /// Regrets et moyennes en 32 bits flottants, avec les réglages exacts de l'article.
    pub wide: bool,
    /// Gains imposés aux fins de coup, par nœud et par joueur : coup perdu, coup gagné. Vide : les jetons.
    pub prizes: Vec<[[f32; 3]; 2]>,
}

/// Une carte à venir et celles qui lui sont équivalentes par échange de couleurs.
#[derive(Clone, Debug)]
pub struct Runout {
    pub card: Card,
    /// Cartes équivalentes et échange qui les ramène à `card`. Contient `card` elle-même, sans échange.
    pub twins: Vec<(Card, Option<usize>)>,
    /// Poids du tirage : 1, sauf si on n'en garde qu'une partie.
    pub weight: f32,
    /// Correction de chaque main quand on ne garde qu'une partie des cartes : une main qui contient une
    /// carte gardée verrait sinon trop peu de tirages. Vide sinon.
    pub fix: [Vec<f32>; 2],
}

impl Game {
    pub fn new(board: &[Card], ranges: &[Vec<f32>; 2], betting: &Betting) -> Result<Game, String> {
        if !(3..=5).contains(&board.len()) || board.iter().any(|c| *c > 51) {
            return Err("Le tableau doit compter 3, 4 ou 5 cartes.".into());
        }
        if (1..board.len()).any(|i| board[..i].contains(&board[i])) {
            return Err("Une carte du tableau apparaît deux fois.".into());
        }
        if !(betting.pot > 0.0 && betting.stack >= 0.0 && betting.stack.is_finite()) {
            return Err("Pot ou tapis invalide.".into());
        }
        let mut hands: [Vec<[Card; 2]>; 2] = Default::default();
        let mut weights: [Vec<f32>; 2] = Default::default();
        for p in 0..2 {
            // Mains triées par cartes : le même ordre partout, donc des résultats reproductibles.
            for b in 1..52u8 {
                for a in 0..b {
                    let w = ranges[p][combo_index(a, b)];
                    if w > 0.0 && !board.contains(&a) && !board.contains(&b) {
                        hands[p].push([a, b]);
                        weights[p].push(w.min(1.0));
                    }
                }
            }
            if hands[p].is_empty() {
                return Err("Une range est vide sur ce tableau.".into());
            }
        }
        let place = |p: usize| {
            let mut at = vec![NONE; COMBOS];
            for (i, h) in hands[p].iter().enumerate() {
                at[combo_index(h[0], h[1])] = i as u16;
            }
            at
        };
        let at = [place(0), place(1)];
        let lookup = |p: usize| {
            hands[p].iter().map(|h| at[1 - p][combo_index(h[0], h[1])]).collect::<Vec<u16>>()
        };
        let same = [lookup(0), lookup(1)];
        let compatible = (0..hands[0].len()).any(|i| {
            hands[1].iter().any(|h| !h.contains(&hands[0][i][0]) && !h.contains(&hands[0][i][1]))
        });
        if !compatible {
            return Err("Ces deux ranges ne peuvent pas exister ensemble.".into());
        }
        let swapped = SWAPS.map(|s| {
            let perm = |p: usize| -> Option<Vec<u16>> {
                (0..hands[p].len())
                    .map(|i| {
                        let [a, b] = hands[p][i];
                        let j = at[p][combo_index(swap_card(a, s), swap_card(b, s))];
                        (j != NONE && weights[p][j as usize] == weights[p][i]).then_some(j)
                    })
                    .collect()
            };
            match (perm(0), perm(1)) {
                (Some(x), Some(y)) => vec![x, y],
                _ => vec![],
            }
        });
        let tree = Tree::new(betting, board.len() - 3)?;
        Ok(Game {
            board: board.to_vec(),
            tree,
            pot: betting.pot,
            rake: betting.rake,
            hands,
            weights,
            same,
            swapped,
            keep: None,
            shift: None,
            wide: false,
            prizes: vec![],
        })
    }

    /// Ce qu'un partage rapporte de plus que la moyenne entre perdre et gagner : rien en jetons, une vraie
    /// différence en tournoi, où un jeton gagné vaut moins qu'un jeton perdu.
    pub fn tie_bonus(&self, id: usize, player: usize) -> f32 {
        self.prizes.get(id).map_or(0.0, |v| {
            let [lose, win, tie] = v[player];
            tie - (lose + win) / 2.0
        })
    }

    /// Gain de `player` s'il perd puis s'il gagne le coup au nœud `id`, compté depuis la racine.
    pub fn ends(&self, id: usize, player: usize) -> [f32; 2] {
        if !self.prizes.is_empty() {
            let [lose, win, _] = self.prizes[id][player];
            return [lose, win];
        }
        let put = self.tree.nodes[id].put;
        // Une mise que l'adversaire n'a pas suivie revient à son auteur.
        let both = put[0].min(put[1]);
        [-put[player], self.pot + both - self.rake.on(self.pot + 2.0 * both)]
    }

    pub fn swap(&self, id: usize, player: usize) -> &[u16] {
        &self.swapped[id][player]
    }
    pub fn swap_card(id: usize, c: Card) -> Card {
        swap_card(c, SWAPS[id])
    }

    /// Cartes à venir sur ce tableau, regroupées quand un échange de couleurs les rend équivalentes.
    pub fn runouts(&self, board: &[Card]) -> Vec<Runout> {
        let ranks =
            |suit: u8| board.iter().filter(|c| *c & 3 == suit).fold(0u16, |m, c| m | 1 << (c >> 2));
        // Couleur représentante de chaque couleur, avec l'échange qui y mène.
        let leader: Vec<(u8, Option<usize>)> = (0..4u8)
            .map(|suit| {
                (0..suit)
                    .find_map(|low| {
                        let id = SWAPS.iter().position(|s| *s == (low, suit))?;
                        (!self.swapped[id].is_empty() && ranks(low) == ranks(suit))
                            .then_some((low, Some(id)))
                    })
                    .unwrap_or((suit, None))
            })
            .collect();
        let mut out: Vec<Runout> = vec![];
        for c in 0..52u8 {
            if board.contains(&c) {
                continue;
            }
            let (suit, swap) = leader[(c & 3) as usize];
            let card = c - (c & 3) + suit;
            match out.iter_mut().find(|r| r.card == card) {
                Some(r) => r.twins.push((c, swap)),
                None => out.push(Runout {
                    card,
                    twins: vec![(c, swap)],
                    weight: 1.0,
                    fix: Default::default(),
                }),
            }
        }
        match self.keep {
            Some(k) => self.sample(out, k[board.len() - 3], board),
            None => out,
        }
    }

    /// Garde `count` tirages répartis sur les hauteurs et les couleurs, repondérés.
    fn sample(&self, all: Vec<Runout>, count: usize, board: &[Card]) -> Vec<Runout> {
        let total: usize = all.iter().map(|r| r.twins.len()).sum();
        // Rang de chaque carte dans l'ordre des hauteurs, une carte de poids double comptant deux fois.
        let step = total as f32 / count as f32;
        let mut picked: Vec<(usize, f32)> = vec![];
        let flat: Vec<usize> = {
            let mut cards: Vec<(Card, usize)> = all
                .iter()
                .enumerate()
                .flat_map(|(i, r)| r.twins.iter().map(move |t| (t.0, i)))
                .collect();
            let turn = board.iter().map(|c| *c as usize).sum::<usize>();
            // Les couleurs tournent d'une hauteur à l'autre.
            sort_by(&mut cards, |(c, _)| {
                let c = *c as usize;
                ((c & !3) + ((c + (c >> 2) + turn) & 3)) as f64
            });
            cards.into_iter().map(|x| x.1).collect()
        };
        let sum: u32 = board.iter().map(|c| *c as u32).sum();
        let from = self.shift.map_or(0.5, |x| (x + 0.618_034 * sum as f32).fract());
        for k in 0..count {
            let i = flat[(((k as f32 + from) * step) as usize).min(total - 1)];
            match picked.iter_mut().find(|p| p.0 == i) {
                Some(p) => p.1 += step,
                None => picked.push((i, step)),
            }
        }
        let mut out: Vec<Runout> = picked
            .into_iter()
            .map(|(i, w)| {
                let r = all[i].clone();
                Runout { weight: w / r.twins.len() as f32, ..r }
            })
            .collect();
        let fix = [0, 1].map(|p| {
            self.hands[p]
                .iter()
                .map(|h| {
                    let seen: f32 = out
                        .iter()
                        .flat_map(|r| r.twins.iter().map(|t| (t.0, r.weight)))
                        .filter(|(c, _)| !h.contains(c))
                        .map(|x| x.1)
                        .sum();
                    // Une main qui prend toutes les cartes gardées n'a plus de suite : gain nul.
                    if seen > 0.0 { (total - 2) as f32 / seen } else { 0.0 }
                })
                .collect::<Vec<f32>>()
        });
        out.iter_mut().for_each(|r| r.fix = fix.clone());
        out
    }

    /// Nombre de cases d'un bloc : une par action et par main.
    pub fn cells(&self, street: usize) -> usize {
        let a = self.tree.shapes[street].actions;
        a[0] * self.hands[0].len() + a[1] * self.hands[1].len()
    }

    /// Octets nécessaires à la résolution complète, sans rien réserver.
    pub fn memory(&self) -> u64 {
        let per_cell: u64 = if self.wide { 8 } else { 4 };
        let first = self.board.len() - 3;
        let table = |n: u64| n * 8 * (self.hands[0].len() + self.hands[1].len()) as u64;
        let mut total = per_cell * self.cells(first) as u64;
        if first == 2 {
            return total + table(1);
        }
        for r in self.runouts(&self.board) {
            total += per_cell * self.cells(first + 1) as u64;
            if first == 0 {
                let mut board = self.board.clone();
                board.push(r.card);
                let rivers = self.runouts(&board).len() as u64;
                total += rivers * per_cell * self.cells(2) as u64 + table(rivers);
            } else {
                total += table(1);
            }
        }
        total
    }
}

/// Mains de chaque joueur triées par force sur un tableau complet, mains impossibles exclues.
pub struct Ranking {
    /// (force, indice de main), de la plus faible à la plus forte.
    pub order: [Vec<(u32, u32)>; 2],
}

impl Ranking {
    pub fn new(game: &Game, board: &[Card]) -> Ranking {
        let order = [0, 1].map(|p| {
            let mut list: Vec<(u32, u32)> = game.hands[p]
                .iter()
                .enumerate()
                .filter(|(_, h)| !board.contains(&h[0]) && !board.contains(&h[1]))
                .map(|(i, h)| (evaluate_cards(board.iter().copied().chain(*h)), i as u32))
                .collect();
            sort_by(&mut list, |x| x.0 as f64);
            list
        });
        Ranking { order }
    }
}

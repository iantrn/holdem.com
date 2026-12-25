//! Calculs types à chronométrer dans le navigateur et en natif : mêmes cartes, mêmes itérations.

use super::live::Live;
use crate::cards::{Card, evaluate_cards, parse_cards};
use crate::game::{Game, Ranking};
use crate::range::parse_range;
use crate::sampling::Rng;
use crate::solve::showdown;
use crate::tree::{Betting, Rake, Sizes};

const OOP: &str = "22-99, A2s-AJs, K5s-KJs, Q7s-QJs, J7s-JTs, T7s-T9s, 97s-98s, 86s-87s, 75s-76s, 65s, 54s, A7o-AJo, K9o-KQo, Q9o-QJo, J9o-JTo, T9o, 98o";
const IP: &str =
    "22+, A2s+, K3s+, Q5s+, J7s+, T7s+, 97s+, 86s+, 75s+, 65s, 54s, A3o+, K9o+, Q9o+, J9o+, T9o";

fn betting(pot: f32, stack: f32) -> Betting {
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
        leader: Some(1),
        rake: Rake { rate: 0.05, cap: 300.0 },
    }
}

/// Tableau du rang demandé : toujours le même pour un même rang.
pub fn board(index: u32, cards: usize) -> Vec<Card> {
    let mut rng = Rng::new(9000 + index as u64);
    let mut out: Vec<Card> = vec![];
    while out.len() < cards {
        let c = rng.below(52) as Card;
        if !out.contains(&c) {
            out.push(c);
        }
    }
    out
}

pub fn game(board: &[Card]) -> Game {
    let ranges = [parse_range(OOP).unwrap(), parse_range(IP).unwrap()];
    let (pot, stack) = if board.len() == 5 { (2200.0, 8900.0) } else { (910.0, 9570.0) };
    Game::new(board, &ranges, &betting(pot, stack)).unwrap()
}

/// Force de `count` tirages de sept cartes. Rend une somme de contrôle.
pub fn evaluator(count: u32) -> f64 {
    let mut rng = Rng::new(7);
    let mut sum = 0u64;
    for _ in 0..count {
        let start = rng.below(52);
        let step = 1 + 2 * rng.below(6);
        // Pas impair autre que 13 : sept cartes différentes.
        sum += evaluate_cards((0..7).map(|k| ((start + k * step) % 52) as Card)) as u64;
    }
    sum as f64
}

/// `count` abattages range contre range.
pub fn showdowns(count: u32) -> f64 {
    let g = game(&parse_cards("Qs Jh 2h 8d 3c").unwrap());
    let ranking = Ranking::new(&g, &g.board);
    let mut out = vec![0.0; g.hands[0].len()];
    let mut sum = 0.0;
    for _ in 0..count {
        showdown(&g, 0, &ranking, &g.weights[1], 1.0, 2.0, &mut out);
        sum += out[0] as f64;
    }
    sum
}

/// Résout un tableau en `rounds` itérations. Rend l'écart en part du pot.
pub fn solve(cards: &[Card], rounds: u32) -> f64 {
    let mut s = Live::new(game(cards));
    s.iterate(rounds);
    s.gap()
}

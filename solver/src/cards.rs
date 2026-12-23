//! Cartes et force des mains. Même codage que `src/domain/cards.ts` : rang × 4 + couleur, `shdc`.

pub type Card = u8;
pub const COMBOS: usize = 1326;

const RANKS: &[u8] = b"23456789TJQKA";
const SUITS: &[u8] = b"shdc";

pub fn parse_cards(text: &str) -> Option<Vec<Card>> {
    let bytes: Vec<u8> = text.bytes().filter(|b| !b.is_ascii_whitespace()).collect();
    if !bytes.len().is_multiple_of(2) {
        return None;
    }
    let find = |list: &[u8], b: u8| list.iter().position(|x| *x == b).map(|i| i as u8);
    let cards: Option<Vec<Card>> = bytes
        .chunks(2)
        .map(|c| Some(find(RANKS, c[0].to_ascii_uppercase())? * 4 + find(SUITS, c[1])?))
        .collect();
    cards.filter(|c| c.iter().enumerate().all(|(i, x)| !c[..i].contains(x)))
}

pub fn card_name(c: Card) -> String {
    format!("{}{}", RANKS[c as usize / 4] as char, SUITS[c as usize % 4] as char)
}

/// Indice d'une paire de cartes `a < b`, de 0 à 1325.
pub fn combo_index(a: Card, b: Card) -> usize {
    let (a, b) = (a.min(b) as usize, a.max(b) as usize);
    b * (b - 1) / 2 + a
}

/// Les `n` bits les plus hauts.
fn top(mut mask: u32, n: u32) -> u32 {
    while mask.count_ones() > n {
        mask &= mask - 1;
    }
    mask
}

/// Rang le plus haut d'une quinte, 0 si aucune. L'as compte aussi comme un.
fn straight(mask: u32) -> u32 {
    let m = (mask << 1) | (mask >> 12 & 1);
    let run = m & m << 1 & m << 2 & m << 3 & m << 4;
    if run == 0 { 0 } else { 31 - run.leading_zeros() }
}

/// Force de 5 à 7 cartes, données par un masque de rangs par couleur. Plus grand = plus fort.
pub fn evaluate(suits: [u32; 4]) -> u32 {
    let [a, b, c, d] = suits;
    let make = |category: u32, main: u32, kickers: u32| category << 26 | main << 13 | kickers;
    let flush = suits.into_iter().find(|s| s.count_ones() >= 5);
    if let Some(f) = flush {
        let s = straight(f);
        if s > 0 {
            return make(8, s, 0);
        }
    }
    let any = a | b | c | d;
    let two = a & b | a & c | a & d | b & c | b & d | c & d;
    let three = a & b & (c | d) | c & d & (a | b);
    let four = a & b & c & d;
    if four != 0 {
        return make(7, four, top(any & !four, 1));
    }
    let trips = top(three, 1);
    let paired = top(two & !trips, 1);
    if trips != 0 && paired != 0 {
        return make(6, trips, paired);
    }
    if let Some(f) = flush {
        return make(5, top(f, 5), 0);
    }
    let s = straight(any);
    if s > 0 {
        return make(4, s, 0);
    }
    if trips != 0 {
        return make(3, trips, top(any & !trips, 2));
    }
    let pairs = top(two, 2);
    match pairs.count_ones() {
        2 => make(2, pairs, top(any & !pairs, 1)),
        1 => make(1, pairs, top(any & !pairs, 3)),
        _ => make(0, top(any, 5), 0),
    }
}

pub fn evaluate_cards(cards: impl IntoIterator<Item = Card>) -> u32 {
    let mut suits = [0; 4];
    for c in cards {
        suits[c as usize & 3] |= 1 << (c >> 2);
    }
    evaluate(suits)
}

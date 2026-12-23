//! Lecture d'une range écrite comme dans l'application : `22+, A5s-A2s, AKo:0.5`.

use crate::cards::{COMBOS, combo_index};

const RANKS: &str = "23456789TJQKA";

fn hand(text: &str) -> Option<(usize, usize, Option<bool>)> {
    let c: Vec<char> = text.chars().collect();
    let rank = |c: char| RANKS.find(c.to_ascii_uppercase());
    let (x, y) = (rank(*c.first()?)?, rank(*c.get(1)?)?);
    let suited = match c.get(2) {
        None => None,
        Some('s') => Some(true),
        Some('o') => Some(false),
        _ => return None,
    };
    (c.len() <= 3).then_some((x.max(y), x.min(y), suited))
}

/// Poids par paire de cartes, dans l'ordre de `combo_index`.
pub fn parse_range(text: &str) -> Result<Vec<f32>, String> {
    let mut out = vec![0.0; COMBOS];
    let mut set = |high: usize, low: usize, suited: Option<bool>, w: f32| {
        for x in 0..4 {
            for y in 0..4 {
                if (high == low && x >= y) || suited.is_some_and(|s| high != low && s != (x == y)) {
                    continue;
                }
                out[combo_index((high * 4 + x) as u8, (low * 4 + y) as u8)] = w;
            }
        }
    };
    for token in text.split([',', ' ']).filter(|t| !t.is_empty()) {
        let bad = || format!("Range non comprise : « {token} »");
        let (body, weight) = token.split_once(':').unwrap_or((token, "1"));
        let w: f32 = weight.parse().map_err(|_| bad())?;
        if body == "random" {
            for h in 0..13 {
                for l in 0..=h {
                    set(h, l, None, w);
                }
            }
        } else if let Some(base) = body.strip_suffix('+') {
            let (h, l, s) = hand(base).ok_or_else(bad)?;
            if h == l {
                (h..13).for_each(|r| set(r, r, s, w));
            } else {
                (l..h).for_each(|r| set(h, r, s, w));
            }
        } else if let Some((from, to)) = body.split_once('-') {
            let (h1, l1, s) = hand(from).ok_or_else(bad)?;
            let (h2, l2, _) = hand(to).ok_or_else(bad)?;
            if h1 == h2 {
                (l1.min(l2)..=l1.max(l2)).for_each(|l| set(h1, l, s, w));
            } else if h1 - l1 == h2 - l2 {
                (h1.min(h2)..=h1.max(h2)).for_each(|h| set(h, h - (h1 - l1), s, w));
            } else {
                return Err(bad());
            }
        } else {
            let (h, l, s) = hand(body).ok_or_else(bad)?;
            set(h, l, s, w);
        }
    }
    Ok(out)
}

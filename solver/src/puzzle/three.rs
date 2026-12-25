//! Rivières à trois joueurs, lues dans une table. À trois, aucun équilibre n'est garanti : ces puzzles ne
//! servent qu'à s'entraîner, sans cote. Le calcul et le tri sont dans `three_way`.

use crate::cards::Card;
use crate::puzzle::grade::{Grade, Reject, grade};
use crate::puzzle::post::{mix, pick, seen};
use crate::puzzle::text::{Text, act};
use crate::table::Act;

pub const NAME: &str = "trois";
pub const STACK: i64 = 10_000;
/// Commission de la table : part du pot et plafond.
pub const RAKE: [f32; 2] = [0.05, 300.0];
/// Le bouton, en place 6, ouvre ; les deux blindes suivent.
pub const LINE: [Act; 9] = {
    const F: Act = Act::Fold;
    [F, F, F, F, F, F, Act::To(250), Act::Call, Act::Call]
};
pub const BUTTON: u8 = 6;

/// Une main posable : fréquence (sur 1000) et perte (en dix-millièmes du pot) de chaque action.
pub struct Row {
    pub hole: [Card; 2],
    pub weight: u8,
    /// Contre les deux adversaires à la fois, sur 1000.
    pub equity: u16,
    /// Gain de la meilleure action, compté depuis maintenant, en dixièmes de centième de blinde.
    pub best: i32,
    pub moves: Vec<[u16; 2]>,
}
/// Une décision : tout ce que l'écran montre, sauf la main.
pub struct Spot {
    pub board: [Card; 5],
    /// Rue et action, depuis le flop.
    pub log: Vec<(u8, Act)>,
    /// Joueur qui décide : 0 le bouton, 1 et 2 les blindes.
    pub hero: u8,
    pub pot: u16,
    pub call: u16,
    /// Gain que laisse un changement de stratégie, en cent-millièmes du pot.
    pub gap: u16,
    pub moves: Vec<Act>,
    /// Poids de chaque main de chacun, dans l'ordre de `Rivers::hands`.
    pub reach: [Vec<u8>; 3],
    pub rows: Vec<Row>,
}
#[derive(Default)]
pub struct Rivers {
    pub hands: [Vec<[Card; 2]>; 3],
    pub spots: Vec<Spot>,
}

struct Bytes<'a>(&'a [u8]);
impl Bytes<'_> {
    fn u8(&mut self) -> Option<u8> {
        let (x, rest) = self.0.split_first()?;
        self.0 = rest;
        Some(*x)
    }
    fn u16(&mut self) -> Option<u16> {
        Some(u16::from_le_bytes([self.u8()?, self.u8()?]))
    }
    fn pair(&mut self) -> Option<[Card; 2]> {
        Some([self.u8()?, self.u8()?])
    }
    fn list<T>(&mut self, n: usize, f: impl Fn(&mut Self) -> Option<T>) -> Option<Vec<T>> {
        (0..n).map(|_| f(self)).collect()
    }
    fn act(&mut self) -> Option<Act> {
        Some(match (self.u8()?, self.u16()?) {
            (0, _) => Act::Fold,
            (1, _) => Act::Check,
            (2, _) => Act::Call,
            (_, to) => Act::To(to as i64),
        })
    }
}

impl Rivers {
    pub fn read(data: &[u8]) -> Option<Rivers> {
        let mut b = Bytes(data);
        let mut out = Rivers::default();
        for h in &mut out.hands {
            let n = b.u16()? as usize;
            *h = b.list(n, Bytes::pair)?;
        }
        for _ in 0..b.u16()? {
            let board = b.list(5, Bytes::u8)?.try_into().ok()?;
            let n = b.u8()? as usize;
            let log = b.list(n, |b| Some((b.u8()?, b.act()?)))?;
            let (hero, pot, call, gap) = (b.u8()?, b.u16()?, b.u16()?, b.u16()?);
            let n = b.u8()? as usize;
            let moves = b.list(n, Bytes::act)?;
            let mut reach = <[Vec<u8>; 3]>::default();
            for (r, h) in reach.iter_mut().zip(&out.hands) {
                *r = b.list(h.len(), Bytes::u8)?;
            }
            let count = b.u16()? as usize;
            let rows = b.list(count, |b| {
                Some(Row {
                    hole: b.pair()?,
                    weight: b.u8()?,
                    equity: b.u16()?,
                    best: b.u16()? as i32 | (b.u16()? as i32) << 16,
                    moves: b.list(n, |b| Some([b.u16()?, b.u16()?]))?,
                })
            })?;
            out.spots.push(Spot { board, log, hero, pot, call, gap, moves, reach, rows });
        }
        b.0.is_empty().then_some(out)
    }
}

/// Note d'une action rangée dans la table.
pub fn note([play, loss]: [u16; 2]) -> Grade {
    grade(loss as f32 / 1e4, play as f32 / 1e3)
}
/// Action jouée le plus souvent parmi les meilleures.
fn solution(row: &Row) -> usize {
    let best = (0..row.moves.len()).filter(|a| note(row.moves[*a]) == Grade::Best);
    best.max_by_key(|a| row.moves[*a][0]).unwrap_or(0)
}

/// Une rivière posée : elle n'a qu'une décision.
pub struct River {
    seed: u32,
    spot: usize,
    row: usize,
    suits: [u8; 4],
}

impl River {
    pub fn make(all: &Rivers, scene: usize, seed: u32) -> Result<River, Reject> {
        if all.spots.is_empty() {
            return Err(Reject::Missing);
        }
        let mut rng = mix(seed, &[scene]);
        let spot = rng.below(all.spots.len());
        let Spot { rows, moves, .. } = &all.spots[spot];
        // La bonne réponse d'abord, la main ensuite : sinon « parole » suffirait presque toujours.
        let known = |a: usize| rows.iter().any(|r| solution(r) == a) as u8 as f32;
        let a = pick(&mut rng, (0..moves.len()).map(known)).ok_or(Reject::Range)?;
        let weight = |r: &Row| if solution(r) == a { r.weight as f32 } else { 0.0 };
        let row = pick(&mut rng, rows.iter().map(weight)).ok_or(Reject::Range)?;
        let mut suits = [0, 1, 2, 3];
        for i in (1..4).rev() {
            suits.swap(i, rng.below(i + 1));
        }
        Ok(River { seed, spot, row, suits })
    }

    pub fn tell(&self, all: &Rivers, path: &[usize]) -> Option<String> {
        let s = &all.spots[self.spot];
        let row = &s.rows[self.row];
        let shown = |c: &Card| ((c & !3) + self.suits[(c & 3) as usize]) as i64;
        let mut t = Text::default();
        t.open('{').word("kind", "postflop").word("scene", NAME).put("seed", self.seed as i64);
        t.word("table", NAME).put("seat", (BUTTON + s.hero) as i64);
        t.context(9, BUTTON, STACK, 0, RAKE, &LINE);
        t.key("hole").ints(row.hole.iter().map(shown));
        t.key("board").ints(s.board.iter().map(shown));
        t.key("log").open('[');
        let mut tell = |street: u8, a: &Act| {
            let (kind, to) = act(a);
            t.ints([street as i64, kind, to]);
        };
        s.log.iter().for_each(|(street, a)| tell(*street, a));
        if let [a] = path {
            tell(2, s.moves.get(*a)?);
            t.close(']').key("end").open('{').word("type", "stop").close('}').close('}');
            return Some(t.0);
        }
        if !path.is_empty() {
            return None;
        }
        t.close(']').key("ask").open('{');
        let best = solution(row);
        t.put("pot", s.pot as i64).put("call", s.call as i64).put("best", best as i64);
        t.key("options").open('[');
        let fold = s.moves.iter().position(|m| *m == Act::Fold);
        for (a, m) in s.moves.iter().enumerate() {
            let ([play, loss], (kind, to)) = (row.moves[a], act(m));
            let lost = |a: usize| row.moves[a][1] as f32 * s.pot as f32 / 1e3;
            let gain = match fold {
                Some(f) => lost(f) - lost(a),
                None => row.best as f32 - lost(a),
            };
            let wrong = note([play, loss]) == Grade::Wrong;
            t.open('{').put("kind", kind).put("to", to).put("play", play as i64);
            t.put("gain", gain.round() as i64).put("loss", loss as i64);
            t.put("grade", note([play, loss]) as i64);
            t.put("next", if wrong { best } else { a } as i64).close('}');
        }
        let worst = row.moves.iter().map(|m| m[1]).max().unwrap_or(0);
        t.close(']').put("spread", worst as i64).put("gap", s.gap as i64).put("rounds", 0);
        t.put("equity", row.equity as i64);
        if s.call > 0 {
            let (pot, call) = (s.pot as f32, s.call as f32);
            let taken = (RAKE[0] * (pot + call)).min(RAKE[1]);
            t.scaled("need", call / (pot + call - taken), 1000.0);
        }
        t.key("rivals").open('[');
        for p in (0..3).filter(|p| *p != s.hero as usize) {
            let reach: Vec<f32> = s.reach[p].iter().map(|w| *w as f32).collect();
            t.open('{').put("seat", BUTTON as i64 + p as i64);
            seen(&mut t, &s.board, row.hole, &all.hands[p], &reach);
            t.close('}');
        }
        t.close(']').close('}').close('}');
        Some(t.0)
    }
}

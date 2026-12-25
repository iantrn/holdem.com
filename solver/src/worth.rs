//! Ce que rapporte chaque action avant le flop, main par main, quand toutes les places jouent ensuite la
//! stratégie moyenne d'une table (`ring`). Mesure par tirage, avec son erreur type. En natif seulement.
//!
//! Les mains adverses sont tirées selon leurs vraies chances d'être là. À deux joueurs restants, le partage
//! du pot vient d'une table d'équité et non d'un tableau tiré au sort : le hasard pèse bien moins.

use crate::cards::{Card, evaluate_cards};
use crate::deal::{TYPES, hand_type};
use crate::ring::{Finish, Ring};
use crate::sampling::{MOVES, Node, Rng, Trainer, matching};
use crate::table::{Act, MAX};
use std::sync::OnceLock;

/// Forces de la correction d'équité essayées ensemble : le modèle, puis moins et plus que lui.
pub const REALIZED: [f32; 3] = [1.0, 0.7, 1.3];

/// Chance de gagner puis de partager, type de main contre type de main.
pub struct Equity(Vec<[f32; 2]>);
/// Une main, et le poids de toutes les mains jusqu'à elle.
type Upto = ([Card; 2], f32);

impl Equity {
    pub fn load(file: &str, draws: usize, threads: usize) -> Equity {
        if let Ok(data) = std::fs::read(file) {
            let x: Vec<f32> =
                data.chunks_exact(4).map(|c| f32::from_le_bytes(c.try_into().unwrap())).collect();
            if x.len() == 2 * TYPES * TYPES {
                return Equity(x.chunks_exact(2).map(|c| [c[0], c[1]]).collect());
            }
        }
        let hands = by_type();
        let next = std::sync::atomic::AtomicUsize::new(0);
        let rows: Vec<Vec<(usize, Vec<[f32; 2]>)>> = std::thread::scope(|s| {
            let work = || {
                let mut out = vec![];
                loop {
                    let a = next.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
                    if a >= TYPES {
                        return out;
                    }
                    let row = (0..TYPES)
                        .map(|b| if b < a { [0.0; 2] } else { duel(&hands, a, b, draws) })
                        .collect();
                    out.push((a, row));
                }
            };
            let list: Vec<_> = (0..threads).map(|_| s.spawn(work)).collect();
            list.into_iter().map(|h| h.join().unwrap()).collect()
        });
        let mut table = vec![[0.0; 2]; TYPES * TYPES];
        for (a, row) in rows.into_iter().flatten() {
            for b in a..TYPES {
                let [win, tie] = row[b];
                // Une main contre elle-même : autant de chances des deux côtés.
                let win = if a == b { (1.0 - tie) / 2.0 } else { win };
                table[a * TYPES + b] = [win, tie];
                table[b * TYPES + a] = [1.0 - win - tie, tie];
            }
        }
        let data: Vec<u8> = table.iter().flatten().flat_map(|x| x.to_le_bytes()).collect();
        std::fs::write(file, data).unwrap();
        Equity(table)
    }
    pub fn of(&self, a: usize, b: usize) -> [f32; 2] {
        self.0[a * TYPES + b]
    }
}

fn by_type() -> Vec<Vec<[Card; 2]>> {
    let mut out = vec![vec![]; TYPES];
    crate::multiway::combos().for_each(|h| out[hand_type(h[0], h[1])].push(h));
    out
}

fn duel(hands: &[Vec<[Card; 2]>], a: usize, b: usize, draws: usize) -> [f32; 2] {
    let mut rng = Rng::new((a * TYPES + b) as u64 + 1);
    let (mut win, mut tie) = (0u32, 0u32);
    let mut done = 0;
    while done < draws {
        let x = hands[a][rng.below(hands[a].len())];
        let y = hands[b][rng.below(hands[b].len())];
        let mut used = 1u64 << x[0] | 1 << x[1];
        if used >> y[0] & 1 == 1 || used >> y[1] & 1 == 1 {
            continue;
        }
        used |= 1 << y[0] | 1 << y[1];
        let board: [Card; 5] = std::array::from_fn(|_| draw(&mut rng, &mut used));
        let [f, g] = [x, y].map(|h| evaluate_cards(board.into_iter().chain(h)));
        win += (f > g) as u32;
        tie += (f == g) as u32;
        done += 1;
    }
    [win as f32 / draws as f32, tie as f32 / draws as f32]
}

fn draw(rng: &mut Rng, used: &mut u64) -> Card {
    loop {
        let c = rng.below(52) as Card;
        if *used >> c & 1 == 0 {
            *used |= 1 << c;
            return c;
        }
    }
}

/// Une table prête à être mesurée : arbre et stratégies moyennes.
pub struct Worth<'a> {
    pub ring: &'a Ring,
    /// Stratégie moyenne, une ligne d'actions par main, dans l'ordre des cases de l'arbre.
    play: Vec<f32>,
    equity: &'a Equity,
    /// Gains de chaque fin de coup, selon les gagnants.
    ends: Vec<OnceLock<Vec<[f32; MAX]>>>,
    hands: Vec<Vec<[Card; 2]>>,
}

/// Mesure d'une main à une décision.
pub struct Measure {
    /// Gain de chaque action, pour chaque force de `REALIZED`, en grosses blindes.
    pub gains: Vec<[f64; 3]>,
    /// Erreur type de l'écart entre chaque action et la meilleure.
    pub errors: Vec<f64>,
    pub deals: usize,
}

impl<'a> Worth<'a> {
    pub fn new(ring: &'a Ring, t: &Trainer, equity: &'a Equity) -> Worth<'a> {
        let mut play = vec![0.0; ring.tree.cells];
        for node in &ring.tree.nodes {
            let Node::Act { kids, first, .. } = node else { continue };
            let n = kids.len();
            for at in (*first..first + n * TYPES).step_by(n) {
                // Même règle que les fichiers de tables : trop peu vue, une main se fie à ses regrets.
                let seen: f32 = t.average[at..at + n].iter().sum();
                let from = if seen > 3.0 { &t.average } else { &t.regret };
                matching(&from[at..at + n], &mut play[at..at + n]);
            }
        }
        Worth {
            ring,
            play,
            equity,
            ends: ring.ends.iter().map(|_| OnceLock::new()).collect(),
            hands: by_type(),
        }
    }

    /// Fréquences d'une main à une décision.
    pub fn strategy(&self, id: usize, kind: usize) -> &[f32] {
        let Node::Act { kids, first, .. } = &self.ring.tree.nodes[id] else { return &[] };
        &self.play[first + kind * kids.len()..][..kids.len()]
    }

    /// Décision au bout de `line`, avec le poids de chaque type de main de chaque place.
    pub fn follow(&self, line: &[Act]) -> Option<(usize, Vec<[f32; TYPES]>)> {
        let mut reach = vec![[1.0; TYPES]; self.ring.config.setup.players];
        let mut id = 0;
        for m in line {
            let Node::Act { player, kids, .. } = &self.ring.tree.nodes[id] else { return None };
            let a = self.ring.moves[id].iter().position(|x| x == m)?;
            for (kind, w) in reach[*player].iter_mut().enumerate() {
                *w *= self.strategy(id, kind)[a];
            }
            id = kids[a] as usize;
        }
        matches!(self.ring.tree.nodes[id], Node::Act { .. }).then_some((id, reach))
    }

    fn payoff(
        &self,
        end: usize,
        who: usize,
        hands: &[[Card; 2]; MAX],
        kinds: &[u8; MAX],
        rng: &mut Rng,
    ) -> [f32; 3] {
        let f: &Finish = &self.ring.ends[end];
        let k = f.alive.len();
        let table = self.ends[end]
            .get_or_init(|| (0..1 << k).map(|m| self.ring.value(f, m.max(1))).collect());
        let value = |mask: usize| table[mask][who];
        let kind = |j: usize| kinds[f.alive[j] as usize] as usize;
        let place = f.alive.iter().position(|i| *i as usize == who);
        let base = match k {
            1 => value(1),
            2 => {
                let [win, tie] = self.equity.of(kind(0), kind(1));
                win * value(1) + (1.0 - win - tie) * value(2) + tie * value(3)
            }
            _ => {
                let mut used = 0u64;
                hands[..self.ring.config.setup.players]
                    .iter()
                    .flatten()
                    .for_each(|c| used |= 1 << c);
                let board: [Card; 5] = std::array::from_fn(|_| draw(rng, &mut used));
                let forces: Vec<u32> = f
                    .alive
                    .iter()
                    .map(|i| evaluate_cards(board.into_iter().chain(hands[*i as usize])))
                    .collect();
                let best = *forces.iter().max().unwrap();
                value(
                    forces.iter().enumerate().fold(0, |m, (j, x)| m | ((*x == best) as usize) << j),
                )
            }
        };
        let (Some(j), true) = (place, f.spr.is_some()) else { return [base; 3] };
        let mean = (0..k).map(|i| f.realized(f.alive[i] as usize, kind(i))).sum::<f32>() / k as f32;
        let more = (f.realized(who, kind(j)) - mean) * (value(1 << j) - value(1 << ((j + 1) % k)));
        REALIZED.map(|s| base + s * more)
    }

    /// Gain de chaque action de la main `kind` à la décision `id`. S'arrête quand `enough` accepte les gains
    /// et leurs erreurs types, au plus tard après `limit` donnes. `reach` vient de `follow`.
    pub fn measure(
        &self,
        id: usize,
        reach: &[[f32; TYPES]],
        kind: usize,
        limit: usize,
        enough: impl Fn(&[[f64; 3]], &[f64], usize) -> bool,
    ) -> Measure {
        let Node::Act { player: me, kids, .. } = &self.ring.tree.nodes[id] else {
            panic!("une décision")
        };
        let (me, n) = (*me, kids.len());
        let players = reach.len();
        let mut rng = Rng::new((id * TYPES + kind) as u64 + 7);
        // Places dont la range est étroite : on tire dans la range. Les autres : au hasard, puis on trie.
        let mass = |r: &[f32; TYPES]| -> f32 {
            r.iter().enumerate().map(|(t, w)| w * self.hands[t].len() as f32).sum()
        };
        let tight: Vec<(usize, Vec<Upto>)> = (0..players)
            .filter(|p| *p != me && mass(&reach[*p]) < 0.4 * 1326.0)
            .map(|p| {
                let mut upto = 0.0;
                let list = (0..TYPES)
                    .flat_map(|t| self.hands[t].iter().map(move |h| (t, *h)))
                    .filter(|(t, _)| reach[p][*t] > 0.0)
                    .map(|(t, h)| {
                        upto += reach[p][t];
                        (h, upto)
                    })
                    .collect();
                (p, list)
            })
            .collect();
        let loose: Vec<usize> =
            (0..players).filter(|p| *p != me && tight.iter().all(|t| t.0 != *p)).collect();
        let mut sums = vec![[0.0f64; 3]; n];
        let mut pairs = [[0.0f64; MOVES]; MOVES];
        let mut done = 0;
        let mut next = 4000;
        loop {
            for _ in 0..1000 {
                let (hands, kinds) = 'deal: loop {
                    let mut hands = [[0 as Card; 2]; MAX];
                    let mut used = 0u64;
                    hands[me] = self.hands[kind][rng.below(self.hands[kind].len())];
                    used |= 1 << hands[me][0] | 1 << hands[me][1];
                    for (p, list) in &tight {
                        let Some((_, top)) = list.last() else { panic!("range vide") };
                        let x = rng.unit() * top;
                        let h = list[list.partition_point(|l| l.1 <= x).min(list.len() - 1)].0;
                        let bits = 1u64 << h[0] | 1 << h[1];
                        if used & bits != 0 {
                            continue 'deal;
                        }
                        used |= bits;
                        hands[*p] = h;
                    }
                    for p in &loose {
                        let h = [draw(&mut rng, &mut used), draw(&mut rng, &mut used)];
                        let w = reach[*p][hand_type(h[0], h[1])];
                        if w < 1.0 && rng.unit() >= w {
                            continue 'deal;
                        }
                        hands[*p] = h;
                    }
                    let kinds: [u8; MAX] = std::array::from_fn(|i| {
                        if i < players { hand_type(hands[i][0], hands[i][1]) as u8 } else { 0 }
                    });
                    break (hands, kinds);
                };
                // Même suite de hasard pour chaque action : leurs écarts en deviennent plus précis.
                let seed = rng.word() as u64;
                let mut got = [0.0f32; MOVES];
                for (a, k) in kids.iter().enumerate() {
                    let mut luck = Rng::new(seed);
                    let x = self.play_out(*k as usize, me, &hands, &kinds, &mut luck);
                    got[a] = x[0];
                    sums[a].iter_mut().zip(x).for_each(|(s, v)| *s += v as f64);
                }
                for a in 0..n {
                    for b in 0..a {
                        let d = (got[a] - got[b]) as f64;
                        pairs[a][b] += d * d;
                    }
                }
            }
            done += 1000;
            let count = done as f64;
            let gains: Vec<[f64; 3]> = sums.iter().map(|s| s.map(|x| x / count)).collect();
            let best = (0..n).max_by(|a, b| gains[*a][0].total_cmp(&gains[*b][0])).unwrap();
            let errors: Vec<f64> = (0..n)
                .map(|a| {
                    let d = gains[a][0] - gains[best][0];
                    let square = pairs[a.max(best)][a.min(best)] / count;
                    ((square - d * d).max(0.0) / count).sqrt()
                })
                .collect();
            if done >= limit || (done >= next && enough(&gains, &errors, done)) {
                return Measure { gains, errors, deals: done };
            }
            // Regarder souvent finirait par trouver une certitude due au hasard : chaque regard attend le
            // double de donnes.
            if done >= next {
                next *= 2;
            }
        }
    }

    fn play_out(
        &self,
        mut id: usize,
        me: usize,
        hands: &[[Card; 2]; MAX],
        kinds: &[u8; MAX],
        rng: &mut Rng,
    ) -> [f32; 3] {
        loop {
            match &self.ring.tree.nodes[id] {
                Node::End(e) => return self.payoff(*e, me, hands, kinds, rng),
                Node::Act { player, kids, first } => {
                    let row = &self.play[first + kinds[*player] as usize * kids.len()..];
                    let mut x = rng.unit();
                    let mut a = 0;
                    while a + 1 < kids.len() && x >= row[a] {
                        x -= row[a];
                        a += 1;
                    }
                    id = kids[a] as usize;
                }
            }
        }
    }
}

/// Suites d'une action jusqu'à la prochaine décision de la même place : ligne et chance de chacune.
pub fn after(w: &Worth, line: &[Act], act: usize) -> Vec<(Vec<Act>, f32)> {
    let Some((id, reach)) = w.follow(line) else { return vec![] };
    let Node::Act { player: me, kids, .. } = &w.ring.tree.nodes[id] else { return vec![] };
    let mut out = vec![];
    let first = [line, &[w.ring.moves[id][act]]].concat();
    let mut todo = vec![(kids[act] as usize, first, reach, 1.0f32)];
    while let Some((id, line, reach, odds)) = todo.pop() {
        let Node::Act { player, kids, .. } = &w.ring.tree.nodes[id] else { continue };
        if player == me {
            out.push((line, odds));
            continue;
        }
        let total = |r: &[f32; TYPES]| -> f32 {
            r.iter().enumerate().map(|(t, x)| x * w.hands[t].len() as f32).sum()
        };
        let before = total(&reach[*player]).max(1e-9);
        for (a, m) in w.ring.moves[id].iter().enumerate() {
            let mut next = reach.clone();
            for (kind, x) in next[*player].iter_mut().enumerate() {
                *x *= w.strategy(id, kind)[a];
            }
            let odds = odds * total(&next[*player]) / before;
            if odds > 1e-3 {
                todo.push((kids[a] as usize, [&line[..], &[*m]].concat(), next, odds));
            }
        }
    }
    out
}

/// Une décision retenue pour les puzzles.
#[derive(Clone, Debug)]
pub struct Choice {
    pub theme: u8,
    pub line: Vec<Act>,
    /// Chance d'arriver ici, toutes mains confondues.
    pub odds: f32,
}
/// Thèmes, dans l'ordre de `puzzle::preflop::THEMES`.
pub const OPEN: u8 = 0;
pub const BLIND: u8 = 1;
pub const RERAISE: u8 = 2;
pub const SQUEEZE: u8 = 3;
pub const VERSUS_THREE: u8 = 4;
pub const VERSUS_FOUR: u8 = 5;

/// Décisions classiques d'une table, les plus fréquentes d'abord dans chaque thème.
pub fn choices(w: &Worth, rare: f32, most: usize) -> Vec<Choice> {
    let mut out: Vec<Choice> = vec![];
    let setup = w.ring.config.setup;
    let total = |r: &[f32; TYPES]| -> f32 {
        r.iter().enumerate().map(|(t, x)| x * w.hands[t].len() as f32).sum()
    };
    let start = vec![[1.0f32; TYPES]; setup.players];
    // Une étape : nœud, actions, poids de chaque place, chance d'arriver, relanceurs.
    let mut todo = vec![(0usize, vec![], start, 1.0f32, Vec::<usize>::new())];
    while let Some((id, line, reach, odds, raisers)) = todo.pop() {
        let Node::Act { player, kids, .. } = &w.ring.tree.nodes[id] else { continue };
        let me = *player;
        let calls = line.iter().filter(|m| **m == Act::Call).count();
        // Un joueur qui a suivi sans relancer avant l'ouverture sort des situations classiques.
        let first = line.iter().position(|m| matches!(m, Act::To(_)));
        let limped = first.is_some_and(|i| line[..i].contains(&Act::Call));
        let blinds = setup.blinds();
        let theme = match (raisers.len(), calls) {
            _ if limped => None,
            (0, 0) if me != blinds[1] => Some(OPEN),
            (1, 0) if blinds.contains(&me) => Some(BLIND),
            (1, 0) => Some(RERAISE),
            (1, 1) => Some(SQUEEZE),
            (2, 0) if raisers[0] == me => Some(VERSUS_THREE),
            (3, 0) if raisers[1] == me => Some(VERSUS_FOUR),
            _ => None,
        };
        if let Some(theme) = theme {
            out.push(Choice { theme, line: line.clone(), odds });
        }
        let before = total(&reach[me]);
        for (a, m) in w.ring.moves[id].iter().enumerate() {
            let mut next = reach.clone();
            for (kind, x) in next[me].iter_mut().enumerate() {
                *x *= w.strategy(id, kind)[a];
            }
            let odds = odds * total(&next[me]) / before.max(1e-9);
            if odds < rare {
                continue;
            }
            let mut raisers = raisers.clone();
            if matches!(m, Act::To(_)) {
                raisers.push(me);
            }
            todo.push((kids[a] as usize, [&line[..], &[*m]].concat(), next, odds, raisers));
        }
    }
    out.sort_by(|a, b| a.theme.cmp(&b.theme).then(b.odds.total_cmp(&a.odds)));
    let mut seen = [0; 6];
    out.retain(|c| {
        seen[c.theme as usize] += 1;
        seen[c.theme as usize] <= most
    });
    out
}

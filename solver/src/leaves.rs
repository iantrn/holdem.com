//! Valeur des coups qui vont au flop à deux, ligne par ligne : chaque main est résolue sur de vrais flops avec
//! les ranges de cette ligne, puis comparée à une partie sans mise sur les mêmes cartes.

use crate::cards::Card;
use crate::deal::{TYPES, canonical, hand_type};
use crate::game::Game;
use crate::native::Solver;
use crate::prize::Duel;
use crate::sampling::{Node, Rng};
use crate::showdowns::{Row, WIDE};
use crate::solve::{Mode, fold};
use crate::table::MAX;
use crate::tree::{Betting, Rake, Sizes};
use crate::vector::{Field, dot};
use std::collections::HashMap;
use std::sync::OnceLock;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::thread;

/// Un coup à deux au flop, au bout d'une ligne préflop.
#[derive(Clone, Debug)]
pub struct Spot {
    pub end: usize,
    /// Places des deux joueurs, celle qui parle la première au flop d'abord.
    pub seats: [usize; 2],
    /// Probabilité d'arriver là, et pot en centièmes de grosse blinde.
    pub odds: f32,
    pub pot: i64,
    /// Ce que pèse une erreur sur cette ligne : son pot, multiplié par la probabilité d'y arriver quand un des
    /// deux joueurs y mène toutes les mains qui n'y perdent presque rien. Une ligne que personne ne joue compte
    /// donc, si quelqu'un gagnerait peut-être à la jouer.
    pub stake: f32,
    /// Fréquence d'arrivée de chaque main. Une main absente mais presque rentable garde une trace, pour être
    /// mesurée aussi ; une main sans intérêt vaut 0.
    pub ranges: [Row; 2],
}

/// Poids d'une main mesurée sans être jouée.
const TRACE: f32 = 0.002;
/// Poids d'une main qui pourrait venir : elle ne compte que si presque aucune ne vient.
const DOUBT: f32 = 0.01;
/// Perte ordinaire, en grosses blindes, d'une main qui pourrait venir quand même.
const SMALL: f32 = 0.2;

/// Turns et rivières gardés, itérations.
#[derive(Clone, Copy, Debug)]
pub struct Effort {
    pub keep: [usize; 2],
    pub rounds: usize,
}

/// Lignes à deux au flop, par ordre d'importance. À appeler après `Field::gaps`, qui donne les EV : une main
/// dont l'action coûte plus de `margin` du pot n'est pas mesurée. `rare` : importance, sans le pot, sous laquelle
/// une ligne est laissée.
pub fn spots(f: &Field, rare: f32, margin: f32) -> Vec<Spot> {
    let mut out = vec![];
    let start = Trail {
        reach: [Row::of(1.0); MAX],
        lost: [Row::of(0.0); MAX],
        share: [1.0; MAX],
        likely: [1.0; MAX],
    };
    descend(f, 0, &start, rare, margin, &mut out);
    out.sort_by(|a, b| b.stake.total_cmp(&a.stake));
    out
}

/// Chemin jusqu'à un nœud, par place : fréquence de chaque main, ce qu'elle y a perdu, puis part de mains qui
/// arrivent, et part de celles qui arrivent ou qui le pourraient presque sans perte.
#[derive(Clone)]
struct Trail {
    reach: Reach,
    lost: Reach,
    share: [f32; MAX],
    likely: [f32; MAX],
}
type Reach = [Row; MAX];
impl Trail {
    /// Probabilité d'arriver quand une seule place, parmi `seats`, y mène aussi les mains presque rentables.
    fn worth(&self, players: usize, seats: &[usize]) -> f32 {
        let one = |s: &usize| {
            self.likely[*s]
                * (0..players).filter(|j| j != s).map(|j| self.share[j]).product::<f32>()
        };
        seats.iter().map(one).fold(0.0, f32::max)
    }
}

fn descend(f: &Field, id: usize, trail: &Trail, rare: f32, margin: f32, out: &mut Vec<Spot>) {
    let ring = f.ring;
    match &ring.tree.nodes[id] {
        Node::End(e) => {
            let end = &ring.ends[*e];
            if end.alive.len() != 2 || end.spr.is_none() {
                return;
            }
            let setup = &ring.config.setup;
            let mut seats = [end.alive[0] as usize, end.alive[1] as usize];
            // La première place après le bouton parle la première.
            seats.sort_by_key(|s| (s + setup.players - setup.button - 1) % setup.players);
            let pot = end.hand.pot();
            let allowed = 0.3 + margin * pot as f32 / setup.big as f32;
            let ranges = seats.map(|s| {
                let (reach, lost) = (&trail.reach[s].0, &trail.lost[s].0);
                let come = |t: usize| reach[t].max(DOUBT * (-lost[t] / SMALL).exp());
                let top = (0..TYPES).map(come).fold(1e-30, f32::max);
                let mut r = Row::of(0.0);
                for t in 0..TYPES {
                    let w = come(t) / top;
                    r.0[t] = if w >= TRACE || lost[t] <= allowed { w.max(TRACE) } else { 0.0 };
                }
                r
            });
            let odds = trail.share[..setup.players].iter().product();
            let stake = pot as f32 * trail.worth(setup.players, &seats);
            out.push(Spot { end: *e, seats, odds, pot, stake, ranges });
        }
        Node::Act { player, kids, .. } => {
            let rows = f.at[id]..f.at[id] + kids.len();
            let gains = &f.gains[rows.clone()];
            let every: Vec<usize> = (0..f.players()).collect();
            for (a, kid) in kids.iter().enumerate() {
                let mut next = trail.clone();
                let mut likely = 0.0;
                for t in 0..TYPES {
                    let come = &mut next.reach[*player].0[t];
                    *come *= f.play[rows.start + a].0[t];
                    let best = gains.iter().map(|g| g.0[t]).fold(f32::MIN, f32::max);
                    let cost = &mut next.lost[*player].0[t];
                    *cost += (best - gains[a].0[t]).max(0.0);
                    likely += f.cards.combos.0[t] * come.max((-*cost / SMALL).exp());
                }
                next.share[*player] = dot(&next.reach[*player], &f.cards.combos) / 1326.0;
                next.likely[*player] = likely / 1326.0;
                if next.worth(f.players(), &every) >= rare {
                    descend(f, *kid as usize, &next, rare, margin, out);
                }
            }
        }
    }
}

/// Mesures d'une ligne, par place vivante et par type de main : gain au-delà de l'équité, poids, carré des
/// écarts d'un flop à l'autre. La dernière case est celle de la range entière.
#[derive(Clone)]
pub struct Measure(Vec<[[f64; 3]; CELLS]>);
/// Types de main, puis range entière.
pub const CELLS: usize = TYPES + 1;

/// Flops différents aux couleurs près, rangés par genre, et nombre de flops réels de chacun.
fn kinds_of_flops() -> &'static [([Card; 3], f64)] {
    static ALL: OnceLock<Vec<([Card; 3], f64)>> = OnceLock::new();
    ALL.get_or_init(sorted_flops)
}
fn sorted_flops() -> Vec<([Card; 3], f64)> {
    let mut all: Vec<([Card; 3], f64)> = HashMap::<[Card; 3], f64>::from_iter(
        (0..52u8).flat_map(|a| (0..a).flat_map(move |b| (0..b).map(move |c| [c, b, a]))).fold(
            HashMap::new(),
            |mut m, f| {
                *m.entry(canonical(&f).0).or_insert(0.0) += 1.0;
                m
            },
        ),
    )
    .into_iter()
    .collect();
    all.sort_by_key(|(f, _)| {
        let r = f.map(|c| c >> 2);
        let suits = f.map(|c| c & 3);
        let kinds = if suits[0] == suits[1] && suits[1] == suits[2] {
            0
        } else if suits[0] != suits[1] && suits[1] != suits[2] && suits[0] != suits[2] {
            2
        } else {
            1
        };
        let mut r = r;
        r.sort_unstable();
        (r[0] == r[1] || r[1] == r[2], r[2], kinds, r[1], r[0], *f)
    });
    all
}

/// Flops tirés à intervalles réguliers dans la liste de tous : chaque genre a sa part.
pub fn flops(count: usize, rng: &mut Rng) -> Vec<[Card; 3]> {
    let step = 22_100.0 / count as f64;
    let mut next = rng.unit() as f64 * step;
    let mut upto = 0.0;
    let mut out = vec![];
    for (f, w) in kinds_of_flops() {
        upto += w;
        while next < upto {
            out.push(*f);
            next += step;
        }
    }
    out
}

fn betting(pot: f32, stack: f32, leader: Option<usize>, rake: Rake, bets: bool) -> Betting {
    let size = |x: f32| match bets {
        true => Sizes { bets: vec![x], raises: vec![0.6], all_in: false },
        false => Sizes::default(),
    };
    let street = || [size(0.4), size(0.7), size(0.75)];
    Betting {
        pot,
        stack,
        min_bet: 100.0,
        sizes: [street(), street()],
        max_raises: if bets { 2 } else { 0 },
        all_in_from: 0.67,
        donk: false,
        leader,
        rake,
    }
}

/// Résout `flop` pour une ligne. Rend, par joueur et par type : gain au-delà de l'équité, poids.
fn solve(f: &Field, spot: &Spot, flop: &[Card; 3], shift: f32, how: Effort) -> Found {
    let config = &f.ring.config;
    let hand = &f.ring.ends[spot.end].hand;
    let ranges = [0, 1].map(|p| {
        crate::multiway::combos()
            .map(|h| spot.ranges[p].0[hand_type(h[0], h[1])])
            .collect::<Vec<f32>>()
    });
    let mut out = [[[0.0; 2]; CELLS]; 2];
    let leader = spot.seats.iter().position(|s| Some(*s) == hand.leader);
    let stack = spot.seats.iter().map(|s| hand.stacks[*s]).min().unwrap() as f32;
    let r = config.setup.rake;
    let rake = Rake { rate: r.rate as f32, cap: r.cap as f32 };
    let pot = spot.pot as f32;
    let make = |bets| -> Option<Solver> {
        let mut game = Game::new(flop, &ranges, &betting(pot, stack, leader, rake, bets)).ok()?;
        (game.keep, game.shift) = (Some(how.keep), Some(shift));
        if let Some(prizes) = &config.prizes {
            let duel = Duel {
                setup: config.setup,
                prizes: prizes.clone(),
                stacks: hand.stacks,
                seats: spot.seats,
            };
            duel.apply(&mut game);
        }
        Some(Solver::new(game, 1))
    };
    let (Some(mut s), Some(mut plain)) = (make(true), make(false)) else { return out };
    (0..how.rounds).for_each(|_| s.iterate());
    let net = (pot - rake.on(pot)) as f64;
    for p in 0..2 {
        let value = s.by_hand(p, Mode::Average);
        let base = plain.by_hand(p, Mode::Average);
        let g = &s.game;
        let mut pairs = vec![0.0; value.len()];
        fold(g, p, &g.weights[1 - p], 1.0, &mut pairs);
        // Poids ramenés à ceux d'une range entière : les lignes se comparent entre elles.
        let whole = g.weights[1 - p].iter().sum::<f32>() as f64;
        for (i, h) in g.hands[p].iter().enumerate() {
            let cell = &mut out[p][hand_type(h[0], h[1])];
            cell[0] += (value[i] - base[i]) as f64 / net / whole;
            cell[1] += pairs[i] as f64 / whole;
        }
        let width = dot(&spot.ranges[p], &f.cards.combos) as f64;
        for k in 0..2 {
            let sum = |t: usize| spot.ranges[p].0[t] as f64 * out[p][t][k];
            out[p][TYPES][k] = (0..TYPES).map(sum).sum::<f64>() / width;
        }
    }
    out
}

/// Réglages d'une mesure. La plupart des flops se résolvent sur peu de cartes : vite, mais avec un biais, car
/// moins de cartes à venir avantagent moins la position. Un flop sur `every` se résout aussi avec `fine` :
/// la différence, mise en commun entre lignes de rapport tapis sur pot voisin, retire ce biais.
#[derive(Clone, Copy, Debug)]
pub struct Method {
    pub quick: Effort,
    pub fine: Effort,
    pub every: usize,
}

/// Dispersion ordinaire de la valeur d'une main d'un flop à l'autre, en part du pot.
const SPREAD: f64 = 0.2;
/// La même pour une range entière.
const WHOLE: f64 = 0.1;
/// Ce qu'une correction garde de son poids à chaque passe : elle dépend peu des ranges.
const FIX_KEPT: f64 = 0.9;

/// Différence entre calcul fin et calcul rapide sur un flop.
pub struct Fix {
    /// Logarithme du rapport tapis sur pot.
    pub depth: f32,
    pub weight: f64,
    pub found: Found,
}

/// Par joueur et par type : gain au-delà de l'équité multiplié par le poids, poids.
pub type Found = [[[f64; 2]; CELLS]; 2];

/// Mesures d'une table.
#[derive(Default)]
pub struct Known {
    pub lines: HashMap<usize, Measure>,
    kinds: HashMap<usize, [Kind; 2]>,
    pub fixes: Vec<Fix>,
}

/// Ce qui rapproche deux lignes, vu d'un joueur : même place face à l'autre et même initiative, puis
/// logarithmes du rapport tapis sur pot et de la largeur des deux ranges, la sienne d'abord.
#[derive(Clone, Copy, Debug)]
struct Kind {
    leads: Option<bool>,
    depth: f64,
    wide: [f64; 2],
}
impl Kind {
    fn both(f: &Field, spot: &Spot) -> [Kind; 2] {
        let leader = f.ring.ends[spot.end].hand.leader;
        let depth = depth(f, spot) as f64;
        let wide = [0, 1].map(|p| (dot(&spot.ranges[p], &f.cards.combos) as f64).max(1.0).ln());
        [0, 1].map(|p| Kind {
            leads: leader.map(|s| s == spot.seats[p]),
            depth,
            wide: [wide[p], wide[1 - p]],
        })
    }
    fn near(&self, other: &Kind) -> f64 {
        if self.leads != other.leads {
            return 0.0;
        }
        let far = (self.depth - other.depth).powi(2)
            + (self.wide[0] - other.wide[0]).powi(2)
            + (self.wide[1] - other.wide[1]).powi(2);
        (-far / (2.0 * 0.2 * 0.2)).exp()
    }
}

fn depth(f: &Field, spot: &Spot) -> f32 {
    let hand = &f.ring.ends[spot.end].hand;
    let stack = spot.seats.iter().map(|s| hand.stacks[*s]).min().unwrap() as f32;
    (stack / spot.pot as f32).max(0.05).ln()
}

/// Mesure `list`, chaque ligne sur `counts` flops ; `Known::apply` met ensuite la table à jour. `past` : ce que
/// gardent les mesures précédentes, faites avec des ranges moins justes.
#[allow(clippy::too_many_arguments)]
pub fn measure(
    f: &Field,
    known: &mut Known,
    list: &[Spot],
    counts: &[usize],
    past: f64,
    how: Method,
    threads: usize,
    seed: u64,
) {
    let mut jobs: Vec<(usize, [Card; 3], f32, bool)> = list
        .iter()
        .zip(counts)
        .enumerate()
        .flat_map(|(i, (_, n))| {
            let mut rng = Rng::new(seed ^ ((i as u64 + 1) << 20));
            flops(*n, &mut rng).into_iter().map(move |f| (i, f)).collect::<Vec<_>>()
        })
        .enumerate()
        .map(|(k, (i, flop))| {
            (i, flop, (k as f32 * 0.618_034).fract(), k % how.every == how.every / 2)
        })
        .collect();
    // Les longs d'abord : les fils finissent ensemble.
    jobs.sort_by_key(|j| !j.3);
    let next = AtomicUsize::new(0);
    let parts: Vec<Vec<(usize, Found, bool)>> = thread::scope(|s| {
        let work: Vec<_> = (0..threads)
            .map(|_| {
                s.spawn(|| {
                    let mut out = vec![];
                    while let Some((i, flop, shift, fine)) =
                        jobs.get(next.fetch_add(1, Ordering::Relaxed))
                    {
                        let quick = solve(f, &list[*i], flop, *shift, how.quick);
                        if *fine {
                            let mut gap = solve(f, &list[*i], flop, *shift, how.fine);
                            for (g, q) in gap.iter_mut().flatten().zip(quick.iter().flatten()) {
                                g[0] -= q[0];
                            }
                            out.push((*i, gap, true));
                        }
                        out.push((*i, quick, false));
                    }
                    out
                })
            })
            .collect();
        work.into_iter().map(|w| w.join().unwrap()).collect()
    });
    known.fixes.iter_mut().for_each(|x| x.weight *= FIX_KEPT);
    let mut by_spot: Vec<Vec<&Found>> = vec![vec![]; list.len()];
    for (i, found, fine) in parts.iter().flatten() {
        if *fine {
            known.fixes.push(Fix { depth: depth(f, &list[*i]), weight: 1.0, found: *found });
        } else {
            by_spot[*i].push(found);
        }
    }
    for (spot, found) in list.iter().zip(&by_spot) {
        let blank = || Measure(vec![[[0.0; 3]; CELLS]; 2]);
        let m = known.lines.entry(spot.end).or_insert_with(blank);
        for cell in m.0.iter_mut().flatten() {
            *cell = [cell[0] * past, cell[1] * past, cell[2] * past * past];
        }
        m.add(found.iter().map(|x| (1.0, *x)));
        known.kinds.insert(spot.end, Kind::both(f, spot));
    }
}

impl Measure {
    pub fn cells(&self) -> &[[[f64; 3]; CELLS]] {
        &self.0
    }
    fn add<'a>(&mut self, found: impl Iterator<Item = (f64, &'a Found)> + Clone) {
        for p in 0..2 {
            for t in 0..CELLS {
                let each = found.clone().map(|(w, x)| (w, x[p][t]));
                let sum: f64 = each.clone().map(|(w, x)| w * x[0]).sum();
                let weight: f64 = each.clone().map(|(w, x)| w * x[1]).sum();
                if weight > 0.0 {
                    let mean = sum / weight;
                    let far = each.map(|(w, x)| (w * (x[0] - mean * x[1])).powi(2)).sum::<f64>();
                    let cell = &mut self.0[p][t];
                    *cell = [cell[0] + sum, cell[1] + weight, cell[2] + far];
                }
            }
        }
    }

    /// Réunit deux mesures indépendantes de la même ligne.
    pub fn join(&self, other: &Measure) -> Measure {
        let mut out = self.clone();
        for (a, b) in out.0.iter_mut().flatten().zip(other.0.iter().flatten()) {
            a.iter_mut().zip(b).for_each(|(x, y)| *x += y);
        }
        out
    }

    /// Mesure et erreur type de chaque main de `p`.
    fn rows(&self, p: usize) -> Vec<Option<[f64; 2]>> {
        self.0[p][..TYPES].iter().map(|x| estimate(x, SPREAD)).collect()
    }
    /// La même chose pour sa range entière.
    fn whole(&self, p: usize) -> Option<[f64; 2]> {
        estimate(&self.0[p][TYPES], WHOLE)
    }
}

/// Moyenne et erreur type d'une case. Peu de flops mesurent mal leur propre dispersion : elle part d'une valeur
/// ordinaire, `usual`.
fn estimate([sum, weight, square]: &[f64; 3], usual: f64) -> Option<[f64; 2]> {
    let spread = (square + 4.0 * usual * usual) / (weight + 4.0);
    (*weight > 0.0).then(|| [sum / weight, (spread / weight).sqrt()])
}

impl Known {
    /// Réunit deux mesures indépendantes.
    pub fn join(mut self, other: Known) -> Known {
        for (end, m) in other.lines {
            let both = self.lines.get(&end).map_or_else(|| m.clone(), |x| x.join(&m));
            self.lines.insert(end, both);
        }
        self.kinds.extend(other.kinds);
        self.fixes.extend(other.fixes);
        self
    }

    /// Écrit dans la table la valeur des lignes de `list`. Une ligne qui n'a pas été mesurée prend la valeur de
    /// ses semblables, s'il y en a.
    pub fn apply(&self, f: &mut Field, list: &[Spot]) {
        let close = closeness(2.0);
        let ends: Vec<usize> = self.lines.keys().copied().collect();
        // Sommes par ligne et par joueur : chaque type de main avec ses voisines, puis la range entière.
        let sums: Vec<[Vec<[f64; 2]>; 2]> = ends
            .iter()
            .map(|e| {
                [0, 1].map(|p| {
                    let mut all = gathered(&self.lines[e].rows(p), &close);
                    all.push(self.lines[e].whole(p).map_or([0.0; 2], |x| weighed(&x)));
                    all
                })
            })
            .collect();
        let trend = |here: &Kind, p: usize| -> Vec<Option<f64>> {
            let mut all = vec![[0.0; 2]; CELLS];
            for (e, sums) in ends.iter().zip(&sums) {
                let near = here.near(&self.kinds[e][p]);
                if near > 1e-4 {
                    for (a, x) in all.iter_mut().zip(&sums[p]) {
                        *a = [a[0] + near * x[0], a[1] + near * x[1]];
                    }
                }
            }
            all.iter().map(|x| mean(x)).collect()
        };
        // Écart ordinaire entre la moyenne d'une ligne et celle de ses semblables.
        let own = [0, 1].map(|p| {
            let (mut sum, mut total) = (0.0, 0.0);
            for e in &ends {
                let Some([level, error]) = self.lines[e].whole(p) else { continue };
                let Some(usual) = trend(&self.kinds[e][p], p)[TYPES] else { continue };
                let w = (error.powi(2) + 1e-3).powi(-2);
                sum += w * ((level - usual).powi(2) - error.powi(2));
                total += w;
            }
            (sum / f64::max(total, 1e-30)).max(1e-6)
        });
        for spot in list {
            let kinds = Kind::both(f, spot);
            self.write(f, spot, [0, 1].map(|p| trend(&kinds[p], p)), own);
        }
    }

    fn write(&self, f: &mut Field, spot: &Spot, trends: [Vec<Option<f64>>; 2], own: [f64; 2]) {
        let m = self.lines.get(&spot.end);
        if m.is_none() && trends.iter().any(|t| t[TYPES].is_none()) {
            return;
        }
        let here = depth(f, spot);
        let mut fix = Measure(vec![[[0.0; 3]; CELLS]; 2]);
        let near = |x: &Fix| x.weight * (-((x.depth - here) as f64 / 0.35).powi(2) / 2.0).exp();
        fix.add(self.fixes.iter().map(|x| (near(x), &x.found)).filter(|x| x.0 > 1e-3));
        let wide = closeness(0.25);
        let alive = &f.ring.ends[spot.end].alive;
        let places = spot.seats.map(|s| alive.iter().position(|i| *i as usize == s).unwrap());
        // Valeur de chaque main, lissée, moyenne de la range, et moyenne des valeurs lissées.
        let sides: [_; 2] = std::array::from_fn(|p| {
            let more = fix.rows(p);
            let around: Vec<_> = gathered(&more, &wide).iter().map(mean).collect();
            let bias = steadied(&more, &around);
            let rows = m.map_or_else(|| vec![None; TYPES], |m| m.rows(p));
            let smooth: Vec<Option<f64>> = steadied(&rows, &trends[p])
                .into_iter()
                .zip(bias)
                .map(|(x, y)| Some(x? + y.unwrap_or(0.0)))
                .collect();
            let usual = trends[p][TYPES];
            let level = match m.and_then(|m| m.whole(p)) {
                Some([level, error]) => {
                    let trust = own[p] / (own[p] + error.powi(2));
                    usual.map_or(level, |u| trust * level + (1.0 - trust) * u)
                }
                None => usual.unwrap_or(0.0),
            } + fix.whole(p).map_or(0.0, |x| x[0]);
            let (mut sum, mut total) = (0.0, 0.0);
            for t in 0..TYPES {
                let w = (spot.ranges[p].0[t] * f.cards.combos.0[t]) as f64;
                if let Some(x) = smooth[t] {
                    (sum, total) = (sum + w * x, total + w);
                }
            }
            (smooth, level, sum / f64::max(total, 1e-30))
        });
        // Au flop, ce que l'un gagne au-delà de son équité, l'autre le perd. En tournoi, un jeton ne vaut pas
        // autant pour les deux.
        let lost =
            if f.ring.config.prizes.is_none() { (sides[0].1 + sides[1].1) / 2.0 } else { 0.0 };
        let end = &mut f.ends[spot.end];
        (end.known, end.solved) = (true, m.is_some());
        for (place, (smooth, level, off)) in places.into_iter().zip(sides) {
            for (cell, x) in end.extra[place].0.iter_mut().zip(smooth) {
                if let Some(x) = x {
                    *cell = (x - off + level - lost) as f32;
                }
            }
        }
    }

    /// Flops d'une passe. L'erreur d'une ligne compte selon son importance, et baisse comme la racine
    /// du nombre de flops : la somme des erreurs est la plus petite à la puissance deux tiers. Une ligne neuve en reçoit assez pour
    /// ne pas partir sur un seul ; une ligne mineure n'est reprise que de temps en temps.
    pub fn shares(
        &self,
        list: &[Spot],
        total: usize,
        first: usize,
        rng: &mut Rng,
    ) -> (Vec<Spot>, Vec<usize>) {
        let size = |s: &Spot| (s.stake as f64).powf(2.0 / 3.0);
        let sum: f64 = list.iter().map(size).sum();
        list.iter()
            .filter_map(|s| {
                let share = total as f64 * size(s) / sum;
                let least = if self.lines.contains_key(&s.end) { 0 } else { first };
                let n = (share + rng.unit() as f64) as usize;
                let n = n.clamp(least, 5000);
                (n > 0).then(|| (s.clone(), n))
            })
            .unzip()
    }
}

/// Erreur type moyenne des mesures d'une ligne, pour le joueur `p`, en part du pot.
pub fn noise(m: &Measure, p: usize) -> f64 {
    let list: Vec<f64> = m.0[p][..TYPES].iter().filter(|x| x[1] > 0.0).map(|x| x[2].sqrt() / x[1]).collect();
    list.iter().sum::<f64>() / list.len().max(1) as f64
}

/// Ressemblance de deux types de main : même genre (paire, assortie, dépareillée) et rangs voisins. `narrow` :
/// plus il est grand, moins les voisines éloignées comptent.
fn closeness(narrow: f64) -> Vec<[f64; TYPES]> {
    let place = |t: usize| {
        let (a, b) = (t / 13, t % 13);
        ((a > b) as u8 + 2 * (a == b) as u8, a.min(b) as f64, a.max(b) as f64)
    };
    let near = |t: usize, u: usize| -> f64 {
        let ((k, h, l), (m, i, j)) = (place(t), place(u));
        if k != m { 0.0 } else { (-narrow * ((h - i).powi(2) + (l - j).powi(2))).exp() }
    };
    (0..TYPES).map(|t| std::array::from_fn(|u| near(t, u))).collect()
}

/// Somme des mesures voisines de chaque main, chacune selon sa précision, et somme de leurs poids.
fn gathered(row: &[Option<[f64; 2]>], close: &[[f64; TYPES]]) -> Vec<[f64; 2]> {
    let one = |near: &[f64; TYPES]| {
        row.iter().zip(near).fold([0.0; 2], |[a, b], (x, near)| match x {
            Some(x) => {
                let [sum, weight] = weighed(x);
                [a + near * sum, b + near * weight]
            }
            None => [a, b],
        })
    };
    close.iter().map(one).collect()
}
/// Une mesure et son erreur type : somme et poids, selon sa précision.
fn weighed([mean, error]: &[f64; 2]) -> [f64; 2] {
    let w = 1.0 / (error.powi(2) + 1e-4);
    [w * mean, w]
}
/// Moyenne d'une somme de mesures, si elles valent ensemble plus qu'un flop ou deux.
fn mean([sum, weight]: &[f64; 2]) -> Option<f64> {
    (*weight > 1.0 / (SPREAD * SPREAD)).then(|| sum / weight)
}

/// Rapproche chaque mesure de la tendance, d'autant plus que son erreur type est grande face à l'écart
/// ordinaire entre une main et la tendance (Bayes empirique). Seule la mesure de la valeur est concernée : les
/// ranges, elles, sortent du calcul telles quelles. Contrôlé sur des flops qui n'ont pas servi
/// (`examples/bruit.rs`).
fn steadied(row: &[Option<[f64; 2]>], trend: &[Option<f64>]) -> Vec<Option<f64>> {
    let gaps: Vec<f64> = row
        .iter()
        .zip(trend)
        .filter_map(|(x, t)| Some((x.as_ref()?[0] - t.as_ref()?).powi(2) - x.as_ref()?[1].powi(2)))
        .collect();
    let own = (gaps.iter().sum::<f64>() / gaps.len().max(1) as f64).max(1e-6);
    row.iter()
        .zip(trend)
        .map(|(x, t)| {
            // Une main qui n'a pas été mesurée prend la valeur de la tendance.
            let Some([mean, error]) = *x else { return *t };
            let trust = own / (own + error.powi(2));
            Some(t.map_or(mean, |t| trust * mean + (1.0 - trust) * t))
        })
        .collect()
}

const _: () = assert!(WIDE >= TYPES);

/// Mesures brutes, par joueur et par type de main, en part du pot.
pub fn raw(m: &Measure) -> Vec<[f32; TYPES]> {
    let one = |x: &[f64; 3]| if x[1] > 0.0 { (x[0] / x[1]) as f32 } else { 0.0 };
    m.0.iter().map(|r| std::array::from_fn(|t| one(&r[t]))).collect()
}

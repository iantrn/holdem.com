//! Valeur des coups qui vont au flop à deux, ligne par ligne : chaque main est résolue sur de vrais flops avec
//! les ranges de cette ligne, puis comparée à une partie sans mise sur les mêmes cartes.

use crate::cards::Card;
use crate::deal::{TYPES, canonical, hand_type};
use crate::game::Game;
use crate::native::Solver;
use crate::prize::Duel;
use crate::sampling::{Node, Rng};
use crate::showdowns::Row;
use crate::solve::{Mode, fold};
use crate::table::MAX;
use crate::tree::{Betting, Rake, Sizes};
use crate::vector::{Field, blend, dot};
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
/// Vite, mais avec un biais : moins de cartes à venir avantagent moins la position. Pour les exemples du réseau.
pub const QUICK: Effort = Effort { keep: [5, 2], rounds: 16 };
/// Dix fois plus long. Les tables n'emploient que lui : corriger le premier par quelques calculs fins laissait plus
/// de hasard, à temps égal (`examples/temoin.rs`).
pub const FINE: Effort = Effort { keep: [12, 6], rounds: 24 };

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
            let seats = end.seats(setup);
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
pub fn solve(f: &Field, spot: &Spot, flop: &[Card; 3], shift: f32, how: Effort) -> Found {
    split(f, spot, flop, shift, how)[0]
}

/// La même chose, puis l'équité de chaque main sur ce flop, au lieu de ce qu'elle gagne en plus.
pub fn split(f: &Field, spot: &Spot, flop: &[Card; 3], shift: f32, how: Effort) -> [Found; 2] {
    let config = &f.ring.config;
    let hand = &f.ring.ends[spot.end].hand;
    let ranges = [0, 1].map(|p| {
        crate::multiway::combos()
            .map(|h| spot.ranges[p].0[hand_type(h[0], h[1])])
            .collect::<Vec<f32>>()
    });
    let mut out = [[[[0.0; 2]; TYPES]; 2]; 2];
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
            let t = hand_type(h[0], h[1]);
            for (o, gain) in out.iter_mut().zip([value[i] - base[i], base[i]]) {
                o[p][t][0] += gain as f64 / net / whole;
                o[p][t][1] += pairs[i] as f64 / whole;
            }
        }
    }
    out
}

/// Dispersion ordinaire d'un flop à l'autre, en part du pot, une fois retirée la part qu'explique l'équité : pour une
/// main, puis pour la range entière. Et ce que le tirage par genre laisse de cette variance (`examples/temoin.rs`).
const SPREAD: [f64; 2] = [0.2, 0.025];
const CALM: [f64; 2] = [0.55, 0.5];

/// Par joueur et par type : gain multiplié par le poids, poids.
pub type Found = [[[f64; 2]; TYPES]; 2];

/// Mesure chaque ligne de `list` sur `counts` flops.
pub fn measure(
    f: &Field,
    list: &[Spot],
    counts: &[usize],
    threads: usize,
    seed: u64,
) -> Vec<Measure> {
    let jobs: Vec<(usize, [Card; 3])> = list
        .iter()
        .zip(counts)
        .enumerate()
        .flat_map(|(i, (_, n))| {
            let mut rng = Rng::new(seed ^ ((i as u64 + 1) << 20));
            flops(*n, &mut rng).into_iter().map(move |f| (i, f)).collect::<Vec<_>>()
        })
        .collect();
    let means: Vec<[Row; 2]> = list.iter().map(|s| equity(f, s)).collect();
    let next = AtomicUsize::new(0);
    let parts: Vec<Vec<(usize, Flop)>> = thread::scope(|s| {
        let work: Vec<_> = (0..threads)
            .map(|_| {
                s.spawn(|| {
                    let mut out = vec![];
                    loop {
                        let k = next.fetch_add(1, Ordering::Relaxed);
                        let Some((i, flop)) = jobs.get(k) else { return out };
                        let shift = (k as f32 * 0.618_034).fract();
                        out.push((
                            *i,
                            Flop::of(&split(f, &list[*i], flop, shift, FINE), &means[*i]),
                        ));
                    }
                })
            })
            .collect();
        work.into_iter().map(|w| w.join().unwrap()).collect()
    });
    let mut out: Vec<Measure> =
        list.iter().map(|s| Measure { flops: vec![], ranges: s.ranges }).collect();
    parts.into_iter().flatten().for_each(|(i, x)| out[i].flops.push(x));
    out
}

/// Équité de chaque main avant le flop contre la range adverse : la moyenne, sur tous les flops, de celle que mesure
/// `split` sur chacun.
fn equity(f: &Field, spot: &Spot) -> [Row; 2] {
    [0, 1].map(|p| {
        let [won, met] = [&f.cards.win, &f.cards.meet].map(|t| blend(t, &spot.ranges[1 - p]));
        let mut out = Row::of(0.0);
        (0..TYPES).for_each(|t| out.0[t] = won.0[t] / met.0[t].max(1e-30));
        out
    })
}

/// Un flop résolu. Par joueur et par main : poids, puis, multipliés par ce poids, le gain au-delà de l'équité, et ce
/// que ce flop donne d'équité de plus que la moyenne de tous.
#[derive(Clone)]
struct Flop {
    /// Part gardée : les ranges ont bougé depuis.
    worth: f64,
    cells: Box<[[[f32; 3]; TYPES]; 2]>,
}
impl Flop {
    fn of([more, equity]: &[Found; 2], mean: &[Row; 2]) -> Flop {
        let mut cells = Box::new([[[0.0; 3]; TYPES]; 2]);
        for p in 0..2 {
            for t in 0..TYPES {
                let [gain, weight] = more[p][t];
                let lucky = equity[p][t][0] - weight * mean[p].0[t] as f64;
                cells[p][t] = [weight, gain, lucky].map(|x| x as f32);
            }
        }
        Flop { worth: 1.0, cells }
    }
}

/// Ce que des flops disent d'une ligne.
#[derive(Clone)]
pub struct Measure {
    flops: Vec<Flop>,
    ranges: [Row; 2],
}
/// Moyenne, nombre de flops qu'elle vaut, variance d'un flop à l'autre.
pub type Cell = [f64; 3];

/// Une main gagne d'autant plus au-delà de son équité que le flop lui en donne : pente ordinaire, et ce que la range
/// entière y change. Les flops d'une ligne corrigent ces valeurs, qui comptent elles-mêmes pour quelques flops.
const SLOPE: [f64; 2] = [1.3, -0.3];
const FIRM: [f64; 2] = [4.0, 8.0];

/// Écart type ordinaire de l'équité d'un flop à l'autre, pour une main puis pour la range : un flop ou deux ne le
/// mesurent pas.
const LUCK: [f64; 2] = [0.15, 0.025];

/// `points` : poids, équité et gain, centrés. `count` : nombre de flops.
fn slope(points: impl Iterator<Item = [f64; 3]>, count: f64, which: usize) -> f64 {
    let [xy, xx, all] =
        points.fold([0.0; 3], |[a, b, c], [w, x, y]| [a + w * x * y, b + w * x * x, c + w]);
    let usual = FIRM[which] / count.max(1.0) * all * LUCK[which].powi(2);
    if usual > 0.0 { (xy + usual * SLOPE[which]) / (xx + usual) } else { SLOPE[which] }
}

/// Moyenne pondérée de `list` : poids, valeur.
fn cell(list: impl Iterator<Item = [f64; 2]> + Clone) -> Cell {
    let [w, ww, wx] =
        list.clone().fold([0.0; 3], |[a, b, c], [w, x]| [a + w, b + w * w, c + w * x]);
    if w <= 0.0 {
        return [0.0; 3];
    }
    let mean = wx / w;
    [mean, w * w / ww, list.map(|[w, x]| w * (x - mean).powi(2)).sum::<f64>() / w]
}

impl Measure {
    /// Par joueur : chaque main, puis la range entière. Le hasard des flops tirés est ôté en partie : on sait combien
    /// d'équité ils donnent de trop ou de moins, et ce que cela change en moyenne.
    pub fn cells(&self) -> [(Vec<Cell>, Cell); 2] {
        let count = self.flops.iter().map(|x| x.worth).sum::<f64>();
        [0, 1].map(|p| {
            // Poids, équité de plus, gain de chaque flop pour une main.
            let hand = |t: usize| {
                self.flops.iter().filter(move |x| x.cells[p][t][0] > 0.0).map(move |x| {
                    let [w, gain, lucky] = x.cells[p][t].map(|x| x as f64);
                    [x.worth * w, lucky / w, gain / w]
                })
            };
            let centred = (0..TYPES).flat_map(|t| {
                let middle = |k: usize| cell(hand(t).map(move |x| [x[0], x[k]]))[0];
                let (x, y) = (middle(1), middle(2));
                let part = self.ranges[p].0[t] as f64;
                hand(t).map(move |v| [part * v[0], v[1] - x, v[2] - y])
            });
            let steep = slope(centred, count, 0);
            let hands =
                (0..TYPES).map(|t| cell(hand(t).map(|[w, x, y]| [w, y - steep * x]))).collect();
            let whole: Vec<[f64; 3]> = self
                .flops
                .iter()
                .map(|x| {
                    let sum =
                        x.cells[p].iter().zip(&self.ranges[p].0).fold([0.0; 3], |s, (c, r)| {
                            let r = *r as f64;
                            [0, 1, 2].map(|k| s[k] + r * c[k] as f64)
                        });
                    let [w, gain, lucky] = sum;
                    [x.worth * w, lucky / w, (gain - steep * lucky) / w]
                })
                .filter(|x| x[0] > 0.0)
                .collect();
            let middle = |k: usize| cell(whole.iter().map(|x| [x[0], x[k]]))[0];
            let (x, y) = (middle(1), middle(2));
            let more = slope(whole.iter().map(|v| [v[0], v[1] - x, v[2] - y]), count, 1);
            (hands, cell(whole.iter().map(|v| [v[0], v[2] - more * v[1]])))
        })
    }

    /// Ce qui reste de ces mesures une fois retiré ce qu'annonçait `said`.
    pub fn less(mut self, said: &[Row; 2]) -> Measure {
        for x in &mut self.flops {
            for (cells, said) in x.cells.iter_mut().zip(said) {
                cells.iter_mut().zip(&said.0).for_each(|(c, s)| c[1] -= c[0] * s);
            }
        }
        self
    }

    /// Vrai si un flop au moins a été résolu.
    pub fn measured(&self) -> bool {
        !self.flops.is_empty()
    }

    /// Ajoute d'autres mesures à celles-ci, qui ne comptent plus que pour `keep`.
    pub fn add(&mut self, more: Measure, keep: f64) {
        self.flops.iter_mut().for_each(|x| x.worth *= keep);
        self.flops.extend(more.flops);
        self.ranges = more.ranges;
    }

    /// Erreur type moyenne de la valeur d'une main, en part du pot, d'après les flops de l'un et l'autre joueur.
    pub fn noise(&self) -> f64 {
        let list: Vec<f64> = self
            .cells()
            .iter()
            .flat_map(|(hands, _)| hands.iter().filter_map(|x| estimate(x, 0)).map(|x| x[1]))
            .collect();
        list.iter().sum::<f64>() / list.len().max(1) as f64
    }

    /// Correction à tirer de ces écarts au réseau (`less`), par joueur. D'abord le décalage commun à toute la range,
    /// le mieux mesuré et celui qui décide des fréquences totales ; puis ce que partagent des mains assez proches,
    /// très proches, puis ce qui reste à chacune. Chaque étage part de ce que laisse le précédent, et se rapproche de zéro d'autant plus que
    /// son erreur type est grande face à l'écart ordinaire de la ligne (Bayes empirique). Contrôlé sur des flops qui
    /// n'ont pas servi (`examples/bruit.rs`).
    pub fn smooth(&self) -> [Row; 2] {
        static CLOSE: OnceLock<Vec<Vec<[f64; TYPES]>>> = OnceLock::new();
        let close = CLOSE.get_or_init(|| NARROW.map(closeness).to_vec());
        let cells = self.cells();
        let count = self.flops.iter().map(|x| x.worth).sum::<f64>().max(1.0);
        [0, 1].map(|p| {
            let (hands, whole) = &cells[p];
            let mut gaps: Vec<Option<[f64; 2]>> = hands.iter().map(|x| estimate(x, 0)).collect();
            let common = estimate(whole, 1)
                .map_or(0.0, |[x, e]| x * LEVEL * LEVEL / (LEVEL * LEVEL + e * e));
            let mut out = Row::of(common as f32);
            gaps.iter_mut().flatten().for_each(|x| x[0] -= common);
            for close in close {
                let list = || gaps.iter().flatten();
                // Une main mal mesurée ne dit presque rien de l'écart ordinaire.
                let trust = |e: f64| (e * e + 1e-4).powi(-2);
                let own = list().map(|[x, e]| trust(*e) * (x * x - e * e)).sum::<f64>()
                    / list().map(|x| trust(x[1])).sum::<f64>().max(1e-30);
                let own = own.clamp(1e-6, USUAL * USUAL);
                let more: Vec<f64> = close
                    .iter()
                    .map(|near| {
                        let [sum, weight] =
                            gaps.iter().zip(near).fold([0.0; 2], |[a, b], (x, near)| {
                                let Some([x, e]) = x else { return [a, b] };
                                let w = near / (e * e + 1e-4);
                                [a + w * x, b + w]
                            });
                        // Les mains voisines ont vu les mêmes flops : leurs erreurs se ressemblent.
                        sum / (weight * (1.0 + SHARED * SHARED / count / own) + 1.0 / own)
                    })
                    .collect();
                for (t, m) in more.into_iter().enumerate() {
                    out.0[t] += m as f32;
                    gaps[t].iter_mut().for_each(|x| x[0] -= m);
                }
            }
            // Les mains rares n'entraînent pas la range : sa moyenne reste celle qu'on a mesurée.
            let mass = |t: usize| {
                let met: f64 = self.flops.iter().map(|x| x.worth * x.cells[p][t][0] as f64).sum();
                met * self.ranges[p].0[t] as f64
            };
            let [sum, all] = (0..TYPES).fold([0.0; 2], |[a, b], t| {
                let m = mass(t);
                [a + m * (out.0[t] as f64 - common), b + m]
            });
            let shift = (sum / all.max(1e-30)) as f32;
            out.0[..TYPES].iter_mut().for_each(|x| *x -= shift);
            out
        })
    }
}
/// Portée des trois étages : plus un nombre est grand, moins une mesure sert aux mains voisines.
const NARROW: [f64; 3] = [0.1, 1.0, 100.0];
/// Écart ordinaire entre le réseau et les mesures, au plus pour une main, puis pour la range entière.
/// Part de l'écart type d'un flop que des mains voisines partagent, en part du pot.
const SHARED: f64 = 0.1;
const USUAL: f64 = 0.06;
const LEVEL: f64 = 0.04;

/// Moyenne et erreur type d'une case, d'une main (0) ou de la range (1). Peu de flops mesurent mal leur propre
/// dispersion : elle part d'une valeur ordinaire.
fn estimate([mean, count, variance]: &Cell, which: usize) -> Option<[f64; 2]> {
    let variance = CALM[which] * (count * variance + 4.0 * SPREAD[which].powi(2)) / (count + 4.0);
    (*count > 0.0).then(|| [*mean, (variance / count).sqrt()])
}

/// Partage `total` flops entre les lignes, au moins `least` chacune. L'erreur d'une ligne compte selon son
/// importance, et baisse comme la racine du nombre de flops : la somme des erreurs est la plus petite à la
/// puissance deux tiers. Une part de moins d'un flop n'en donne un que de temps en temps, selon `seed`.
pub fn shares(list: &[Spot], total: usize, least: f64, seed: u64) -> Vec<usize> {
    let size = |s: &Spot| (s.stake as f64).powf(2.0 / 3.0);
    let sum: f64 = list.iter().map(size).sum();
    let mut upto = Rng::new(seed).unit() as f64;
    list.iter()
        .map(|s| {
            let from = upto.floor();
            upto += (total as f64 * size(s) / sum).max(least);
            (upto.floor() - from) as usize
        })
        .collect()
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

#[cfg(test)]
mod tests {
    use super::*;

    /// Une ligne rare n'est mesurée que sur un flop ou deux : sa correction reste de l'ordre de ce qu'il montre.
    #[test]
    fn one_flop_does_not_run_away() {
        let mut rng = Rng::new(3);
        for count in [0, 1, 2, 5] {
            let flops = (0..count).map(|_| {
                let mut cells = Box::new([[[0.0; 3]; TYPES]; 2]);
                for c in cells.iter_mut().flatten() {
                    let w = 0.1 + 7.0 * rng.unit();
                    *c = [w, w * 0.4 * (rng.unit() - 0.5), w * 0.6 * (rng.unit() - 0.5)];
                }
                Flop { worth: 0.7, cells }
            });
            let m = Measure { flops: flops.collect(), ranges: [Row::of(0.3); 2] };
            for x in m.smooth().iter().flat_map(|r| r.0) {
                assert!(x.abs() < 0.3, "{count} flops : {x}");
            }
        }
    }
}

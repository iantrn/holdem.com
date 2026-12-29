//! Valeur d'un coup qui va au flop à deux, prédite par un petit réseau de neurones. Il apprend sur nos propres
//! résolutions : des lignes de toutes les tables, de vrais flops, les ranges de chaque ligne. Une ligne profite
//! ainsi des mesures de toutes les autres, et une petite différence de ranges donne une petite différence de
//! valeur. En natif seulement. Voir docs/nuit/RANGES.md.

use crate::deal::TYPES;
use crate::prize::Duel;
use crate::ring::Ring;
use crate::sampling::Rng;
use crate::showdowns::Row;
use crate::tree::Rake;
use crate::vector::dot;
use std::sync::OnceLock;

/// Nombres qui décrivent une ligne, en plus des deux ranges.
pub const FACTS: usize = 15;

/// Ce que le réseau voit d'une ligne : tapis, pot, initiative, largeur des ranges (`WIDTHS`, à remplir), puis, pour
/// chacun, ce que coûte et rapporte un jeton de plus à mi-tapis et à tapis. Hors tournoi et sans commission,
/// 1 partout. `seats` : celui qui parle le premier au flop d'abord.
pub fn facts(ring: &Ring, end: usize, seats: [usize; 2]) -> [f32; FACTS] {
    let config = &ring.config;
    let hand = &ring.ends[end].hand;
    let stack = seats.iter().map(|s| hand.stacks[*s]).min().unwrap() as f32;
    let pot = hand.pot() as f32;
    let rake = Rake { rate: config.setup.rake.rate as f32, cap: config.setup.rake.cap as f32 };
    let net = pot - rake.on(pot);
    let mut out = [0.0; FACTS];
    out[0] = (stack / pot).max(0.05).ln();
    out[1] = (pot / config.setup.big as f32).ln();
    for p in 0..2 {
        out[2 + p] = (hand.leader == Some(seats[p])) as u8 as f32;
    }
    out[6] = net / pot;
    for (k, part) in [0.5, 1.0].into_iter().enumerate() {
        let both = (stack * part).floor();
        let pays = match &config.prizes {
            Some(prizes) => Duel {
                setup: config.setup,
                prizes: prizes.clone(),
                stacks: hand.stacks,
                seats,
            }
            .stakes(pot, both, rake, true),
            None => {
                let total = pot + 2.0 * both;
                [[-both, total - rake.on(total) - both, 0.0]; 2]
            }
        };
        for (p, [lose, win, _]) in pays.into_iter().enumerate() {
            out[7 + 4 * k + 2 * p] = (win - net) / both.max(1.0);
            out[8 + 4 * k + 2 * p] = -lose / both.max(1.0);
        }
    }
    out
}

/// Largeur d'une range, telle que le réseau la voit.
pub const WIDTHS: usize = 4;
pub fn width(range: &Row, combos: &Row) -> f32 {
    dot(range, combos).max(1e-3).ln()
}

/// Part des combinaisons d'une range dans chaque type de main, multipliée par 169.
pub fn density(range: &Row, combos: &Row) -> Row {
    let total = dot(range, combos).max(1e-30);
    let mut out = Row::of(0.0);
    (0..TYPES).for_each(|t| out.0[t] = range.0[t] * combos.0[t] / total * TYPES as f32);
    out
}

/// Écarte une range de l'équilibre, pour que le réseau apprenne aussi ce qu'il croisera en chemin : mains hautes,
/// assorties ou paires plus ou moins fréquentes, un peu de hasard, un peu de mains en trop. Toutes les mains gardent
/// une trace : la valeur de chacune est mesurée.
pub fn disturb(range: &mut Row, rng: &mut Rng) {
    let mut normal = || {
        let (a, b) = (rng.unit().max(1e-9), rng.unit());
        (-2.0 * a.ln()).sqrt() * (std::f32::consts::TAU * b).cos()
    };
    let size = [0.0, 0.3, 0.6, 1.0][(normal().abs() * 2.0) as usize % 4];
    let lean: [f32; 4] = std::array::from_fn(|_| normal() * size);
    let extra = if normal() > 0.0 { 0.02 * size * normal().abs() } else { 0.0 };
    for t in 0..TYPES {
        let (a, b) = (t / 13, t % 13);
        let (high, low) = (a.min(b) as f32 / 6.0 - 1.0, a.max(b) as f32 / 6.0 - 1.0);
        let kind = [lean[2] * (a < b) as u8 as f32, lean[3] * (a == b) as u8 as f32];
        let x = lean[0] * high + lean[1] * low + kind[0] + kind[1] + 0.5 * size * normal();
        range.0[t] = range.0[t] * x.exp() + extra * normal().abs();
    }
    *range = scaled(range);
}
const TRACE: f32 = 5e-4;

/// Une range telle que le réseau l'attend : 1 pour la main la plus fréquente, une trace de chaque main.
pub fn scaled(range: &Row) -> Row {
    let top = range.0[..TYPES].iter().fold(1e-30f32, |m, x| m.max(*x));
    let mut out = Row::of(0.0);
    (0..TYPES).for_each(|t| out.0[t] = (range.0[t] / top).max(TRACE));
    out
}

/// Couches pleines : poids par ligne (une entrée, toutes les sorties), puis décalages.
struct Layers(Vec<(Vec<f32>, Vec<f32>)>);

impl Layers {
    fn read(data: &mut impl Iterator<Item = f32>) -> Layers {
        let count = data.next().unwrap() as usize;
        let sizes: Vec<usize> = (0..=count).map(|_| data.next().unwrap() as usize).collect();
        let layers = sizes.windows(2).map(|s| {
            let weights = data.take(s[0] * s[1]).collect();
            (weights, data.take(s[1]).collect())
        });
        Layers(layers.collect())
    }

    fn run(&self, input: &[f32]) -> Vec<f32> {
        let mut x = input.to_vec();
        for (k, (weights, shift)) in self.0.iter().enumerate() {
            let n = shift.len();
            let mut out = shift.clone();
            let rows: Vec<(f32, &[f32])> =
                x.iter().copied().zip(weights.chunks_exact(n)).filter(|r| r.0 != 0.0).collect();
            let (fours, rest) = rows.as_chunks::<4>();
            for [a, b, c, d] in fours {
                let four = a.1.iter().zip(b.1).zip(c.1.iter().zip(d.1));
                for (o, ((p, q), (r, s))) in out.iter_mut().zip(four) {
                    *o += a.0 * p + b.0 * q + c.0 * r + d.0 * s;
                }
            }
            for (v, row) in rest {
                out.iter_mut().zip(*row).for_each(|(o, w)| *o += v * w);
            }
            if k + 1 < self.0.len() {
                out.iter_mut().for_each(|v| *v /= 1.0 + (-*v).exp());
            }
            x = out;
        }
        x
    }
}

/// Le réseau : une partie apprise sur les calculs rapides, une autre sur ce que les calculs fins y corrigent.
pub struct Net {
    mean: [f32; FACTS],
    spread: [f32; FACTS],
    parts: [Layers; 2],
}

impl Net {
    pub fn load() -> &'static Net {
        static NET: OnceLock<Net> = OnceLock::new();
        NET.get_or_init(|| Net::read(include_bytes!("../data/valeurs.bin")))
    }

    fn read(bytes: &[u8]) -> Net {
        let mut data = bytes.as_chunks::<4>().0.iter().map(|b| f32::from_le_bytes(*b));
        let mean = std::array::from_fn(|_| data.next().unwrap());
        let spread = std::array::from_fn(|_| data.next().unwrap());
        Net { mean, spread, parts: [Layers::read(&mut data), Layers::read(&mut data)] }
    }

    /// Par joueur, ce que chaque main gagne au-delà de son équité, en part du pot net de commission.
    pub fn value(&self, facts: &[f32; FACTS], ranges: &[Row; 2], combos: &Row) -> [Row; 2] {
        let mut input = Vec::with_capacity(FACTS + 2 * TYPES);
        input.extend((0..FACTS).map(|i| {
            let x = if (WIDTHS..WIDTHS + 2).contains(&i) { width(&ranges[i - WIDTHS], combos) } else { facts[i] };
            (x - self.mean[i]) / self.spread[i]
        }));
        for r in ranges {
            input.extend(density(r, combos).0[..TYPES].iter().map(|x| x.sqrt()));
        }
        let [a, b] = &self.parts;
        let (a, b) = (a.run(&input), b.run(&input));
        [0, 1].map(|p| {
            let mut out = Row::of(0.0);
            (0..TYPES).for_each(|t| out.0[t] = a[p * TYPES + t] + b[p * TYPES + t]);
            out
        })
    }
}

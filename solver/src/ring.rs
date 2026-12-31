//! Avant le flop, de 3 à 9 joueurs : arbre des mises, apprentissage par échantillonnage externe, écriture.
//!
//! Un coup qui va au flop se paie à l'abattage sur un tableau tiré au sort, corrigé de ce que chaque main
//! réalise vraiment de son équité (`realization`). À plus de deux joueurs, rien ne garantit un équilibre.

use crate::cards::{Card, evaluate_cards};
use crate::deal::{TYPES, hand_type};
use crate::prize::Prizes;
use crate::realization::{PERMILLE, SPRS};
use crate::sampling::{Deal, Node, Rng, Trainer, Tree};
use crate::table::{Act, Hand, MAX, Phase, Setup};
use std::cell::RefCell;

/// Une situation de table : format, nombre de joueurs, tapis.
#[derive(Clone, Debug)]
pub struct Config {
    pub id: String,
    pub setup: Setup,
    pub prizes: Option<Prizes>,
    /// Entrer sans relancer hors des blindes. Les tables des puzzles s'en passent : sans jouer le flop, le
    /// modèle juge ces entrées aussi bonnes qu'une ouverture, même avec deux as.
    pub limps: bool,
    /// Une seule mise permise : tapis. La table se joue « tapis ou fold ».
    pub jams: bool,
    /// Joueurs qui peuvent suivre un tapis avant que les autres n'aient plus que le choix de se coucher.
    pub crowd: usize,
    /// Tapis d'entrée proposé jusqu'à cette profondeur, en grosses blindes.
    pub shove: i64,
}

/// Fin de coup avant le flop.
pub struct Finish {
    pub hand: Hand,
    /// Places encore dans le coup, et celle qui parlera la dernière au flop.
    pub(crate) alive: Vec<u8>,
    last: usize,
    /// Rang dans `SPRS` et part du rang suivant ; `None` : le coup se finit sans autre mise.
    pub(crate) spr: Option<(usize, f32)>,
}

pub struct Ring {
    pub config: Config,
    pub tree: Tree,
    pub moves: Vec<Vec<Act>>,
    pub ends: Vec<Finish>,
    /// Force de la correction d'équité après le flop : 1, sauf pour voir ce qu'elle change.
    pub realized: f32,
}

/// Actions proposées. Montants en centièmes de grosse blinde.
pub fn options(h: &Hand, config: &Config) -> Vec<Act> {
    let Config { limps, jams, crowd, shove, .. } = *config;
    let Some(l) = h.legal() else { return vec![] };
    let me = h.to_act;
    let big = h.setup.big;
    let total = |i: usize| h.bets[i] + h.stacks[i];
    // Tapis effectif : au-delà, personne ne peut suivre.
    let rival = h.alive().filter(|i| *i != me).map(total).max().unwrap_or(0);
    let deep = total(me).min(rival);
    let blinds = h.setup.blinds();
    let callers = h
        .alive()
        .filter(|i| *i != me && Some(*i) != h.leader && h.acted[*i] == h.current && h.acted[*i] > 0)
        .count();
    let invested = h.acted[me] > 0;
    let jammed = h.leader.is_some_and(|x| h.stacks[x] == 0);
    let mut out = vec![if l.check { Act::Check } else { Act::Fold }];
    if jams && !jammed {
        out.extend(l.raise.map(|(_, high)| Act::To(high)));
        return out;
    }
    let limit = match h.raises {
        // Face à un tapis, l'arbre ne doit pas forcer une grosse main à se coucher.
        _ if jammed => crowd + invested as usize,
        0 => limps as usize + blinds.contains(&me) as usize,
        1 => 1 + (blinds[1] == me || invested) as usize,
        // Sans avoir encore misé, on se couche ou on relance.
        _ => invested as usize,
    };
    if !l.check && callers < limit {
        out.push(Act::Call);
    }
    let Some((low, high)) = l.raise else { return out };
    let jam = Act::To(high);
    // Premier à parler après le flop : à deux, c'est la grosse blinde.
    let first = blinds[(h.setup.players == 2) as usize];
    let late = |i: usize| (i + h.setup.players - first) % h.setup.players;
    let to = match h.raises {
        0 => {
            let limpers = callers as i64;
            let open = if limpers > 0 {
                3 * big + limpers * big
            } else if me == first {
                3 * big
            } else if deep <= 40 * big {
                2 * big + big / 10
            } else {
                2 * big + big / 2
            };
            Some(open)
        }
        1 => {
            // Relance plus chère hors de position face à l'ouvreur.
            let behind = h.leader.is_some_and(|x| late(me) < late(x));
            Some(h.current * if behind { 4 } else { 3 } + callers as i64 * h.current)
        }
        2 => Some(h.current * 23 / 10),
        3 if deep > 150 * big => Some(h.current * 22 / 10),
        _ => None,
    };
    let to = to.map(|t| t.max(low)).filter(|t| (*t as f64) < 0.4 * deep as f64);
    let short = match h.raises {
        0 => deep <= shove * big,
        1 => deep <= 40 * big,
        _ => false,
    };
    if let Some(t) = to {
        out.push(Act::To(t));
    }
    if (to.is_none() && h.raises <= 4) || short {
        out.push(jam);
    }
    out
}

impl Ring {
    pub fn new(config: Config) -> Ring {
        let mut r =
            Ring { tree: Tree::default(), moves: vec![], ends: vec![], config, realized: 1.0 };
        let first = Hand::new(r.config.setup).expect("table valable");
        r.add(first);
        r
    }

    fn add(&mut self, h: Hand) -> usize {
        if h.phase != Phase::Betting {
            self.moves.push(vec![]);
            self.ends.push(Finish::new(h));
            return self.tree.end();
        }
        let moves = options(&h, &self.config);
        let id = self.tree.act(h.to_act, moves.len(), TYPES);
        self.moves.push(moves.clone());
        for (a, m) in moves.into_iter().enumerate() {
            let mut next = h;
            next.act(m).expect("action permise");
            let kid = self.add(next);
            self.tree.link(id, a, kid);
        }
        id
    }

    /// Joueurs à tapis si tout le monde se couche à partir d'ici.
    pub(crate) fn jams(&self, mut id: usize) -> usize {
        loop {
            match &self.tree.nodes[id] {
                Node::Act { kids, .. } => id = kids[0] as usize,
                Node::End(e) => {
                    let f = &self.ends[*e];
                    return f.alive.iter().filter(|i| f.hand.stacks[**i as usize] == 0).count();
                }
            }
        }
    }

    pub fn trainer(&self, seed: u64) -> Trainer {
        let mut t = Trainer::new(&self.tree, self.config.setup.players, seed);
        t.tremble = TREMBLE;
        t
    }

    /// Joue `deals` donnes, toutes les places apprennent. `caches` se garde d'un appel à l'autre.
    pub fn learn(&self, t: &mut Trainer, deals: usize, caches: &Caches) {
        let n = self.config.setup.players;
        for _ in 0..deals {
            let dealt = Dealt::new(self, &mut t.rng, caches);
            t.learn(&self.tree, &dealt, 0..n);
        }
    }

    pub fn caches(&self) -> Caches {
        Caches(self.ends.iter().map(|_| RefCell::default()).collect())
    }

    /// Apprend la meilleure réponse de `who` aux moyennes de `t`.
    pub fn answer(&self, t: &Trainer, who: usize, deals: usize, seed: u64) -> Trainer {
        let mut better = Trainer::new(&self.tree, self.config.setup.players, seed);
        // Départ : jouer comme les autres. Une main jamais apprise ne perd donc rien.
        // Il faut un avantage net, pas la chance de quelques donnes, pour s'en écarter.
        for node in &self.tree.nodes {
            let Node::Act { kids, first, .. } = node else { continue };
            for at in (*first..first + kids.len() * TYPES).step_by(kids.len()) {
                let own = &t.average[at..at + kids.len()];
                let mut play = [0.0; crate::sampling::MOVES];
                crate::sampling::matching(own, &mut play[..own.len()]);
                for (a, p) in play[..own.len()].iter().enumerate() {
                    better.regret[at + a] = p * PRIOR;
                    better.average[at + a] = p * PRIOR;
                }
            }
        }
        let caches = self.caches();
        for _ in 0..deals {
            let dealt = Dealt::new(self, &mut better.rng, &caches);
            better.answer(&self.tree, &dealt, 0, who, t);
        }
        better
    }

    /// Ce que gagne en plus par coup la place `who` avec `better`, une stratégie apprise contre les
    /// moyennes de `t`, et l'erreur type. Mêmes donnes des deux côtés.
    pub fn compare(
        &self,
        t: &Trainer,
        better: &Trainer,
        who: usize,
        deals: usize,
        rng: &mut Rng,
    ) -> [f64; 2] {
        let caches = self.caches();
        let mut sum = 0.0;
        let mut squares = 0.0;
        for _ in 0..deals {
            let dealt = Dealt::new(self, rng, &caches);
            let seed = rng.word() as u64;
            let [a, b] = [t, better].map(|own| {
                self.play(t, own, who, &dealt, &mut Rng::new(seed ^ 0x5bd1_e995)) as f64
            });
            sum += b - a;
            squares += (b - a) * (b - a);
        }
        let n = deals as f64;
        [sum / n, ((squares / n - (sum / n).powi(2)) / n).sqrt()]
    }
    fn play(&self, t: &Trainer, own: &Trainer, who: usize, d: &Dealt, rng: &mut Rng) -> f32 {
        let mut id = 0;
        loop {
            match &self.tree.nodes[id] {
                Node::End(e) => return d.payoff(*e, who),
                Node::Act { player, kids, .. } => {
                    let from = if *player == who { own } else { t };
                    let play = from.strategy(&self.tree, id, d.group(id, *player));
                    let mut x = rng.unit();
                    let mut a = 0;
                    while a + 1 < kids.len() && x >= play[a] {
                        x -= play[a];
                        a += 1;
                    }
                    id = kids[a] as usize;
                }
            }
        }
    }
}

/// Poids, en grosses blindes, de la stratégie de départ d'une meilleure réponse.
const PRIOR: f32 = 150.0;
/// Part d'actions au hasard : chaque ligne, même jamais choisie, reste apprise.
pub const TREMBLE: f32 = 0.01;

impl Finish {
    fn new(mut hand: Hand) -> Finish {
        let alive: Vec<u8> = hand.alive().map(|i| i as u8).collect();
        let setup = hand.setup;
        let n = setup.players;
        // Le dernier à parler au flop est la première place vivante en remontant depuis le bouton.
        let last = (0..n).map(|k| (setup.button + n - k) % n).find(|i| !hand.folded[*i]).unwrap();
        let spr = (hand.phase == Phase::Deal).then(|| {
            let mut left: Vec<i64> = hand.alive().map(|i| hand.stacks[i]).collect();
            left.sort_unstable();
            let x = left[left.len() - 2] as f32 / hand.pot() as f32;
            let x = x.clamp(SPRS[0], SPRS[SPRS.len() - 1]);
            let i = SPRS.iter().rposition(|s| *s <= x).unwrap().min(SPRS.len() - 2);
            (i, (x / SPRS[i]).ln() / (SPRS[i + 1] / SPRS[i]).ln())
        });
        if hand.phase == Phase::Deal {
            hand.phase = Phase::Runout;
        }
        Finish { hand, alive, last, spr }
    }

    /// Vrai si deux joueurs vont au flop avec des jetons à miser.
    pub fn two(&self) -> bool {
        self.alive.len() == 2 && self.spr.is_some()
    }

    /// Les deux places d'un coup à deux, celle qui parle la première au flop d'abord : la première après le bouton.
    pub fn seats(&self, setup: &Setup) -> [usize; 2] {
        let mut seats = [self.alive[0] as usize, self.alive[1] as usize];
        seats.sort_by_key(|s| (s + setup.players - setup.button - 1) % setup.players);
        seats
    }

    /// Part du pot qu'une main gagne en plus ou en moins de son équité.
    pub(crate) fn realized(&self, seat: usize, kind: usize) -> f32 {
        let Some((i, part)) = self.spr else { return 0.0 };
        let role = (seat == self.last) as usize;
        let at = |i: usize| PERMILLE[i][role][kind] as f32 / 1000.0;
        at(i) * (1.0 - part) + at(i + 1) * part
    }
}

/// Gains déjà calculés de chaque fin de coup, selon les gagnants.
pub struct Caches(Vec<RefCell<Vec<Known>>>);
type Known = Option<Box<[f32; MAX]>>;

struct Dealt<'a> {
    ring: &'a Ring,
    caches: &'a Caches,
    kinds: [u8; MAX],
    hands: [[Card; 2]; MAX],
    board: [Card; 5],
    forces: RefCell<[u32; MAX]>,
}

impl<'a> Dealt<'a> {
    fn new(ring: &'a Ring, rng: &mut Rng, caches: &'a Caches) -> Dealt<'a> {
        let n = ring.config.setup.players;
        let mut used = 0u64;
        let mut draw = || loop {
            let c = rng.below(52) as Card;
            if used >> c & 1 == 0 {
                used |= 1 << c;
                break c;
            }
        };
        let mut hands = [[0; 2]; MAX];
        hands[..n].iter_mut().for_each(|h| *h = [draw(), draw()]);
        let board = std::array::from_fn(|_| draw());
        let kinds = hands.map(|h| hand_type(h[0], h[1]).min(TYPES - 1) as u8);
        Dealt { ring, caches, kinds, hands, board, forces: RefCell::default() }
    }
    fn force(&self, seat: usize) -> u32 {
        let f = &mut self.forces.borrow_mut()[seat];
        if *f == 0 {
            *f = evaluate_cards(self.board.into_iter().chain(self.hands[seat]));
        }
        *f
    }
}

impl Deal for Dealt<'_> {
    fn group(&self, _: usize, player: usize) -> usize {
        self.kinds[player] as usize
    }
    fn payoff(&self, end: usize, player: usize) -> f32 {
        let f = &self.ring.ends[end];
        let k = f.alive.len();
        let seats = f.alive.iter().map(|i| *i as usize);
        let mut mask = 1usize;
        if k > 1 {
            let best = seats.clone().map(|i| self.force(i)).max().unwrap();
            mask = seats
                .clone()
                .enumerate()
                .fold(0, |m, (j, i)| m | ((self.force(i) == best) as usize) << j);
        }
        let value = |mask: usize| {
            let mut cache = self.caches.0[end].borrow_mut();
            if cache.is_empty() {
                cache.resize(1 << k, None);
            }
            cache[mask].get_or_insert_with(|| Box::new(self.ring.value(f, mask)))[player]
        };
        let mut out = value(mask);
        if f.spr.is_some()
            && let Some(j) = seats.clone().position(|i| i == player)
        {
            let mean = seats.map(|i| f.realized(i, self.kinds[i] as usize)).sum::<f32>() / k as f32;
            let mine = f.realized(player, self.kinds[player] as usize) - mean;
            out += self.ring.realized * mine * (value(1 << j) - value(1 << ((j + 1) % k)));
        }
        out
    }
}

impl Ring {
    /// Gain de chaque place, en grosses blindes ou en part des prix, si les places de `mask` gagnent.
    pub(crate) fn value(&self, f: &Finish, mask: usize) -> [f32; MAX] {
        let mut forces = [0; MAX];
        f.alive
            .iter()
            .enumerate()
            .for_each(|(j, i)| forces[*i as usize] = 1 + (mask >> j & 1) as u32);
        let end = f.hand.settle(&forces).expect("coup fini");
        let setup = &self.config.setup;
        match &self.config.prizes {
            None => {
                std::array::from_fn(|i| (end.stacks[i] - setup.stacks[i]) as f32 / setup.big as f32)
            }
            Some(p) => {
                let after = p.after(setup, &end, &forces);
                std::array::from_fn(|i| after[i] as f32)
            }
        }
    }
}

/// Pas de fréquence dans un fichier.
pub const LEVELS: f32 = 40.0;
/// En dessous de cette probabilité d'arriver à une décision, elle n'est pas écrite.
const RARE: f32 = 2e-5;

impl Ring {
    /// Fichier lu par `src/strategy/ring-table.ts` : « HST1 », longueur puis texte de l'en-tête, nombre de
    /// nœuds, nœuds, puis fréquences. `weight` : poids total des donnes dans les moyennes.
    pub fn write(&self, t: &Trainer, weight: f32, header: &str) -> Vec<u8> {
        let mut place = vec![-1i32; self.tree.nodes.len()];
        let mut kept = vec![];
        for (id, node) in self.tree.nodes.iter().enumerate() {
            let Node::Act { kids, first, .. } = node else { continue };
            let sums = &t.average[*first..first + kids.len() * TYPES];
            if id == 0 || sums.iter().sum::<f32>() / weight >= RARE {
                place[id] = kept.len() as i32;
                kept.push(id);
            }
        }
        let mut out = b"HST1".to_vec();
        out.extend((header.len() as u32).to_le_bytes());
        out.extend(header.as_bytes());
        out.extend((kept.len() as u32).to_le_bytes());
        for id in &kept {
            let Node::Act { player, kids, .. } = &self.tree.nodes[*id] else { unreachable!() };
            out.extend([*player as u8, kids.len() as u8]);
            for (m, k) in self.moves[*id].iter().zip(kids) {
                let (kind, to) = match m {
                    Act::Fold => (0, 0),
                    Act::Check => (1, 0),
                    Act::Call => (2, 0),
                    Act::To(x) => (3, *x as u32),
                };
                out.push(kind);
                out.extend(to.to_le_bytes());
                // -1 : ligne trop rare ; -2 : plus de décision avant le flop.
                let end = matches!(self.tree.nodes[*k as usize], Node::End(_));
                out.extend((if end { -2 } else { place[*k as usize] }).to_le_bytes());
            }
        }
        for id in kept {
            let Node::Act { kids, first, .. } = &self.tree.nodes[id] else { unreachable!() };
            let n = kids.len();
            let mut rows = vec![0u8; n * TYPES];
            for g in 0..TYPES {
                let at = first + g * n;
                let mut play = [0.0; crate::sampling::MOVES];
                // Une main vue trop peu souvent ici n'a pas de moyenne fiable : ses regrets, appris à
                // chaque passage de sa place, parlent pour elle.
                let seen: f32 = t.average[at..at + n].iter().sum();
                let from = if seen > 3.0 { &t.average } else { &t.regret };
                crate::sampling::matching(&from[at..at + n], &mut play[..n]);
                let mut left = LEVELS as i32;
                let mut upto = 0.0;
                for a in 0..n {
                    // Arrondi des sommes : le total reste exact.
                    upto += play[a];
                    let x = LEVELS as i32 - (upto * LEVELS).round() as i32;
                    let x = if a + 1 == n { 0 } else { x };
                    rows[a * TYPES + g] = (left - x) as u8;
                    left = x;
                }
            }
            out.extend(rows);
        }
        out
    }
}

//! Le coup entier à deux joueurs, des blindes à la rivière.
//!
//! Minimisation du regret par tirage : à chaque itération un tableau, toutes les mains des deux joueurs.
//! Le tronc contient les décisions préflop. Chaque façon d'arriver au flop ouvre une « suite », qui garde
//! ses propres données : les suites se répartissent sur des fils ou des workers sans mémoire commune.

use crate::deal::{Deal, FAMILIES, GROUPS, HANDS, TYPES};
use crate::tree::{Move, Rake, Sizes};

#[derive(Clone, Debug)]
pub struct Rules {
    /// Tapis de chaque joueur au départ, blindes comprises. Un centième de grosse blinde partout.
    pub stack: f32,
    /// Mises forcées du joueur 0 et du joueur 1. Le joueur 0 est la petite blinde, il parle le premier.
    pub blinds: [f32; 2],
    /// Joueur qui parle le premier après le flop : 1 en tête-à-tête, 0 à table quand tous se sont couchés.
    pub first: usize,
    pub limp: bool,
    /// Première relance : totaux possibles.
    pub opens: Vec<f32>,
    /// Relance de la grosse blinde après une petite blinde complétée.
    pub isos: Vec<f32>,
    /// Sur-relances : multiples de la relance précédente, par rang. La dernière liste vaut ensuite.
    pub reraises: Vec<Vec<f32>>,
    /// Propose le tapis à partir de ce rang de relance (0 : dès l'ouverture).
    pub shove_from: u8,
    /// Relances préflop au plus.
    pub max_preflop: u8,
    /// Flop, turn, rivière.
    pub sizes: [Sizes; 3],
    pub max_raises: u8,
    pub all_in_from: f32,
    pub min_bet: f32,
    /// Argent déjà au pot et qui n'est à personne : antes, blinde d'un joueur couché.
    pub dead: f32,
    /// Prélevé seulement si le flop est vu.
    pub rake: Rake,
    /// Le joueur 0 a déjà ouvert à ce total : le coup commence par la réponse du joueur 1.
    pub opened: Option<f32>,
    /// Range de départ de chaque joueur, par type de main.
    pub ranges: [Vec<f32>; 2],
}

#[derive(Clone, Debug)]
pub enum Kind {
    Action {
        player: usize,
        moves: Vec<(Move, usize)>,
        at: usize,
    },
    Fold {
        loser: usize,
    },
    Showdown,
    /// Dans le tronc : la suite de ce rang commence.
    Flop {
        rest: usize,
    },
}

#[derive(Clone, Debug)]
pub struct Node {
    /// 0 préflop, 1 flop, 2 turn, 3 rivière.
    pub street: usize,
    pub put: [f32; 2],
    pub kind: Kind,
}

/// Un arbre et la taille de ses données.
#[derive(Default, Clone, Debug)]
pub struct Part {
    pub nodes: Vec<Node>,
    pub cells: usize,
    pub depth: usize,
}

pub struct Whole {
    pub rules: Rules,
    pub trunk: Part,
    pub rests: Vec<Part>,
}

#[derive(Clone)]
struct State {
    street: usize,
    put: [f32; 2],
    before: f32,
    player: usize,
    raises: u8,
    checked: bool,
    leader: Option<usize>,
}

const MAX_NODES: usize = 300_000;

impl Whole {
    pub fn new(rules: Rules) -> Result<Whole, String> {
        if !(rules.stack > rules.blinds[1] && rules.stack.is_finite()) {
            return Err("Tapis invalide.".into());
        }
        let mut w = Whole { rules, trunk: Part::default(), rests: vec![] };
        let mut s = State {
            street: 0,
            put: w.rules.blinds,
            before: 0.0,
            player: 0,
            raises: 0,
            checked: false,
            leader: None,
        };
        if let Some(open) = w.rules.opened {
            if !(open > s.put[1] && open <= w.rules.stack) {
                return Err("Ouverture invalide.".into());
            }
            s = State { put: [open, s.put[1]], player: 1, raises: 1, leader: Some(0), ..s };
        }
        let mut trunk = Part::default();
        w.add(&mut trunk, s, 0)?;
        w.trunk = trunk;
        Ok(w)
    }

    fn close(&mut self, part: &mut Part, s: &State, depth: usize) -> Result<usize, String> {
        part.depth = part.depth.max(depth);
        let push = |part: &mut Part, kind| {
            part.nodes.push(Node { street: s.street, put: s.put, kind });
            part.nodes.len() - 1
        };
        if s.street == 3 || s.put[0] >= self.rules.stack {
            return Ok(push(part, Kind::Showdown));
        }
        let next = State {
            street: s.street + 1,
            put: s.put,
            before: s.put[0],
            player: self.rules.first,
            raises: 0,
            checked: false,
            leader: if s.raises > 0 { s.leader } else { None },
        };
        if s.street > 0 {
            return self.add(part, next, depth);
        }
        let id = push(part, Kind::Flop { rest: self.rests.len() });
        self.rests.push(Part::default());
        let rest = self.rests.len() - 1;
        let mut own = Part::default();
        self.add(&mut own, next, 0)?;
        self.rests[rest] = own;
        Ok(id)
    }

    fn add(&mut self, part: &mut Part, s: State, depth: usize) -> Result<usize, String> {
        if part.nodes.len() > MAX_NODES {
            return Err("Arbre trop grand : retirez des tailles de mise.".into());
        }
        part.depth = part.depth.max(depth);
        let (me, other) = (s.player, 1 - s.player);
        let to_call = s.put[other] - s.put[me];
        let totals = self.totals(&s, to_call);
        if to_call == 0.0 && totals.is_empty() {
            if s.checked || s.street == 0 {
                return self.close(part, &s, depth);
            }
            return self.add(part, State { player: other, checked: true, ..s }, depth);
        }
        let id = part.nodes.len();
        part.nodes.push(Node { street: s.street, put: s.put, kind: Kind::Showdown });
        let mut moves = vec![];
        if to_call > 0.0 {
            part.nodes.push(Node { street: s.street, put: s.put, kind: Kind::Fold { loser: me } });
            moves.push((Move::Fold, part.nodes.len() - 1));
            // Compléter la petite blinde laisse la parole à la grosse.
            let limp = s.street == 0 && s.raises == 0;
            if !limp || self.rules.limp || totals.is_empty() {
                let mut put = s.put;
                put[me] = put[other];
                let next = State { put, ..s.clone() };
                let child = if limp && put[me] < self.rules.stack {
                    self.add(part, State { player: other, checked: true, ..next }, depth + 1)?
                } else {
                    self.close(part, &next, depth + 1)?
                };
                moves.push((Move::Call, child));
            }
        } else {
            let next = State { player: other, checked: true, ..s.clone() };
            let child = if s.checked {
                self.close(part, &next, depth + 1)?
            } else {
                self.add(part, next, depth + 1)?
            };
            moves.push((Move::Check, child));
        }
        for total in totals {
            let mut put = s.put;
            put[me] = s.before + total;
            let next = State {
                put,
                player: other,
                raises: s.raises + 1,
                checked: false,
                leader: Some(me),
                ..s
            };
            moves.push((Move::Bet(total), self.add(part, next, depth + 1)?));
        }
        let at = part.cells;
        part.cells += FAMILIES[s.street] * GROUPS[s.street] * moves.len();
        part.nodes[id].kind = Kind::Action { player: me, moves, at };
        Ok(id)
    }

    fn totals(&self, s: &State, to_call: f32) -> Vec<f32> {
        let r = &self.rules;
        let max = r.stack - s.before;
        let facing = s.put[1 - s.player] - s.before;
        let mut out: Vec<f32>;
        if s.street == 0 {
            if facing >= max || s.raises >= r.max_preflop {
                return vec![];
            }
            let big = r.blinds[1];
            out = if s.raises == 0 {
                let list = if to_call == 0.0 { &r.isos } else { &r.opens };
                list.iter().map(|x| x.max(2.0 * big)).collect()
            } else {
                let i = (s.raises as usize - 1).min(r.reraises.len().saturating_sub(1));
                let list = r.reraises.get(i).map_or(&[][..], |x| x);
                // Relance minimale : au moins autant que la précédente.
                let own = s.put[s.player].max(if s.raises == 1 { big } else { 0.0 });
                list.iter().map(|x| (facing * x).round().max(2.0 * facing - own)).collect()
            };
            if s.raises >= r.shove_from {
                out.push(max);
            }
        } else {
            if facing >= max || s.raises >= r.max_raises {
                return vec![];
            }
            // Sans initiative, le premier à parler ne mise pas dans l'agresseur.
            if s.player == r.first && to_call == 0.0 && s.leader == Some(1 - r.first) {
                return vec![];
            }
            let sizes = &r.sizes[s.street - 1];
            let pot = r.dead + s.put[0] + s.put[1] + to_call;
            let min = if to_call > 0.0 { facing + to_call } else { r.min_bet };
            let list = if to_call > 0.0 { &sizes.raises } else { &sizes.bets };
            out = list.iter().map(|f| (facing + f * pot).round().max(min)).collect();
            if sizes.all_in && !(list.is_empty() && to_call == 0.0) {
                out.push(max);
            }
        }
        for x in &mut out {
            if *x >= r.all_in_from * max {
                *x = max;
            }
        }
        out.sort_by(f32::total_cmp);
        out.dedup();
        out
    }
}

/// Regrets et stratégie moyenne d'un arbre : pour chaque nœud, par famille, par groupe, par action.
pub struct Store {
    pub regret: Vec<f32>,
    pub average: Vec<f32>,
}
impl Store {
    pub fn new(part: &Part) -> Store {
        Store { regret: vec![0.0; part.cells], average: vec![0.0; part.cells] }
    }
}

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Mode {
    /// Joue la stratégie courante et apprend, avec ce poids.
    Learn(f32),
    /// Stratégies moyennes l'une contre l'autre.
    Average,
    /// Meilleure réponse à la stratégie moyenne adverse, main par main.
    Best,
}

/// Place d'un nœud, dans les données, pour un tableau donné.
pub fn slice(family: usize, street: usize, at: usize, moves: usize) -> std::ops::Range<usize> {
    let size = GROUPS[street] * moves;
    let from = at + family * size;
    from..from + size
}

/// Fréquences par groupe : regrets positifs ou moyenne, ramenés à 1.
pub fn frequencies(raw: &[f32], moves: usize, out: &mut [f32]) {
    for (x, o) in raw.chunks_exact(moves).zip(out.chunks_exact_mut(moves)) {
        let total: f32 = x.iter().map(|v| v.max(0.0)).sum();
        for (o, v) in o.iter_mut().zip(x) {
            *o = if total > 0.0 { v.max(0.0) / total } else { 1.0 / moves as f32 };
        }
    }
}

pub const MAX_MOVES: usize = 8;

/// Gains moyens de chaque action du tronc, par type de main.
#[derive(Default, Clone)]
pub struct Gains {
    /// Rangés comme les données de l'arbre.
    pub sum: Vec<f64>,
    /// Poids des mains adverses rencontrées, par nœud puis par type.
    pub weight: Vec<f64>,
}
impl Gains {
    pub fn new(part: &Part) -> Gains {
        Gains { sum: vec![0.0; part.cells], weight: vec![0.0; part.nodes.len() * TYPES] }
    }
}

/// Un parcours de l'arbre sur un tableau.
pub struct Walk<'a> {
    pub game: &'a Whole,
    pub part: &'a Part,
    pub deal: &'a Deal,
    /// Joueur dont on calcule les gains.
    pub player: usize,
    pub mode: Mode,
    /// Dans le tronc : probabilités d'arrivée adverses à chaque flop, puis gains rendus.
    pub flops: Option<(&'a mut [f32], bool)>,
    /// Dans le tronc : retient les gains de chaque action.
    pub gains: Option<&'a mut Gains>,
    pub river: &'a mut River,
}

type Table = [f32; TYPES * MAX_MOVES];

impl Walk<'_> {
    pub fn scratch(part: &Part) -> Vec<f32> {
        vec![0.0; (part.depth + 2) * (MAX_MOVES + 1) * HANDS]
    }

    fn table(&self, store: &Store, range: std::ops::Range<usize>, k: usize) -> Table {
        let mut table = [0f32; TYPES * MAX_MOVES];
        let raw = if let Mode::Learn(_) = self.mode { &store.regret } else { &store.average };
        frequencies(&raw[range.clone()], k, &mut table[..range.len()]);
        table
    }

    pub fn run(
        &mut self,
        id: usize,
        store: &mut Store,
        reach: &[f32],
        out: &mut [f32],
        scratch: &mut [f32],
    ) {
        let part = self.part;
        let node = &part.nodes[id];
        let (moves, at) = match &node.kind {
            Kind::Fold { loser } => {
                let gain = self.game.fold_gain(node, *loser, self.player);
                return fold(self.deal, reach, gain, out);
            }
            Kind::Showdown => {
                let [lose, swing] = self.game.showdown_gain(node);
                return showdown(self.deal, reach, lose, swing, out);
            }
            Kind::Flop { rest } => {
                let (flops, provide) = self.flops.as_mut().expect("flop hors du tronc");
                let slot = &mut flops[rest * HANDS..][..HANDS];
                if *provide {
                    out.copy_from_slice(slot);
                } else {
                    slot.copy_from_slice(reach);
                }
                return;
            }
            Kind::Action { .. } if node.street == 3 => {
                self.river.start(reach);
                self.descend(id, store, 0);
                self.river.evaluate(self.deal);
                self.river.count = 1;
                return self.climb(id, store, 0, out, scratch);
            }
            Kind::Action { moves, at, .. } => (moves, *at),
        };
        let Kind::Action { player, .. } = &node.kind else { unreachable!() };
        let k = moves.len();
        let street = node.street;
        let range = slice(self.deal.family[street], street, at, k);
        let table = self.table(store, range.clone(), k);
        let deal = self.deal;
        let group = &deal.group[street];
        let collecting = matches!(self.flops, Some((_, false)));
        let (rows, rest) = scratch.split_at_mut(k * HANDS);
        if *player == self.player {
            for (a, (_, child)) in moves.iter().enumerate() {
                self.run(*child, store, reach, &mut rows[a * HANDS..][..HANDS], rest);
            }
            if collecting {
                return;
            }
            if self.mode == Mode::Best {
                return best(rows, out);
            }
            out.fill(0.0);
            let mut sums = [0f32; TYPES * MAX_MOVES];
            for (a, row) in rows.chunks_exact(HANDS).enumerate() {
                for ((v, o), g) in row.iter().zip(out.iter_mut()).zip(group) {
                    let c = *g as usize * k + a;
                    *o += v * table[c];
                    sums[c] += v;
                }
            }
            if let Some(gains) = &mut self.gains {
                gains.sum[range.clone()].iter_mut().zip(&sums).for_each(|(g, s)| *g += *s as f64);
                // `rows` n'est plus lu : il sert à peser les mains adverses compatibles.
                fold(deal, reach, 1.0, &mut rows[..HANDS]);
                let weight = &mut gains.weight[id * TYPES..][..TYPES];
                rows.iter().zip(group).for_each(|(w, g)| weight[*g as usize] += *w as f64);
            }
            if let Mode::Learn(weight) = self.mode {
                learn(&mut store.regret[range], &sums, &table, k, weight);
            }
        } else {
            if let (Mode::Learn(weight), false) = (self.mode, collecting) {
                let mut arrive = [0f32; TYPES];
                reach.iter().zip(group).for_each(|(r, g)| arrive[*g as usize] += r);
                remember(&mut store.average[range], &arrive, &table, k, weight);
            }
            out.fill(0.0);
            // Une décision offre au moins deux actions, donc `rows` a au moins deux rangées.
            let (theirs, value) = rows.split_at_mut(HANDS);
            let value = &mut value[..HANDS];
            for (a, (_, child)) in moves.iter().enumerate() {
                for ((t, r), g) in theirs.iter_mut().zip(reach).zip(group) {
                    *t = r * table[*g as usize * k + a];
                }
                if !collecting && theirs.iter().all(|t| *t == 0.0) {
                    continue;
                }
                self.run(*child, store, theirs, value, rest);
                out.iter_mut().zip(value.iter()).for_each(|(o, v)| *o += v);
            }
        }
    }

    /// Rivière, descente : probabilités de chaque suite d'actions adverses.
    fn descend(&mut self, id: usize, store: &mut Store, line: usize) {
        let part = self.part;
        let Kind::Action { player, moves, at } = &part.nodes[id].kind else { return };
        if *player == self.player {
            for (_, child) in moves {
                self.descend(*child, store, line);
            }
            return;
        }
        let k = moves.len();
        let range = slice(self.deal.family[3], 3, *at, k);
        let table = self.table(store, range.clone(), k);
        let next = self.river.count;
        self.river.count += k;
        let rows = self.river.count * HANDS;
        if self.river.reach.len() < rows {
            self.river.reach.resize(rows, 0.0);
        }
        let (before, after) = self.river.reach.split_at_mut(next * HANDS);
        let reach = &before[line * HANDS..][..HANDS];
        let mut arrive = [0f32; TYPES];
        for (g, c) in self.deal.cuts.windows(2).enumerate() {
            let hands = c[0] as usize..c[1] as usize;
            let from = &reach[hands.clone()];
            arrive[g] = total(from);
            for (a, row) in after.chunks_exact_mut(HANDS).take(k).enumerate() {
                let f = table[g * k + a];
                row[hands.clone()].iter_mut().zip(from).for_each(|(t, r)| *t = r * f);
            }
        }
        if let Mode::Learn(weight) = self.mode {
            remember(&mut store.average[range], &arrive, &table, k, weight);
        }
        for (a, (_, child)) in moves.iter().enumerate() {
            self.descend(*child, store, next + a);
        }
    }

    /// Rivière, remontée : numérote les suites comme la descente.
    fn climb(
        &mut self,
        id: usize,
        store: &mut Store,
        line: usize,
        out: &mut [f32],
        scratch: &mut [f32],
    ) {
        let node = &self.part.nodes[id];
        match &node.kind {
            Kind::Flop { .. } => unreachable!("flop après la rivière"),
            Kind::Fold { loser } => {
                let gain = self.game.fold_gain(node, *loser, self.player);
                let all = &self.river.all[line * HANDS..][..HANDS];
                out.iter_mut().zip(all).for_each(|(o, t)| *o = t * gain);
            }
            Kind::Showdown => {
                let [lose, swing] = self.game.showdown_gain(node);
                let all = &self.river.all[line * HANDS..][..HANDS];
                let won = &self.river.won[line * HANDS..][..HANDS];
                for ((o, t), w) in out.iter_mut().zip(all).zip(won) {
                    *o = lose * t + swing * w;
                }
            }
            Kind::Action { player, moves, at } if *player == self.player => {
                let k = moves.len();
                let (rows, rest) = scratch.split_at_mut(k * HANDS);
                for (a, (_, child)) in moves.iter().enumerate() {
                    self.climb(*child, store, line, &mut rows[a * HANDS..][..HANDS], rest);
                }
                if self.mode == Mode::Best {
                    return best(rows, out);
                }
                let range = slice(self.deal.family[3], 3, *at, k);
                let table = self.table(store, range.clone(), k);
                let mut sums = [0f32; TYPES * MAX_MOVES];
                out.fill(0.0);
                for (g, c) in self.deal.cuts.windows(2).enumerate() {
                    let hands = c[0] as usize..c[1] as usize;
                    for (a, row) in rows.chunks_exact(HANDS).enumerate() {
                        let f = table[g * k + a];
                        let row = &row[hands.clone()];
                        sums[g * k + a] = total(row);
                        out[hands.clone()].iter_mut().zip(row).for_each(|(o, v)| *o += v * f);
                    }
                }
                if let Mode::Learn(weight) = self.mode {
                    learn(&mut store.regret[range], &sums, &table, k, weight);
                }
            }
            Kind::Action { moves, .. } => {
                let next = self.river.count;
                self.river.count += moves.len();
                let (value, rest) = scratch.split_at_mut(HANDS);
                self.climb(moves[0].1, store, next, out, rest);
                for (a, (_, child)) in moves.iter().enumerate().skip(1) {
                    self.climb(*child, store, next + a, value, rest);
                    out.iter_mut().zip(value.iter()).for_each(|(o, v)| *o += v);
                }
            }
        }
    }
}

/// Somme en huit voies, que le compilateur vectorise.
fn total(x: &[f32]) -> f32 {
    let mut lanes = [0f32; LANES];
    let chunks = x.chunks_exact(LANES);
    let rest: f32 = chunks.remainder().iter().sum();
    for c in chunks {
        lanes.iter_mut().zip(c).for_each(|(l, v)| *l += v);
    }
    lanes.iter().sum::<f32>() + rest
}

fn best(rows: &[f32], out: &mut [f32]) {
    out.copy_from_slice(&rows[..HANDS]);
    for row in rows[HANDS..].chunks_exact(HANDS) {
        out.iter_mut().zip(row).for_each(|(o, v)| *o = if *v > *o { *v } else { *o });
    }
}

fn learn(regret: &mut [f32], sums: &[f32], table: &[f32], k: usize, weight: f32) {
    for ((r, s), t) in
        regret.chunks_exact_mut(k).zip(sums.chunks_exact(k)).zip(table.chunks_exact(k))
    {
        let mean: f32 = s.iter().zip(t).map(|(s, t)| s * t).sum();
        r.iter_mut().zip(s).for_each(|(r, s)| *r += weight * (s - mean));
    }
}
fn remember(average: &mut [f32], arrive: &[f32], table: &[f32], k: usize, weight: f32) {
    for ((x, t), r) in average.chunks_exact_mut(k).zip(table.chunks_exact(k)).zip(arrive) {
        x.iter_mut().zip(t).for_each(|(x, t)| *x += weight * r * t);
    }
}

impl Whole {
    /// Gain de `player` quand `loser` se couche. Sans flop, rien n'est prélevé.
    pub fn fold_gain(&self, node: &Node, loser: usize, player: usize) -> f32 {
        if loser == player {
            return -node.put[player];
        }
        let won = node.put[loser] + self.rules.dead;
        let pot = 2.0 * node.put[loser] + self.rules.dead;
        won - if node.street > 0 { self.rules.rake.on(pot) } else { 0.0 }
    }
    /// Gain d'une défaite, puis ce qu'ajoute une égalité (une victoire l'ajoute deux fois).
    pub fn showdown_gain(&self, node: &Node) -> [f32; 2] {
        let put = node.put[0];
        let pot = 2.0 * put + self.rules.dead;
        [-put, (pot - self.rules.rake.on(pot)) / 2.0]
    }
}

/// Poids des mains adverses sans carte commune, fois `gain`.
pub fn fold(deal: &Deal, reach: &[f32], gain: f32, out: &mut [f32]) {
    let mut total = 0f32;
    let mut by_card = [0f32; 52];
    for (r, [a, b]) in reach.iter().zip(&deal.hands) {
        total += r;
        by_card[*a as usize] += r;
        by_card[*b as usize] += r;
    }
    for ((o, r), [a, b]) in out.iter_mut().zip(reach).zip(&deal.hands) {
        *o = gain * (total + r - by_card[*a as usize] - by_card[*b as usize]);
    }
}

/// Abattage : `lose` en cas de défaite, `swing` de plus par égalité, deux fois par victoire.
pub fn showdown(deal: &Deal, reach: &[f32], lose: f32, swing: f32, out: &mut [f32]) {
    let mut river = River::default();
    river.start(reach);
    river.evaluate(deal);
    for ((o, t), w) in out.iter_mut().zip(&river.all).zip(&river.won) {
        *o = lose * t + swing * w;
    }
}

const LANES: usize = 8;
type Lanes = [f32; LANES];

/// Abattages d'une rivière, groupés. Une ligne est une suite d'actions adverses : les décisions du
/// joueur ne changent pas les probabilités adverses, donc plusieurs fins de coup partagent une ligne.
#[derive(Default)]
pub struct River {
    count: usize,
    reach: Vec<f32>,
    /// Poids des mains adverses compatibles.
    all: Vec<f32>,
    /// Poids des mains battues, deux fois, plus les égalités une fois.
    won: Vec<f32>,
}

impl River {
    fn start(&mut self, reach: &[f32]) {
        self.count = 1;
        if self.reach.len() < HANDS {
            self.reach.resize(HANDS, 0.0);
        }
        self.reach[..HANDS].copy_from_slice(reach);
    }

    fn evaluate(&mut self, deal: &Deal) {
        let size = self.count * HANDS;
        if self.all.len() < size {
            self.all.resize(size, 0.0);
            self.won.resize(size, 0.0);
        }
        let mut input = [[0f32; LANES]; HANDS];
        let mut free = [[0f32; LANES]; HANDS];
        for start in (0..self.count).step_by(LANES) {
            let used = LANES.min(self.count - start);
            let line = |l: usize| &self.reach[(start + l.min(used - 1)) * HANDS..][..HANDS];
            let rows: [&[f32]; LANES] = std::array::from_fn(line);
            for (i, x) in input.iter_mut().enumerate() {
                *x = std::array::from_fn(|l| rows[l][i]);
            }
            let mut sum: Lanes = [0.0; LANES];
            let mut by_card = [[0f32; LANES]; 52];
            for t in deal.ties.windows(2) {
                let same = t[0] as usize..t[1] as usize;
                // Battues seulement, puis battues ou à égalité.
                for i in same.clone() {
                    let [a, b] = deal.hands[i].map(|c| by_card[c as usize]);
                    free[i] = std::array::from_fn(|l| sum[l] - a[l] - b[l]);
                }
                for i in same.clone() {
                    let x = input[i];
                    add(&mut sum, &x);
                    deal.hands[i].iter().for_each(|c| add(&mut by_card[*c as usize], &x));
                }
                for i in same {
                    let [a, b] = deal.hands[i].map(|c| by_card[c as usize]);
                    let x = input[i];
                    for l in 0..LANES {
                        free[i][l] += sum[l] + x[l] - a[l] - b[l];
                    }
                }
            }
            spread(&free, &mut self.won[start * HANDS..], used);
            for ((f, x), h) in free.iter_mut().zip(&input).zip(&deal.hands) {
                let [a, b] = h.map(|c| by_card[c as usize]);
                *f = std::array::from_fn(|l| sum[l] + x[l] - a[l] - b[l]);
            }
            spread(&free, &mut self.all[start * HANDS..], used);
        }
    }
}

fn add(x: &mut Lanes, y: &Lanes) {
    x.iter_mut().zip(y).for_each(|(x, y)| *x += y);
}
fn spread(columns: &[Lanes; HANDS], lines: &mut [f32], used: usize) {
    for (l, row) in lines.chunks_exact_mut(HANDS).take(used).enumerate() {
        row.iter_mut().zip(columns).for_each(|(o, c)| *o = c[l]);
    }
}

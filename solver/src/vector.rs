//! Avant le flop, de 2 à 9 joueurs, sans tirage au sort : à chaque passage, les 169 types de mains de chaque
//! place parcourent tout l'arbre (DCFR). Rend la stratégie moyenne, l'EV de chaque action et ce que gagnerait
//! une place qui répondrait parfaitement aux autres.
//!
//! Deux raccourcis. Les cartes d'un joueur couché ne changent pas celles des autres : seule la main de la place
//! calculée retire des cartes. Un coup qui va au flop vaut l'équité, corrigée par `End::extra` : à deux, ce
//! que le solveur d'après flop mesure sur cette ligne (`leaves`) ; sinon la correction générale
//! (`realization`).

use crate::deal::TYPES;
use crate::ring::Ring;
use crate::sampling::Node;
use crate::showdowns::{Row, Showdowns, WIDE};
use crate::table::{Act, MAX};

/// Part d'actions au hasard pendant l'apprentissage : chaque ligne reste apprise.
const TREMBLE: f32 = 0.004;
/// Hésitation, en part du pot : une main dont deux actions se valent à peu près joue les deux, à parts égales si elles
/// se valent, et la seconde e fois moins souvent par tranche de cette perte. Bien plus petite que ce que coûte une
/// mauvaise décision, et de l'ordre de l'erreur sur la valeur d'un flop : sans elle, cette erreur suffit à faire
/// basculer une main d'une action à l'autre.
const DOUBT: f32 = 0.005;
/// Une suite plus rare n'est pas parcourue.
const CUT: f32 = 1e-8;
/// Une fin à trois plus probable que cela se partage d'après les équités à trois.
const FINE: f32 = 1e-5;

pub struct End {
    /// Gain de chaque place si la place vivante `j` gagne seule.
    win: Vec<[f32; MAX]>,
    /// Gain de chaque place quand deux joueurs partagent.
    tie: [f32; MAX],
    /// Par place vivante. À deux : ce que la main réalise au-delà de son équité, en part de l'écart entre
    /// gagner et perdre. À trois et plus : sa part, correction comprise. Vide : l'équité suffit.
    pub extra: Vec<Row>,
    /// Passage du dernier calcul de `extra`, par place vivante. 0 : jamais.
    fresh: Vec<u32>,
    /// Corrections tirées de vrais flops : elles ne se recalculent plus.
    pub known: bool,
    /// Ces flops sont ceux de cette ligne, et non de lignes semblables.
    pub solved: bool,
}

#[derive(Clone, Copy, PartialEq)]
pub enum Mode {
    Learn,
    /// Toutes les places jouent leur moyenne. `Keep` garde aussi l'EV de chaque action.
    Value,
    Keep,
    /// La place calculée répond au mieux aux moyennes des autres.
    Best,
}

pub struct Field<'a> {
    pub ring: &'a Ring,
    pub cards: &'a Showdowns,
    /// Première ligne de chaque nœud : une ligne de 169 mains par action.
    pub at: Vec<usize>,
    pub regret: Vec<Row>,
    pub average: Vec<Row>,
    /// Stratégie du moment, ou moyenne après `settle`.
    pub play: Vec<Row>,
    /// EV de chaque action pour qui arrive au nœud, après `Mode::Keep`.
    pub gains: Vec<Row>,
    /// Meilleure réponse de chaque place, après `gaps` : 1 pour l'action choisie par chaque main.
    pub reply: Vec<Row>,
    pub ends: Vec<End>,
    /// Pot à chaque nœud, en grosses blindes, et part du pot qui fait hésiter une main.
    pots: Vec<f32>,
    pub doubt: f32,
    /// Gain d'une place déjà couchée, par nœud. Constant en jetons, pas en tournoi.
    outside: Vec<[f32; MAX]>,
    pub rounds: u32,
    /// Pendant `look`, les valeurs de flop à trois et plus restent celles de l'apprentissage.
    hasty: bool,
    /// Passages dont la stratégie moyenne garde la mémoire : règle l'oubli du passé.
    age: f32,
}

type Reach = [Row; MAX];

fn times(a: &mut Row, b: &Row) {
    a.0.iter_mut().zip(&b.0).for_each(|(x, y)| *x *= y);
}

/// Somme des lignes de `table`, pondérées par `reach`.
pub(crate) fn blend(table: &[Row], reach: &Row) -> Row {
    let mut out = Row([0.0; WIDE]);
    let mut list = [0usize; TYPES];
    let mut n = 0;
    for (t, r) in reach.0[..TYPES].iter().enumerate() {
        list[n] = t;
        n += (*r > 0.0) as usize;
    }
    let (fours, rest) = list[..n].as_chunks::<4>();
    for [a, b, c, d] in fours {
        let [p, q, r, s] = [a, b, c, d].map(|i| reach.0[*i]);
        let [a, b, c, d] = [a, b, c, d].map(|i| &table[*i].0);
        for i in 0..WIDE {
            out.0[i] += p * a[i] + q * b[i] + r * c[i] + s * d[i];
        }
    }
    for a in rest {
        let (p, a) = (reach.0[*a], &table[*a].0);
        for i in 0..WIDE {
            out.0[i] += p * a[i];
        }
    }
    out
}

pub fn dot(a: &Row, b: &Row) -> f32 {
    a.0.iter().zip(&b.0).map(|(x, y)| x * y).sum()
}

impl<'a> Field<'a> {
    pub fn new(ring: &'a Ring, cards: &'a Showdowns) -> Field<'a> {
        let mut at = vec![0; ring.tree.nodes.len()];
        let mut rows = 0;
        for (id, node) in ring.tree.nodes.iter().enumerate() {
            at[id] = rows;
            if let Node::Act { kids, .. } = node {
                rows += kids.len();
            }
        }
        let ends = ring.ends.iter().map(|f| {
            let k = f.alive.len();
            let extra = if k > 2 || (k == 2 && f.spr.is_some()) { k } else { 0 };
            End {
                win: (0..k).map(|j| ring.value(f, 1 << j)).collect(),
                tie: if k == 2 { ring.value(f, 3) } else { [0.0; MAX] },
                extra: vec![Row([0.0; WIDE]); extra],
                fresh: vec![0; extra],
                known: false,
                solved: false,
            }
        });
        let zero = vec![Row([0.0; WIDE]); rows];
        let mut f = Field {
            ring,
            cards,
            at,
            regret: zero.clone(),
            average: zero.clone(),
            play: zero,
            gains: vec![],
            reply: vec![],
            ends: ends.collect(),
            pots: vec![0.0; ring.tree.nodes.len()],
            doubt: DOUBT,
            outside: vec![[0.0; MAX]; ring.tree.nodes.len()],
            rounds: 0,
            hasty: false,
            age: 0.0,
        };
        f.match_regrets();
        for id in (0..f.pots.len()).rev() {
            // Le pot d'une décision est le plus petit de ceux où elle mène : celui d'un joueur qui se couche.
            f.pots[id] = match &ring.tree.nodes[id] {
                Node::End(e) => ring.ends[*e].hand.pot() as f32 / ring.config.setup.big as f32,
                Node::Act { kids, .. } => {
                    kids.iter().map(|k| f.pots[*k as usize]).fold(f32::MAX, f32::min)
                }
            };
        }
        // Avant tout calcul, une place couchée compte la moyenne des issues possibles.
        for id in (0..f.outside.len()).rev() {
            f.outside[id] = match &ring.tree.nodes[id] {
                Node::End(e) => mean(&f.ends[*e].win),
                Node::Act { kids, .. } => {
                    mean(&kids.iter().map(|k| f.outside[*k as usize]).collect::<Vec<_>>())
                }
            };
        }
        f
    }

    pub fn players(&self) -> usize {
        self.ring.config.setup.players
    }

    fn rows(&self, id: usize) -> std::ops::Range<usize> {
        let Node::Act { kids, .. } = &self.ring.tree.nodes[id] else { return 0..0 };
        self.at[id]..self.at[id] + kids.len()
    }

    fn match_regrets(&mut self) {
        for id in 0..self.at.len() {
            let rows = self.rows(id);
            matching(&self.regret[rows.clone()], &mut self.play[rows]);
        }
    }

    /// Met la stratégie moyenne à la place de celle du moment. `resume` fait l'inverse.
    pub fn settle(&mut self) {
        for id in 0..self.at.len() {
            let rows = self.rows(id);
            matching(&self.average[rows.clone()], &mut self.play[rows]);
        }
    }
    pub fn resume(&mut self) {
        self.match_regrets();
    }

    /// Ne garde qu'un dixième des regrets. Ceux du début se comptent face à des ranges au hasard : à une décision
    /// devenue rare depuis, ils pesaient encore des centaines d'itérations plus tard, et des as s'y couchaient.
    pub fn fade(&mut self) {
        self.regret.iter_mut().for_each(|r| r.0.iter_mut().for_each(|x| *x *= 0.1));
    }

    /// Ajoute la stratégie moyenne d'un autre calcul de la même table, puis joue la moyenne des deux.
    pub fn blend(&mut self, other: &Field) {
        for (a, b) in self.average.iter_mut().zip(&other.average) {
            a.0.iter_mut().zip(&b.0).for_each(|(x, y)| *x += y);
        }
        for (a, b) in self.regret.iter_mut().zip(&other.regret) {
            a.0.iter_mut().zip(&b.0).for_each(|(x, y)| *x = (*x + y) / 2.0);
        }
        self.settle();
    }

    fn start(&self) -> (Reach, Reach) {
        ([Row::of(1.0); MAX], [Row::of(1.0); MAX])
    }

    pub fn iterate(&mut self) {
        crush_tiny();
        if self.ring.config.prizes.is_some() && self.rounds.is_multiple_of(8) {
            self.look_outside();
        }
        self.rounds += 1;
        self.age += 1.0;
        for me in 0..self.players() {
            let (mut reach, mut mass) = self.start();
            self.walk(0, me, &mut reach, &mut mass, 1.0, Mode::Learn);
        }
    }

    /// Gain de chaque main de `me` au nœud `id`, additionné sur les mains adverses et leurs actions passées.
    fn walk(
        &mut self,
        id: usize,
        me: usize,
        reach: &mut Reach,
        mass: &mut Reach,
        odds: f32,
        mode: Mode,
    ) -> Row {
        let ring = self.ring;
        let Node::Act { player, kids, .. } = &ring.tree.nodes[id] else {
            let Node::End(e) = ring.tree.nodes[id] else { unreachable!() };
            return self.finish(e, me, reach, mass, odds, mode);
        };
        let n = kids.len();
        let at = self.at[id];
        let slip = if mode == Mode::Learn { TREMBLE } else { 0.0 };
        let (keep, more) = (1.0 - slip, slip / n as f32);
        let mut out = Row([0.0; WIDE]);
        if *player != me {
            let (old, was) = (reach[*player], mass[*player]);
            let before = dot(&old, &self.cards.combos);
            for (a, kid) in kids.iter().enumerate() {
                let play = &self.play[at + a].0;
                let next = &mut reach[*player].0;
                for i in 0..TYPES {
                    next[i] = old.0[i] * (keep * play[i] + more);
                }
                let odds = odds * dot(&reach[*player], &self.cards.combos) / before;
                if odds > CUT {
                    mass[*player] = blend(&self.cards.meet, &reach[*player]);
                    let v = self.walk(*kid as usize, me, reach, mass, odds, mode);
                    out.0.iter_mut().zip(&v.0).for_each(|(o, x)| *o += x);
                }
            }
            (reach[*player], mass[*player]) = (old, was);
            return out;
        }
        let mut gains = [Row([0.0; WIDE]); crate::sampling::MOVES];
        let own = reach[me];
        for (a, kid) in kids.iter().enumerate() {
            if ring.moves[id][a] == Act::Fold {
                let flat = self.outside[*kid as usize][me];
                gains[a] = Row::of(flat);
                for j in (0..self.players()).filter(|j| *j != me) {
                    times(&mut gains[a], &mass[j]);
                }
                continue;
            }
            if mode == Mode::Learn {
                let play = &self.play[at + a].0;
                for i in 0..TYPES {
                    reach[me].0[i] = own.0[i] * (keep * play[i] + more);
                }
            }
            gains[a] = self.walk(*kid as usize, me, reach, mass, odds, mode);
        }
        reach[me] = own;
        for a in 0..n {
            let (g, p) = (&gains[a].0, &self.play[at + a].0);
            match mode {
                Mode::Best if a == 0 => out = gains[0],
                Mode::Best => out.0.iter_mut().zip(g).for_each(|(o, x)| *o = o.max(*x)),
                _ => (0..WIDE).for_each(|i| out.0[i] += p[i] * g[i]),
            }
        }
        if mode == Mode::Best {
            for i in 0..TYPES {
                let best = (1..n).fold(0, |b, a| if gains[a].0[i] > gains[b].0[i] { a } else { b });
                (0..n).for_each(|a| self.reply[at + a].0[i] = (a == best) as u8 as f32);
            }
        }
        if mode == Mode::Keep {
            let mut met = Row::of(1.0);
            for j in (0..self.players()).filter(|j| *j != me) {
                times(&mut met, &mass[j]);
            }
            for a in 0..n {
                let row = &mut self.gains[at + a].0;
                for i in 0..TYPES {
                    row[i] = if met.0[i] > 0.0 { gains[a].0[i] / met.0[i] } else { f32::NAN };
                }
            }
        }
        if mode == Mode::Learn {
            // Le mélange compte dans l'apprentissage de ce nœud, pas dans l'EV qu'il rend.
            let mut mixed = out;
            if self.doubt > 0.0 {
                let mut met = Row::of(self.doubt * self.pots[id]);
                for j in (0..self.players()).filter(|j| *j != me) {
                    times(&mut met, &mass[j]);
                }
                for a in 0..n {
                    let (g, p) = (&mut gains[a].0, &self.play[at + a].0);
                    for i in 0..WIDE {
                        let bonus = -met.0[i] * log(p[i].max(1e-6));
                        g[i] += bonus;
                        mixed.0[i] += p[i] * bonus;
                    }
                }
            }
            let grown = self.age.powf(1.5);
            let up = grown / (grown + 1.0);
            let past = (self.age / (self.age + 1.0)).powi(2);
            // À sa première visite, un nœud rare joue au hasard : cela n'entre pas dans la moyenne.
            let mut known = Row::of(0.0);
            for r in &self.regret[at..at + n] {
                known
                    .0
                    .iter_mut()
                    .zip(&r.0)
                    .for_each(|(k, x)| *k = k.max((*x != 0.0) as u8 as f32));
            }
            for a in 0..n {
                let g = &gains[a].0;
                let r = &mut self.regret[at + a].0;
                for i in 0..WIDE {
                    let x = r[i] * if r[i] > 0.0 { up } else { 0.5 };
                    r[i] = x + g[i] - mixed.0[i];
                }
                let (s, p) = (&mut self.average[at + a].0, &self.play[at + a].0);
                for i in 0..WIDE {
                    s[i] = s[i] * past + known.0[i] * own.0[i] * p[i];
                }
            }
            matching(&self.regret[at..at + n], &mut self.play[at..at + n]);
        }
        out
    }

    fn finish(
        &mut self,
        e: usize,
        me: usize,
        reach: &Reach,
        mass: &Reach,
        odds: f32,
        mode: Mode,
    ) -> Row {
        let f = &self.ring.ends[e];
        let k = f.alive.len();
        let mut out = Row::of(1.0);
        for j in (0..self.players()).filter(|j| *j != me) {
            if k != 2 || !f.alive.contains(&(j as u8)) {
                times(&mut out, &mass[j]);
            }
        }
        let Some(mine) = f.alive.iter().position(|i| *i as usize == me) else {
            unreachable!("une place couchée ne va pas plus loin")
        };
        if !self.ends[e].extra.is_empty() && !self.ends[e].known {
            // Une valeur de flop change lentement : elle se recalcule à tour de rôle. Une ligne rare qui
            // manque son tour n'attend pas le suivant : sans valeur, des as y perdraient tout.
            let period =
                if mode == Mode::Learn || self.hasty { (1 + self.rounds / 4).min(12) } else { 1 };
            let last = self.ends[e].fresh[mine];
            let late = last == 0 || self.rounds - last >= period;
            if late || (self.rounds + e as u32).is_multiple_of(period) {
                self.refresh(e, mine, me, reach, mass, odds > FINE);
            }
        }
        let end = &self.ends[e];
        let win = end.win[mine][me];
        if k == 1 {
            out.0.iter_mut().for_each(|x| *x *= win);
            return out;
        }
        let lose =
            (0..k).filter(|j| *j != mine).map(|j| end.win[j][me]).sum::<f32>() / (k - 1) as f32;
        let swing = win - lose;
        if k > 2 {
            let part = &end.extra[mine].0;
            (0..WIDE).for_each(|i| out.0[i] *= lose + swing * part[i]);
            return out;
        }
        let other = f.alive[1 - mine] as usize;
        let won = blend(&self.cards.win, &reach[other]);
        let met = &mass[other].0;
        if let Some(extra) = end.extra.get(mine) {
            for i in 0..WIDE {
                out.0[i] *= lose * met[i] + swing * (won.0[i] + extra.0[i] * met[i]);
            }
        } else {
            for i in 0..WIDE {
                out.0[i] *= lose * met[i] + swing * won.0[i];
            }
        }
        let bonus = end.tie[me] - (win + lose) / 2.0;
        if bonus.abs() > 1e-4 {
            let mut fix = blend(&self.cards.tie, &reach[other]);
            for j in (0..self.players()).filter(|j| *j != me && *j != other) {
                times(&mut fix, &mass[j]);
            }
            out.0.iter_mut().zip(&fix.0).for_each(|(o, x)| *o += bonus * x);
        }
        out
    }

    /// Recalcule `extra` d'une fin sans mesure propre.
    fn refresh(
        &mut self,
        e: usize,
        mine: usize,
        me: usize,
        reach: &Reach,
        mass: &Reach,
        fine: bool,
    ) {
        let f = &self.ring.ends[e];
        let k = f.alive.len();
        let others: Vec<usize> = f.alive.iter().map(|i| *i as usize).filter(|i| *i != me).collect();
        let mut out = Row([0.0; WIDE]);
        if k > 2 {
            out = self.share(&others, reach, mass, fine);
        }
        if f.spr.is_some() {
            let mut sum = Row([0.0; WIDE]);
            for o in &others {
                let mut r = reach[*o];
                (0..TYPES).for_each(|t| r.0[t] *= f.realized(*o, t));
                // `blend` écarte les poids négatifs : on décale, puis on retire.
                (0..TYPES).for_each(|t| r.0[t] += reach[*o].0[t]);
                let m = blend(&self.cards.meet, &r);
                for t in 0..TYPES {
                    if mass[*o].0[t] > 0.0 {
                        sum.0[t] += m.0[t] / mass[*o].0[t] - 1.0;
                    }
                }
            }
            for t in 0..TYPES {
                let mine = f.realized(me, t);
                out.0[t] += mine - (mine + sum.0[t]) / k as f32;
            }
        }
        self.ends[e].extra[mine] = out;
        self.ends[e].fresh[mine] = self.rounds;
    }

    /// Part du pot de chaque main contre deux adversaires ou plus. Contre deux, et si la ligne compte, d'après
    /// les équités à trois ; sinon d'après l'équité contre chacun, comme si le gagnant se tirait au sort entre
    /// tous selon ces rapports de force (Bradley et Terry).
    fn share(&self, others: &[usize], reach: &Reach, mass: &Reach, fine: bool) -> Row {
        let mut out = Row([0.0; WIDE]);
        let mut against = Row::of(1.0);
        for o in others {
            let w = blend(&self.cards.win, &reach[*o]);
            for t in 0..TYPES {
                against.0[t] += mass[*o].0[t] / w.0[t].max(1e-30) - 1.0;
            }
        }
        (0..TYPES).for_each(|t| out.0[t] = 1.0 / against.0[t].max(1.0));
        if others.len() > 2 || !fine {
            return out;
        }
        // Les mains presque absentes ne comptent pas.
        let [x, y] = [0, 1].map(|i| {
            let mut r = reach[others[i]];
            let floor = r.0.iter().fold(0f32, |m, v| m.max(*v)) * 0.01;
            r.0.iter_mut().for_each(|v| *v = if *v < floor { 0.0 } else { *v });
            r
        });
        let floors = dot(&x, &self.cards.combos) * dot(&y, &self.cards.combos) / 1326f32.powi(2);
        for t in 0..TYPES {
            let sum = |table: &[Row]| dot(&blend(&table[t * TYPES..(t + 1) * TYPES], &x), &y);
            // Deux adversaires réduits aux as ne peuvent pas en avoir chacun deux si la main en tient aussi.
            let met = sum(&self.cards.pair);
            if met > 1e-3 * floors {
                out.0[t] = sum(&self.cards.three) / met;
            }
        }
        out
    }

    /// Ce que vaut chaque nœud pour les places déjà couchées, quand le jeton ne fait pas tout.
    fn look_outside(&mut self) {
        let (mut reach, _) = self.start();
        self.around(0, &mut reach, 1.0);
    }
    fn around(&mut self, id: usize, reach: &mut Reach, odds: f32) -> [f32; MAX] {
        let ring = self.ring;
        let mut out = [0.0; MAX];
        match &ring.tree.nodes[id] {
            Node::End(e) => {
                let end = &self.ends[*e];
                let alive = &ring.ends[*e].alive;
                let mut parts = [0.0f32; MAX];
                for (j, i) in alive.iter().enumerate() {
                    parts[j] = match alive.len() {
                        1 => 1.0,
                        2 => {
                            let mut mine = reach[*i as usize];
                            times(&mut mine, &self.cards.combos);
                            let won = blend(&self.cards.win, &reach[alive[1 - j] as usize]);
                            dot(&mine, &won)
                        }
                        _ => {
                            let mut mine = reach[*i as usize];
                            times(&mut mine, &self.cards.combos);
                            dot(&mine, &end.extra[j]) / dot(&mine, &Row::of(1.0)).max(1e-30)
                        }
                    };
                }
                let total: f32 = parts.iter().sum();
                for (part, win) in parts.iter().zip(&end.win) {
                    let p = if total > 0.0 { part / total } else { 1.0 / alive.len() as f32 };
                    out.iter_mut().zip(win).for_each(|(o, w)| *o += p * w);
                }
            }
            Node::Act { player, kids, .. } => {
                let old = reach[*player];
                let before = dot(&old, &self.cards.combos);
                let more = TREMBLE / kids.len() as f32;
                for (a, kid) in kids.iter().enumerate() {
                    let play = &self.play[self.at[id] + a].0;
                    for i in 0..TYPES {
                        reach[*player].0[i] = old.0[i] * ((1.0 - TREMBLE) * play[i] + more);
                    }
                    let p = dot(&reach[*player], &self.cards.combos) / before;
                    let v = if odds * p > CUT {
                        self.around(*kid as usize, reach, odds * p)
                    } else {
                        self.outside[*kid as usize]
                    };
                    out.iter_mut().zip(v).for_each(|(o, x)| *o += p * x);
                }
                reach[*player] = old;
            }
        }
        self.outside[id] = out;
        out
    }

    /// Garde dans `gains` l'EV de chaque action, sans chercher de meilleure réponse. À appeler après `settle`.
    pub fn look(&mut self) {
        self.gains = vec![Row([f32::NAN; WIDE]); self.play.len()];
        self.hasty = true;
        for me in 0..self.players() {
            let (mut reach, mut mass) = self.start();
            self.walk(0, me, &mut reach, &mut mass, 1.0, Mode::Keep);
        }
        self.hasty = false;
    }

    /// Gain moyen de chaque place, et ce qu'elle gagnerait en plus en répondant parfaitement aux autres.
    /// À appeler après `settle`. Garde l'EV de chaque action.
    pub fn gaps(&mut self) -> Vec<[f64; 2]> {
        self.gains = vec![Row([f32::NAN; WIDE]); self.play.len()];
        self.reply = self.play.clone();
        if self.ring.config.prizes.is_some() {
            self.look_outside();
        }
        (0..self.players())
            .map(|me| {
                let mean = self.worth(me, Mode::Keep);
                [mean, self.worth(me, Mode::Best) - mean]
            })
            .collect()
    }

    /// Ce que gagne chaque place à jouer sa ligne de `reply` plutôt que sa moyenne, les autres jouant la leur.
    pub fn against(&mut self, reply: &[Row]) -> Vec<f64> {
        (0..self.players())
            .map(|me| {
                let before = self.worth(me, Mode::Value);
                let mine: Vec<usize> = (0..self.at.len())
                    .filter(|id| matches!(&self.ring.tree.nodes[*id], Node::Act { player, .. } if *player == me))
                    .flat_map(|id| self.rows(id))
                    .collect();
                let old: Vec<Row> = mine.iter().map(|r| std::mem::replace(&mut self.play[*r], reply[*r])).collect();
                let after = self.worth(me, Mode::Value);
                mine.iter().zip(old).for_each(|(r, x)| self.play[*r] = x);
                after - before
            })
            .collect()
    }

    fn worth(&mut self, me: usize, mode: Mode) -> f64 {
        let (mut reach, mut mass) = self.start();
        let v = self.walk(0, me, &mut reach, &mut mass, 1.0, mode);
        v.0.iter().zip(&self.cards.combos.0).map(|(x, c)| (x * c) as f64).sum::<f64>() / 1326.0
    }

    /// Gain de `who` s'il perd le coup sans rien remettre, à un nœud où il peut dire parole.
    pub fn lost(&self, id: usize, who: usize) -> f32 {
        let Node::Act { kids, .. } = &self.ring.tree.nodes[id] else { return 0.0 };
        let Node::End(e) = self.ring.tree.nodes[kids[0] as usize] else { return 0.0 };
        let alive = &self.ring.ends[e].alive;
        let others = alive.iter().zip(&self.ends[e].win).filter(|(i, _)| **i as usize != who);
        others.map(|(_, w)| w[who]).sum::<f32>() / (alive.len() - 1) as f32
    }

    /// Nœud au bout d'une ligne.
    pub fn follow(&self, line: &[Act]) -> Option<usize> {
        line.iter().try_fold(0, |id, m| {
            let Node::Act { kids, .. } = &self.ring.tree.nodes[id] else { return None };
            let a = self.ring.moves[id].iter().position(|x| x == m)?;
            Some(kids[a] as usize)
        })
    }

    /// Parcourt tous les nœuds avec la stratégie de `play` : probabilité d'arriver et ranges de chacun.
    pub fn visit(&self, rare: f32, see: &mut dyn FnMut(usize, f32, &Reach)) {
        let (mut reach, _) = self.start();
        self.each(0, &mut reach, 1.0, rare, see);
    }
    fn each(
        &self,
        id: usize,
        reach: &mut Reach,
        odds: f32,
        rare: f32,
        see: &mut dyn FnMut(usize, f32, &Reach),
    ) {
        see(id, odds, reach);
        let Node::Act { player, kids, .. } = &self.ring.tree.nodes[id] else { return };
        let old = reach[*player];
        let before = dot(&old, &self.cards.combos);
        for (a, kid) in kids.iter().enumerate() {
            reach[*player] = old;
            times(&mut reach[*player], &self.play[self.at[id] + a]);
            let odds = odds * dot(&reach[*player], &self.cards.combos) / before.max(1e-30);
            if odds >= rare {
                self.each(*kid as usize, reach, odds, rare, see);
            }
        }
        reach[*player] = old;
    }
}

/// Logarithme naturel à un centième près, assez simple pour être calculé sur huit mains à la fois.
fn log(x: f32) -> f32 {
    let bits = x.to_bits();
    let power = (bits >> 23) as i32 - 127;
    let m = f32::from_bits(bits & 0x7f_ffff | 0x3f80_0000);
    (power as f32 + (-0.344_845 * m + 2.024_658) * m - 1.674_873) * std::f32::consts::LN_2
}

/// Compte pour zéro les nombres trop petits pour la représentation ordinaire : ils ralentissent tout calcul d'un
/// facteur cent, et les regrets qui s'effacent en produisent beaucoup.
fn crush_tiny() {
    #[cfg(target_arch = "x86_64")]
    unsafe {
        let mut state = 0u32;
        std::arch::asm!("stmxcsr [{}]", in(reg) &mut state);
        state |= 0x8040;
        std::arch::asm!("ldmxcsr [{}]", in(reg) &state);
    }
}

fn mean(list: &[[f32; MAX]]) -> [f32; MAX] {
    std::array::from_fn(|i| list.iter().map(|x| x[i]).sum::<f32>() / list.len() as f32)
}

/// Part de chaque action selon les poids positifs, ou parts égales : 169 mains à la fois.
fn matching(from: &[Row], to: &mut [Row]) {
    let n = from.len();
    if n == 0 {
        return;
    }
    let mut total = Row([0.0; WIDE]);
    for r in from {
        total.0.iter_mut().zip(&r.0).for_each(|(t, x)| *t += x.max(0.0));
    }
    let even = 1.0 / n as f32;
    for (r, o) in from.iter().zip(to) {
        for i in 0..WIDE {
            let t = total.0[i];
            o.0[i] = if t > 0.0 { r.0[i].max(0.0) / t } else { even };
        }
    }
}

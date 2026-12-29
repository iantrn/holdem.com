//! Bibliothèque de ranges : situations, calcul complet d'une table, contrôles, écriture. En natif seulement.
//!
//! Lu par `src/strategy/range-library.ts`. Critères de qualité : docs/nuit/RANGES.md.

use crate::deal::TYPES;
use crate::leaves::{Known, Method, Spot, measure, noise, spots};
use crate::prize::{Bounty, Prizes};
use crate::ring::Config;
use crate::sampling::{Node, Rng};
use crate::showdowns::Row;
use crate::table::{Act, MAX, Setup, TableRake};
use crate::vector::{Field, dot};
use std::fmt::Write;
use std::thread;
use std::time::Instant;

pub struct Entry {
    pub format: &'static str,
    pub players: usize,
    pub bb: i64,
}
impl Entry {
    pub fn id(&self) -> String {
        format!("{}-{}-{}", self.format, self.players, self.bb)
    }

    pub fn config(&self) -> Config {
        let (players, bb) = (self.players, self.bb);
        let mut s = Setup::even(players, bb * 100, 50, 100);
        s.button = if players <= 3 { 0 } else { players - 3 };
        // Valeur d'un tapis, puis prime sur chaque tête : autant que le tapis, comme un tournoi qui met la
        // moitié de l'inscription dans les primes. Gains comptés en grosses blindes.
        let value = bb as f64;
        let total = value * players as f64;
        let bounty = |kind| {
            Some(Prizes {
                places: vec![total],
                kind,
                heads: std::array::from_fn(|i| if i < players { value } else { 0.0 }),
            })
        };
        let prizes = match self.format {
            "cash" => {
                s.rake = TableRake { rate: 0.05, cap: 300, no_flop_no_drop: true };
                None
            }
            "mtt" => {
                s.big_ante = 100;
                None
            }
            // Trois places payées. À deux, il ne reste que la première et la deuxième : l'écart entre elles
            // se joue jeton pour jeton.
            "sng" => Some(Prizes {
                places: vec![0.5 * total, 0.3 * total, 0.2 * total],
                kind: Bounty::None,
                heads: [0.0; MAX],
            }),
            "ko" | "pko" => {
                s.big_ante = 100;
                bounty(if self.format == "ko" { Bounty::Knockout } else { Bounty::Progressive })
            }
            _ => None,
        };
        // À plus de trois, limper avant les blindes mène à des pots dont la valeur est estimée, trop haute : à six,
        // le premier à parler y mettrait 11 % des mains.
        Config { id: self.id(), setup: s, prizes, limps: players == 3, jams: false }
    }
}

/// Toutes les situations. Chaque format reçoit d'abord sa profondeur la plus demandée, puis la suivante. En cash
/// et en tournoi, une table de moins de neuf joueurs se lit dans celle de neuf, premières places couchées :
/// sans prix ni prime, c'est le même coup.
pub fn entries() -> Vec<Entry> {
    const PRIZED: [i64; 7] = [20, 30, 15, 10, 40, 25, 60];
    const SMALL: [i64; 6] = [15, 10, 20, 25, 8, 12];
    let groups: [(&'static str, &[usize], &[i64]); 6] = [
        ("cash", &[9, 2], &[100, 200, 50, 150, 40, 75, 60, 30, 20]),
        ("mtt", &[9, 2], &[20, 30, 15, 50, 100, 10, 40, 25, 12, 8, 60, 35, 80]),
        ("spin", &[3, 2], &[25, 20, 15, 10, 12, 18, 8, 6]),
        ("sng", &[9, 6, 3, 5, 4, 8, 7], &SMALL),
        ("pko", &[9, 6, 3, 2], &PRIZED),
        ("ko", &[9, 6, 3, 2], &PRIZED),
    ];
    let deepest = groups.iter().map(|g| g.2.len()).max().unwrap_or(0);
    let mut out = vec![];
    for k in 0..deepest {
        for (format, seats, stacks) in &groups {
            let Some(bb) = stacks.get(k) else { continue };
            out.extend(seats.iter().map(|players| Entry { format, players: *players, bb: *bb }));
        }
    }
    out
}

/// Ce que coûte un calcul.
pub struct Plan {
    /// Itérations avant la première mesure, puis après chacune.
    pub warm: usize,
    pub rounds: usize,
    /// Passes : à chacune, les ranges du moment donnent la valeur des flops, qui corrige les ranges.
    pub passes: usize,
    /// Flops de toutes les passes, puis de la mesure finale.
    pub flops: [usize; 2],
    pub method: Method,
    pub seed: u64,
}

/// Une ligne qui compte moins, pot mis à part, n'est pas mesurée sur de vrais flops ; elle emprunte la valeur de ses
/// semblables jusqu'au second seuil.
const MEASURED: f32 = 2e-5;
const LENT: f32 = 1e-6;
/// Une décision plus rare n'est pas écrite.
const WRITTEN: f32 = 1e-7;
/// Pas de fréquence d'un fichier.
const LEVELS: f32 = 200.0;
/// Ce qu'une mesure garde des passes d'avant : de plus en plus, car les ranges bougent de moins en moins.
fn past(pass: usize) -> f64 {
    pass as f64 / (pass + 2) as f64
}
/// Flops d'une ligne mesurée pour la première fois.
const FIRST: usize = 3;

/// Écart entre deux calculs indépendants, par nœud : la plus grande différence de fréquence d'une action,
/// toutes mains d'arrivée confondues, en part de 1.
type Drift = Vec<f32>;

pub struct Solved {
    /// Gain moyen de chaque place et ce qu'elle gagnerait en plus en répondant parfaitement.
    pub gaps: Vec<[f64; 2]>,
    pub drift: Drift,
    /// Probabilité d'arriver à chaque nœud, 0 sous `WRITTEN`.
    pub odds: Vec<f32>,
    /// Part des coups qui, d'ici, finissent sur un flop dont la valeur est estimée.
    pub guessed: Vec<f32>,
    pub lines: usize,
    pub flops: usize,
    pub noise: f64,
    pub seconds: f64,
}

/// Un calcul complet, avec ses propres flops. La valeur des flops dépend des ranges, et les ranges de cette
/// valeur : passer de l'une à l'autre d'un coup oscille. Ici le regret s'accumule d'une passe à l'autre, donc
/// chaque passe déplace un peu moins les ranges.
fn learn(f: &mut Field, plan: &Plan, threads: usize, seed: u64) -> (Known, usize) {
    let mut rng = Rng::new(seed);
    let mut known = Known::default();
    let mut used = 0;
    (0..plan.warm).for_each(|_| f.iterate());
    for k in 0..plan.passes {
        f.settle();
        f.gaps();
        let total = plan.flops[0] / plan.passes / 2;
        let seed = seed ^ ((k as u64 + 1) << 40);
        let how = Survey { total, first: FIRST, margin: 0.05, past: past(k), threads, seed };
        used += how.run(f, &mut known, plan.method, &mut rng);
        // Les premières ranges viennent d'une valeur générale des flops : elles s'effacent vite.
        if k == 0 || k == plan.passes / 4 {
            f.restart();
        } else {
            f.resume();
        }
        (0..plan.rounds).for_each(|_| f.iterate());
    }
    f.settle();
    (known, used)
}

/// Une tournée de mesures : nombre de flops, le moins qu'en reçoit une ligne neuve, marge de `spots`, part gardée
/// des mesures d'avant.
struct Survey {
    total: usize,
    first: usize,
    margin: f32,
    past: f64,
    threads: usize,
    seed: u64,
}
impl Survey {
    /// Mesure les lignes qui comptent, met la table à jour, rend le nombre de flops.
    fn run(&self, f: &mut Field, known: &mut Known, method: Method, rng: &mut Rng) -> usize {
        let all = spots(f, LENT, self.margin);
        let main: Vec<Spot> =
            all.iter().filter(|s| s.stake >= MEASURED * s.pot as f32).cloned().collect();
        let (list, counts) = known.shares(&main, self.total, self.first, rng);
        measure(f, known, &list, &counts, self.past, method, self.threads, self.seed);
        known.apply(f, &all);
        counts.iter().sum()
    }
}

/// Ajuste la stratégie moyenne à la valeur de la table : chaque action perd de sa fréquence selon ce qu'elle
/// coûte, d'un facteur e tous les `FUZZ` du pot. Les passes laissent des traces de leurs premières erreurs : une
/// action qui coûte une blinde disparaît, un mélange entre actions presque égales reste. Résoudre à fond avec ces
/// valeurs, elles-mêmes mesurées pour les ranges d'arrivée, donnerait des ranges tout ou rien et un écart
/// trois fois plus grand (docs/nuit/RANGES.md).
fn refine(f: &mut Field, rounds: usize) {
    let ring = f.ring;
    let nodes = &ring.tree.nodes;
    // Pot à la décision : le plus petit de ceux où elle peut mener.
    let mut pots = vec![0.0f32; nodes.len()];
    for id in (0..nodes.len()).rev() {
        pots[id] = match &nodes[id] {
            Node::End(e) => ring.ends[*e].hand.pot() as f32 / ring.config.setup.big as f32,
            Node::Act { kids, .. } => {
                kids.iter().map(|k| pots[*k as usize]).fold(f32::MAX, f32::min)
            }
        };
    }
    let base = f.play.clone();
    for k in 0..rounds {
        f.gaps();
        let step = 2.0 / (k + 2) as f32;
        for id in 0..nodes.len() {
            let Node::Act { kids, .. } = &nodes[id] else { continue };
            let (at, n) = (f.at[id], kids.len());
            for t in 0..TYPES {
                let gain = |a: usize| f.gains[at + a].0[t];
                let best = (0..n).map(gain).fold(f32::MIN, f32::max);
                // Un nœud où l'on n'arrive jamais n'a pas d'EV.
                if (0..n).any(|a| !gain(a).is_finite()) {
                    continue;
                }
                let one = |a: usize| {
                    base[at + a].0[t].max(1e-4) * ((gain(a) - best) / (FUZZ * pots[id])).exp()
                };
                let sum: f32 = (0..n).map(one).sum();
                let goal: Vec<f32> = (0..n).map(|a| one(a) / sum).collect();
                for (a, g) in goal.into_iter().enumerate() {
                    let play = &mut f.play[at + a].0[t];
                    *play += step * (g - *play);
                }
            }
        }
    }
}
const FUZZ: f32 = 0.02;

/// Deux calculs indépendants donnent la stabilité ; leur moyenne, ajustée à leurs mesures réunies, est publiée.
pub fn solve<'a>(f: &mut Field<'a>, plan: &Plan, threads: usize) -> Solved {
    let started = Instant::now();
    let mut twin = Field::new(f.ring, f.cards);
    let half = threads.div_ceil(2);
    let ((mine, used), (other, more)) = thread::scope(|s| {
        let other = s.spawn(|| learn(&mut twin, plan, half, plan.seed ^ (2 << 56)));
        (learn(f, plan, half, plan.seed ^ (1 << 56)), other.join().unwrap())
    });
    let (x, y) = (f.play.clone(), twin.play.clone());
    f.blend(&twin);
    f.gaps();
    mine.join(other).apply(f, &spots(f, LENT, 0.2));
    refine(f, 30);
    // Mesure neuve, avec les ranges publiées : l'EV et l'écart ne doivent rien aux flops qui ont servi à
    // apprendre.
    f.gaps();
    let mut known = Known::default();
    let last = Survey {
        total: plan.flops[1],
        first: 2 * FIRST,
        margin: 0.2,
        past: 0.0,
        threads,
        seed: plan.seed ^ (3 << 56),
    };
    let count = last.run(f, &mut known, plan.method, &mut Rng::new(plan.seed));
    let gaps = f.gaps();
    let (odds, drift) = compare(f, &x, &y);
    let list = spots(f, MEASURED, 0.2);
    let one = |s: &Spot| known.lines.get(&s.end).map(|m| noise(m, 0) + noise(m, 1));
    let errors: f64 = list.iter().filter_map(|s| Some(s.odds as f64 * one(s)?)).sum();
    let weight: f64 = list.iter().map(|s| 2.0 * s.odds as f64).sum();
    Solved {
        gaps,
        drift,
        guessed: guessed(f),
        odds,
        lines: known.lines.len(),
        flops: used + more + count,
        noise: errors / weight.max(1e-30),
        seconds: started.elapsed().as_secs_f64(),
    }
}

fn compare(f: &Field, x: &[Row], y: &[Row]) -> (Vec<f32>, Drift) {
    let n = f.at.len();
    let (mut odds, mut drift) = (vec![0.0; n], vec![0.0; n]);
    f.visit(WRITTEN, &mut |id, p, reach| {
        odds[id] = p;
        let Node::Act { player, kids, .. } = &f.ring.tree.nodes[id] else { return };
        let mut mine = reach[*player];
        mine.0.iter_mut().zip(&f.cards.combos.0).for_each(|(m, c)| *m *= c);
        let total: f32 = mine.0.iter().sum();
        let part = |play: &[Row], a: usize| dot(&mine, &play[f.at[id] + a]) / total;
        drift[id] = (0..kids.len()).map(|a| (part(x, a) - part(y, a)).abs()).fold(0.0, f32::max);
    });
    (odds, drift)
}

/// Part des coups qui finissent sur un flop à la valeur estimée, par nœud.
fn guessed(f: &Field) -> Vec<f32> {
    let nodes = &f.ring.tree.nodes;
    let mut out = vec![0.0f32; nodes.len()];
    // Part de chaque action, toutes mains d'arrivée confondues.
    let mut parts: Vec<Vec<f32>> = vec![vec![]; nodes.len()];
    f.visit(WRITTEN, &mut |id, _, reach| {
        let Node::Act { player, kids, .. } = &nodes[id] else { return };
        let mut mine = reach[*player];
        mine.0.iter_mut().zip(&f.cards.combos.0).for_each(|(m, c)| *m *= c);
        let total: f32 = mine.0.iter().sum::<f32>().max(1e-30);
        parts[id] = (0..kids.len()).map(|a| dot(&mine, &f.play[f.at[id] + a]) / total).collect();
    });
    for id in (0..nodes.len()).rev() {
        out[id] = match &nodes[id] {
            Node::End(e) => {
                let end = &f.ring.ends[*e];
                (end.spr.is_some() && !f.ends[*e].solved) as u32 as f32
            }
            Node::Act { kids, .. } => {
                kids.iter().zip(&parts[id]).map(|(k, p)| p * out[*k as usize]).sum()
            }
        };
    }
    out
}

/// Contrôles d'une table, écrits dans l'index et lus par l'écran.
pub struct Checks {
    /// Plus grand gain d'une place qui répondrait parfaitement, en grosses blindes.
    pub gap: f64,
    /// Écart moyen entre deux calculs, pondéré par la probabilité d'arriver, sur les décisions courantes.
    pub drift: f64,
    /// Plus grande fréquence où des as arrivés à une décision se couchent.
    pub aces: f32,
    /// Part de mains jouées par chaque place quand tout le monde s'est couché avant elle.
    pub opens: Vec<f32>,
    /// Vrai si ces parts grandissent jusqu'au bouton, à un point près.
    pub widens: bool,
}

pub fn checks(f: &Field, s: &Solved) -> Checks {
    let gap = s.gaps.iter().map(|g| g[1]).fold(0.0, f64::max);
    let (mut sum, mut weight) = (0.0, 0.0);
    let mut aces = 0f32;
    for (id, node) in f.ring.tree.nodes.iter().enumerate() {
        let Node::Act { .. } = node else { continue };
        if s.odds[id] >= 1e-3 {
            sum += (s.odds[id] * s.drift[id]) as f64;
            weight += s.odds[id] as f64;
        }
    }
    f.visit(1e-5, &mut |id, _, reach| {
        let Node::Act { player, .. } = &f.ring.tree.nodes[id] else { return };
        // Là où les as n'arrivent pas, leur réponse ne veut rien dire.
        if f.ring.moves[id][0] == Act::Fold && reach[*player].0[0] > 0.01 {
            aces = aces.max(f.play[f.at[id]].0[0]);
        }
    });
    let mut opens = vec![];
    let mut line = vec![];
    while let Some(id) = f.follow(&line) {
        if !matches!(f.ring.tree.nodes[id], Node::Act { .. }) {
            break;
        }
        opens.push(1.0 - dot(&f.play[f.at[id]], &f.cards.combos) / 1326.0);
        line.push(Act::Fold);
    }
    // La petite blinde, seule face à la grosse, joue selon d'autres règles : elle ne compte pas ici.
    let before = opens.len().saturating_sub(1);
    let widens = opens[..before].windows(2).all(|w| w[1] >= w[0] - 0.01);
    Checks { gap, drift: sum / weight, aces, opens, widens }
}

/// Une table en morceaux, un par première relance : le premier contient les décisions d'avant toute relance.
/// Rend l'en-tête, pour l'index, et les morceaux.
pub fn write(f: &Field, s: &Solved, c: &Checks, entry: &Entry) -> (String, Vec<Vec<u8>>) {
    let nodes = &f.ring.tree.nodes;
    let players = f.players();
    let mut group = vec![0usize; nodes.len()];
    let mut groups: Vec<Vec<usize>> = vec![vec![]; players + 1];
    for (id, node) in nodes.iter().enumerate() {
        let Node::Act { player, kids, .. } = node else { continue };
        if s.odds[id] > 0.0 || id == 0 {
            groups[group[id]].push(id);
        }
        for (k, m) in kids.iter().zip(&f.ring.moves[id]) {
            let opened = group[id] == 0 && matches!(m, Act::To(_));
            group[*k as usize] = if opened { player + 1 } else { group[id] };
        }
    }
    let mut place = vec![-1i32; nodes.len()];
    let mut starts = vec![];
    let mut count = 0;
    for list in &groups {
        starts.push(count);
        for id in list {
            place[*id] = count as i32;
            count += 1;
        }
    }
    let parts = groups.iter().map(|list| chunk(f, s, list, &place)).collect();
    let mut head = String::new();
    let list = |x: &[f64]| x.iter().map(|v| format!("{v:.4}")).collect::<Vec<_>>().join(",");
    write!(
        head,
        "{{\"id\":\"{}\",\"format\":\"{}\",\"players\":{players},\"stack\":{},\"starts\":{starts:?},\"nodes\":{count},\
         \"gap\":{:.5},\"drift\":{:.4},\"aces\":{:.4},\"widens\":{},\"opens\":[{}],\"values\":[{}],\
         \"lines\":{},\"flops\":{},\"noise\":{:.4},\"seconds\":{:.0}}}",
        entry.id(),
        entry.format,
        entry.bb * 100,
        c.gap,
        c.drift,
        c.aces,
        c.widens,
        list(&c.opens.iter().map(|x| *x as f64).collect::<Vec<_>>()),
        list(&s.gaps.iter().map(|g| g[0]).collect::<Vec<_>>()),
        s.lines,
        s.flops,
        s.noise,
        s.seconds
    )
    .unwrap();
    (head, parts)
}

/// Un morceau : « HRL1 », nombre de nœuds, nœuds, puis fréquences et EV de chacun. EV en centièmes de grosse
/// blinde, comptée par rapport à abandonner le coup, octets de poids faible puis de poids fort.
fn chunk(f: &Field, s: &Solved, list: &[usize], place: &[i32]) -> Vec<u8> {
    let byte = |x: f32| (x * 100.0).round().clamp(0.0, 100.0) as u8;
    let mut out = b"HRL1".to_vec();
    out.extend((list.len() as u32).to_le_bytes());
    for id in list {
        let Node::Act { player, kids, .. } = &f.ring.tree.nodes[*id] else { unreachable!() };
        out.extend([*player as u8, kids.len() as u8, byte(s.drift[*id]), byte(s.guessed[*id])]);
        out.extend(s.odds[*id].to_le_bytes());
        for (m, k) in f.ring.moves[*id].iter().zip(kids) {
            let (kind, to) = match m {
                Act::Fold => (0, 0),
                Act::Check => (1, 0),
                Act::Call => (2, 0),
                Act::To(x) => (3, *x as u32),
            };
            out.push(kind);
            out.extend(to.to_le_bytes());
            // -1 : ligne trop rare ; -2 : plus de décision avant le flop.
            let end = matches!(f.ring.tree.nodes[*k as usize], Node::End(_));
            out.extend((if end { -2 } else { place[*k as usize] }).to_le_bytes());
        }
    }
    for id in list {
        let Node::Act { player, kids, .. } = &f.ring.tree.nodes[*id] else { unreachable!() };
        let (at, n) = (f.at[*id], kids.len());
        let mut rows = vec![0u8; n * TYPES];
        for g in 0..TYPES {
            let (mut upto, mut done) = (0.0, 0);
            for a in 0..n {
                // Arrondi des sommes : le total reste exact.
                upto += f.play[at + a].0[g];
                let x = if a + 1 == n { LEVELS as i32 } else { (upto * LEVELS).round() as i32 };
                rows[a * TYPES + g] = (x - done) as u8;
                done = x;
            }
        }
        out.extend(rows);
        // Abandonner : se coucher ; à qui peut dire parole, perdre ce qui est déjà engagé.
        let folds = f.ring.moves[*id][0] == Act::Fold;
        let flat = if folds { 0.0 } else { f.lost(*id, *player) };
        for a in folds as usize..n {
            let ev = |g: usize| {
                let base = if folds { f.gains[at].0[g] } else { flat };
                let x = (f.gains[at + a].0[g] - base) * 100.0;
                if x.is_finite() { x.round().clamp(-32_000.0, 32_000.0) as i16 } else { i16::MIN }
            };
            out.extend((0..TYPES).map(|g| ev(g) as u8));
            out.extend((0..TYPES).map(|g| (ev(g) >> 8) as u8));
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::leaves::Effort;
    use crate::ring::Ring;
    use crate::showdowns::Showdowns;

    /// Un spin court, résolu sur peu de flops : assez pour contrôler la forme d'une table, pas ses fréquences.
    #[test]
    fn a_small_table_holds_together() {
        let entry = Entry { format: "spin", players: 3, bb: 6 };
        let (cards, ring) = (Showdowns::rough(), Ring::new(entry.config()));
        let mut f = Field::new(&ring, &cards);
        let quick = Effort { keep: [2, 1], rounds: 4 };
        let method = Method { quick, fine: Effort { keep: [3, 2], rounds: 4 }, every: 8 };
        let s = solve(
            &mut f,
            &Plan { warm: 60, rounds: 15, passes: 6, flops: [200, 100], method, seed: 1 },
            2,
        );
        // Ce qu'une place gagne, les autres le perdent, à un centième de blinde chacune : les cartes des
        // joueurs couchés ne sont pas retirées (0,018 bb à trois avec les équités complètes). Et aucune ne
        // gagne beaucoup à dévier.
        assert!(s.gaps.iter().map(|g| g[0]).sum::<f64>().abs() < 0.03, "{:?}", s.gaps);
        assert!(s.gaps.iter().all(|g| g[1] > -1e-4 && g[1] < 0.02), "{:?}", s.gaps);
        let c = checks(&f, &s);
        assert!(c.aces < 0.01, "as couchés : {}", c.aces);
        assert_eq!(c.opens.len(), 2);
        let (head, parts) = write(&f, &s, &c, &entry);
        assert!(head.contains("\"id\":\"spin-3-6\""));
        // Un morceau d'avant toute relance, puis un par premier relanceur.
        assert_eq!(parts.len(), 4);
        for p in &parts {
            assert_eq!(&p[..4], b"HRL1");
        }
        // Le premier nœud : la première place, qui se couche, relance ou part à tapis.
        assert_eq!(parts[0][8], 0);
        let moves = parts[0][9] as usize;
        let rows = &f.play[f.at[0]..f.at[0] + moves];
        (0..TYPES).for_each(|g| {
            assert!((rows.iter().map(|r| r.0[g]).sum::<f32>() - 1.0).abs() < 1e-3);
        });
    }

    #[test]
    fn every_table_has_its_own_name() {
        let mut names: Vec<String> = entries().iter().map(Entry::id).collect();
        let count = names.len();
        names.sort();
        names.dedup();
        assert_eq!(names.len(), count);
    }
}

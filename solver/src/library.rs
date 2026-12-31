//! Bibliothèque de ranges : situations, calcul complet d'une table, contrôles, écriture. En natif seulement.
//!
//! Lu par `src/strategy/range-library.ts`. Critères de qualité : docs/nuit/RANGES.md.

use crate::deal::TYPES;
use crate::flop_value::Pricer;
use crate::leaves::{Spot, measure, shares, spots};
use crate::prize::{Bounty, Prizes};
use crate::ring::Config;
use crate::sampling::Node;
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

    /// Prime sur chaque tête, en grosses blindes : la moitié de l'inscription va aux primes, un joueur sur quatre
    /// reste, chacun a le tapis moyen. Une prime fixe ne grandit pas, alors que ce tapis vaut quatre tapis de
    /// départ. Une prime progressive double en chemin : à chaque sortie, la moitié de la prime reste sur une tête.
    pub fn prize(&self) -> Option<f64> {
        match self.format {
            "ko" => Some(self.bb as f64 / 4.0),
            "pko" => Some(self.bb as f64 / 2.0),
            _ => None,
        }
    }

    pub fn config(&self) -> Config {
        let (players, bb) = (self.players, self.bb);
        let mut s = Setup::even(players, bb * 100, 50, 100);
        s.button = players.saturating_sub(3);
        // Un tapis vaut ses jetons. Gains comptés en grosses blindes.
        let value = bb as f64;
        let total = value * players as f64;
        let head = self.prize().unwrap_or(0.0);
        let bounty = |kind| {
            Some(Prizes {
                places: vec![total],
                kind,
                heads: std::array::from_fn(|i| if i < players { head } else { 0.0 }),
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
        // Une prime paie l'entrée à tapis bien au-delà de 25 bb. Sans elle dans l'arbre, à 30 bb, le bouton ne jouait
        // plus que 8 % des mains, contre 37 % à 20 bb.
        let shove = if self.prize().is_some() { 40 } else { 25 };
        // Tout le monde peut suivre un tapis : sans cela, des as arrivés derrière deux suiveurs se couchaient.
        // À plus de trois, limper avant les blindes mène à des pots dont la valeur est estimée, trop haute : à six,
        // le premier à parler y mettrait 11 % des mains.
        Config {
            id: self.id(),
            setup: s,
            prizes,
            limps: players == 3,
            jams: false,
            crowd: MAX,
            shove,
        }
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
    /// Itérations avant la première mesure, puis après chacune. La seconde part reste petite face à la première : la
    /// moyenne garde ainsi les deux tiers de son passé, et une mesure ne la fait pas sauter (oublier plus vite portait
    /// l'écart d'un tournoi à deux de 0,008 à 0,039 bb).
    pub rounds: [u32; 2],
    /// Mesures de chaque calcul.
    pub turns: usize,
    /// Flops de tout le calcul.
    pub flops: usize,
    pub seed: u64,
}

/// Une ligne plus rare, pot mis à part, n'est pas mesurée sur de vrais flops ; le réseau seul lui donne une valeur,
/// jusqu'au second seuil.
const MEASURED: f32 = 2e-5;
const LENT: f32 = 1e-6;
/// Une main dont l'action coûte plus que cette part du pot n'est pas mesurée.
const MARGIN: f32 = 0.2;
/// Flops d'une ligne à chaque mesure, en moyenne, au moins : pendant le calcul, puis au contrôle final.
const LEAST: [f64; 2] = [0.3, 1.0];
/// Une décision plus rare n'est pas écrite.
const WRITTEN: f32 = 1e-7;
/// Pas de fréquence d'un fichier.
const LEVELS: f32 = 200.0;

/// Écart entre deux calculs indépendants, par nœud : la plus grande différence de fréquence d'une action,
/// toutes mains d'arrivée confondues, en part de 1.
type Drift = Vec<f32>;

pub struct Solved {
    /// Gain moyen de chaque place.
    pub values: Vec<f64>,
    /// Ce que la pire place gagnerait en plus en répondant parfaitement : au moins, au plus (`bounds`).
    pub gap: [f64; 2],
    pub drift: Drift,
    /// Probabilité d'arriver à chaque nœud, 0 sous `WRITTEN`.
    pub odds: Vec<f32>,
    /// Part des coups qui, d'ici, finissent sur un flop dont la valeur n'est qu'estimée.
    pub guessed: Vec<f32>,
    pub lines: usize,
    pub flops: usize,
    pub noise: f64,
    pub seconds: f64,
}

/// Itère, et recalcule la valeur des flops d'après la stratégie moyenne : souvent au début, puis de moins en moins,
/// comme elle bouge.
pub fn learn(f: &mut Field, price: &mut Pricer, rounds: u32) {
    let mut next = f.rounds;
    for _ in 0..rounds {
        if f.rounds >= next {
            f.settle();
            price.run(f, LENT, MARGIN);
            f.resume();
            next += (f.rounds / 30).max(3);
        }
        f.iterate();
    }
    f.settle();
}

/// Part gardée des mesures d'avant quand une nouvelle arrive, avec des ranges plus proches des bonnes.
const KEEP: f64 = 0.7;

/// Lignes qui comptent, avec les ranges de `play`.
fn lines(f: &mut Field, price: &mut Pricer) -> Vec<Spot> {
    price.run(f, LENT, MARGIN);
    f.look();
    let mut list = spots(f, MEASURED, MARGIN);
    list.retain(|s| s.stake >= MEASURED * s.pot as f32);
    list
}

/// Mesure ces lignes sur de vrais flops et corrige la table. Rend le nombre de flops.
fn check(f: &mut Field, price: &mut Pricer, flops: usize, seed: u64, threads: usize) -> usize {
    let list = lines(f, price);
    let counts = shares(&list, flops, LEAST[0], seed);
    let found = measure(f, &list, &counts, threads, seed);
    price.correct(f, &list, found, KEEP);
    counts.iter().sum()
}

/// Dernière mesure : deux lots de flops qui n'ont servi à rien avant.
pub struct Last {
    pub lines: usize,
    pub flops: usize,
    /// Erreur type moyenne de la valeur d'une main, en part du pot, pour un lot.
    pub noise: f64,
    pub gap: [f64; 2],
}

/// Encadre ce que la pire place gagnerait en répondant parfaitement. Chercher la meilleure réponse et la noter sur
/// les mêmes flops compte le hasard pour un gain : c'est trop. La noter sur l'autre lot compte ce que le hasard a
/// fait mal choisir : c'est trop peu. Laisse ensuite dans la table l'EV tirée de toutes les mesures, celles de
/// `price` comprises.
pub fn bounds(f: &mut Field, price: &mut Pricer, flops: usize, seed: u64, threads: usize) -> Last {
    let list = lines(f, price);
    let counts = shares(&list, flops / 2, LEAST[1], seed);
    let found = [0, 1].map(|k| measure(f, &list, &counts, threads, seed ^ (k << 40)));
    let (mut errors, mut weight) = (0.0, 0.0);
    for (s, m) in list.iter().zip(&found[0]) {
        errors += s.odds as f64 * m.noise();
        weight += s.odds as f64;
    }
    let load = |f: &mut Field, k: usize| {
        let mut fresh = Pricer::new(None);
        fresh.run(f, LENT, MARGIN);
        fresh.correct(f, &list, found[k].clone(), 1.0);
    };
    let mut sums = vec![[0.0; 2]; f.players()];
    let mut replies: Vec<Vec<Row>> = vec![];
    for k in [0, 1, 0] {
        load(f, k);
        if let Some(reply) = replies.last() {
            let gain: Vec<f64> = f.against(reply);
            sums.iter_mut().zip(gain).for_each(|(s, g)| s[0] += g / 2.0);
        }
        if replies.len() < 2 {
            let gain = f.gaps();
            sums.iter_mut().zip(gain).for_each(|(s, g)| s[1] += g[1] / 2.0);
        }
        replies.push(f.reply.clone());
    }
    price.run(f, LENT, MARGIN);
    for k in found {
        price.correct(f, &list, k, 1.0);
    }
    let worst = sums.into_iter().max_by(|a, b| (a[0] + a[1]).total_cmp(&(b[0] + b[1]))).unwrap();
    // Répondre comme avant ne coûte rien : le gain ne descend pas sous zéro.
    let gap = worst.map(|x| x.max(0.0));
    Last {
        lines: list.len(),
        flops: 2 * counts.iter().sum::<usize>(),
        noise: errors / f64::max(weight, 1e-30),
        gap,
    }
}

/// Mesure et reprend l'apprentissage, `turns` fois : la valeur d'un flop change avec les ranges, et une seule mesure
/// vieillit dès qu'elles bougent. Rend le nombre de flops.
fn settle(
    f: &mut Field,
    price: &mut Pricer,
    plan: &Plan,
    turns: usize,
    k: u64,
    threads: usize,
) -> usize {
    (0..turns as u64)
        .map(|turn| {
            let flops = plan.flops / (3 * plan.turns);
            let used = check(f, price, flops, plan.seed ^ (k << 56) ^ (turn << 48), threads);
            learn(f, price, plan.rounds[1]);
            used
        })
        .sum()
}

/// Un écart au-dessus de `WANTED`, en grosses blindes, fait reprendre le calcul, `AGAIN` fois au plus ; chaque contrôle
/// a ses propres flops. Même valeur que `QUALITY.gap`, dans `src/strategy/range-library.ts`.
const WANTED: f64 = 0.02;
const AGAIN: u64 = 3;

/// Itérations avant le premier oubli (`Field::fade`) ; les suivants, chaque fois que leur nombre double.
const START: u32 = 30;

/// Deux calculs indépendants, chacun avec son réseau et ses flops, donnent la stabilité. Leur moyenne sert de départ à
/// un troisième, avec les deux réseaux et toutes les mesures : c'est lui qu'on publie, et `bounds` le contrôle, quitte à
/// reprendre.
pub fn solve<'a>(f: &mut Field<'a>, plan: &Plan, threads: usize) -> Solved {
    let started = Instant::now();
    let mut twin = Field::new(f.ring, f.cards);
    let half = threads.div_ceil(2);
    let draft = |f: &mut Field, k: usize| {
        let mut price = Pricer::new(Some(k));
        let mut next = START;
        while 2 * next <= plan.rounds[0] {
            learn(f, &mut price, next - f.rounds);
            f.fade();
            next *= 2;
        }
        learn(f, &mut price, plan.rounds[0] - f.rounds);
        let used = settle(f, &mut price, plan, plan.turns, k as u64 + 1, half);
        (price, used)
    };
    let (a, b) = thread::scope(|s| {
        let other = s.spawn(|| draft(&mut twin, 1));
        (draft(f, 0), other.join().unwrap())
    });
    let (x, y) = (f.play.clone(), twin.play.clone());
    f.blend(&twin);
    let mut price = Pricer::both(a.0, b.0);
    learn(f, &mut price, plan.rounds[1]);
    let half = plan.turns.div_ceil(2);
    let mut flops = a.1 + b.1 + settle(f, &mut price, plan, half, 3, threads);
    let mut control = |f: &mut Field, price: &mut Pricer, k: u64| {
        let last = bounds(f, price, plan.flops / 3, plan.seed ^ (k << 56), threads);
        flops += last.flops;
        last
    };
    let mut last = control(f, &mut price, 4);
    let mut more = 0;
    for again in 0..AGAIN {
        if last.gap[0] + last.gap[1] <= 2.0 * WANTED {
            break;
        }
        more += settle(f, &mut price, plan, half, 5 + 2 * again, threads);
        last = control(f, &mut price, 6 + 2 * again);
    }
    let values = f.gaps().iter().map(|g| g[0]).collect();
    let (odds, drift) = compare(f, &x, &y);
    Solved {
        values,
        gap: last.gap,
        drift,
        guessed: guessed(f),
        odds,
        lines: last.lines,
        flops: flops + more,
        noise: last.noise,
        seconds: started.elapsed().as_secs_f64(),
    }
}

pub fn compare(f: &Field, x: &[Row], y: &[Row]) -> (Vec<f32>, Drift) {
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
    /// Plus grand gain d'une place qui répondrait parfaitement, en grosses blindes : milieu de l'encadrement.
    pub gap: f64,
    /// Écart moyen entre deux calculs, pondéré par la probabilité d'arriver, sur les décisions courantes.
    pub drift: f64,
    /// Plus grande fréquence où des as arrivés à une décision se couchent, sauf là où c'est juste : juste avant les
    /// places payées, face à trois tapis dont le dernier ne peut être que deux as.
    pub aces: f32,
    /// Part de mains jouées par chaque place quand tout le monde s'est couché avant elle.
    pub opens: Vec<f32>,
    /// Vrai si ces parts grandissent jusqu'au bouton, à un point près.
    pub widens: bool,
}

pub fn checks(f: &Field, s: &Solved) -> Checks {
    let gap = (s.gap[0] + s.gap[1]) / 2.0;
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
        let Node::Act { player, kids, .. } = &f.ring.tree.nodes[id] else { return };
        // L'exception demande les trois à la fois : plusieurs places payées, trois adversaires à tapis, et aucune
        // action qui rapporte plus que se coucher.
        let paid = f.ring.config.prizes.as_ref().is_some_and(|p| p.places.len() > 1);
        let shut = (1..kids.len()).all(|a| f.gains[f.at[id] + a].0[0] < f.gains[f.at[id]].0[0]);
        let right = paid && shut && f.ring.jams(id) >= 3;
        // Là où les as n'arrivent pas, leur réponse ne veut rien dire.
        if f.ring.moves[id][0] == Act::Fold && reach[*player].0[0] > 0.01 && !right {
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
            place[*id] = count;
            count += 1;
        }
    }
    let parts = groups.iter().map(|list| chunk(f, s, list, &place)).collect();
    let mut head = String::new();
    let list = |x: &[f64]| x.iter().map(|v| format!("{v:.4}")).collect::<Vec<_>>().join(",");
    write!(
        head,
        "{{\"id\":\"{}\",\"format\":\"{}\",\"players\":{players},\"stack\":{},{}\"starts\":{starts:?},\"nodes\":{count},\
         \"gap\":{:.5},\"between\":[{}],\"drift\":{:.4},\"aces\":{:.4},\"widens\":{},\"opens\":[{}],\"values\":[{}],\
         \"lines\":{},\"flops\":{},\"noise\":{:.4},\"seconds\":{:.0}}}",
        entry.id(),
        entry.format,
        entry.bb * 100,
        entry.prize().map_or(String::new(), |x| format!("\"prize\":{:.0},", x * 100.0)),
        c.gap,
        list(&s.gap),
        c.drift,
        c.aces,
        c.widens,
        list(&c.opens.iter().map(|x| *x as f64).collect::<Vec<_>>()),
        list(&s.values),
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
    use crate::ring::Ring;
    use crate::showdowns::Showdowns;

    /// Un spin court, résolu sur peu de flops : assez pour contrôler la forme d'une table, pas ses fréquences.
    #[test]
    fn a_small_table_holds_together() {
        let entry = Entry { format: "spin", players: 3, bb: 6 };
        let (cards, ring) = (Showdowns::rough(), Ring::new(entry.config()));
        let mut f = Field::new(&ring, &cards);
        let s = solve(&mut f, &Plan { rounds: [300, 100], turns: 2, flops: 100, seed: 1 }, 2);
        // Ce qu'une place gagne, les autres le perdent, à un centième de blinde chacune : les cartes des
        // joueurs couchés ne sont pas retirées (0,018 bb à trois avec les équités complètes). Et aucune ne
        // gagne beaucoup à dévier.
        assert!(s.values.iter().sum::<f64>().abs() < 0.03, "{:?}", s.values);
        assert!(s.gap[0] <= s.gap[1] && s.gap[0] + s.gap[1] < 0.04, "{:?}", s.gap);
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

    /// Une place à qui l'arbre ne laisse que se coucher y perdrait ses as : ce n'est pas une décision.
    #[test]
    fn every_decision_leaves_a_choice() {
        for e in entries().iter().filter(|e| [20, 25, 100].contains(&e.bb)) {
            let ring = Ring::new(e.config());
            for (node, moves) in ring.tree.nodes.iter().zip(&ring.moves) {
                assert!(matches!(node, Node::End(_)) || moves.len() > 1, "{}", e.id());
            }
        }
    }

    #[test]
    fn jams_are_counted_when_everyone_else_folds() {
        let e = entries().into_iter().find(|e| e.id() == "sng-4-10").unwrap();
        let ring = Ring::new(e.config());
        let cards = Showdowns::rough();
        let f = Field::new(&ring, &cards);
        let count = |line: &[Act]| ring.jams(f.follow(line).unwrap());
        assert_eq!(count(&[]), 0);
        assert_eq!(count(&[Act::To(210)]), 0);
        assert_eq!(count(&[Act::To(1000), Act::Call]), 2);
        assert_eq!(count(&[Act::To(1000), Act::Call, Act::Call]), 3);
        assert_eq!(count(&[Act::To(210), Act::To(1000), Act::Fold, Act::Call]), 2);
    }
}

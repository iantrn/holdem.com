//! Coups à plus de deux joueurs : équité par tirages contre plusieurs ranges, et résolution d'une rue à
//! deux ou trois joueurs par échantillonnage externe, tapis et pots annexes compris.

use crate::cards::{COMBOS, Card, evaluate, evaluate_cards};
use crate::order::sort_by;
use crate::prize::Prizes;
use crate::sampling::{Deal, Node, Rng, Trainer, Tree};
use crate::table::{Act, Hand, MAX, Phase, Setup};

/// Toutes les paires de cartes, dans l'ordre de `combo_index`.
pub fn combos() -> impl Iterator<Item = [Card; 2]> {
    (1..52u8).flat_map(|b| (0..b).map(move |a| [a, b]))
}
fn bits(cards: &[Card]) -> u64 {
    cards.iter().fold(0, |m, c| m | 1 << c)
}

/// Tire des mains selon les poids d'une range.
pub struct Dealer {
    hands: Vec<[Card; 2]>,
    upto: Vec<f32>,
}
impl Dealer {
    pub fn new(weights: &[f32], used: u64) -> Dealer {
        let mut d = Dealer { hands: vec![], upto: vec![] };
        let mut sum = 0.0;
        for (h, w) in combos().zip(weights) {
            if *w > 0.0 && bits(&h) & used == 0 {
                sum += w;
                d.hands.push(h);
                d.upto.push(sum);
            }
        }
        d
    }
    fn draw(&self, rng: &mut Rng) -> [Card; 2] {
        let x = rng.unit() * self.upto.last().unwrap();
        self.hands[self.upto.partition_point(|u| *u <= x).min(self.hands.len() - 1)]
    }
}

/// Une main par range, sans carte commune. Un tirage qui se heurte est refait en entier : la loi des mains
/// reste exacte. `None` si elles ne semblent pas pouvoir coexister.
fn draw_all(from: &[Dealer], used: u64, rng: &mut Rng, out: &mut [[Card; 2]]) -> Option<u64> {
    'again: for _ in 0..2000 {
        let mut taken = used;
        for (d, o) in from.iter().zip(out.iter_mut()) {
            *o = d.draw(rng);
            let b = bits(o);
            if taken & b != 0 {
                continue 'again;
            }
            taken |= b;
        }
        return Some(taken);
    }
    None
}

/// Complète le tableau à cinq cartes.
fn draw_board(board: &[Card], mut used: u64, rng: &mut Rng) -> [Card; 5] {
    let mut out = [0; 5];
    out[..board.len()].copy_from_slice(board);
    for o in &mut out[board.len()..] {
        *o = loop {
            let c = rng.below(52) as Card;
            if used >> c & 1 == 0 {
                break c;
            }
        };
        used |= 1 << *o;
    }
    out
}
fn suits(cards: &[Card]) -> [u32; 4] {
    let mut m = [0; 4];
    cards.iter().for_each(|c| m[(c & 3) as usize] |= 1 << (c >> 2));
    m
}
fn force(board: [u32; 4], h: [Card; 2]) -> u32 {
    let mut m = board;
    h.iter().for_each(|c| m[(c & 3) as usize] |= 1 << (c >> 2));
    evaluate(m)
}

/// Part du pot que gagne chaque main contre une main de chacune des ranges adverses, et nombre de tirages
/// où elle était possible. `NAN` si elle ne l'est jamais.
pub fn odds(
    board: &[Card],
    others: &[&[f32]],
    samples: usize,
    rng: &mut Rng,
) -> Option<(Vec<f32>, Vec<u32>)> {
    let used = bits(board);
    let dealers: Vec<Dealer> = others.iter().map(|w| Dealer::new(w, used)).collect();
    if dealers.iter().any(|d| d.hands.is_empty()) {
        return None;
    }
    let all: Vec<([Card; 2], u64)> = combos().map(|h| (h, bits(&h))).collect();
    let mut won = vec![0.0f32; COMBOS];
    let mut seen = vec![0u32; COMBOS];
    // À la rivière, la force de chaque main ne change pas d'un tirage à l'autre.
    let fixed: Vec<u32> = if board.len() == 5 {
        all.iter().map(|(h, b)| if b & used == 0 { force(suits(board), *h) } else { 0 }).collect()
    } else {
        vec![]
    };
    let mut theirs = vec![[0; 2]; others.len()];
    for _ in 0..samples {
        let taken = draw_all(&dealers, used, rng, &mut theirs)?;
        let full = draw_board(board, taken, rng);
        let taken = taken | bits(&full);
        let table = suits(&full);
        let (mut best, mut count) = (0, 0);
        for h in &theirs {
            let f = force(table, *h);
            if f > best {
                (best, count) = (f, 1);
            } else if f == best {
                count += 1;
            }
        }
        let tie = 1.0 / (count + 1) as f32;
        for (i, (h, b)) in all.iter().enumerate() {
            if b & taken != 0 {
                continue;
            }
            let f = if fixed.is_empty() { force(table, *h) } else { fixed[i] };
            seen[i] += 1;
            won[i] += if f > best {
                1.0
            } else if f == best {
                tie
            } else {
                0.0
            };
        }
    }
    for (w, s) in won.iter_mut().zip(&seen) {
        *w = if *s > 0 { *w / *s as f32 } else { f32::NAN };
    }
    Some((won, seen))
}

/// Tailles proposées sur la rue, en part du pot.
#[derive(Clone, Debug)]
pub struct Menu {
    pub bets: Vec<f64>,
    pub raises: Vec<f64>,
    pub max_raises: usize,
}

/// Groupes de mains par joueur : les mains de même équité jouent pareil.
pub const GROUPS: usize = 48;
/// Joueurs au plus : au-delà, l'arbre et le bruit des tirages dépassent la seconde.
pub const SEATS: usize = 3;
const CODES: usize = SEATS.pow(SEATS as u32);
const MAX_NODES: usize = 20_000;
/// Tirages qui classent les mains par équité avant le calcul.
const SAMPLES: usize = 800;

/// Une rue à deux ou trois joueurs. Après elle, plus personne ne mise : les cartes tombent jusqu'à
/// l'abattage.
pub struct Street {
    pub tree: Tree,
    /// Main de poker à chaque nœud, et actions proposées.
    pub hands: Vec<Hand>,
    pub moves: Vec<Vec<Act>>,
    /// Places encore dans le coup au début de la rue.
    pub seats: Vec<usize>,
    board: Vec<Card>,
    dealers: Vec<Dealer>,
    /// Groupe de chaque main, par joueur, et nombre de groupes.
    groups: Vec<Vec<u16>>,
    count: usize,
    /// Gain de chacun à chaque fin, selon le classement des mains.
    gains: Vec<[[f32; SEATS]; CODES]>,
    pub trainer: Trainer,
    pub deals: u32,
}

struct Dealt<'a> {
    street: &'a Street,
    groups: [usize; SEATS],
    code: usize,
}
impl Deal for Dealt<'_> {
    fn group(&self, _: usize, player: usize) -> usize {
        self.groups[player]
    }
    fn payoff(&self, end: usize, player: usize) -> f32 {
        self.street.gains[end][self.code][player]
    }
}

/// Actions proposées à un point du coup. `played` : action réellement jouée ici, toujours proposée.
fn options(h: &Hand, menu: &Menu, played: Option<Act>) -> Vec<Act> {
    let Some(l) = h.legal() else { return vec![] };
    let mut out = vec![if l.check { Act::Check } else { Act::Fold }];
    if !l.check {
        out.push(Act::Call);
    }
    if let Some((low, high)) = l.raise.filter(|_| h.raises < menu.max_raises) {
        let sizes = if h.raises == 0 { &menu.bets } else { &menu.raises };
        let pot = (h.pot() + l.call) as f64;
        let mut list: Vec<i64> = sizes
            .iter()
            .map(|f| {
                let to = ((h.current as f64 + f * pot).round() as i64).max(low);
                // Une mise qui engage presque tout le tapis devient un tapis.
                if to as f64 >= 0.67 * high as f64 { high } else { to }
            })
            .collect();
        sort_by(&mut list, |x| *x as f64);
        list.dedup();
        out.extend(list.into_iter().map(Act::To));
    }
    if let Some(p) = played.filter(|p| !out.contains(p)) {
        // Le montant réel remplace le plus proche.
        let gap = |a: &Act| match (a, p) {
            (Act::To(x), Act::To(y)) => (*x as f64 / y as f64).ln().abs(),
            _ => f64::INFINITY,
        };
        let near = (0..out.len()).min_by(|a, b| gap(&out[*a]).total_cmp(&gap(&out[*b])));
        match near.filter(|i| gap(&out[*i]).is_finite()) {
            Some(i) => out[i] = p,
            None => out.push(p),
        }
        sort_by(&mut out[1..], |a| if let Act::To(x) = a { *x as f64 } else { 0.0 });
    }
    out
}

impl Street {
    /// `start` : le coup au début de la rue. `ranges` : poids par paire de cartes de chaque place encore
    /// dans le coup, dans l'ordre des places. `line` : actions déjà jouées sur la rue.
    pub fn new(
        start: Hand,
        board: &[Card],
        ranges: &[&[f32]],
        menu: &Menu,
        line: &[Act],
        prizes: Option<&Prizes>,
        seed: u64,
    ) -> Result<Street, String> {
        Street::grouped(start, board, ranges, menu, line, prizes, (seed, GROUPS))
    }

    /// La même, avec un autre nombre de groupes de mains. `COMBOS` : chaque main joue pour elle-même.
    pub fn grouped(
        start: Hand,
        board: &[Card],
        ranges: &[&[f32]],
        menu: &Menu,
        line: &[Act],
        prizes: Option<&Prizes>,
        (seed, count): (u64, usize),
    ) -> Result<Street, String> {
        let seats: Vec<usize> = start.alive().collect();
        if !(2..=SEATS).contains(&seats.len()) || seats.len() != ranges.len() {
            return Err("Ce calcul demande deux ou trois joueurs.".into());
        }
        let used = bits(board);
        let dealers: Vec<Dealer> = ranges.iter().map(|w| Dealer::new(w, used)).collect();
        if dealers.iter().any(|d| d.hands.is_empty()) {
            return Err("Une range est vide sur ce tableau.".into());
        }
        let mut rng = Rng::new(seed);
        let mut groups = vec![];
        for p in 0..seats.len() {
            let others: Vec<&[f32]> =
                (0..seats.len()).filter(|q| *q != p).map(|q| ranges[q]).collect();
            let (share, _) = odds(board, &others, SAMPLES, &mut rng)
                .ok_or("Ces ranges ne peuvent pas exister ensemble.")?;
            let key: Vec<f64> = if board.len() == 5 {
                // Le tableau est complet : les mains de même force se valent, sans bruit de tirage.
                let table = suits(board);
                let force = combos().map(|h| force(table, h));
                force
                    .zip(&share)
                    .map(|(f, s)| if s.is_nan() { f64::NAN } else { f as f64 })
                    .collect()
            } else {
                share.iter().map(|s| *s as f64).collect()
            };
            groups.push(if count == COMBOS {
                (0..COMBOS as u16).collect()
            } else {
                quantiles(&key, ranges[p], count)
            });
        }
        let mut s = Street {
            tree: Tree::default(),
            hands: vec![],
            moves: vec![],
            board: board.to_vec(),
            dealers,
            groups,
            count,
            gains: vec![],
            trainer: Trainer::new(&Tree::default(), seats.len(), seed),
            seats,
            deals: 0,
        };
        s.add(start, menu, Some(line), &start, prizes)?;
        s.trainer = Trainer::new(&s.tree, s.seats.len(), seed);
        Ok(s)
    }

    fn add(
        &mut self,
        h: Hand,
        menu: &Menu,
        line: Option<&[Act]>,
        start: &Hand,
        prizes: Option<&Prizes>,
    ) -> Result<usize, String> {
        if self.hands.len() > MAX_NODES {
            return Err("Arbre trop grand : retirez des tailles de mise.".into());
        }
        self.hands.push(h);
        if h.phase != Phase::Betting {
            self.moves.push(vec![]);
            self.gains.push(gains(h, &self.seats, start, prizes)?);
            return Ok(self.tree.end());
        }
        let played = line.and_then(|l| l.first().copied());
        let moves = options(&h, menu, played);
        let me = self.seats.iter().position(|s| *s == h.to_act).unwrap();
        let id = self.tree.act(me, moves.len(), self.count);
        self.moves.push(moves.clone());
        for (a, m) in moves.iter().enumerate() {
            let mut next = h;
            next.act(*m)?;
            let rest = line.filter(|_| played == Some(*m)).map(|l| &l[1..]);
            let kid = self.add(next, menu, rest, start, prizes)?;
            self.tree.link(id, a, kid);
        }
        Ok(id)
    }

    /// Joue `count` donnes. Au milieu du calcul, les premières comptent moins.
    pub fn step(&mut self, count: u32) -> Result<(), String> {
        let n = self.seats.len();
        let mut trainer =
            std::mem::replace(&mut self.trainer, Trainer::new(&Tree::default(), n, 1));
        let used = bits(&self.board);
        let mut hands = [[0; 2]; SEATS];
        for _ in 0..count {
            let Some(taken) = draw_all(&self.dealers, used, &mut trainer.rng, &mut hands[..n])
            else {
                self.trainer = trainer;
                return Err("Ces ranges ne peuvent pas exister ensemble.".into());
            };
            let table = suits(&draw_board(&self.board, taken, &mut trainer.rng));
            let mut groups = [0; SEATS];
            let mut forces = [0; SEATS];
            for p in 0..n {
                let [a, b] = hands[p].map(usize::from);
                groups[p] = self.groups[p][b * (b - 1) / 2 + a] as usize;
                forces[p] = force(table, hands[p]);
            }
            let dealt = Dealt { street: self, groups, code: code(&forces[..n]) };
            trainer.learn(&self.tree, &dealt, 0..n);
        }
        // Pondération linéaire par paquets de même taille.
        self.deals += count;
        let k = self.deals as f32 / count.max(1) as f32;
        trainer.discount(k / (k + 1.0), k / (k + 1.0));
        self.trainer = trainer;
        Ok(())
    }

    /// Nœud atteint par une suite de rangs d'action.
    pub fn follow(&self, path: &[usize]) -> Option<usize> {
        path.iter().try_fold(0, |id, a| match &self.tree.nodes[id] {
            Node::Act { kids, .. } => kids.get(*a).map(|k| *k as usize),
            Node::End(_) => None,
        })
    }

    /// Joueur qui parle (rang parmi `seats`) et fréquence de chaque action, une ligne par action et une
    /// colonne par paire de cartes.
    pub fn look(&self, id: usize) -> Option<(usize, Vec<f32>)> {
        let Node::Act { player, kids, .. } = &self.tree.nodes[id] else { return None };
        let by_group: Vec<Vec<f32>> =
            (0..self.count).map(|g| self.trainer.strategy(&self.tree, id, g)).collect();
        let row = |a: usize| self.groups[*player].iter().map(move |g| (*g, a));
        let out = (0..kids.len()).flat_map(row).map(|(g, a)| by_group[g as usize][a]).collect();
        Some((*player, out))
    }
}

/// Classement des mains en base `SEATS` : pour chacun, combien d'adversaires il bat.
fn code(forces: &[u32]) -> usize {
    let below = |f: &u32| forces.iter().filter(|x| *x < f).count();
    forces.iter().rev().fold(0, |c, f| c * SEATS + below(f))
}

/// Gain de chacun à la fin `h`, pour chaque classement possible, compté depuis `start`.
fn gains(
    h: Hand,
    seats: &[usize],
    start: &Hand,
    prizes: Option<&Prizes>,
) -> Result<[[f32; SEATS]; CODES], String> {
    let mut end = h;
    if end.phase == Phase::Deal {
        end.phase = Phase::Runout;
    }
    let mut out = [[0.0; SEATS]; CODES];
    for (c, row) in out.iter_mut().enumerate().take(SEATS.pow(seats.len() as u32)) {
        let mut forces = [0; MAX];
        let mut rest = c;
        for s in seats {
            forces[*s] = 1 + (rest % SEATS) as u32;
            rest /= SEATS;
        }
        let end = end.settle(&forces)?;
        let after = prizes.map(|p| p.after(&start.setup, &end, &forces));
        for (o, s) in row.iter_mut().zip(seats) {
            *o = match &after {
                Some(v) => v[*s] as f32,
                None => (end.stacks[*s] - start.stacks[*s]) as f32,
            };
        }
    }
    Ok(out)
}

/// Range les mains en groupes de même poids, de la plus faible à la plus forte. À égalité, même groupe.
fn quantiles(key: &[f64], weights: &[f32], count: usize) -> Vec<u16> {
    let mut order: Vec<usize> = (0..key.len()).filter(|i| !key[*i].is_nan()).collect();
    sort_by(&mut order, |i| key[*i]);
    let total: f32 = order.iter().map(|i| weights[*i]).sum();
    let mut out = vec![0; key.len()];
    let mut below = 0.0;
    for tied in order.chunk_by(|a, b| key[*a] == key[*b]) {
        let weight: f32 = tied.iter().map(|i| weights[*i]).sum();
        let middle = (below + weight / 2.0) / total;
        let group = ((middle * count as f32) as usize).min(count - 1) as u16;
        tied.iter().for_each(|i| out[*i] = group);
        below += weight;
    }
    out
}

/// Partage un coup terminé, cartes en main. `hands` : cartes de chaque place encore dans le coup.
pub fn finish(
    h: &Hand,
    board: &[Card],
    hands: &[Option<[Card; 2]>; MAX],
) -> Result<[u32; MAX], String> {
    let mut forces = [0; MAX];
    if h.phase == Phase::Won {
        return Ok(forces);
    }
    if board.len() != 5 {
        return Err("L'abattage demande cinq cartes au tableau.".into());
    }
    for i in h.alive() {
        let cards = hands[i].ok_or("Indiquez les cartes de chaque joueur à l'abattage.")?;
        forces[i] = evaluate_cards(board.iter().copied().chain(cards));
    }
    Ok(forces)
}

/// Rejoue une suite d'actions depuis la donne. Les rues s'enchaînent d'elles-mêmes.
pub fn replay(setup: Setup, line: &[Act]) -> Result<Hand, String> {
    let mut h = Hand::new(setup)?;
    for a in line {
        if h.phase == Phase::Deal {
            h.next_street()?;
        }
        h.act(*a)?;
    }
    Ok(h)
}

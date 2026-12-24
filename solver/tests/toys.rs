//! Jeux dont la solution est connue : poker de Kuhn (valeur -1/18) et Leduc (écart qui tend vers 0).

use solver::sampling::{Deal, Node, Trainer, Tree, matching};
use solver::solve::{Mode, discounts};

/// Fin de coup : mises de chacun, et le joueur couché s'il y en a un.
type End = ([f32; 2], Option<usize>);

struct Toy {
    tree: Tree,
    ends: Vec<End>,
    /// Tour de mise de chaque nœud.
    round: Vec<usize>,
    /// Cartes de chacun, puis carte commune.
    deals: Vec<[usize; 3]>,
    ranks: usize,
}

struct Dealt<'a>(&'a Toy, [usize; 3]);
impl Deal for Dealt<'_> {
    fn group(&self, node: usize, player: usize) -> usize {
        let own = self.1[player];
        if self.0.round[node] == 0 { own } else { (1 + self.1[2]) * self.0.ranks + own }
    }
    fn payoff(&self, end: usize, player: usize) -> f32 {
        let (put, folded) = &self.0.ends[end];
        let other = 1 - player;
        let force = |p: usize| {
            let pair = self.1[p] == self.1[2] && self.0.ranks == 3 && self.0.deals.len() > 6;
            self.1[p] + if pair { 10 } else { 0 }
        };
        let wins = match folded {
            Some(f) => *f == other,
            None if force(player) == force(other) => return 0.0,
            None => force(player) > force(other),
        };
        if wins { put[other] } else { -put[player] }
    }
}

impl Toy {
    /// Mises fixes `bets` par tour, `raises` mises au plus par tour.
    fn new(bets: &[f32], raises: usize, deals: Vec<[usize; 3]>) -> Toy {
        let mut t = Toy { tree: Tree::default(), ends: vec![], round: vec![], deals, ranks: 3 };
        t.add(bets, raises, 0, 0, [1.0; 2], 0, false);
        t
    }
    #[allow(clippy::too_many_arguments)]
    fn add(
        &mut self,
        bets: &[f32],
        limit: usize,
        round: usize,
        player: usize,
        put: [f32; 2],
        raises: usize,
        checked: bool,
    ) -> usize {
        let owed = put[1 - player] - put[player];
        let open = raises < limit;
        // Se coucher (s'il y a une mise), suivre ou parole, miser ou relancer.
        let moves = (owed > 0.0) as usize + 1 + open as usize;
        let id = self.tree.act(player, moves, if round == 0 { 3 } else { 12 });
        self.round.push(round);
        let mut a = 0;
        if owed > 0.0 {
            let end = self.finish(put, Some(player));
            self.tree.link(id, a, end);
            a += 1;
        }
        let mut called = put;
        called[player] = put[1 - player];
        let next = if owed > 0.0 || checked {
            if round + 1 == bets.len() {
                self.finish(called, None)
            } else {
                self.add(bets, limit, round + 1, 0, called, 0, false)
            }
        } else {
            self.add(bets, limit, round, 1 - player, called, raises, true)
        };
        self.tree.link(id, a, next);
        if open {
            called[player] += bets[round];
            let next = self.add(bets, limit, round, 1 - player, called, raises + 1, false);
            self.tree.link(id, a + 1, next);
        }
        id
    }
    fn finish(&mut self, put: [f32; 2], folded: Option<usize>) -> usize {
        self.ends.push((put, folded));
        self.round.push(9);
        self.tree.end()
    }
    fn kuhn() -> Toy {
        let deals = (0..3).flat_map(|a| (0..3).filter(move |b| *b != a).map(move |b| [a, b, 9]));
        Toy::new(&[1.0], 1, deals.collect())
    }
    /// Six cartes, deux de chaque hauteur ; une mise de 2 puis de 4, deux mises par tour au plus.
    fn leduc() -> Toy {
        let mut deals = vec![];
        for a in 0..6 {
            for b in (0..6).filter(|b| *b != a) {
                for c in (0..6).filter(|c| *c != a && *c != b) {
                    deals.push([a / 2, b / 2, c / 2]);
                }
            }
        }
        Toy::new(&[2.0, 4.0], 2, deals)
    }

    /// Gain de `me` : contre la moyenne adverse, avec sa propre moyenne ou sa meilleure réponse.
    fn value(&self, t: &Trainer, id: usize, me: usize, best: bool, hands: &[(usize, f64)]) -> f64 {
        match &self.tree.nodes[id] {
            Node::End(e) => hands
                .iter()
                .map(|(d, w)| w * Dealt(self, self.deals[*d]).payoff(*e, me) as f64)
                .sum(),
            Node::Act { player, kids, .. } => {
                let group = |d: usize| Dealt(self, self.deals[d]).group(id, *player);
                let after = |a: usize, set: &[(usize, f64)]| {
                    let next: Vec<(usize, f64)> = set
                        .iter()
                        .map(|(d, w)| (*d, w * t.strategy(&self.tree, id, group(*d))[a] as f64))
                        .collect();
                    self.value(t, kids[a] as usize, me, best, &next)
                };
                if *player != me || !best {
                    return (0..kids.len()).map(|a| after(a, hands)).sum();
                }
                (0..12)
                    .map(|g| {
                        let set: Vec<_> =
                            hands.iter().copied().filter(|h| group(h.0) == g).collect();
                        if set.is_empty() {
                            return 0.0;
                        }
                        kids.iter()
                            .map(|k| self.value(t, *k as usize, me, best, &set))
                            .fold(f64::NEG_INFINITY, f64::max)
                    })
                    .sum()
            }
        }
    }
    fn all(&self) -> Vec<(usize, f64)> {
        (0..self.deals.len()).map(|d| (d, 1.0 / self.deals.len() as f64)).collect()
    }
    fn first(&self, t: &Trainer) -> f64 {
        self.value(t, 0, 0, false, &self.all())
    }
    fn gap(&self, t: &Trainer) -> f64 {
        (0..2).map(|p| self.value(t, 0, p, true, &self.all())).sum::<f64>() / 2.0
    }

    /// Une itération de DCFR sur toutes les donnes, avec les réglages du solveur.
    fn sweep(&self, t: &mut Trainer, iteration: u32) {
        let [up, down, keep] = discounts(Mode::Learn(iteration), true);
        for me in 0..2 {
            let mut add = vec![0.0; t.regret.len()];
            let mut played = vec![0.0; t.regret.len()];
            for d in &self.deals {
                self.exact(t, &Dealt(self, *d), 0, me, [1.0; 2], &mut add, &mut played);
            }
            for ((r, a), id) in t.regret.iter_mut().zip(&add).zip(self.owners()) {
                if id == me {
                    *r = *r * if *r > 0.0 { up } else { down } + a;
                }
            }
            for ((s, a), id) in t.average.iter_mut().zip(&played).zip(self.owners()) {
                if id != me {
                    *s = *s * keep + a;
                }
            }
        }
    }
    /// Joueur à qui appartient chaque case.
    fn owners(&self) -> impl Iterator<Item = usize> + '_ {
        self.tree.nodes.iter().enumerate().flat_map(|(id, n)| match n {
            Node::Act { player, kids, .. } => {
                vec![*player; kids.len() * if self.round[id] == 0 { 3 } else { 12 }]
            }
            Node::End(_) => vec![],
        })
    }
    #[allow(clippy::too_many_arguments)]
    fn exact(
        &self,
        t: &Trainer,
        deal: &Dealt,
        id: usize,
        me: usize,
        reach: [f32; 2],
        add: &mut [f32],
        played: &mut [f32],
    ) -> f32 {
        match &self.tree.nodes[id] {
            Node::End(e) => deal.payoff(*e, me) * reach[1 - me],
            Node::Act { player, kids, first } => {
                let n = kids.len();
                let at = first + deal.group(id, *player) * n;
                let mut play = vec![0.0; n];
                matching(&t.regret[at..at + n], &mut play);
                let mut gains = vec![0.0; n];
                for a in 0..n {
                    let mut next = reach;
                    next[*player] *= play[a];
                    gains[a] = self.exact(t, deal, kids[a] as usize, me, next, add, played);
                }
                if *player != me {
                    (0..n).for_each(|a| played[at + a] += reach[*player] * play[a]);
                    return gains.iter().sum();
                }
                let mean: f32 = gains.iter().zip(&play).map(|(g, p)| g * p).sum();
                (0..n).for_each(|a| add[at + a] += gains[a] - mean);
                mean
            }
        }
    }
}

#[test]
fn kuhn_value_is_minus_one_eighteenth() {
    let toy = Toy::kuhn();
    let mut t = Trainer::new(&toy.tree, 2, 1);
    for i in 1..=2000 {
        toy.sweep(&mut t, i);
    }
    let (v, gap) = (toy.first(&t), toy.gap(&t));
    assert!((v + 1.0 / 18.0).abs() < 1e-3 && gap < 1e-3, "DCFR : {v} {gap}");

    let mut t = Trainer::new(&toy.tree, 2, 1);
    for _ in 0..2_000_000 {
        let d = toy.deals[t.rng.below(6)];
        t.learn(&toy.tree, &Dealt(&toy, d), 0..2);
    }
    let (v, gap) = (toy.first(&t), toy.gap(&t));
    assert!((v + 1.0 / 18.0).abs() < 4e-3 && gap < 5e-3, "échantillonnage : {v} {gap}");
}

#[test]
fn leduc_gap_goes_to_zero() {
    let toy = Toy::leduc();
    assert_eq!(toy.deals.len(), 120);
    let mut t = Trainer::new(&toy.tree, 2, 1);
    let mut gaps = vec![];
    for i in 1..=1000 {
        toy.sweep(&mut t, i);
        if [10, 100, 1000].contains(&i) {
            gaps.push(toy.gap(&t));
        }
    }
    assert!(gaps[1] < gaps[0] / 5.0 && gaps[2] < gaps[1] / 5.0 && gaps[2] < 2e-3, "{gaps:?}");
    // Valeur publiée du premier joueur : environ -0,086 jeton.
    let v = toy.first(&t);
    assert!((v + 0.0856).abs() < 2e-3, "{v}");

    let mut t = Trainer::new(&toy.tree, 2, 3);
    let mut gaps = vec![];
    for i in 1..=3_000_000 {
        let d = toy.deals[t.rng.below(120)];
        t.learn(&toy.tree, &Dealt(&toy, d), 0..2);
        if [30_000, 300_000, 3_000_000].contains(&i) {
            gaps.push(toy.gap(&t));
        }
    }
    assert!(gaps[1] < gaps[0] / 2.0 && gaps[2] < gaps[1] / 2.0 && gaps[2] < 0.05, "{gaps:?}");
}

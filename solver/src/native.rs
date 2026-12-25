//! Conduite sur un ordinateur : un fil par cœur, les branches réparties entre eux.

use crate::cards::Card;
use crate::game::Game;
use crate::solve::{
    Branch, Layer, Mode, Slots, View, collect, conclude, keep_trunk_values, look_branch,
    look_trunk, mean, respond,
};
use crate::tree::Kind;
use std::thread;

pub struct Solver {
    pub game: Game,
    trunk: Layer,
    /// Un groupe de branches par fil.
    groups: Vec<Vec<Branch>>,
    iterations: u32,
}

impl Solver {
    pub fn new(game: Game, threads: usize) -> Solver {
        let mut groups: Vec<Vec<Branch>> = (0..threads.max(1)).map(|_| vec![]).collect();
        if game.board.len() < 5 {
            let runouts = game.runouts(&game.board);
            let count = groups.len();
            thread::scope(|s| {
                for (k, group) in groups.iter_mut().enumerate() {
                    let (game, runouts) = (&game, &runouts);
                    s.spawn(move || {
                        for r in runouts.iter().skip(k).step_by(count) {
                            group.push(Branch::new(game, &game.board, r.clone()));
                        }
                    });
                }
            });
        }
        Solver { trunk: Layer::trunk(&game), game, groups, iterations: 0 }
    }

    /// Impose une décision de la rue de départ.
    pub fn lock(&mut self, node: usize, strategy: &[f32]) {
        self.trunk.lock(&self.game, node, strategy);
    }

    /// Impose les décisions d'un joueur sur la rue de départ, telles que `other` les joue.
    pub fn lock_from(&mut self, other: &Solver, who: usize) {
        for (id, node) in self.game.tree.nodes.iter().enumerate() {
            if let Kind::Action { player, .. } = &node.kind
                && *player == who
                && node.street == self.game.board.len() - 3
            {
                self.trunk.lock(&self.game, id, &other.trunk.strategy_at(&other.game, id));
            }
        }
    }

    fn pass(&mut self, player: usize, mode: Mode) -> Vec<f32> {
        let game = &self.game;
        let mut scratch = Layer::scratch(game);
        let mut slots = Slots::new(game, player);
        if game.board.len() < 5 {
            collect(game, &mut self.trunk, player, mode, &mut slots, &mut scratch);
            let reach = &slots.reach;
            let size = slots.value.len();
            // Un résultat par branche, additionnés toujours dans le même ordre : les arrondis, donc la
            // solution, ne dépendent pas du nombre de fils.
            let run = |group: &mut Vec<Branch>| {
                let mut scratch = Layer::scratch(game);
                let mut value = vec![0.0; size * group.len()];
                for (b, v) in group.iter_mut().zip(value.chunks_exact_mut(size.max(1))) {
                    respond(game, b, player, mode, reach, v, &mut scratch);
                }
                value
            };
            // Un seul groupe : créer un fil coûterait plus que le calcul d'un petit problème.
            let parts: Vec<Vec<f32>> = if let [only] = &mut self.groups[..] {
                vec![run(only)]
            } else {
                thread::scope(|s| {
                    let work: Vec<_> =
                        self.groups.iter_mut().map(|group| s.spawn(move || run(group))).collect();
                    work.into_iter().map(|w| w.join().expect("fil interrompu")).collect()
                })
            };
            let count: usize = self.groups.iter().map(Vec::len).sum();
            for i in 0..count {
                let part = &parts[i % parts.len()][i / parts.len() * size..][..size];
                slots.value.iter_mut().zip(part).for_each(|(v, x)| *v += x);
            }
        }
        conclude(game, &mut self.trunk, player, mode, &mut slots, &mut scratch)
    }

    pub fn iterate(&mut self) {
        self.iterations += 1;
        for player in 0..2 {
            self.pass(player, Mode::Learn(self.iterations));
        }
    }

    /// Écart à l'équilibre en part du pot : ce que gagnerait en moyenne un adversaire parfait.
    pub fn exploitability(&mut self) -> f64 {
        let pot = self.game.pot as f64;
        let free = self.game.rake.rate == 0.0 && self.game.prizes.is_empty();
        let mut sum = |mode: Mode| -> f64 {
            (0..2)
                .map(|p| {
                    let v = self.pass(p, mode);
                    mean(&self.game, p, &v)
                })
                .sum()
        };
        let best = sum(Mode::Best);
        // Sans prélèvement ni prix de tournoi, les deux joueurs se partagent tout le pot.
        let shared = if free { pot } else { sum(Mode::Average) };
        (best - shared) / 2.0 / pot
    }

    /// Gain moyen de chaque joueur. Garde aussi les gains du tronc pour `look`.
    pub fn values(&mut self) -> [f64; 2] {
        keep_trunk_values(&self.game, &mut self.trunk);
        [0, 1].map(|p| {
            let v = self.pass(p, Mode::Average);
            mean(&self.game, p, &v)
        })
    }

    /// Garde les gains de chaque action du tronc quand celui qui la joue répond ensuite au mieux.
    /// Sa propre stratégie a peu appris après une action qu'elle ne joue presque jamais.
    pub fn best_values(&mut self) {
        keep_trunk_values(&self.game, &mut self.trunk);
        for p in 0..2 {
            self.pass(p, Mode::Best);
        }
    }

    /// Gain de chaque main à la racine, additionné sur les mains adverses et pondéré par elles.
    pub fn by_hand(&mut self, player: usize, mode: Mode) -> Vec<f32> {
        self.pass(player, mode)
    }

    /// Itère jusqu'à l'écart voulu. Rend l'écart atteint et le nombre d'itérations.
    pub fn run(&mut self, target: f64, limit: u32, mut report: impl FnMut(u32, f64)) -> (f64, u32) {
        loop {
            for _ in 0..10.min(limit - self.iterations.min(limit)) {
                self.iterate();
            }
            let gap = self.exploitability();
            report(self.iterations, gap);
            if gap <= target || self.iterations >= limit {
                return (gap, self.iterations);
            }
        }
    }

    /// Vue d'un nœud. Appeler `values` avant.
    pub fn look(&mut self, path: &[usize], streets: &[(Card, Vec<usize>)]) -> Option<View> {
        let (id, reach, view) = look_trunk(&self.game, &self.trunk, path);
        let Some((card, _)) = streets.first() else { return view };
        let branch = self
            .groups
            .iter_mut()
            .flatten()
            .find(|b| b.runout.twins.iter().any(|t| t.0 == *card))?;
        let mut scratch = Layer::scratch(&self.game);
        look_branch(&self.game, branch, id, reach, streets, &mut scratch)?.2
    }
}

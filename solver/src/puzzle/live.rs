//! Résolution d'une rue et de ses suites sur un seul fil, pour les puzzles.
//!
//! Rien ne dépend du temps ni du nombre de cœurs : la même demande donne la même réponse partout.

#[cfg(not(target_arch = "wasm32"))]
use crate::cards::Card;
use crate::game::Game;
#[cfg(not(target_arch = "wasm32"))]
use crate::solve::look_branch;
use crate::solve::{
    Branch, Layer, Mode, Slots, View, Work, collect, conclude, keep_trunk_values, look_trunk, mean,
    respond,
};

pub struct Live {
    pub game: Game,
    trunk: Layer,
    branches: Vec<Branch>,
    slots: [Slots; 2],
    scratch: Work,
    /// Gains d'une branche, avant de les ajouter aux autres.
    part: Vec<f32>,
    pub done: u32,
}

impl Live {
    pub fn new(mut game: Game) -> Live {
        game.wide = true;
        let runouts = if game.board.len() < 5 { game.runouts(&game.board) } else { vec![] };
        let branches = runouts.into_iter().map(|r| Branch::new(&game, &game.board, r)).collect();
        Live {
            trunk: Layer::trunk(&game),
            branches,
            slots: [0, 1].map(|p| Slots::new(&game, p)),
            scratch: Layer::scratch(&game),
            part: vec![],
            game,
            done: 0,
        }
    }

    fn pass(&mut self, player: usize, mode: Mode) -> f64 {
        let Live { game, trunk, branches, slots, scratch, part, .. } = self;
        let slots = &mut slots[player];
        if game.board.len() < 5 {
            collect(game, trunk, player, mode, slots, scratch);
            slots.value.fill(0.0);
            // Chaque branche rend ses gains à part : l'ordre des additions ne change jamais.
            part.resize(slots.value.len(), 0.0);
            for b in branches {
                part.fill(0.0);
                respond(game, b, player, mode, &slots.reach, part, scratch);
                slots.value.iter_mut().zip(part.iter()).for_each(|(v, x)| *v += x);
            }
        }
        let v = conclude(game, trunk, player, mode, slots, scratch);
        mean(game, player, &v)
    }

    pub fn iterate(&mut self, count: u32) {
        for _ in 0..count {
            self.done += 1;
            for player in 0..2 {
                self.pass(player, Mode::Learn(self.done));
            }
        }
    }

    /// Écart à l'équilibre, en part du pot.
    pub fn gap(&mut self) -> f64 {
        let best = self.pass(0, Mode::Best) + self.pass(1, Mode::Best);
        let shared = if self.game.rake.rate == 0.0 {
            self.game.pot as f64
        } else {
            self.pass(0, Mode::Average) + self.pass(1, Mode::Average)
        };
        (best - shared) / 2.0 / self.game.pot as f64
    }

    /// Garde les gains de chaque action, pour `look`, quand celui qui la joue répond ensuite au mieux à la
    /// stratégie adverse. Sa propre stratégie ne suffit pas : après une action qu'elle ne joue presque
    /// jamais, elle a peu appris, et l'action paraîtrait pire qu'elle n'est.
    pub fn values(&mut self) {
        keep_trunk_values(&self.game, &mut self.trunk);
        self.pass(0, Mode::Best);
        self.pass(1, Mode::Best);
    }

    pub fn look(&self, path: &[usize]) -> (usize, [Vec<f32>; 2], Option<View>) {
        look_trunk(&self.game, &self.trunk, path)
    }

    /// Décision après `before`, la carte `card`, puis `path`. Au turn seulement.
    #[cfg(not(target_arch = "wasm32"))]
    pub fn look_after(&mut self, before: &[usize], card: Card, path: &[usize]) -> Option<View> {
        let (chance, reach, _) = self.look(before);
        let Live { game, branches, scratch, .. } = self;
        let branch = branches.iter_mut().find(|b| b.runout.twins.iter().any(|t| t.0 == card))?;
        look_branch(game, branch, chance, reach, &[(card, path.to_vec())], scratch)?.2
    }
}

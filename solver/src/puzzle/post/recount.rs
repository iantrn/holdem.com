//! Contre-calcul d'un puzzle de turn ou de rivière, en natif seulement : une main du héros face à chaque
//! main adverse, une par une, carte par carte. Rien n'est repris des sommes rapides du solveur, seulement
//! la stratégie adverse qu'il a trouvée.

use super::*;

/// Une rue jouée main par main. `reach` : poids de chaque main adverse à ce nœud.
struct Naive<'a> {
    game: &'a Game,
    live: &'a mut Live,
    me: usize,
    hole: [Card; 2],
}

impl Naive<'_> {
    fn free(&self, h: &[Card; 2], board: &[Card]) -> bool {
        !h.iter().any(|c| self.hole.contains(c) || board.contains(c))
    }

    /// Argent gagné au nœud `id` depuis le début de la rue, sommé sur les mains adverses. Le héros joue
    /// ensuite au mieux. `river` : nœud de la carte tombée et cette carte. `path` : actions depuis.
    fn worth(
        &mut self,
        id: usize,
        path: &[usize],
        river: Option<(usize, Card, &[usize])>,
        board: &[Card],
        reach: &[f64],
    ) -> f64 {
        let node = self.game.tree.nodes[id].clone();
        let them = 1 - self.me;
        let rivals = self.game.hands[them].clone();
        let met = |s: &Self, h: &[Card; 2]| s.free(h, board);
        let rake = |total: f64| (self.game.rake.rate as f64 * total).min(self.game.rake.cap as f64);
        let start = self.game.pot as f64;
        let put = node.put.map(|x| x as f64);
        match node.kind {
            Kind::Fold { loser } if loser == self.me => {
                let there: f64 =
                    rivals.iter().zip(reach).filter(|(h, _)| met(self, h)).map(|x| x.1).sum();
                -put[self.me] * there
            }
            Kind::Fold { .. } => {
                let there: f64 =
                    rivals.iter().zip(reach).filter(|(h, _)| met(self, h)).map(|x| x.1).sum();
                (start + put[them] - rake(start + 2.0 * put[them])) * there
            }
            Kind::Showdown => {
                let force = |h: &[Card; 2]| evaluate_cards(board.iter().chain(h).copied());
                let mine = force(&self.hole);
                let all = start + put[0] + put[1];
                let mut sum = 0.0;
                for (h, w) in rivals.iter().zip(reach).filter(|(h, _)| met(self, h)) {
                    let share = match mine.cmp(&force(h)) {
                        std::cmp::Ordering::Greater => all - rake(all),
                        std::cmp::Ordering::Equal => (all - rake(all)) / 2.0,
                        std::cmp::Ordering::Less => 0.0,
                    };
                    sum += w * (share - put[self.me]);
                }
                sum
            }
            Kind::Chance { child, .. } => {
                let mut sum = 0.0;
                for c in 0..52 {
                    if board.contains(&c) || self.hole.contains(&c) {
                        continue;
                    }
                    let next = [board, &[c]].concat();
                    sum += self.worth(child, &[], Some((id, c, path)), &next, reach);
                }
                // 52 cartes, moins quatre au tableau et les quatre des deux joueurs.
                sum / 44.0
            }
            Kind::Action { player, moves, .. } => {
                let mut best = f64::MIN;
                let mut total = 0.0;
                let play = if player == them { self.play(path, river) } else { vec![] };
                for (a, (_, to)) in moves.iter().enumerate() {
                    let path = [path, &[a]].concat();
                    if player == self.me {
                        best = best.max(self.worth(*to, &path, river, board, reach));
                    } else {
                        let n = rivals.len();
                        let after: Vec<f64> =
                            (0..n).map(|i| reach[i] * play[a * n + i] as f64).collect();
                        total += self.worth(*to, &path, river, board, &after);
                    }
                }
                if player == self.me { best } else { total }
            }
        }
    }

    /// Stratégie moyenne de l'adversaire à ce nœud.
    fn play(&mut self, path: &[usize], river: Option<(usize, Card, &[usize])>) -> Vec<f32> {
        match river {
            None => self.live.look(path).2.unwrap().strategy,
            Some((_, card, before)) => self.live.look_after(before, card, path).unwrap().strategy,
        }
    }
}

impl Hand {
    /// Première décision : perte de chaque action selon le puzzle, puis selon le contre-calcul, en part du
    /// pot. `None` au flop.
    pub fn recount(&self, tables: &[Option<Table>]) -> Option<Vec<[f32; 2]>> {
        let Outcome::Ask(place) = &self.moments[0].outcome else { return None };
        let table = tables[self.table].as_ref()?;
        let stage = &place.stage;
        let done = stage.live.as_ref()?.done;
        // Le même calcul, refait : il doit retomber sur les mêmes nombres.
        let new = self.solve_again(table, place, (done, 1, done, 0.0))?;
        let Stage { game, live, .. } = new;
        let mut live = live?;
        let (me, them) = (self.hero, 1 - self.hero);
        let mut reach: Vec<f64> = game.weights[them].iter().map(|w| *w as f64).collect();
        let mut id = 0;
        for (k, a) in place.path.iter().enumerate() {
            let v = live.look(&place.path[..k]).2?;
            if v.player == them {
                let n = reach.len();
                reach.iter_mut().enumerate().for_each(|(i, r)| *r *= v.strategy[a * n + i] as f64);
            }
            let Kind::Action { moves, .. } = &game.tree.nodes[id].kind else { return None };
            id = moves[*a].1;
        }
        let board = game.board.clone();
        let mut naive = Naive { game: &game, live: &mut live, me, hole: self.holes[me] };
        let free: f64 = game.hands[them]
            .iter()
            .zip(&reach)
            .filter(|(h, _)| naive.free(h, &board))
            .map(|x| x.1)
            .sum();
        let Kind::Action { moves, .. } = &game.tree.nodes[id].kind else { return None };
        let gains: Vec<f64> = (0..moves.len())
            .map(|a| {
                let path = [&place.path[..], &[a]].concat();
                naive.worth(moves[a].1, &path, None, &board, &reach) / free
            })
            .collect();
        let top = gains.iter().copied().fold(f64::MIN, f64::max);
        let view = stage.view(table, &place.path)?;
        let i = place.index(me, self.holes[me])?;
        let n = stage.game.hands[me].len();
        let (scale, pot) = (stage.game.pot / place.pot(), place.pot() as f64);
        Some(
            (0..gains.len())
                .map(|a| [view.loss[a * n + i] * scale, ((top - gains[a]) / pot) as f32])
                .collect(),
        )
    }
}

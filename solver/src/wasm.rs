//! Interface pour les workers du navigateur : des nombres dans un tampon, sans outil de liaison.
//!
//! Chaque worker tient le même problème et sa part des branches ; l'un d'eux tient aussi le tronc.
//! `src/workers/solver.worker.ts` écrit dans `input`, appelle une fonction, puis lit `output`.

use crate::cards::Card;
use crate::game::Game;
use crate::prize::{Bounty, Duel, Prizes};
use crate::solve::{
    Branch, Layer, Mode, Slots, View, collect, conclude, equity, keep_trunk_values, look_branch,
    look_trunk, mean, respond,
};
use crate::table::{MAX, Setup, TableRake};
use crate::tree::{Betting, Kind, Move, Rake, Sizes};
use std::cell::RefCell;

#[derive(Default)]
struct State {
    input: Vec<f32>,
    output: Vec<f32>,
    error: String,
    game: Option<Game>,
    trunk: Option<Layer>,
    branches: Vec<Branch>,
    slots: Slots,
    scratch: Vec<f32>,
}

thread_local! {
    static STATE: RefCell<State> = RefCell::default();
}
fn with<T>(f: impl FnOnce(&mut State) -> T) -> T {
    STATE.with_borrow_mut(f)
}

/// Lecture séquentielle du tampon d'entrée.
struct Reader<'a>(&'a [f32]);
impl<'a> Reader<'a> {
    fn list(&mut self, n: usize) -> &'a [f32] {
        let (a, b) = self.0.split_at(n);
        self.0 = b;
        a
    }
    fn number(&mut self) -> f32 {
        self.list(1)[0]
    }
    fn count(&mut self) -> usize {
        self.number() as usize
    }
    /// Une liste précédée de sa longueur.
    fn sized(&mut self) -> &'a [f32] {
        let n = self.count();
        self.list(n)
    }
    fn indices(&mut self) -> Vec<usize> {
        self.sized().iter().map(|x| *x as usize).collect()
    }
    fn cards(&mut self) -> Vec<Card> {
        self.sized().iter().map(|x| *x as Card).collect()
    }
    /// Neuf montants, un par place.
    fn seats(&mut self) -> [i64; MAX] {
        std::array::from_fn(|_| self.number() as i64)
    }
    /// Prix des places, primes : genre puis montant sur chaque tête.
    fn prizes(&mut self) -> Prizes {
        let places = self.sized().iter().map(|x| *x as f64).collect();
        let kind = match self.count() {
            0 => Bounty::None,
            1 => Bounty::Knockout,
            _ => Bounty::Progressive,
        };
        Prizes { places, kind, heads: std::array::from_fn(|_| self.number() as f64) }
    }
    /// Table avant la donne : joueurs, bouton, tapis, blindes, antes, straddles, argent mort, prélèvement.
    fn table(&mut self) -> Setup {
        Setup {
            players: self.count(),
            button: self.count(),
            stacks: self.seats(),
            small: self.number() as i64,
            big: self.number() as i64,
            ante: self.number() as i64,
            big_ante: self.number() as i64,
            straddles: self.seats(),
            dead: self.number() as i64,
            chip: 1,
            rake: TableRake {
                rate: self.number() as f64,
                cap: self.number() as i64,
                no_flop_no_drop: self.number() > 0.0,
            },
        }
    }
    fn duel(&mut self) -> Duel {
        Duel {
            setup: self.table(),
            prizes: self.prizes(),
            stacks: self.seats(),
            seats: [self.count(), self.count()],
        }
    }
}

fn mode(code: u32) -> Mode {
    match code {
        0 => Mode::Average,
        1 => Mode::Best,
        t => Mode::Learn(t - 1),
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn input(len: usize) -> *mut f32 {
    with(|s| {
        s.input.resize(len, 0.0);
        s.input.as_mut_ptr()
    })
}
#[unsafe(no_mangle)]
pub extern "C" fn output() -> *const f32 {
    with(|s| s.output.as_ptr())
}
#[unsafe(no_mangle)]
pub extern "C" fn output_len() -> usize {
    with(|s| s.output.len())
}
#[unsafe(no_mangle)]
pub extern "C" fn error() -> *const u8 {
    with(|s| s.error.as_ptr())
}
#[unsafe(no_mangle)]
pub extern "C" fn error_len() -> usize {
    with(|s| s.error.len())
}

/// Prépare un problème : tableau, pot, tapis, règles de mise, joueur qui a l'initiative (-1 : aucun),
/// prélèvement, cartes gardées au turn et à la rivière (0 : toutes), tailles par joueur et par rue, ranges,
/// calcul en 32 bits (0 ou 1), puis tournoi (0, ou 1 suivi de ses données).
/// Rend 1 si tout est valable. Sortie : octets nécessaires (en Mo), nombre de branches.
#[unsafe(no_mangle)]
pub extern "C" fn create() -> u32 {
    with(|s| {
        s.game = None;
        s.trunk = None;
        s.branches.clear();
        let mut r = Reader(&s.input);
        let board = r.cards();
        let (pot, stack, min_bet) = (r.number(), r.number(), r.number());
        let (max_raises, all_in_from) = (r.number() as u8, r.number());
        let donk = r.number() > 0.0;
        let leader = Some(r.number()).filter(|x| *x >= 0.0).map(|x| x as usize);
        let rake = Rake { rate: r.number(), cap: r.number() };
        let keep = [r.count(), r.count()];
        let sizes = [0; 2].map(|_| {
            [0; 3].map(|_| Sizes {
                bets: r.sized().to_vec(),
                raises: r.sized().to_vec(),
                all_in: r.number() > 0.0,
            })
        });
        let ranges = [r.sized().to_vec(), r.sized().to_vec()];
        let wide = r.number() > 0.0;
        let duel = (r.number() > 0.0).then(|| r.duel());
        let betting =
            Betting { pot, stack, min_bet, sizes, max_raises, all_in_from, donk, leader, rake };
        match Game::new(&board, &ranges, &betting) {
            Ok(mut game) => {
                game.keep = (keep[0] > 0).then_some(keep);
                game.wide = wide;
                if let Some(d) = duel {
                    d.apply(&mut game);
                }
                let branches = if board.len() < 5 { game.runouts(&board).len() } else { 0 };
                s.output = vec![(game.memory() as f64 / 1e6) as f32, branches as f32];
                s.scratch = Layer::scratch(&game);
                s.game = Some(game);
                1
            }
            Err(e) => {
                s.error = e;
                0
            }
        }
    })
}

/// Mains d'un joueur : deux cartes puis le poids.
#[unsafe(no_mangle)]
pub extern "C" fn hands(player: usize) {
    with(|s| {
        let game = s.game.as_ref().unwrap();
        s.output = game.hands[player]
            .iter()
            .zip(&game.weights[player])
            .flat_map(|(h, w)| [h[0] as f32, h[1] as f32, *w])
            .collect();
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn open_trunk() {
    with(|s| s.trunk = Some(Layer::trunk(s.game.as_ref().unwrap())))
}
#[unsafe(no_mangle)]
pub extern "C" fn open_branch(index: usize) {
    with(|s| {
        let game = s.game.as_ref().unwrap();
        let runout = game.runouts(&game.board).swap_remove(index);
        s.branches.push(Branch::new(game, &game.board, runout));
    })
}

/// Impose une décision de la rue de départ. Entrée : une ligne par action, une colonne par main.
#[unsafe(no_mangle)]
pub extern "C" fn lock(node: usize) {
    with(|s| s.trunk.as_mut().unwrap().lock(s.game.as_ref().unwrap(), node, &s.input))
}

/// Premier temps d'une passe, dans le worker du tronc. Sortie : arrivées à chaque tirage.
#[unsafe(no_mangle)]
pub extern "C" fn pass_start(player: usize, code: u32) {
    with(|s| {
        let game = s.game.as_ref().unwrap();
        let trunk = s.trunk.as_mut().unwrap();
        s.slots = Slots::new(game, player);
        if game.board.len() < 5 {
            collect(game, trunk, player, mode(code), &mut s.slots, &mut s.scratch);
        }
        s.output.clone_from(&s.slots.reach);
    })
}
/// Deuxième temps, dans chaque worker. Entrée : arrivées. Sortie : gains de ses branches, bout à bout.
#[unsafe(no_mangle)]
pub extern "C" fn pass_respond(player: usize, code: u32) {
    with(|s| {
        let game = s.game.as_ref().unwrap();
        s.output.clear();
        let size = Slots::new(game, player).value.len();
        s.output.resize(size * s.branches.len(), 0.0);
        for (b, v) in s.branches.iter_mut().zip(s.output.chunks_exact_mut(size.max(1))) {
            respond(game, b, player, mode(code), &s.input, v, &mut s.scratch);
        }
    })
}
/// Troisième temps, dans le worker du tronc. Entrée : somme des gains. Rend le gain moyen du joueur.
#[unsafe(no_mangle)]
pub extern "C" fn pass_finish(player: usize, code: u32) -> f64 {
    with(|s| {
        let game = s.game.as_ref().unwrap();
        let trunk = s.trunk.as_mut().unwrap();
        s.slots.value.copy_from_slice(&s.input);
        let v = conclude(game, trunk, player, mode(code), &mut s.slots, &mut s.scratch);
        mean(game, player, &v)
    })
}

/// La prochaine passe en mode moyen gardera les gains du tronc, pour `look`.
#[unsafe(no_mangle)]
pub extern "C" fn keep_values() {
    with(|s| keep_trunk_values(s.game.as_ref().unwrap(), s.trunk.as_mut().unwrap()))
}

/// Nœud, nature, engagements, probabilités d'arrivée, puis la décision s'il y en a une.
fn describe(game: &Game, id: usize, reach: &[Vec<f32>; 2], view: Option<View>) -> Vec<f32> {
    let node = &game.tree.nodes[id];
    let kind = match node.kind {
        Kind::Action { .. } => 0.0,
        Kind::Chance { .. } => 1.0,
        Kind::Fold { .. } => 2.0,
        Kind::Showdown => 3.0,
    };
    let mut out = vec![id as f32, kind, node.street as f32, node.put[0], node.put[1]];
    reach.iter().for_each(|r| out.extend(r));
    if let Some(v) = view {
        out.extend([v.player as f32, v.moves.len() as f32]);
        for m in &v.moves {
            out.extend(match m {
                Move::Fold => [0.0, 0.0],
                Move::Check => [1.0, 0.0],
                Move::Call => [2.0, 0.0],
                Move::Bet(x) => [3.0, *x],
            });
        }
        for list in [&v.strategy, &v.gains, &v.other] {
            out.extend(list);
        }
    }
    out
}

/// Entrée : rangs des actions jouées depuis la racine.
#[unsafe(no_mangle)]
pub extern "C" fn look_at_trunk() {
    with(|s| {
        let game = s.game.as_ref().unwrap();
        let path = Reader(&s.input).indices();
        let (id, reach, view) = look_trunk(game, s.trunk.as_ref().unwrap(), &path);
        s.output = describe(game, id, &reach, view);
    })
}

/// Entrée : nœud du tirage, probabilités d'arrivée, puis pour chaque carte tombée la carte et les
/// actions qui suivent. Rend 0 si la première carte appartient à un autre worker.
#[unsafe(no_mangle)]
pub extern "C" fn look_at_branch() -> u32 {
    with(|s| {
        let game = s.game.as_ref().unwrap();
        let mut r = Reader(&s.input);
        let chance = r.count();
        let reach = [0, 1].map(|p| r.list(game.hands[p].len()).to_vec());
        let count = r.count();
        let streets: Vec<(Card, Vec<usize>)> =
            (0..count).map(|_| (r.number() as Card, r.indices())).collect();
        let first = streets[0].0;
        let Some(branch) =
            s.branches.iter_mut().find(|b| b.runout.twins.iter().any(|t| t.0 == first))
        else {
            return 0;
        };
        match look_branch(game, branch, chance, reach, &streets, &mut s.scratch) {
            Some((id, reach, view)) => {
                s.output = describe(game, id, &reach, view);
                1
            }
            None => 0,
        }
    })
}

/// Entrée : tableau, puis arrivées de l'adversaire. Sortie : équité de chaque main de `player`.
#[unsafe(no_mangle)]
pub extern "C" fn equities(player: usize) {
    with(|s| {
        let game = s.game.as_ref().unwrap();
        let mut r = Reader(&s.input);
        let board = r.cards();
        s.output = equity(game, player, &board, r.0);
    })
}

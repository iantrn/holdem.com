//! Interface pour les workers du navigateur : des nombres dans un tampon, sans outil de liaison.
//!
//! Chaque worker tient le même problème et sa part des branches ; l'un d'eux tient aussi le tronc.
//! `src/workers/solver.worker.ts` écrit dans `input`, appelle une fonction, puis lit `output`.

use crate::cards::Card;
use crate::game::Game;
use crate::multiway::{GROUPS, Menu, Street, finish, odds, replay};
use crate::prize::{Bounty, Duel, Prizes};
use crate::sampling::Rng;
use crate::solve::{
    Branch, Layer, Mode, Slots, View, Work, collect, conclude, equity, keep_trunk_values,
    look_branch, look_trunk, mean, respond,
};
use crate::table::{Act, Hand, MAX, Phase, Setup, TableRake};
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
    scratch: Work,
    street: Option<Street>,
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
    /// Actions : genre (0 se coucher, 1 parole, 2 suivre, 3 miser) et total misé.
    fn acts(&mut self) -> Vec<Act> {
        (0..self.count())
            .map(|_| match (self.count(), self.number()) {
                (0, _) => Act::Fold,
                (1, _) => Act::Check,
                (2, _) => Act::Call,
                (_, to) => Act::To(to as i64),
            })
            .collect()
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

#[cfg_attr(target_arch = "wasm32", unsafe(no_mangle))]
pub extern "C" fn input(len: usize) -> *mut f32 {
    with(|s| {
        s.input.resize(len, 0.0);
        s.input.as_mut_ptr()
    })
}
#[cfg_attr(target_arch = "wasm32", unsafe(no_mangle))]
pub extern "C" fn output() -> *const f32 {
    with(|s| s.output.as_ptr())
}
#[cfg_attr(target_arch = "wasm32", unsafe(no_mangle))]
pub extern "C" fn output_len() -> usize {
    with(|s| s.output.len())
}
#[cfg_attr(target_arch = "wasm32", unsafe(no_mangle))]
pub extern "C" fn error() -> *const u8 {
    with(|s| s.error.as_ptr())
}
#[cfg_attr(target_arch = "wasm32", unsafe(no_mangle))]
pub extern "C" fn error_len() -> usize {
    with(|s| s.error.len())
}

/// Prépare un problème : tableau, pot, tapis, règles de mise, joueur qui a l'initiative (-1 : aucun),
/// prélèvement, cartes gardées au turn et à la rivière (0 : toutes), tailles par joueur et par rue, ranges,
/// calcul en 32 bits (0 ou 1), puis tournoi (0, ou 1 suivi de ses données).
/// Rend 1 si tout est valable. Sortie : octets nécessaires (en Mo), nombre de branches.
#[cfg_attr(target_arch = "wasm32", unsafe(no_mangle))]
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
#[cfg_attr(target_arch = "wasm32", unsafe(no_mangle))]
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

#[cfg_attr(target_arch = "wasm32", unsafe(no_mangle))]
pub extern "C" fn open_trunk() {
    with(|s| s.trunk = Some(Layer::trunk(s.game.as_ref().unwrap())))
}
#[cfg_attr(target_arch = "wasm32", unsafe(no_mangle))]
pub extern "C" fn open_branch(index: usize) {
    with(|s| {
        let game = s.game.as_ref().unwrap();
        let runout = game.runouts(&game.board).swap_remove(index);
        s.branches.push(Branch::new(game, &game.board, runout));
    })
}

/// Impose une décision de la rue de départ. Entrée : une ligne par action, une colonne par main.
#[cfg_attr(target_arch = "wasm32", unsafe(no_mangle))]
pub extern "C" fn lock(node: usize) {
    with(|s| s.trunk.as_mut().unwrap().lock(s.game.as_ref().unwrap(), node, &s.input))
}

/// Premier temps d'une passe, dans le worker du tronc. Sortie : arrivées à chaque tirage.
#[cfg_attr(target_arch = "wasm32", unsafe(no_mangle))]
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
#[cfg_attr(target_arch = "wasm32", unsafe(no_mangle))]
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
#[cfg_attr(target_arch = "wasm32", unsafe(no_mangle))]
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
#[cfg_attr(target_arch = "wasm32", unsafe(no_mangle))]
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
#[cfg_attr(target_arch = "wasm32", unsafe(no_mangle))]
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
#[cfg_attr(target_arch = "wasm32", unsafe(no_mangle))]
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
#[cfg_attr(target_arch = "wasm32", unsafe(no_mangle))]
pub extern "C" fn equities(player: usize) {
    with(|s| {
        let game = s.game.as_ref().unwrap();
        let mut r = Reader(&s.input);
        let board = r.cards();
        s.output = equity(game, player, &board, r.0);
    })
}

/* De 2 à 9 joueurs */

fn act_code(a: &Act) -> [f32; 2] {
    match a {
        Act::Fold => [0.0, 0.0],
        Act::Check => [1.0, 0.0],
        Act::Call => [2.0, 0.0],
        Act::To(x) => [3.0, *x as f32],
    }
}

/// État du coup : phase, rue, place qui parle, mise en cours, plus petite relance, relances, dernier
/// relanceur, pot, actions permises (se coucher, parole, suivre, bornes de relance ou -1), puis par place
/// tapis, mise, total engagé, couché.
fn state(h: &Hand) -> Vec<f32> {
    let phase = match h.phase {
        Phase::Betting => 0.0,
        Phase::Deal => 1.0,
        Phase::Runout => 2.0,
        Phase::Showdown => 3.0,
        Phase::Won => 4.0,
    };
    let mut out = vec![phase, h.street as f32, h.to_act as f32, h.current as f32, h.step as f32];
    out.extend([h.raises as f32, h.leader.map_or(-1.0, |x| x as f32), h.pot() as f32]);
    match h.legal() {
        Some(l) => {
            let (low, high) = l.raise.map_or((-1.0, -1.0), |(a, b)| (a as f32, b as f32));
            out.extend([l.fold as u8 as f32, l.check as u8 as f32, l.call as f32, low, high]);
        }
        None => out.extend([0.0, 0.0, 0.0, -1.0, -1.0]),
    }
    for i in 0..h.setup.players {
        out.extend([h.stacks[i], h.bets[i], h.put[i], h.folded[i] as i64].map(|x| x as f32));
    }
    out
}

fn fail(s: &mut State, e: impl Into<String>) -> u32 {
    s.error = e.into();
    0
}

/// Rejoue un coup. Entrée : table, tournoi (0, ou 1 et ses prix), cartes au tableau, actions, puis deux
/// cartes par place (-1 : inconnues). Sortie : l'état avant chaque action et à la fin, puis si le coup est
/// fini le nombre de pots, chacun avec ses places, la mise rendue, le prélèvement et, si l'on connaît le
/// vainqueur, 1 suivi des tapis puis des valeurs en tournoi.
#[cfg_attr(target_arch = "wasm32", unsafe(no_mangle))]
pub extern "C" fn replay_table() -> u32 {
    with(|s| {
        let mut r = Reader(&s.input);
        let setup = r.table();
        let prizes = (r.number() > 0.0).then(|| r.prizes());
        let board = r.cards();
        let acts = r.acts();
        let hands: [Option<[Card; 2]>; MAX] = std::array::from_fn(|_| {
            let [a, b] = [r.number(), r.number()];
            (a >= 0.0 && b >= 0.0).then_some([a as Card, b as Card])
        });
        let mut out = vec![];
        let mut last = None;
        for k in 0..=acts.len() {
            let mut h = match replay(setup, &acts[..k]) {
                Ok(h) => h,
                Err(e) => return fail(s, e),
            };
            // La rue suivante s'ouvre dès que ses cartes sont posées.
            let dealt = board.len().saturating_sub(2);
            if h.phase == Phase::Deal && (h.street < dealt || k < acts.len()) {
                h.next_street().unwrap();
            }
            out.extend(state(&h));
            last = Some(h);
        }
        let h = last.unwrap();
        if matches!(h.phase, Phase::Won | Phase::Showdown | Phase::Runout) {
            let (pots, returned, rake) = h.pots();
            out.push(pots.len() as f32);
            pots.iter().for_each(|p| out.extend([p.amount as f32, p.eligible as f32]));
            let (seat, x) = returned.map_or((-1.0, 0.0), |(i, x)| (i as f32, x as f32));
            out.extend([seat, x, rake as f32]);
            match finish(&h, &board, &hands) {
                Ok(force) => {
                    let end = h.settle(&force).unwrap();
                    out.push(1.0);
                    out.extend(end.stacks[..setup.players].iter().map(|x| *x as f32));
                    if let Some(p) = prizes {
                        let v = p.after(&setup, &end, &force);
                        out.extend(v[..setup.players].iter().map(|x| *x as f32));
                    }
                }
                Err(_) => out.push(0.0),
            }
        }
        s.output = out;
        1
    })
}

/// Part du pot de chaque paire de cartes contre plusieurs ranges, par tirages. Entrée : tableau, nombre de
/// ranges, puis leurs poids. Rend 0 si elles ne peuvent pas coexister.
#[cfg_attr(target_arch = "wasm32", unsafe(no_mangle))]
pub extern "C" fn table_odds(samples: usize, seed: u32) -> u32 {
    with(|s| {
        let mut r = Reader(&s.input);
        let board = r.cards();
        let count = r.count();
        let ranges: Vec<&[f32]> = (0..count).map(|_| r.sized()).collect();
        match odds(&board, &ranges, samples, &mut Rng::new(seed as u64)) {
            Some((share, _)) => {
                s.output = share;
                1
            }
            None => fail(s, "Ces ranges ne peuvent pas exister ensemble."),
        }
    })
}

/// Prépare une rue à deux ou trois joueurs. Entrée : table, tournoi, tableau, actions d'avant la rue,
/// actions de la rue, tailles de mise, de relance, relances au plus, puis la range de chaque place encore
/// dans le coup. Sortie : nombre de nœuds, mains regroupées en combien de groupes.
#[cfg_attr(target_arch = "wasm32", unsafe(no_mangle))]
pub extern "C" fn street_open(seed: u32) -> u32 {
    with(|s| {
        s.street = None;
        let mut r = Reader(&s.input);
        let setup = r.table();
        let prizes = (r.number() > 0.0).then(|| r.prizes());
        let board = r.cards();
        let (before, line) = (r.acts(), r.acts());
        let sizes = |list: &[f32]| list.iter().map(|x| *x as f64).collect::<Vec<f64>>();
        let bets = sizes(r.sized());
        let raises = sizes(r.sized());
        let menu = Menu { bets, raises, max_raises: r.count() };
        let ranges: Vec<&[f32]> = (0..r.count()).map(|_| r.sized()).collect();
        let made = replay(setup, &before).and_then(|mut h| {
            h.next_street()?;
            Street::new(h, &board, &ranges, &menu, &line, prizes.as_ref(), seed as u64)
        });
        match made {
            Ok(street) => {
                s.output = vec![street.hands.len() as f32, GROUPS as f32];
                s.street = Some(street);
                1
            }
            Err(e) => fail(s, e),
        }
    })
}

/// Joue `count` donnes de plus.
#[cfg_attr(target_arch = "wasm32", unsafe(no_mangle))]
pub extern "C" fn street_step(count: u32) -> u32 {
    with(|s| match s.street.as_mut().unwrap().step(count) {
        Ok(()) => 1,
        Err(e) => fail(s, e),
    })
}

/// Lit une décision. Entrée : actions depuis le début de la rue. Sortie : place, nombre d'actions, les
/// actions, puis une ligne de 1 326 fréquences par action. Rend 0 si la ligne n'est pas dans l'arbre.
#[cfg_attr(target_arch = "wasm32", unsafe(no_mangle))]
pub extern "C" fn street_look() -> u32 {
    with(|s| {
        let street = s.street.as_ref().unwrap();
        let acts = Reader(&s.input).acts();
        let path: Option<Vec<usize>> = acts
            .iter()
            .try_fold((0, vec![]), |(id, mut path), a| {
                let i = street.moves[id].iter().position(|m| m == a)?;
                path.push(i);
                Some((street.follow(&path)?, path))
            })
            .map(|x| x.1);
        let found =
            path.and_then(|p| street.follow(&p)).and_then(|id| Some((id, street.look(id)?)));
        let Some((id, (who, rows))) = found else {
            return fail(s, "Cette ligne n'existe pas dans l'arbre calculé.");
        };
        let moves = &street.moves[id];
        let mut out = vec![street.seats[who] as f32, moves.len() as f32];
        moves.iter().for_each(|m| out.extend(act_code(m)));
        out.extend(rows);
        s.output = out;
        1
    })
}

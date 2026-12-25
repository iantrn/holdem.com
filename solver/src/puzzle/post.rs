//! Puzzles après le flop, à deux joueurs. Le flop se lit dans une table ; turn et rivière se résolvent,
//! avec un nombre d'itérations fixé d'avance.

use crate::cards::{Card, evaluate, evaluate_cards};
use crate::deal::{TYPES, hand_type};
use crate::game::Game;
use crate::puzzle::flop::{Head, Spot, Table};
use crate::puzzle::grade::{FINE, GAP, Grade, Reject, SPREAD, grade, sure};
use crate::puzzle::live::Live;
use crate::puzzle::scene::{LINES, SCENES, Want};
use crate::puzzle::text::Text;
use crate::sampling::Rng;
use crate::solve::equity;
use crate::tree::{Betting, Kind, Move, Sizes};
use std::rc::Rc;

#[cfg(not(target_arch = "wasm32"))]
mod recount;

/// Tirages tentés pour une graine, dont au plus `SOLVES` calculs de turn.
const TRIES: usize = 24;
const SOLVES: usize = 3;
/// Une ligne plus rare que cela n'est pas posée.
const RARE_LINE: f32 = 0.02;
/// Une action moins jouée que cela, toutes mains confondues, disparaît parfois d'un calcul plus long : la
/// question qui la suit n'a alors plus de réponse sûre. Seuil tiré de `puzzles auditer --flops`.
const RARE_MOVE: f32 = 0.12;
/// Le même seuil quand plusieurs tailles de mise s'offrent. Le calcul passe longtemps de l'une à l'autre
/// sans y perdre : une taille jouée 24 % du temps n'en gardait que 3.
const RARE_SIZE: f32 = 0.3;
/// Vrai pour une relance quand il reste des cartes à venir.
pub fn raises(moves: &[Move], a: usize, board: usize) -> bool {
    board < 5 && matches!(moves[a], Move::Bet(_)) && moves.contains(&Move::Fold)
}
/// Part minimale d'une action pour que la ligne qui la contient soit posée.
pub fn rare(moves: impl Iterator<Item = Move>) -> f32 {
    if moves.filter(|m| matches!(m, Move::Bet(_))).count() > 1 { RARE_SIZE } else { RARE_MOVE }
}
/// Une situation atteinte moins souvent dans sa rue n'est pas posée, même comme suite : le calcul s'y
/// attarde trop peu. Seuil tiré de `puzzles auditer --flops`.
pub const RARE_SPOT: f32 = 0.01;
/// Main du héros : au moins cette part du poids de la plus fréquente.
const IN_RANGE: f32 = 0.05;
/// Une main plus rare que cela sort du calcul de la rue suivante.
const RARE_HAND: f32 = 0.01;
/// Itérations : au départ, par reprise, au plus, et écart visé. Turn puis rivière.
const ROUNDS: [(u32, u32, u32, f64); 2] = [(60, 20, 160, 0.002), (200, 100, 2000, 0.0005)];

/// Une rue commencée : son arbre, ses mains, et de quoi lire ses décisions.
struct Stage {
    game: Game,
    live: Option<Live>,
    flop: usize,
    /// Tapis restant au début de la rue.
    stack: f32,
    /// Dernier à avoir misé avant cette rue. Ne sert qu'aux contrôles natifs.
    #[cfg_attr(target_arch = "wasm32", allow(dead_code))]
    leader: Option<usize>,
    gap: f32,
}

/// Un nœud d'une rue.
#[derive(Clone)]
struct Place {
    stage: Rc<Stage>,
    path: Vec<usize>,
    id: usize,
    reach: [Vec<f32>; 2],
    /// Part des coups de la rue qui arrivent ici.
    odds: f32,
    /// Vrai si chaque action depuis le flop se joue assez souvent pour rester dans un calcul plus long.
    firm: bool,
}

struct View {
    player: usize,
    moves: Vec<Move>,
    play: Vec<f32>,
    /// En part du pot du début de la rue, compté depuis ce début.
    best: Vec<f32>,
    loss: Vec<f32>,
}

/// Fin d'une main de puzzle.
#[derive(Clone, Copy)]
enum End {
    /// Le joueur nommé s'est couché.
    Fold(usize),
    Showdown,
    /// La suite n'est pas assez bien résolue pour être posée.
    Stop,
}

enum Outcome {
    Ask(Place),
    Over(End),
}

struct Moment {
    /// Actions choisies par le héros depuis le début.
    path: Vec<usize>,
    /// Rue, genre, montant de chaque geste depuis le flop.
    log: Vec<(usize, Move)>,
    cards: usize,
    outcome: Outcome,
}

/// Une main posée, avec toutes ses suites déjà calculées.
pub struct Hand {
    pub scene: usize,
    pub seed: u32,
    pub table: usize,
    hero: usize,
    /// Couleur affichée de chaque couleur du calcul.
    suits: [u8; 4],
    holes: [[Card; 2]; 2],
    board: [Card; 5],
    /// Chance que cette ligne se produise.
    odds: f32,
    moments: Vec<Moment>,
}

pub fn mix(seed: u32, parts: &[usize]) -> Rng {
    let mut x = seed as u64 ^ 0xcbf2_9ce4_8422_2325;
    for p in parts {
        x = (x ^ (*p as u64 + 1)).wrapping_mul(0x0000_0100_0000_01b3);
        x ^= x >> 29;
    }
    let mut rng = Rng::new(x);
    // Deux graines voisines partent de deux états voisins : quelques tours les séparent.
    (0..8).for_each(|_| {
        rng.word();
    });
    rng
}

/// Rang tiré selon des poids. `None` si tout est nul.
pub fn pick(rng: &mut Rng, weights: impl Iterator<Item = f32> + Clone) -> Option<usize> {
    let total: f32 = weights.clone().sum();
    if total <= 0.0 {
        return None;
    }
    let mut x = rng.unit() * total;
    let mut last = None;
    for (i, w) in weights.enumerate() {
        if w <= 0.0 {
            continue;
        }
        last = Some(i);
        if x < w {
            return last;
        }
        x -= w;
    }
    last
}

fn fits(symbol: u8, m: &Move, facing: bool) -> bool {
    match symbol {
        b'x' => *m == Move::Check,
        b'c' => *m == Move::Call,
        b'b' => matches!(m, Move::Bet(_)) && !facing,
        b'r' => matches!(m, Move::Bet(_)) && facing,
        _ => false,
    }
}

impl Stage {
    fn table(table: &Table, flop: usize) -> Result<Stage, Reject> {
        let game = table.game(flop).map_err(|_| Reject::Missing)?;
        let gap = table.gaps[flop];
        if gap > GAP {
            return Err(Reject::Loose);
        }
        let (stack, leader) = (table.head.stack, Some(table.head.leader));
        Ok(Stage { stack, leader, game, live: None, flop, gap })
    }

    /// Résout le turn ou la rivière avec les mains qui arrivent jusque-là.
    fn solve(
        head: &Head,
        board: &[Card],
        ranges: &[Vec<f32>; 2],
        pot: f32,
        stack: f32,
        leader: Option<usize>,
        rounds: Option<(u32, u32, u32, f64)>,
    ) -> Result<Stage, Reject> {
        let river = board.len() == 5;
        let size = |bets: &[f32], all_in| Sizes { bets: bets.to_vec(), raises: vec![0.6], all_in };
        // À la rivière, le calcul est court : deux tailles, et le tapis s'il reste à portée.
        let last =
            if river { size(&[0.33, 0.75], stack <= 3.0 * pot) } else { size(&[0.75], false) };
        let street = || [size(&[0.33, 0.75], false), size(&[0.75], false), last.clone()];
        let betting = Betting {
            pot,
            stack,
            min_bet: 100.0,
            sizes: [street(), street()],
            max_raises: 3,
            all_in_from: 0.67,
            donk: false,
            leader,
            rake: head.rake,
        };
        let game = Game::new(board, ranges, &betting).map_err(|_| Reject::Range)?;
        let mut live = Live::new(game);
        let (first, step, limit, target) = rounds.unwrap_or(ROUNDS[river as usize]);
        live.iterate(first);
        let mut gap = live.gap();
        while gap > target && live.done < limit {
            live.iterate(step);
            gap = live.gap();
        }
        if gap > GAP as f64 {
            return Err(Reject::Loose);
        }
        live.values();
        let game = Game::new(board, ranges, &betting).map_err(|_| Reject::Range)?;
        Ok(Stage { game, live: Some(live), flop: 0, stack, leader, gap: gap as f32 })
    }

    fn view(&self, tables: &Table, path: &[usize]) -> Option<View> {
        match &self.live {
            None => {
                let (player, moves) = crate::puzzle::flop::seen(&self.game, path)?;
                let Spot { play, best, loss } = tables.spot(self.flop, &self.game, path)?;
                Some(View { player, moves, play, best, loss })
            }
            Some(live) => {
                let v = live.look(path).2?;
                let n = self.game.hands[v.player].len();
                let pot = self.game.pot;
                let gain = |a: usize, i: usize| v.gains[a * n + i] / pot;
                let count = v.moves.len();
                let best: Vec<f32> = (0..n)
                    .map(|i| (0..count).map(|a| gain(a, i)).fold(f32::MIN, f32::max))
                    .collect();
                let loss = (0..count * n).map(|k| best[k % n] - gain(k / n, k % n)).collect();
                Some(View { player: v.player, moves: v.moves, play: v.strategy, best, loss })
            }
        }
    }
}

impl Place {
    fn start(stage: Rc<Stage>) -> Place {
        let reach = stage.game.weights.clone();
        Place { stage, path: vec![], id: 0, reach, odds: 1.0, firm: true }
    }
    /// Vrai si le calcul connaît assez bien cette situation pour y poser une question.
    fn known(&self) -> bool {
        self.odds >= RARE_SPOT && self.firm
    }
    /// Le premier à parler n'a que « parole » devant le relanceur : l'arbre saute son tour.
    fn forced(&self) -> bool {
        self.id == 0 && matches!(self.kind(), Kind::Action { player: 1, .. })
    }
    fn kind(&self) -> &Kind {
        &self.stage.game.tree.nodes[self.id].kind
    }
    fn put(&self) -> [f32; 2] {
        self.stage.game.tree.nodes[self.id].put
    }
    fn pot(&self) -> f32 {
        let put = self.put();
        self.stage.game.pot + put[0] + put[1]
    }
    /// Jetons ajoutés par la dernière action.
    fn added(&self) -> f32 {
        let tree = &self.stage.game.tree;
        let before = self.path[..self.path.len() - 1].iter().fold(0, |id, a| {
            let Kind::Action { moves, .. } = &tree.nodes[id].kind else {
                unreachable!("une action")
            };
            moves[*a].1
        });
        let (old, new) = (tree.nodes[before].put, self.put());
        new[0] + new[1] - old[0] - old[1]
    }
    /// Avance d'une action et met à jour les mains possibles de celui qui la joue.
    fn follow(&self, view: &View, a: usize) -> Place {
        let Kind::Action { moves, .. } = self.kind() else { unreachable!("une décision") };
        let n = self.stage.game.hands[view.player].len();
        let mut next = self.clone();
        next.path.push(a);
        let share = self.shares(view)[a];
        next.odds *= share;
        next.firm &= share >= rare(view.moves.iter().copied());
        next.id = moves[a].1;
        next.reach[view.player].iter_mut().zip(&view.play[a * n..]).for_each(|(r, s)| *r *= s);
        next
    }
    /// Part de chaque action, toutes mains confondues.
    fn shares(&self, view: &View) -> Vec<f32> {
        let reach = &self.reach[view.player];
        let n = reach.len();
        let total: f32 = reach.iter().sum();
        view.play
            .chunks_exact(n)
            .map(|row| row.iter().zip(reach).map(|(s, r)| s * r).sum::<f32>() / total.max(1e-9))
            .collect()
    }
    fn index(&self, player: usize, hole: [Card; 2]) -> Option<usize> {
        self.stage.game.hands[player].iter().position(|h| *h == hole)
    }
    /// Rue suivante, avec une carte de plus. `keep` : mains à garder même si elles sont rares.
    fn next_street(
        &self,
        head: &Head,
        card: Card,
        keep: &[Option<[Card; 2]>; 2],
    ) -> Result<Place, Reject> {
        let game = &self.stage.game;
        let board = [&game.board[..], &[card]].concat();
        let ranges = [0, 1].map(|p| {
            let top = self.reach[p].iter().fold(0f32, |a, b| a.max(*b));
            let mut out = vec![0.0; crate::cards::COMBOS];
            for (h, w) in game.hands[p].iter().zip(&self.reach[p]) {
                let w = w / top.max(1e-9);
                let rare = w < RARE_HAND;
                out[crate::cards::combo_index(h[0], h[1])] = match (rare, keep[p] == Some(*h)) {
                    (true, true) => RARE_HAND,
                    (true, false) => 0.0,
                    _ => w,
                };
            }
            out
        });
        let put = self.put();
        let bets = !self.path.is_empty() && put[0] > 0.0;
        let leader = if bets { self.last_raiser() } else { None };
        Stage::solve(
            head,
            &board,
            &ranges,
            game.pot + put[0] + put[1],
            self.stage.stack - put[0],
            leader,
            None,
        )
        .map(|s| Place { firm: self.firm, ..Place::start(Rc::new(s)) })
    }
    fn last_raiser(&self) -> Option<usize> {
        let tree = &self.stage.game.tree;
        let (mut id, mut leader) = (0, None);
        for a in &self.path {
            let Kind::Action { player, moves, .. } = &tree.nodes[id].kind else { break };
            if matches!(moves[*a].0, Move::Bet(_)) {
                leader = Some(*player);
            }
            id = moves[*a].1;
        }
        leader
    }
}

/// Tirage couleur ou au moins huit cartes de quinte, sans rien de fait.
fn is_draw(hole: [Card; 2], board: &[Card]) -> bool {
    let ranks = |list: &[Card]| list.iter().fold(0u32, |m, c| m | 1 << (c >> 2));
    let (mine, table) = (ranks(&hole), ranks(board));
    if mine.count_ones() < 2 || mine & table != 0 {
        return false;
    }
    let flush = (0..4u8).any(|s| {
        let own = hole.iter().filter(|c| *c & 3 == s).count();
        own > 0 && own + board.iter().filter(|c| *c & 3 == s).count() == 4
    });
    // L'as compte aussi en bas.
    let straight = |m: u32| {
        let m = m << 1 | m >> 12 & 1;
        (0..10).any(|i| m >> i & 31 == 31)
    };
    let all = mine | table;
    if straight(all)
        || (0..4u8).any(|s| hole.iter().chain(board).filter(|c| *c & 3 == s).count() > 4)
    {
        return false;
    }
    let outs = (0..13).filter(|r| straight(all | 1 << r) && !straight(table | 1 << r)).count();
    flush || outs >= 2
}

/// Choix de la main du héros : assez de différence entre les actions, bien dans sa range, du bon genre.
fn choose(place: &Place, view: &View, want: Want, rng: &mut Rng) -> Result<usize, Reject> {
    let me = view.player;
    let game = &place.stage.game;
    let reach = &place.reach[me];
    let n = reach.len();
    let top = reach.iter().fold(0f32, |a, b| a.max(*b));
    let scale = game.pot / place.pot();
    let count = view.moves.len();
    let loss = |a: usize, i: usize| view.loss[a * n + i] * scale;
    let best = |i: usize| (0..count).min_by(|a, b| loss(*a, i).total_cmp(&loss(*b, i))).unwrap();
    let shares = if matches!(want, Want::Strong | Want::Weak | Want::Middle) {
        equity(game, me, &game.board, &place.reach[1 - me])
    } else {
        vec![]
    };
    let raise = |a: usize| matches!(view.moves[a], Move::Bet(_));
    let kind = |i: usize| match want {
        Want::Any | Want::Raise => true,
        Want::Draw => is_draw(game.hands[me][i], &game.board),
        Want::Strong => shares[i] >= 0.6,
        Want::Weak => shares[i] <= 0.3,
        Want::Middle => (0.1..=0.6).contains(&shares[i]),
        // La mauvaise mise doit être une erreur, pas une variante.
        Want::Size => {
            (0..count).all(|a| raise(a) || loss(a, i) > FINE)
                && (0..count).any(|a| raise(a) && loss(a, i) > FINE)
        }
    };
    let there: Vec<usize> = (0..n).filter(|i| reach[*i] >= IN_RANGE * top && kind(*i)).collect();
    if there.is_empty() {
        return Err(Reject::Range);
    }
    let sharp: Vec<usize> = there
        .into_iter()
        .filter(|i| {
            let worst = (0..count).map(|a| loss(a, *i)).fold(0.0, f32::max);
            let firm = |a: usize| {
                sure(loss(a, *i), view.play[a * n + *i], raises(&view.moves, a, game.board.len()))
            };
            worst.is_finite() && worst >= SPREAD && (0..count).all(firm)
        })
        .collect();
    // D'abord la bonne action, à chances égales, puis une main : sinon « se coucher » reviendrait sans fin.
    let mut mass = vec![0.0; count];
    sharp.iter().for_each(|i| mass[best(*i)] += reach[*i]);
    let total: f32 = mass.iter().sum();
    let open: Vec<f32> = (0..count)
        .map(|a| match want {
            _ if mass[a] <= 0.02 * total => 0.0,
            Want::Raise if raise(a) => (count - 1) as f32,
            _ => 1.0,
        })
        .collect();
    if want == Want::Raise && !(0..count).any(|a| raise(a) && open[a] > 0.0) {
        return Err(Reject::Flat);
    }
    let answer = pick(rng, open.iter().copied()).ok_or(Reject::Flat)?;
    let weight = |i: &usize| if best(*i) == answer { reach[*i] } else { 0.0 };
    pick(rng, sharp.iter().map(weight)).map(|k| sharp[k]).ok_or(Reject::Flat)
}

/// Main adverse tirée dans ce qui reste de sa range.
fn rival(place: &Place, hero: usize, hole: [Card; 2], rng: &mut Rng) -> Option<[Card; 2]> {
    let hands = &place.stage.game.hands[1 - hero];
    let weights = hands
        .iter()
        .zip(&place.reach[1 - hero])
        .map(|(h, w)| if h.iter().any(|c| hole.contains(c)) { 0.0 } else { *w });
    pick(rng, weights).map(|i| hands[i])
}

impl Hand {
    /// Le puzzle d'une graine. `rejects` compte les tirages écartés, par cause.
    pub fn make(
        tables: &[Option<Table>],
        scene: usize,
        seed: u32,
        rejects: &mut [u32; 6],
    ) -> Result<Hand, Reject> {
        let mut last = Reject::Missing;
        let mut solves = 0;
        for k in 0..TRIES {
            match Hand::attempt(tables, scene, seed, k, &mut solves) {
                Ok(hand) => return Ok(hand),
                Err(r) => {
                    rejects[r as usize] += 1;
                    last = r;
                }
            }
            if solves >= SOLVES || last == Reject::Missing {
                break;
            }
        }
        Err(last)
    }

    fn attempt(
        tables: &[Option<Table>],
        scene: usize,
        seed: u32,
        k: usize,
        solves: &mut usize,
    ) -> Result<Hand, Reject> {
        let spec = &SCENES[scene];
        let mut rng = mix(seed, &[scene, k]);
        // La ligne se tire parmi toutes, chargées ou non : une table absente ne change pas le puzzle.
        let useful: Vec<usize> = (0..LINES.len())
            .filter(|l| spec.paths.iter().any(|p| p.0 == LINES[*l].first))
            .collect();
        let which = useful[rng.below(useful.len())];
        let paths: Vec<_> = spec.paths.iter().filter(|p| p.0 == LINES[which].first).collect();
        let table = tables.get(which).and_then(|t| t.as_ref()).ok_or(Reject::Missing)?;
        let flop = rng.below(table.flops.len());
        let steps = paths[rng.below(paths.len())].1;
        let mut suits = [0, 1, 2, 3];
        for i in (1..4).rev() {
            suits.swap(i, rng.below(i + 1));
        }
        let mut place = Place::start(Rc::new(Stage::table(table, flop)?));
        let mut log = vec![];
        let mut odds = 1.0;
        for (street, step) in steps.iter().enumerate() {
            if street > 0 {
                if !place.known() {
                    return Err(Reject::Unlikely);
                }
                let board = &place.stage.game.board;
                let card = loop {
                    let c = rng.below(52) as Card;
                    if !board.contains(&c) {
                        break c;
                    }
                };
                if street == 1 {
                    *solves += 1;
                }
                place = place.next_street(&table.head, card, &[None, None])?;
            }
            let skip = place.forced() && step.starts_with('x');
            if skip {
                log.push((street, Move::Check));
            }
            for symbol in step.bytes().skip(skip as usize) {
                let view = place.stage.view(table, &place.path).ok_or(Reject::Unlikely)?;
                let facing = view.moves.contains(&Move::Fold);
                let shares = place.shares(&view);
                // Une rue de plus demande qu'il reste de quoi miser.
                let all = |m: &Move| matches!(m, Move::Bet(x) if *x >= place.stage.stack);
                let more = street + 1 < steps.len();
                let floor = rare(view.moves.iter().copied());
                let open = |a: usize| {
                    let m = &view.moves[a];
                    let good = fits(symbol, m, facing) && !(more && all(m));
                    if good && shares[a] >= floor { shares[a] } else { 0.0 }
                };
                let total: f32 = (0..shares.len()).map(open).sum();
                odds *= total;
                if odds < RARE_LINE {
                    return Err(Reject::Unlikely);
                }
                let a = pick(&mut rng, (0..shares.len()).map(open)).ok_or(Reject::Unlikely)?;
                log.push((street, view.moves[a]));
                place = place.follow(&view, a);
            }
        }
        if !place.known() {
            return Err(Reject::Unlikely);
        }
        let view = place.stage.view(table, &place.path).ok_or(Reject::Unlikely)?;
        let hero = view.player;
        let i = choose(&place, &view, spec.want, &mut rng)?;
        let mine = place.stage.game.hands[hero][i];
        let theirs = rival(&place, hero, mine, &mut rng).ok_or(Reject::Range)?;
        let mut holes = [mine, theirs];
        if hero == 1 {
            holes.swap(0, 1);
        }
        // Les cartes à venir, une fois pour toutes : elles ne dépendent pas de ce que joue le héros.
        let mut cards = place.stage.game.board.clone();
        let seen = cards.len();
        while cards.len() < 5 {
            let c = rng.below(52) as Card;
            if !cards.contains(&c) && !holes.iter().flatten().any(|h| *h == c) {
                cards.push(c);
            }
        }
        let board = cards.try_into().expect("cinq cartes");
        let moments = vec![Moment { path: vec![], log, cards: seen, outcome: Outcome::Ask(place) }];
        Ok(Hand { scene, seed, table: which, hero, suits, holes, board, odds, moments })
    }

    /// Rue de la première décision, résolue de nouveau avec les mêmes mains.
    #[cfg(not(target_arch = "wasm32"))]
    fn solve_again(
        &self,
        table: &Table,
        place: &Place,
        rounds: (u32, u32, u32, f64),
    ) -> Option<Stage> {
        let old = &place.stage;
        let ranges = [0, 1].map(|p| {
            let mut out = vec![0.0; crate::cards::COMBOS];
            for (h, w) in old.game.hands[p].iter().zip(&old.game.weights[p]) {
                out[crate::cards::combo_index(h[0], h[1])] = *w;
            }
            out
        });
        let g = &old.game;
        Stage::solve(&table.head, &g.board, &ranges, g.pot, old.stack, old.leader, Some(rounds))
            .ok()
    }

    /// Première décision résolue de nouveau avec `times` fois plus d'itérations : fréquence et perte de
    /// chaque action, en part du pot, au premier calcul puis au second. `None` au flop, lu dans une table.
    #[cfg(not(target_arch = "wasm32"))]
    pub fn again(&self, tables: &[Option<Table>], times: u32) -> Option<Vec<[[f32; 2]; 2]>> {
        let Outcome::Ask(place) = &self.moments[0].outcome else { return None };
        let table = tables[self.table].as_ref()?;
        let old = &place.stage;
        let count = times * old.live.as_ref()?.done;
        let new = self.solve_again(table, place, (count, 1, count, 0.0))?;
        let i = place.index(self.hero, self.holes[self.hero])?;
        let n = old.game.hands[self.hero].len();
        let scale = old.game.pot / place.pot();
        let views = [old.view(table, &place.path)?, new.view(table, &place.path)?];
        Some(
            (0..views[0].moves.len())
                .map(|a| {
                    [0, 1].map(|k| {
                        let v = &views[k];
                        [v.play[a * n + i], v.loss[a * n + i] * scale]
                    })
                })
                .collect(),
        )
    }

    fn at(&self, path: &[usize]) -> Option<usize> {
        self.moments.iter().position(|m| m.path == path)
    }

    /// Suite après l'action `path.last()` du héros. Les suites déjà vues ne se recalculent pas.
    fn reach(&mut self, tables: &[Option<Table>], path: &[usize]) -> Option<usize> {
        if let Some(i) = self.at(path) {
            return Some(i);
        }
        let (last, before) = path.split_last()?;
        let from = self.reach(tables, before)?;
        let table = tables[self.table].as_ref()?;
        let Outcome::Ask(place) = &self.moments[from].outcome else { return None };
        let mut place = place.clone();
        let mut log = self.moments[from].log.clone();
        let mut cards = self.moments[from].cards;
        let mut rng = mix(self.seed, &[&[self.scene, 99], path].concat());
        let mut chosen = Some(*last);
        let outcome = loop {
            match place.kind() {
                Kind::Action { player, .. } => {
                    let player = *player;
                    if place.forced() && cards > 3 && chosen.is_none() {
                        log.push((cards - 3, Move::Check));
                    }
                    let view = place.stage.view(table, &place.path)?;
                    let n = place.reach[player].len();
                    if player == self.hero && chosen.is_none() {
                        // Une suite trop serrée pour être notée n'est pas posée.
                        let i = place.index(player, self.holes[player])?;
                        let scale = place.stage.game.pot / place.pot();
                        let firm = (0..view.moves.len()).all(|a| {
                            let raise = raises(&view.moves, a, place.stage.game.board.len());
                            sure(view.loss[a * n + i] * scale, view.play[a * n + i], raise)
                        });
                        break if firm && place.known() {
                            Outcome::Ask(place)
                        } else {
                            Outcome::Over(End::Stop)
                        };
                    }
                    let a = match chosen.take() {
                        Some(a) if a < view.moves.len() => a,
                        Some(_) => return None,
                        None => {
                            // L'adversaire joue sa main selon la stratégie calculée.
                            let i = place.index(player, self.holes[player])?;
                            let row = (0..view.moves.len()).map(|a| view.play[a * n + i]);
                            pick(&mut rng, row)?
                        }
                    };
                    log.push((cards - 3, view.moves[a]));
                    place = place.follow(&view, a);
                }
                Kind::Chance { .. } => {
                    if place.put()[0] >= place.stage.stack {
                        cards = 5;
                        break Outcome::Over(End::Showdown);
                    }
                    if !place.known() {
                        break Outcome::Over(End::Stop);
                    }
                    let keep = self.holes.map(Some);
                    let card = self.board[cards];
                    match place.next_street(&table.head, card, &keep) {
                        Ok(next) => {
                            cards += 1;
                            place = next;
                        }
                        Err(_) => break Outcome::Over(End::Stop),
                    }
                }
                Kind::Fold { loser } => break Outcome::Over(End::Fold(*loser)),
                Kind::Showdown => break Outcome::Over(End::Showdown),
            }
        };
        self.moments.push(Moment { path: path.to_vec(), log, cards, outcome });
        Some(self.moments.len() - 1)
    }

    fn shown(&self, c: Card) -> i64 {
        ((c & !3) + self.suits[(c & 3) as usize]) as i64
    }

    /// Texte JSON de la situation après les actions `path` du héros.
    pub fn tell(&mut self, tables: &[Option<Table>], path: &[usize]) -> Option<String> {
        let at = self.reach(tables, path)?;
        let table = tables[self.table].as_ref()?;
        let m = &self.moments[at];
        let mut t = Text::default();
        t.open('{').word("kind", "postflop").word("scene", SCENES[self.scene].id);
        let before = &LINES[self.table];
        t.put("seed", self.seed as i64).word("table", before.id).put("hero", self.hero as i64);
        let rake = [table.head.rake.rate, table.head.rake.cap];
        t.context(9, 6, before.stack, before.ante, rake, before.acts);
        t.key("hole").ints(self.holes[self.hero].map(|c| self.shown(c)));
        t.key("rival").ints(self.holes[1 - self.hero].map(|c| self.shown(c)));
        t.key("board").ints(self.board[..m.cards].iter().map(|c| self.shown(*c)));
        t.scaled("odds", self.odds, 1e4);
        t.key("log").open('[');
        for (street, x) in &m.log {
            let (kind, to) = code(x);
            t.ints([*street as i64, kind, to]);
        }
        t.close(']');
        match &m.outcome {
            Outcome::Over(end) => {
                let (name, who) = match end {
                    End::Fold(p) => ("fold", *p as i64),
                    End::Showdown => ("showdown", -1),
                    End::Stop => ("stop", -1),
                };
                t.key("end").open('{').word("type", name).put("loser", who).close('}');
            }
            Outcome::Ask(place) => self.ask(table, place, &mut t)?,
        }
        t.close('}');
        Some(t.0)
    }

    fn ask(&self, table: &Table, place: &Place, t: &mut Text) -> Option<()> {
        let me = self.hero;
        let game = &place.stage.game;
        let view = place.stage.view(table, &place.path)?;
        let i = place.index(me, self.holes[me])?;
        let n = game.hands[me].len();
        let (put, pot) = (place.put(), place.pot());
        let call = put[1 - me] - put[me];
        let scale = game.pot / pot;
        let loss = |a: usize| view.loss[a * n + i] * scale;
        let play = |a: usize| view.play[a * n + i];
        let count = view.moves.len();
        if (0..count).any(|a| !loss(a).is_finite()) {
            return None;
        }
        // Suite de la main après une action que la solution ne joue pas : la plus jouée des meilleures.
        let solution = (0..count)
            .filter(|a| grade(loss(*a), play(*a)) == Grade::Best)
            .max_by(|a, b| play(*a).total_cmp(&play(*b)))?;
        t.key("ask").open('{');
        t.scaled("pot", pot, 1.0).scaled("call", call, 1.0).put("best", solution as i64);
        t.key("options").open('[');
        for a in 0..count {
            let (kind, to) = code(&view.moves[a]);
            let g = grade(loss(a), play(a));
            // Gain compté depuis maintenant : se coucher vaut zéro.
            // Compté depuis « se coucher » quand on le peut : les tables gardent mieux les écarts.
            let gain = match view.moves.iter().position(|m| *m == Move::Fold) {
                Some(f) => (view.loss[f * n + i] - view.loss[a * n + i]) * game.pot,
                None => (view.best[i] - view.loss[a * n + i]) * game.pot + put[me],
            };
            t.open('{').put("kind", kind).put("to", to);
            t.scaled("play", play(a), 1000.0).scaled("gain", gain, 10.0);
            t.scaled("loss", loss(a), 1e4).put("grade", g as i64);
            let next = if g != Grade::Wrong && play(a) >= 0.05 { a } else { solution };
            t.put("next", next as i64).close('}');
        }
        t.close(']');
        let worst = (0..count).map(loss).fold(0.0, f32::max);
        t.scaled("spread", worst, 1e4).scaled("gap", place.stage.gap, 1e5);
        t.put("rounds", place.stage.live.as_ref().map_or(0, |l| l.done as i64));
        self.numbers(place, call, pot, t);
        t.close('}');
        Some(())
    }

    /// Ce que l'adversaire peut avoir, et les chiffres de la décision. Tout est compté, rien n'est tiré.
    fn numbers(&self, place: &Place, call: f32, pot: f32, t: &mut Text) {
        let me = self.hero;
        let game = &place.stage.game;
        let theirs = &game.hands[1 - me];
        let reach = &place.reach[1 - me];
        let hole = self.holes[me];
        let free = |h: &[Card; 2]| !h.iter().any(|c| hole.contains(c));
        t.scaled("equity", share(&game.board, hole, theirs, reach), 1000.0);
        if call > 0.0 {
            let rake = &game.rake;
            t.scaled("need", call / (pot + call - rake.on(pot + call)), 1000.0);
            // Part à défendre pour qu'un bluff de cette taille ne rapporte rien : le pot d'avant sa mise,
            // divisé par ce pot plus ce qu'il vient d'ajouter.
            // La commission se prend aussi sur un pot gagné sans abattage.
            let (added, won) = (place.added(), rake.on(pot - call));
            t.scaled("defend", 1.0 - added / (pot - won), 1000.0);
        }
        // Mains devant et derrière en ce moment, avec et sans les deux cartes du héros.
        let force = |h: &[Card; 2]| evaluate_cards(game.board.iter().chain(h).copied());
        let mine = force(&hole);
        let mut sides = [[0.0f32; 2]; 2];
        for (h, w) in theirs.iter().zip(reach) {
            let f = force(h);
            if f != mine {
                let side = &mut sides[(f < mine) as usize];
                side[0] += w;
                side[1] += if free(h) { *w } else { 0.0 };
            }
        }
        t.key("blocks").open('[');
        for [all, left] in sides {
            t.int(if all > 0.0 { ((1.0 - left / all) * 1000.0).round() as i64 } else { 0 });
        }
        t.close(']');
        seen(t, &game.board, hole, theirs, reach);
    }
}

/// Range adverse case par case et nombre de combinaisons, sans les cartes que le joueur voit.
pub fn seen(t: &mut Text, board: &[Card], hole: [Card; 2], theirs: &[[Card; 2]], reach: &[f32]) {
    let free = |h: &[Card; 2]| !h.iter().any(|c| hole.contains(c));
    let mut sums = [[0.0f32; 2]; TYPES];
    for (h, w) in theirs.iter().zip(reach).filter(|x| free(x.0)) {
        sums[hand_type(h[0], h[1])][0] += w;
    }
    for h in crate::multiway::combos() {
        if free(&h) && !h.iter().any(|c| board.contains(c)) {
            sums[hand_type(h[0], h[1])][1] += 1.0;
        }
    }
    let rows = sums.map(|[w, n]| if n > 0.0 { w / n } else { 0.0 });
    let top = rows.iter().fold(0f32, |a, b| a.max(*b)).max(1e-9);
    t.key("range").ints(rows.iter().map(|x| (x / top * 100.0).round() as i64));
    let total: f32 = theirs.iter().zip(reach).filter(|(h, _)| free(h)).map(|x| x.1).sum();
    let top = reach.iter().fold(0f32, |a, b| a.max(*b)).max(1e-9);
    t.scaled("combos", total / top, 10.0);
}

/// Équité exacte d'une seule main contre `reach`, toutes les cartes à venir énumérées. `equity` donne la
/// même valeur pour toute une range, ce qui coûte bien plus au flop.
pub fn share(board: &[Card], hole: [Card; 2], theirs: &[[Card; 2]], reach: &[f32]) -> f32 {
    let suits = |cards: &[Card]| {
        let mut out = [0u32; 4];
        cards.iter().for_each(|c| out[*c as usize & 3] |= 1 << (c >> 2));
        out
    };
    let with = |a: [u32; 4], b: [u32; 4]| [a[0] | b[0], a[1] | b[1], a[2] | b[2], a[3] | b[3]];
    let bit = |c: Card| 1u64 << c;
    let rivals: Vec<([u32; 4], u64, f64)> = theirs
        .iter()
        .zip(reach)
        .filter(|(h, w)| **w > 0.0 && !h.iter().any(|c| hole.contains(c)))
        .map(|(h, w)| (suits(h), bit(h[0]) | bit(h[1]), *w as f64))
        .collect();
    let deck: Vec<Card> = (0..52).filter(|c| !board.contains(c) && !hole.contains(c)).collect();
    let (seen, mine) = (suits(board), suits(&hole));
    let (mut won, mut all) = (0.0f64, 0.0f64);
    let mut add = |dealt: &[Card]| {
        let full = with(seen, suits(dealt));
        let gone = dealt.iter().fold(0, |m, c| m | bit(*c));
        let force = evaluate(with(full, mine));
        for (h, cards, w) in &rivals {
            if cards & gone == 0 {
                let other = evaluate(with(full, *h));
                all += w;
                won += w * [0.0, 0.5, 1.0][(force >= other) as usize + (force > other) as usize];
            }
        }
    };
    match board.len() {
        5 => add(&[]),
        4 => deck.iter().for_each(|c| add(&[*c])),
        _ => (0..deck.len()).for_each(|i| (0..i).for_each(|j| add(&[deck[i], deck[j]]))),
    }
    (won / all) as f32
}

/// Genre et montant d'une action, comme dans les tables : 0 se coucher, 1 parole, 2 suivre, 3 miser.
pub fn code(m: &Move) -> (i64, i64) {
    match m {
        Move::Fold => (0, 0),
        Move::Check => (1, 0),
        Move::Call => (2, 0),
        Move::Bet(to) => (3, to.round() as i64),
    }
}

//! Résolution par minimisation du regret (DCFR), range contre range, toutes cartes à venir énumérées.
//!
//! Le calcul est coupé en deux à la première carte à venir. Le tronc tient la rue de départ ; chaque
//! branche tient tout ce qui suit une carte. Une passe se fait donc en trois temps : le tronc donne la
//! probabilité d'arriver à chaque tirage, les branches répondent par des gains, le tronc conclut. Les
//! branches ne se parlent jamais : elles se répartissent sur des fils ou des workers sans mémoire commune.

use crate::cards::Card;
use crate::game::{Game, NONE, Ranking, Runout};
use crate::tree::{Kind, Move};

/// Regrets et stratégies d'une rue sur un tableau : en 16 bits avec une échelle par nœud pour les flops
/// entiers, ou en 32 bits flottants (`Game::wide`) pour les réponses en direct.
#[derive(Default)]
struct Block {
    regret: Vec<i16>,
    average: Vec<u16>,
    wide_regret: Vec<f32>,
    wide_average: Vec<f32>,
    scale: Vec<[f32; 2]>,
    /// Décisions imposées : leur stratégie ne change plus. Vide s'il n'y en a pas.
    fixed: Vec<bool>,
}

impl Block {
    fn is_fixed(&self, index: usize) -> bool {
        self.fixed.get(index).copied().unwrap_or(false)
    }
    /// Stratégie de l'itération, tirée des regrets, ou moyenne : une ligne de `n` mains par action.
    fn strategy(&self, at: usize, average: bool, out: &mut [f32], n: usize) {
        let cells = at..at + out.len();
        match (self.wide_regret.is_empty(), average) {
            (true, false) => fill(&self.regret[cells], out, |r| r.max(0) as f32),
            (true, true) => fill(&self.average[cells], out, |r| r as f32),
            (false, false) => fill(&self.wide_regret[cells], out, |r| r.max(0.0)),
            (false, true) => fill(&self.wide_average[cells], out, |r| r),
        }
        normalize(out, n);
    }
}

/// Gains gardés pour l'affichage, en valeur contrefactuelle.
#[derive(Default)]
struct Saved {
    /// Par action, pour le joueur qui parle.
    by_action: Vec<f32>,
    /// Pour son adversaire, au nœud même.
    other: Vec<f32>,
}

/// Une rue sur un tableau donné.
pub struct Layer {
    street: usize,
    block: Block,
    ranking: Option<Ranking>,
    /// Suites possibles. Vide dans le tronc, dont les suites sont tenues ailleurs.
    next: Vec<Branch>,
    saved: Option<Saved>,
}

pub struct Branch {
    pub runout: Runout,
    pub layer: Layer,
}

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Mode {
    /// Itération `t`, à partir de 1 : joue la stratégie courante et met à jour les regrets.
    Learn(u32),
    /// Gain des deux stratégies moyennes l'une contre l'autre.
    Average,
    /// Gain de la meilleure réponse à la stratégie moyenne adverse.
    Best,
}

/// Échange entre le tronc et les branches, pour une passe d'un joueur.
#[derive(Default, Clone)]
pub struct Slots {
    /// Probabilité que l'adversaire arrive à chaque tirage, par main.
    pub reach: Vec<f32>,
    /// Gains rendus par les branches, par main du joueur.
    pub value: Vec<f32>,
}

/// Tampons d'une passe, gardés d'une passe à l'autre : aucune réservation pendant le calcul.
#[derive(Default)]
pub struct Work {
    room: Vec<f32>,
    river: River,
}

#[derive(PartialEq, Clone, Copy)]
enum Phase {
    Collect,
    Provide,
}

struct Pass<'a> {
    game: &'a Game,
    /// Joueur dont on calcule les gains.
    player: usize,
    mode: Mode,
    /// Présent dans le tronc seulement.
    slots: Option<(&'a mut Slots, Phase)>,
    /// Facteurs d'oubli : regrets positifs, négatifs, moyenne.
    keep: [f32; 3],
    river: River,
}

/// Réglages de l'article « Solving Imperfect-Information Games via Discounted Regret Minimization »
/// (Brown et Sandholm) : alpha 1,5, bêta 0, gamma 2. `wide` à faux : gamma 3, qui oublie un peu plus vite
/// les premières itérations d'un flop entier.
pub fn discounts(mode: Mode, wide: bool) -> [f32; 3] {
    let Mode::Learn(t) = mode else { return [1.0; 3] };
    let t = (t - 1) as f32;
    // Racine carrée plutôt que puissance : même arrondi sur toutes les machines.
    let a = t * t.sqrt();
    [a / (a + 1.0), 0.5, {
        let x = t / (t + 1.0);
        if wide { x * x } else { x * x * x }
    }]
}

impl Layer {
    fn new(game: &Game, board: &[Card], with_next: bool) -> Layer {
        let street = board.len() - 3;
        let cells = game.cells(street);
        let next = if with_next && street < 2 {
            game.runouts(board).into_iter().map(|r| Branch::new(game, board, r)).collect()
        } else {
            vec![]
        };
        Layer {
            street,
            block: Block {
                regret: vec![0; if game.wide { 0 } else { cells }],
                average: vec![0; if game.wide { 0 } else { cells }],
                wide_regret: vec![0.0; if game.wide { cells } else { 0 }],
                wide_average: vec![0.0; if game.wide { cells } else { 0 }],
                scale: vec![[0.0; 2]; game.tree.shapes[street].nodes],
                fixed: vec![],
            },
            ranking: (street == 2).then(|| Ranking::new(game, board)),
            next,
            saved: None,
        }
    }

    pub fn trunk(game: &Game) -> Layer {
        Layer::new(game, &game.board, false)
    }

    /// Place nécessaire aux calculs intermédiaires.
    pub fn scratch(game: &Game) -> Work {
        let n = game.hands[0].len().max(game.hands[1].len());
        Work {
            room: vec![0.0; (game.tree.depth + 2) * (2 * game.tree.max_moves + 3) * n],
            river: River::default(),
        }
    }
}

impl Layer {
    /// Impose la stratégie d'un nœud : une ligne par action, une colonne par main.
    pub fn lock(&mut self, game: &Game, id: usize, strategy: &[f32]) {
        let Kind::Action { first, index, .. } = &game.tree.nodes[id].kind else { return };
        let at = offset(game, first);
        for (i, x) in strategy.iter().enumerate() {
            // Mêmes proportions dans les regrets et dans la moyenne : tous les modes la jouent.
            if game.wide {
                self.block.wide_regret[at + i] = *x;
                self.block.wide_average[at + i] = *x;
                continue;
            }
            self.block.regret[at + i] = (x * i16::MAX as f32).round() as i16;
            self.block.average[at + i] = (x * u16::MAX as f32).round() as u16;
        }
        self.block.fixed.resize(game.tree.shapes[self.street].nodes, false);
        self.block.fixed[*index] = true;
    }
}

impl Branch {
    pub fn new(game: &Game, board: &[Card], runout: Runout) -> Branch {
        let mut full = board.to_vec();
        full.push(runout.card);
        Branch { layer: Layer::new(game, &full, true), runout }
    }

    /// Gains de `pass.player` sous un tirage, ajoutés à `out` pour toutes les cartes équivalentes.
    fn add_values(
        &mut self,
        pass: &mut Pass,
        child: usize,
        reach: &[f32],
        out: &mut [f32],
        scratch: &mut [f32],
    ) {
        let game = pass.game;
        let (mine, rest) = scratch.split_at_mut(out.len());
        let (theirs, rest) = rest.split_at_mut(reach.len());
        block_card(game, 1 - pass.player, self.runout.card, reach, theirs);
        let fix = &self.runout.fix;
        theirs.iter_mut().zip(&fix[1 - pass.player]).for_each(|(x, f)| *x *= f);
        mine.fill(0.0);
        if theirs.iter().all(|r| *r == 0.0) {
            return;
        }
        pass.run(child, &mut self.layer, theirs, mine, rest);
        // Chacun a deux cartes : il en reste 45 possibles au turn, 44 à la rivière.
        let chance = self.runout.weight / (46 - self.layer.street) as f32;
        for (hand, v) in game.hands[pass.player].iter().zip(mine.iter_mut()) {
            *v = if hand.contains(&self.runout.card) { 0.0 } else { *v * chance };
        }
        mine.iter_mut().zip(&fix[pass.player]).for_each(|(x, f)| *x *= f);
        for (_, swap) in &self.runout.twins {
            match swap {
                None => out.iter_mut().zip(mine.iter()).for_each(|(o, v)| *o += v),
                Some(id) => {
                    let perm = game.swap(*id, pass.player);
                    out.iter_mut().zip(perm).for_each(|(o, i)| *o += mine[*i as usize]);
                }
            }
        }
    }
}

/// Copie `reach` en retirant les mains qui contiennent `card`.
fn block_card(game: &Game, player: usize, card: Card, reach: &[f32], out: &mut [f32]) {
    for ((o, r), h) in out.iter_mut().zip(reach).zip(&game.hands[player]) {
        *o = if h[0] == card || h[1] == card { 0.0 } else { *r };
    }
}

fn fill<T: Copy>(from: &[T], out: &mut [f32], f: impl Fn(T) -> f32) {
    out.iter_mut().zip(from).for_each(|(o, r)| *o = f(*r));
}
/// Ramène à 1 la somme des actions de chaque main, ou les joue également si toutes valent zéro. `x` : une ligne de `n` mains par action.
fn normalize(x: &mut [f32], n: usize) {
    let count = x.len() / n;
    let even = 1.0 / count as f32;
    // Par tranches de mains : totaux et inverses restent dans le cache le plus rapide.
    const WIDTH: usize = 64;
    let mut start = 0;
    while start < n {
        let width = (n - start).min(WIDTH);
        let mut total = [0.0f32; WIDTH];
        let mut add = [0.0f32; WIDTH];
        for a in 0..count {
            let row = &x[a * n + start..][..width];
            total.iter_mut().zip(row).for_each(|(t, v)| *t += v);
        }
        for (t, e) in total.iter_mut().zip(&mut add) {
            let some = *t > 0.0;
            *e = if some { 0.0 } else { even };
            *t = if some { 1.0 / *t } else { 0.0 };
        }
        for a in 0..count {
            let row = &mut x[a * n + start..][..width];
            for ((v, t), e) in row.iter_mut().zip(&total).zip(&add) {
                *v = *v * t + e;
            }
        }
        start += width;
    }
}

/// Plus grande valeur de `f`. Huit maximums séparés : le compilateur en fait des instructions vectorielles.
fn peak<A: Copy, B: Copy>(x: &[A], y: &[B], f: impl Fn(A, B) -> f32) -> f32 {
    let mut best = [0.0f32; 8];
    let (a, b) = (x.chunks_exact(8), y.chunks_exact(8));
    for (v, w) in a.remainder().iter().zip(b.remainder()) {
        best[0] = best[0].max(f(*v, *w));
    }
    for (a, b) in a.zip(b) {
        for l in 0..8 {
            let v = f(a[l], b[l]);
            best[l] = if v > best[l] { v } else { best[l] };
        }
    }
    best.into_iter().fold(0.0, f32::max)
}

impl Pass<'_> {
    /// Écrit dans `out` le gain contrefactuel de chaque main de `self.player` au nœud `id`.
    fn walk(
        &mut self,
        id: usize,
        layer: &mut Layer,
        reach: &[f32],
        out: &mut [f32],
        scratch: &mut [f32],
    ) {
        let game = self.game;
        let node = &game.tree.nodes[id];
        match &node.kind {
            Kind::Fold { loser } => {
                let gain = fold_gain(game, id, *loser, self.player);
                fold(game, self.player, reach, gain, out);
            }
            Kind::Showdown => unreachable!("abattage avant la rivière"),
            Kind::Chance { child, slot } => {
                out.fill(0.0);
                if let Some((slots, phase)) = &mut self.slots {
                    if *phase == Phase::Collect {
                        slots.reach[slot * reach.len()..][..reach.len()].copy_from_slice(reach);
                    } else {
                        out.copy_from_slice(&slots.value[slot * out.len()..][..out.len()]);
                    }
                    return;
                }
                for branch in &mut layer.next {
                    branch.add_values(self, *child, reach, out, scratch);
                }
            }
            Kind::Action { player, moves, first, index } => {
                let n = game.hands[*player].len();
                let cells = moves.len() * n;
                let at = offset(game, first);
                let (strategy, rest) = scratch.split_at_mut(cells);
                if *player == self.player {
                    let (values, rest) = rest.split_at_mut(cells);
                    for (a, (_, child)) in moves.iter().enumerate() {
                        self.walk(*child, layer, reach, &mut values[a * n..][..n], rest);
                    }
                    self.own(layer, at, *index, values, out, strategy);
                } else {
                    self.theirs(layer, at, *index, reach, strategy);
                    let (value, rest) = rest.split_at_mut(out.len());
                    out.fill(0.0);
                    for (a, (_, child)) in moves.iter().enumerate() {
                        let theirs = &strategy[a * n..][..n];
                        if theirs.iter().all(|r| *r == 0.0) && !self.collecting() {
                            continue;
                        }
                        self.walk(*child, layer, theirs, value, rest);
                        out.iter_mut().zip(value.iter()).for_each(|(o, v)| *o += v);
                    }
                    if let Some(s) = &mut layer.saved {
                        s.other[index * STRIDE..][..out.len()].copy_from_slice(out);
                    }
                }
            }
        }
    }

    /// Calcule un sous-arbre : récursion simple, sauf à la rivière où les abattages sont groupés.
    fn run(
        &mut self,
        id: usize,
        layer: &mut Layer,
        reach: &[f32],
        out: &mut [f32],
        scratch: &mut [f32],
    ) {
        if layer.street < 2 {
            return self.walk(id, layer, reach, out, scratch);
        }
        self.river.start(reach);
        self.descend(id, layer, 0);
        let ranking = layer.ranking.as_ref().expect("abattage avant la rivière");
        self.river.evaluate(self.game, self.player, ranking);
        self.river.count = 1;
        self.climb(id, layer, 0, out, scratch);
    }

    /// Descente : probabilités de chaque suite d'actions adverses, et moyenne de sa stratégie.
    fn descend(&mut self, id: usize, layer: &mut Layer, line: usize) {
        let Kind::Action { player, moves, first, index } = &self.game.tree.nodes[id].kind else {
            return;
        };
        if *player == self.player {
            for (_, child) in moves {
                self.descend(*child, layer, line);
            }
            return;
        }
        let n = self.game.hands[*player].len();
        let mut river = std::mem::take(&mut self.river);
        let next = river.count;
        river.count += moves.len();
        if river.reach.len() < river.count * n {
            river.reach.resize(river.count * n, 0.0);
        }
        let (before, after) = river.reach.split_at_mut(next * n);
        let reach = &before[line * n..][..n];
        let lines = &mut after[..moves.len() * n];
        self.theirs(layer, offset(self.game, first), *index, reach, lines);
        self.river = river;
        for (a, (_, child)) in moves.iter().enumerate() {
            self.descend(*child, layer, next + a);
        }
    }

    /// Remontée : gains, puis regrets. Numérote les suites dans le même ordre que la descente.
    fn climb(
        &mut self,
        id: usize,
        layer: &mut Layer,
        line: usize,
        out: &mut [f32],
        scratch: &mut [f32],
    ) {
        let game = self.game;
        let node = &game.tree.nodes[id];
        match &node.kind {
            Kind::Fold { loser } => {
                let gain = fold_gain(game, id, *loser, self.player);
                let all = &self.river.all[line * out.len()..][..out.len()];
                out.iter_mut().zip(all).for_each(|(o, t)| *o = t * gain);
            }
            Kind::Showdown => {
                // Le vainqueur paie le prélèvement ; en cas de partage, chacun en paie la moitié.
                let [lose, win] = game.ends(id, self.player);
                let swing = (win - lose) / 2.0;
                let all = &self.river.all[line * out.len()..][..out.len()];
                let won = &self.river.won[line * out.len()..][..out.len()];
                for ((o, t), w) in out.iter_mut().zip(all).zip(won) {
                    *o = lose * t + swing * w;
                }
                if !game.prizes.is_empty() {
                    let bonus = game.tie_bonus(id, self.player);
                    let tied = &self.river.tied[line * out.len()..][..out.len()];
                    out.iter_mut().zip(tied).for_each(|(o, t)| *o += bonus * t);
                }
            }
            Kind::Chance { .. } => unreachable!("aucune carte après la rivière"),
            Kind::Action { player, moves, first, index } => {
                let n = out.len();
                if *player == self.player {
                    let cells = moves.len() * n;
                    let (values, rest) = scratch.split_at_mut(cells);
                    for (a, (_, child)) in moves.iter().enumerate() {
                        self.climb(*child, layer, line, &mut values[a * n..][..n], rest);
                    }
                    let at = offset(game, first);
                    self.own(layer, at, *index, values, out, &mut rest[..cells]);
                } else {
                    let next = self.river.count;
                    self.river.count += moves.len();
                    let (value, rest) = scratch.split_at_mut(n);
                    self.climb(moves[0].1, layer, next, out, rest);
                    for (a, (_, child)) in moves.iter().enumerate().skip(1) {
                        self.climb(*child, layer, next + a, value, rest);
                        out.iter_mut().zip(value.iter()).for_each(|(o, v)| *o += v);
                    }
                    if let Some(s) = &mut layer.saved {
                        s.other[index * STRIDE..][..n].copy_from_slice(out);
                    }
                }
            }
        }
    }

    /// Nœud où l'adversaire parle : probabilité d'arriver à chaque suite, et moyenne qu'on en garde.
    fn theirs(&self, layer: &mut Layer, at: usize, index: usize, reach: &[f32], next: &mut [f32]) {
        let cells = next.len();
        let learn = matches!(self.mode, Mode::Learn(_));
        layer.block.strategy(at, !learn, next, reach.len());
        for row in next.chunks_exact_mut(reach.len()) {
            row.iter_mut().zip(reach).for_each(|(s, r)| *s *= r);
        }
        if learn && !self.collecting() && !layer.block.is_fixed(index) {
            if self.game.wide {
                let stored = &mut layer.block.wide_average[at..][..cells];
                let keep = self.keep[2];
                stored.iter_mut().zip(next.iter()).for_each(|(o, s)| *o = *o * keep + s);
                return;
            }
            let stored = &mut layer.block.average[at..][..cells];
            self.learn_average(stored, &mut layer.block.scale[index][1], next);
        }
    }

    /// Nœud où parle le joueur calculé : gain de sa main, puis regrets de chaque action.
    fn own(
        &self,
        layer: &mut Layer,
        at: usize,
        index: usize,
        values: &mut [f32],
        out: &mut [f32],
        strategy: &mut [f32],
    ) {
        let n = out.len();
        if let Some(s) = &mut layer.saved {
            s.by_action[at..][..values.len()].copy_from_slice(values);
        }
        let fixed = layer.block.is_fixed(index);
        if self.mode == Mode::Best && !fixed {
            out.copy_from_slice(&values[..n]);
            for row in values[n..].chunks_exact(n) {
                out.iter_mut().zip(row).for_each(|(o, v)| *o = if *v > *o { *v } else { *o });
            }
            return;
        }
        let learn = matches!(self.mode, Mode::Learn(_));
        layer.block.strategy(at, !learn, strategy, n);
        out.fill(0.0);
        for (v, s) in values.chunks_exact(n).zip(strategy.chunks_exact(n)) {
            out.iter_mut().zip(v).zip(s).for_each(|((o, v), s)| *o += v * s);
        }
        if learn && !self.collecting() && !fixed {
            if self.game.wide {
                let [up, down, _] = self.keep;
                let stored = &mut layer.block.wide_regret[at..][..values.len()];
                for (old, row) in stored.chunks_exact_mut(n).zip(values.chunks_exact(n)) {
                    for ((r, v), base) in old.iter_mut().zip(row).zip(out.iter()) {
                        *r = v - base + *r * if *r > 0.0 { up } else { down };
                    }
                }
                return;
            }
            let stored = &mut layer.block.regret[at..][..values.len()];
            self.learn_regrets(stored, &mut layer.block.scale[index][0], values, out);
        }
    }

    fn collecting(&self) -> bool {
        matches!(&self.slots, Some((_, Phase::Collect)))
    }

    /// Ajoute les regrets de cette itération. `values` sert de brouillon.
    fn learn_regrets(&self, stored: &mut [i16], scale: &mut f32, values: &mut [f32], node: &[f32]) {
        let [up, down, _] = self.keep;
        let (up, down) = (up * *scale, down * *scale);
        let n = node.len();
        for (row, old) in values.chunks_exact_mut(n).zip(stored.chunks_exact(n)) {
            for ((v, base), r) in row.iter_mut().zip(node).zip(old) {
                let r = *r as f32;
                *v = *v - base + if r > 0.0 { r * up } else { r * down };
            }
        }
        let top = peak(values, values, |v, _| v.abs());
        let inverse = unit(scale, top, i16::MAX as f32);
        for (s, v) in stored.iter_mut().zip(values.iter()) {
            let x = v * inverse;
            // SAFETY: `|x| <= i16::MAX`, puisque `inverse` ramène la plus grande valeur à ce maximum.
            *s =
                unsafe { (x + if x >= 0.0 { 0.5 } else { -0.5 }).to_int_unchecked::<i32>() } as i16;
        }
    }

    /// Ajoute à la moyenne la stratégie de cette itération, pondérée par la probabilité d'arriver.
    fn learn_average(&self, stored: &mut [u16], scale: &mut f32, played: &[f32]) {
        let keep = self.keep[2] * *scale;
        // Deux passages au lieu d'un brouillon : la plus grande valeur, puis l'écriture.
        let top = peak(stored, played, |o, s| s + o as f32 * keep);
        let inverse = unit(scale, top, u16::MAX as f32);
        for (o, s) in stored.iter_mut().zip(played) {
            let x = (s + *o as f32 * keep) * inverse + 0.5;
            // SAFETY: `0 <= x <= u16::MAX + 1`, pour la même raison que les regrets.
            *o = unsafe { x.to_int_unchecked::<i32>() } as u16;
        }
    }
}

/// Règle l'échelle pour que `top` tienne sur `max`, et rend son inverse. Là où plus personne n'arrive,
/// les regrets sont divisés par deux à chaque itération : trop petits pour être inversés, ils valent zéro.
fn unit(scale: &mut f32, top: f32, max: f32) -> f32 {
    let alive = top > 1e-30;
    *scale = if alive { top / max } else { 0.0 };
    if alive { 1.0 / *scale } else { 0.0 }
}

/// Début des données d'un nœud dans le bloc de sa rue.
fn offset(game: &Game, first: &[usize; 2]) -> usize {
    first[0] * game.hands[0].len() + first[1] * game.hands[1].len()
}

fn fold_gain(game: &Game, id: usize, loser: usize, player: usize) -> f32 {
    game.ends(id, player)[(loser != player) as usize]
}

const LANES: usize = 8;
type Lanes = [f32; LANES];

fn add(x: &mut Lanes, y: &Lanes) {
    x.iter_mut().zip(y).for_each(|(x, y)| *x += y);
}
/// Ajoute le poids des mains sans carte commune : le total moins celles qui contiennent `a` ou `b`.
fn add_free(x: &mut Lanes, total: &Lanes, a: &Lanes, b: &Lanes) {
    for l in 0..LANES {
        x[l] += total[l] - a[l] - b[l];
    }
}

/// Range `used` lignes de `n` valeurs en colonnes : une main par rangée, une ligne par voie.
fn gather(lines: &[f32], n: usize, used: usize, out: &mut [Lanes]) {
    // Les voies inutilisées relisent la dernière ligne : leur résultat est ignoré.
    let rows: [&[f32]; LANES] = std::array::from_fn(|l| &lines[l.min(used - 1) * n..][..n]);
    let [a, b, c, d, e, f, g, h] = rows;
    for (i, o) in out[..n].iter_mut().enumerate() {
        *o = [a[i], b[i], c[i], d[i], e[i], f[i], g[i], h[i]];
    }
}

/// L'inverse de `gather`.
fn scatter(columns: &[Lanes], lines: &mut [f32], n: usize, used: usize) {
    // Deux lignes à la fois : assez pour lire une rangée par registre, assez peu pour le cache.
    for (pair, rows) in lines[..used * n].chunks_mut(2 * n).enumerate() {
        let (first, second) = rows.split_at_mut(n);
        for (o, c) in first.iter_mut().zip(columns) {
            *o = c[2 * pair];
        }
        for (o, c) in second.iter_mut().zip(columns) {
            *o = c[2 * pair + 1];
        }
    }
}

/// Fins de coup d'une rivière. Une « ligne » est une suite d'actions adverses : les nœuds du joueur ne
/// changent pas les probabilités de l'adversaire, donc plusieurs fins de coup partagent une ligne.
#[derive(Default)]
struct River {
    count: usize,
    /// Probabilités de l'adversaire, une rangée par ligne.
    reach: Vec<f32>,
    /// Poids des mains adverses compatibles, par ligne et par main.
    all: Vec<f32>,
    /// Poids des mains battues, deux fois, plus les égalités une fois.
    won: Vec<f32>,
    /// Poids des mains à égalité. Rempli en tournoi seulement.
    tied: Vec<f32>,
    /// Brouillons d'`evaluate`, huit lignes côte à côte.
    lanes: [Vec<Lanes>; 3],
}

impl River {
    fn start(&mut self, reach: &[f32]) {
        self.count = 1;
        if self.reach.len() < reach.len() {
            self.reach.resize(reach.len(), 0.0);
        }
        self.reach[..reach.len()].copy_from_slice(reach);
    }

    /// Balaie les mains par force croissante, pour huit lignes à la fois.
    fn evaluate(&mut self, game: &Game, player: usize, ranking: &Ranking) {
        let (n, m) = (game.hands[player].len(), game.hands[1 - player].len());
        let (hands, others) = (&game.hands[player], &game.hands[1 - player]);
        let same = &game.same[player];
        let (mine, theirs) = (&ranking.order[player], &ranking.order[1 - player]);
        self.all.resize(self.all.len().max(self.count * n), 0.0);
        self.won.resize(self.won.len().max(self.count * n), 0.0);
        let ties = !game.prizes.is_empty();
        let [mut input, mut result, mut tied] = std::mem::take(&mut self.lanes);
        input.resize(m, [0.0; LANES]);
        result.resize(n, [0.0; LANES]);
        tied.resize(if ties { n } else { 0 }, [0.0; LANES]);
        if ties {
            self.tied.resize(self.tied.len().max(self.count * n), 0.0);
        }
        for start in (0..self.count).step_by(LANES) {
            let used = LANES.min(self.count - start);
            gather(&self.reach[start * m..], m, used, &mut input);
            result.fill([0.0; LANES]);
            // Une main qui tient une carte du tableau n'est pas balayée : sa case ne doit rien garder d'avant.
            tied.fill([0.0; LANES]);
            let mut total: Lanes = [0.0; LANES];
            let mut by_card: [Lanes; 52] = [[0.0; LANES]; 52];
            let mut j = 0;
            // Première moitié : mains strictement battues. Seconde : battues ou à égalité.
            for group in mine.chunk_by(|x, y| x.0 == y.0) {
                for limit in [group[0].0, group[0].0 + 1] {
                    while j < theirs.len() && theirs[j].0 < limit {
                        let k = theirs[j].1 as usize;
                        add(&mut total, &input[k]);
                        add(&mut by_card[others[k][0] as usize], &input[k]);
                        add(&mut by_card[others[k][1] as usize], &input[k]);
                        j += 1;
                    }
                    for (_, h) in group {
                        let [a, b] = hands[*h as usize];
                        let r = &mut result[*h as usize];
                        add_free(r, &total, &by_card[a as usize], &by_card[b as usize]);
                        if ties && limit == group[0].0 {
                            tied[*h as usize] = *r;
                        }
                    }
                }
                for (_, h) in group {
                    if same[*h as usize] != NONE {
                        add(&mut result[*h as usize], &input[same[*h as usize] as usize]);
                    }
                }
            }
            scatter(&result, &mut self.won[start * n..], n, used);
            if ties {
                // Battues deux fois et égalités une fois, moins les battues comptées à part.
                for (t, r) in tied.iter_mut().zip(&result) {
                    t.iter_mut().zip(r).for_each(|(t, r)| *t = r - 2.0 * *t);
                }
                scatter(&tied, &mut self.tied[start * n..], n, used);
            }
            for (_, k) in &theirs[j..] {
                let k = *k as usize;
                add(&mut total, &input[k]);
                add(&mut by_card[others[k][0] as usize], &input[k]);
                add(&mut by_card[others[k][1] as usize], &input[k]);
            }
            for (_, h) in mine {
                let [a, b] = hands[*h as usize];
                let r = &mut result[*h as usize];
                *r = match same[*h as usize] {
                    NONE => [0.0; LANES],
                    twin => input[twin as usize],
                };
                add_free(r, &total, &by_card[a as usize], &by_card[b as usize]);
            }
            scatter(&result, &mut self.all[start * n..], n, used);
        }
        self.lanes = [input, result, tied];
    }
}

/// Place réservée par nœud pour les gains de l'adversaire.
const STRIDE: usize = 1326;

/// Le coup s'arrête : `gain` pour chaque main, pondéré par les mains adverses compatibles.
pub fn fold(game: &Game, player: usize, reach: &[f32], gain: f32, out: &mut [f32]) {
    let mut total = 0.0f64;
    let mut by_card = [0.0f64; 52];
    for (r, h) in reach.iter().zip(&game.hands[1 - player]) {
        let r = *r as f64;
        total += r;
        by_card[h[0] as usize] += r;
        by_card[h[1] as usize] += r;
    }
    for ((o, h), same) in out.iter_mut().zip(&game.hands[player]).zip(&game.same[player]) {
        // La main identique est retirée deux fois, une par carte : on la rend une fois.
        let back = if *same == NONE { 0.0 } else { reach[*same as usize] as f64 };
        *o = (total - by_card[h[0] as usize] - by_card[h[1] as usize] + back) as f32 * gain;
    }
}

/// Abattage : `half` en cas de partage, `half ± swing` en cas de victoire ou de défaite.
/// Deux balayages des mains triées par force au lieu de comparer chaque paire.
pub fn showdown(
    game: &Game,
    player: usize,
    ranking: &Ranking,
    reach: &[f32],
    half: f32,
    swing: f32,
    out: &mut [f32],
) {
    fold(game, player, reach, half, out);
    let swing = swing as f64;
    let mine = &ranking.order[player];
    let theirs = &ranking.order[1 - player];
    let hands = &game.hands[1 - player];
    let blocked = |by: &[f64; 52], h: &[Card; 2]| by[h[0] as usize] + by[h[1] as usize];

    let mut beaten = 0.0f64;
    let mut by_card = [0.0f64; 52];
    let mut j = 0;
    let mut seen = vec![];
    // Mains impossibles sur ce tableau : gain nul.
    if mine.len() != out.len() {
        seen = vec![false; out.len()];
    }
    for (force, i) in mine {
        while j < theirs.len() && theirs[j].0 < *force {
            let k = theirs[j].1 as usize;
            let r = reach[k] as f64;
            beaten += r;
            by_card[hands[k][0] as usize] += r;
            by_card[hands[k][1] as usize] += r;
            j += 1;
        }
        let i = *i as usize;
        let h = &game.hands[player][i];
        out[i] += ((beaten - blocked(&by_card, h)) * swing) as f32;
        if !seen.is_empty() {
            seen[i] = true;
        }
    }
    let mut better = 0.0f64;
    let mut by_card = [0.0f64; 52];
    let mut j = theirs.len();
    for (force, i) in mine.iter().rev() {
        while j > 0 && theirs[j - 1].0 > *force {
            j -= 1;
            let k = theirs[j].1 as usize;
            let r = reach[k] as f64;
            better += r;
            by_card[hands[k][0] as usize] += r;
            by_card[hands[k][1] as usize] += r;
        }
        let i = *i as usize;
        let h = &game.hands[player][i];
        out[i] -= ((better - blocked(&by_card, h)) * swing) as f32;
    }
    for (o, s) in out.iter_mut().zip(&seen) {
        if !s {
            *o = 0.0;
        }
    }
}

/* Les trois temps d'une passe */

impl Slots {
    pub fn new(game: &Game, player: usize) -> Slots {
        let n = game.tree.shapes[game.board.len() - 3].slots;
        Slots {
            reach: vec![0.0; n * game.hands[1 - player].len()],
            value: vec![0.0; n * game.hands[player].len()],
        }
    }
}

/// Premier temps : probabilités d'arrivée à chaque tirage.
pub fn collect(
    game: &Game,
    trunk: &mut Layer,
    player: usize,
    mode: Mode,
    slots: &mut Slots,
    work: &mut Work,
) {
    slots.reach.fill(0.0);
    let mut out = vec![0.0; game.hands[player].len()];
    let mut pass = Pass {
        game,
        player,
        mode,
        slots: Some((slots, Phase::Collect)),
        keep: discounts(mode, game.wide),
        river: std::mem::take(&mut work.river),
    };
    pass.run(0, trunk, &game.weights[1 - player], &mut out, &mut work.room);
    work.river = pass.river;
}

/// Deuxième temps : gains après la carte de `branch`, ajoutés à `value`.
pub fn respond(
    game: &Game,
    branch: &mut Branch,
    player: usize,
    mode: Mode,
    reach: &[f32],
    value: &mut [f32],
    work: &mut Work,
) {
    let street = game.board.len() - 3;
    let (n, m) = (game.hands[player].len(), game.hands[1 - player].len());
    let mut pass = Pass {
        game,
        player,
        mode,
        slots: None,
        keep: discounts(mode, game.wide),
        river: std::mem::take(&mut work.river),
    };
    for node in &game.tree.nodes {
        if let (Kind::Chance { child, slot }, true) = (&node.kind, node.street == street) {
            let theirs = &reach[slot * m..][..m];
            let out = &mut value[slot * n..][..n];
            branch.add_values(&mut pass, *child, theirs, out, &mut work.room);
        }
    }
    work.river = pass.river;
}

/// Troisième temps : gains à la racine, et apprentissage dans le tronc.
pub fn conclude(
    game: &Game,
    trunk: &mut Layer,
    player: usize,
    mode: Mode,
    slots: &mut Slots,
    work: &mut Work,
) -> Vec<f32> {
    let mut out = vec![0.0; game.hands[player].len()];
    let mut pass = Pass {
        game,
        player,
        mode,
        slots: Some((slots, Phase::Provide)),
        keep: discounts(mode, game.wide),
        river: std::mem::take(&mut work.river),
    };
    pass.run(0, trunk, &game.weights[1 - player], &mut out, &mut work.room);
    work.river = pass.river;
    out
}

/// Gain moyen d'un joueur, à partir de ses gains par main à la racine.
pub fn mean(game: &Game, player: usize, values: &[f32]) -> f64 {
    let mut pairs = vec![0.0; game.hands[player].len()];
    fold(game, player, &game.weights[1 - player], 1.0, &mut pairs);
    let w = &game.weights[player];
    let sum = |x: &[f32]| w.iter().zip(x).map(|(w, v)| *w as f64 * *v as f64).sum::<f64>();
    sum(values) / sum(&pairs)
}

/// Équité de chaque main contre `reach`, exacte : toutes les cartes à venir sont énumérées.
pub fn equity(game: &Game, player: usize, board: &[Card], reach: &[f32]) -> Vec<f32> {
    let n = game.hands[player].len();
    let mut sum = vec![0.0f64; n];
    let mut row = vec![0.0f32; n];
    let mut add = |full: &[Card]| {
        let dealt = &full[board.len()..];
        let free = |p: usize, i: usize| !game.hands[p][i].iter().any(|c| dealt.contains(c));
        let theirs: Vec<f32> = reach
            .iter()
            .enumerate()
            .map(|(i, r)| if free(1 - player, i) { *r } else { 0.0 })
            .collect();
        showdown(game, player, &Ranking::new(game, full), &theirs, 0.5, 0.5, &mut row);
        sum.iter_mut().zip(&row).for_each(|(s, v)| *s += *v as f64);
    };
    let deck: Vec<Card> = (0..52).filter(|c| !board.contains(c)).collect();
    let mut full = board.to_vec();
    match board.len() {
        5 => add(&full),
        4 => {
            for c in &deck {
                full.truncate(4);
                full.push(*c);
                add(&full);
            }
        }
        _ => {
            for (i, a) in deck.iter().enumerate() {
                for b in &deck[..i] {
                    full.truncate(3);
                    full.extend([*a, *b]);
                    add(&full);
                }
            }
        }
    }
    let runouts = [990.0, 44.0, 1.0][board.len() - 3];
    let mut pairs = vec![0.0; n];
    fold(game, player, reach, 1.0, &mut pairs);
    sum.iter()
        .zip(&pairs)
        .map(|(s, w)| if *w > 1e-9 { (s / runouts / *w as f64) as f32 } else { f32::NAN })
        .collect()
}

/* Lecture des résultats */

/// Ce qu'on affiche à un nœud d'action.
pub struct View {
    pub player: usize,
    pub moves: Vec<Move>,
    /// Une ligne par action, une colonne par main du joueur qui parle.
    pub strategy: Vec<f32>,
    /// Gain moyen de chaque action, par main.
    pub gains: Vec<f32>,
    /// Gain moyen de l'adversaire, par main.
    pub other: Vec<f32>,
    /// Probabilité d'arriver ici, par main de chaque joueur.
    pub reach: [Vec<f32>; 2],
}

impl Layer {
    fn keep_values(&mut self, game: &Game) {
        let s = self.street;
        self.saved = Some(Saved {
            by_action: vec![0.0; game.cells(s)],
            other: vec![0.0; game.tree.shapes[s].nodes * STRIDE],
        });
    }

    pub(crate) fn strategy_at(&self, game: &Game, id: usize) -> Vec<f32> {
        let Kind::Action { player, moves, first, .. } = &game.tree.nodes[id].kind else {
            return vec![];
        };
        let n = game.hands[*player].len();
        let at = offset(game, first);
        let mut out = vec![0.0; moves.len() * n];
        self.block.strategy(at, true, &mut out, n);
        out
    }

    /// Descend de `from` en suivant `path` (rangs d'action) et met à jour les probabilités d'arrivée.
    fn follow(&self, game: &Game, from: usize, path: &[usize], reach: &mut [Vec<f32>; 2]) -> usize {
        let mut id = from;
        for a in path {
            let Kind::Action { player, moves, .. } = &game.tree.nodes[id].kind else { break };
            let n = game.hands[*player].len();
            let strategy = self.strategy_at(game, id);
            reach[*player].iter_mut().zip(&strategy[a * n..]).for_each(|(r, s)| *r *= s);
            id = moves[*a].1;
        }
        id
    }

    fn view(&self, game: &Game, id: usize, reach: [Vec<f32>; 2]) -> Option<View> {
        let Kind::Action { player, moves, first, index } = &game.tree.nodes[id].kind else {
            return None;
        };
        let saved = self.saved.as_ref()?;
        let n = game.hands[*player].len();
        let at = offset(game, first);
        // Gain contrefactuel divisé par le poids des mains adverses compatibles : gain moyen réel.
        let per_hand = |p: usize, values: &[f32]| -> Vec<f32> {
            let mut pairs = vec![0.0; game.hands[p].len()];
            fold(game, p, &reach[1 - p], 1.0, &mut pairs);
            values
                .chunks_exact(pairs.len())
                .flat_map(|row| {
                    row.iter().zip(&pairs).map(|(v, w)| if *w > 1e-9 { v / w } else { f32::NAN })
                })
                .collect()
        };
        let m = game.hands[1 - player].len();
        Some(View {
            player: *player,
            moves: moves.iter().map(|m| m.0).collect(),
            strategy: self.strategy_at(game, id),
            gains: per_hand(*player, &saved.by_action[at..][..moves.len() * n]),
            other: per_hand(1 - player, &saved.other[index * STRIDE..][..m]),
            reach,
        })
    }

    /// Calcule et garde les gains moyens de cette rue pour des probabilités d'arrivée données.
    fn price(&mut self, game: &Game, from: usize, reach: &[Vec<f32>; 2], work: &mut Work) {
        self.keep_values(game);
        for player in 0..2 {
            let mut out = vec![0.0; game.hands[player].len()];
            let mode = Mode::Average;
            let river = std::mem::take(&mut work.river);
            let mut pass = Pass { game, player, mode, slots: None, keep: [1.0; 3], river };
            pass.run(from, self, &reach[1 - player], &mut out, &mut work.room);
            work.river = pass.river;
        }
    }
}

/// Prépare le tronc à garder les gains de la prochaine passe `Mode::Average`.
pub fn keep_trunk_values(game: &Game, trunk: &mut Layer) {
    trunk.keep_values(game);
}

/// Arrivée sur un nœud du tronc : probabilités, et vue s'il s'agit d'une décision.
pub fn look_trunk(
    game: &Game,
    trunk: &Layer,
    path: &[usize],
) -> (usize, [Vec<f32>; 2], Option<View>) {
    let mut reach = game.weights.clone();
    let id = trunk.follow(game, 0, path, &mut reach);
    (id, reach.clone(), trunk.view(game, id, reach))
}

/// Même chose après une ou deux cartes. `reach` : arrivée au tirage `chance`. `streets` : pour chaque
/// carte tombée, la carte et les actions jouées ensuite. La première carte est celle de `branch`.
pub fn look_branch(
    game: &Game,
    branch: &mut Branch,
    chance: usize,
    mut reach: [Vec<f32>; 2],
    streets: &[(Card, Vec<usize>)],
    work: &mut Work,
) -> Option<(usize, [Vec<f32>; 2], Option<View>)> {
    let mut id = chance;
    let mut layer = &mut branch.layer;
    let mut runout = &branch.runout;
    // Échanges faits pour se ramener aux cartes représentantes, à défaire à la fin.
    let mut swaps: Vec<usize> = vec![];
    for (depth, (card, path)) in streets.iter().enumerate() {
        let card = swaps.iter().fold(*card, |c, s| Game::swap_card(*s, c));
        if depth > 0 {
            let found = layer.next.iter().position(|b| b.runout.twins.iter().any(|t| t.0 == card));
            let next = &mut layer.next[found?];
            layer = &mut next.layer;
            runout = &next.runout;
        }
        let Kind::Chance { child, .. } = game.tree.nodes[id].kind else { return None };
        if let Some((_, Some(swap))) = runout.twins.iter().find(|t| t.0 == card) {
            swaps.push(*swap);
            for p in 0..2 {
                reach[p] = permute(&reach[p], game.swap(*swap, p));
            }
        }
        for (p, r) in reach.iter_mut().enumerate() {
            let before = r.clone();
            block_card(game, p, runout.card, &before, r);
        }
        let start = reach.clone();
        id = layer.follow(game, child, path, &mut reach);
        if depth + 1 == streets.len() {
            layer.price(game, child, &start, work);
        }
    }
    let mut view = layer.view(game, id, reach.clone());
    layer.saved = None;
    for s in swaps.iter().rev() {
        for p in 0..2 {
            reach[p] = permute(&reach[p], game.swap(*s, p));
        }
        if let Some(v) = &mut view {
            v.strategy = permute(&v.strategy, game.swap(*s, v.player));
            v.gains = permute(&v.gains, game.swap(*s, v.player));
            v.other = permute(&v.other, game.swap(*s, 1 - v.player));
            v.reach = reach.clone();
        }
    }
    Some((id, reach, view))
}

fn permute(x: &[f32], perm: &[u16]) -> Vec<f32> {
    x.chunks_exact(perm.len()).flat_map(|row| perm.iter().map(|i| row[*i as usize])).collect()
}

#[cfg(test)]
mod tests {
    use super::unit;

    #[test]
    fn a_vanishing_node_never_overflows() {
        let mut scale = 1.0;
        for top in [0.0, 1e-44, 1e-38, 1e-31, 1e-29, 1.0, 1e9] {
            let inverse = unit(&mut scale, top, i16::MAX as f32);
            assert!(inverse.is_finite() && (top * inverse) <= i16::MAX as f32 * 1.0001, "{top}");
        }
    }
}

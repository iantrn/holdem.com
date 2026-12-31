//! Le solveur face à des références qu'il ne partage pas : dénombrements, jeux résolus sur le papier,
//! calcul naïf main contre main et carte par carte.

use solver::cards::{COMBOS, Card, evaluate_cards, parse_cards};
use solver::game::{Game, Ranking};
use solver::native::Solver;
use solver::range::parse_range;
use solver::solve::{equity, fold, showdown};
use solver::tree::{Betting, Kind, Move, Rake, Sizes};

fn sizes(bets: &[f32], raises: &[f32]) -> Sizes {
    Sizes { bets: bets.to_vec(), raises: raises.to_vec(), all_in: false }
}
fn betting(pot: f32, stack: f32, bets: &[f32], raises: &[f32]) -> Betting {
    let s = sizes(bets, raises);
    Betting {
        pot,
        stack,
        min_bet: 1.0,
        sizes: [[s.clone(), s.clone(), s.clone()], [s.clone(), s.clone(), s]],
        max_raises: 3,
        all_in_from: 0.85,
        donk: true,
        leader: Some(1),
        rake: Rake::default(),
    }
}
fn game(board: &str, oop: &str, ip: &str, b: &Betting) -> Game {
    let ranges = [parse_range(oop).unwrap(), parse_range(ip).unwrap()];
    Game::new(&parse_cards(board).unwrap(), &ranges, b).unwrap()
}
/// Une range faite de paires de cartes précises.
fn exact(hands: &str) -> Vec<f32> {
    let mut out = vec![0.0; COMBOS];
    for h in hands.split(' ') {
        let c = parse_cards(h).unwrap();
        out[solver::cards::combo_index(c[0], c[1])] = 1.0;
    }
    out
}

#[test]
fn five_card_counts() {
    let mut count = [0u32; 9];
    for a in 0..52u8 {
        for b in 0..a {
            for c in 0..b {
                for d in 0..c {
                    for e in 0..d {
                        count[(evaluate_cards([a, b, c, d, e]) >> 26) as usize] += 1;
                    }
                }
            }
        }
    }
    assert_eq!(count, [1302540, 1098240, 123552, 54912, 10200, 5108, 3744, 624, 40]);
}

#[test]
fn seven_cards_equal_best_five() {
    let mut seed = 7u64;
    for _ in 0..20_000 {
        let mut hand: Vec<Card> = vec![];
        while hand.len() < 7 {
            seed = seed.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
            let c = ((seed >> 33) % 52) as u8;
            if !hand.contains(&c) {
                hand.push(c);
            }
        }
        let mut best = 0;
        for i in 0..7 {
            for j in 0..i {
                let five = hand.iter().enumerate().filter(|(k, _)| *k != i && *k != j);
                best = best.max(evaluate_cards(five.map(|(_, c)| *c)));
            }
        }
        assert_eq!(evaluate_cards(hand.iter().copied()), best, "{hand:?}");
    }
}

#[test]
fn terminals_match_pairwise_sums() {
    let g = game(
        "Qs Jh 2h 8d 3c",
        "22+, A2s+, KTs+, QJo, T9s:0.4",
        "random",
        &betting(10.0, 50.0, &[0.5], &[]),
    );
    let ranking = Ranking::new(&g, &g.board);
    let force = |h: &[Card; 2]| evaluate_cards(g.board.iter().chain(h).copied());
    for p in 0..2 {
        let reach: Vec<f32> =
            g.weights[1 - p].iter().enumerate().map(|(i, w)| w * (i % 7) as f32 / 7.0).collect();
        let (mut a, mut b) = (vec![0.0; g.hands[p].len()], vec![0.0; g.hands[p].len()]);
        fold(&g, p, &reach, 3.0, &mut a);
        showdown(&g, p, &ranking, &reach, 5.0, 12.0, &mut b);
        for (i, h) in g.hands[p].iter().enumerate() {
            let (mut fa, mut fb) = (0.0f64, 0.0f64);
            for (r, o) in reach.iter().zip(&g.hands[1 - p]) {
                if h.contains(&o[0]) || h.contains(&o[1]) {
                    continue;
                }
                let r = *r as f64;
                fa += 3.0 * r;
                fb += r * match force(h).cmp(&force(o)) {
                    std::cmp::Ordering::Greater => 17.0,
                    std::cmp::Ordering::Equal => 5.0,
                    std::cmp::Ordering::Less => -7.0,
                };
            }
            assert!((a[i] as f64 - fa).abs() < 0.01, "fold {h:?} {} {fa}", a[i]);
            assert!((b[i] as f64 - fb).abs() < 0.02, "abattage {h:?} {} {fb}", b[i]);
        }
    }
}

/// Range polarisée contre une main moyenne, mise du pot à la rivière. Solution connue : le bluffeur
/// mise assez de bluffs pour que suivre rapporte zéro, l'autre suit une fois sur deux.
#[test]
fn polarised_river_matches_theory() {
    // 6 mains gagnantes, 12 perdantes, contre des mains moyennes sans carte commune.
    let nuts = "AsAh AsAd AsAc AhAd AhAc AdAc";
    let air = "5s4s 5h4h 5d4d 5c4c 5s4h 5h4s 5d4c 5c4d 5s4d 5h4c 5d4s 5c4h";
    let middle = "KsKh KsKd KsKc KhKd KhKc KdKc";
    let ranges = [exact(&format!("{nuts} {air}")), exact(middle)];
    let board = parse_cards("Qs Jh 2h 8d 3c").unwrap();
    for size in [0.5f32, 1.0, 2.0] {
        let b = betting(100.0, 100.0 * size, &[size], &[]);
        let mut s = Solver::new(Game::new(&board, &ranges, &b).unwrap(), 1);
        let (gap, _) = s.run(0.0002, 5000, |_, _| {});
        assert!(gap <= 0.0002, "écart {gap}");
        let v = s.values();
        let bluffs = 6.0 * size as f64 / (1.0 + size as f64);
        // Le bluffeur gagne le pot avec chaque main qu'il mise, rien avec les autres.
        assert!((v[0] - 100.0 * (6.0 + bluffs) / 18.0).abs() < 0.1, "{v:?}");
        let view = s.look(&[], &[]).unwrap();
        let n = s.game.hands[0].len();
        let (mut value, mut bluff) = (0.0, 0.0);
        for (i, h) in s.game.hands[0].iter().enumerate() {
            let x = view.strategy[n + i] as f64;
            if h[0] >= 48 { value += x } else { bluff += x }
        }
        assert!((value - 6.0).abs() < 0.05 && (bluff - bluffs).abs() < 0.1, "{value} {bluff}");
        let view = s.look(&[1], &[]).unwrap();
        let m = s.game.hands[1].len();
        let call: f32 = view.strategy[m..2 * m].iter().sum::<f32>() / m as f32;
        assert!((call - 1.0 / (1.0 + size)).abs() < 0.03, "suivi {call}");
    }
}

/// Gain des deux stratégies moyennes, calculé paire par paire et carte par carte depuis les vues.
struct Naive<'a> {
    solver: &'a mut Solver,
}
impl Naive<'_> {
    fn value(
        &mut self,
        id: usize,
        path: &[usize],
        streets: &[(Card, Vec<usize>)],
        reach: &[Vec<f64>; 2],
        board: &[Card],
    ) -> f64 {
        let node = self.solver.game.tree.nodes[id].clone();
        let g = &self.solver.game;
        let pairs = |f: &dyn Fn(&[Card; 2], &[Card; 2]) -> f64| {
            let mut sum = 0.0;
            for (i, a) in g.hands[0].iter().enumerate() {
                for (j, b) in g.hands[1].iter().enumerate() {
                    let w = reach[0][i] * reach[1][j];
                    if w > 0.0 && !a.contains(&b[0]) && !a.contains(&b[1]) {
                        sum += w * f(a, b);
                    }
                }
            }
            sum
        };
        let pot = g.pot as f64;
        let put = node.put.map(|x| x as f64);
        match &node.kind {
            Kind::Fold { loser: 0 } => pairs(&|_, _| -put[0]),
            Kind::Fold { .. } => pairs(&|_, _| pot + put[1]),
            Kind::Showdown => pairs(&|a, b| {
                let force = |h: &[Card; 2]| evaluate_cards(board.iter().chain(h).copied());
                match force(a).cmp(&force(b)) {
                    std::cmp::Ordering::Greater => pot + put[1],
                    std::cmp::Ordering::Equal => pot / 2.0,
                    std::cmp::Ordering::Less => -put[0],
                }
            }),
            Kind::Chance { child, .. } => {
                let mut sum = 0.0;
                for c in (0..52u8).filter(|c| !board.contains(c)) {
                    let g = &self.solver.game;
                    let next = [0, 1].map(|p| {
                        reach[p]
                            .iter()
                            .zip(&g.hands[p])
                            .map(|(r, h)| if h.contains(&c) { 0.0 } else { *r })
                            .collect()
                    });
                    let mut full = board.to_vec();
                    full.push(c);
                    let mut s = streets.to_vec();
                    s.push((c, vec![]));
                    sum += self.value(*child, path, &s, &next, &full) / (48 - board.len()) as f64;
                }
                sum
            }
            Kind::Action { player, moves, .. } => {
                let view = self.solver.look(path, streets).unwrap();
                assert_eq!(view.moves.len(), moves.len());
                let n = reach[*player].len();
                let mut sum = 0.0;
                for (a, (_, child)) in moves.iter().enumerate() {
                    let mut next = reach.clone();
                    for i in 0..n {
                        next[*player][i] *= view.strategy[a * n + i] as f64;
                    }
                    let (mut path, mut streets) = (path.to_vec(), streets.to_vec());
                    match streets.last_mut() {
                        Some(s) => s.1.push(a),
                        None => path.push(a),
                    }
                    sum += self.value(*child, &path, &streets, &next, board);
                }
                sum
            }
        }
    }
}
fn naive(solver: &mut Solver) -> f64 {
    let reach =
        solver.game.weights.clone().map(|w| w.iter().map(|x| *x as f64).collect::<Vec<f64>>());
    let board = solver.game.board.clone();
    let total: f64 = solver.game.hands[0]
        .iter()
        .enumerate()
        .flat_map(|(i, a)| {
            let (g, r) = (&solver.game, &reach);
            g.hands[1]
                .iter()
                .enumerate()
                .filter(move |(_, b)| !a.contains(&b[0]) && !a.contains(&b[1]))
                .map(move |(j, _)| r[0][i] * r[1][j])
        })
        .sum();
    Naive { solver }.value(0, &[], &[], &reach, &board) / total
}

/// Même gain que le calcul naïf : cartes à venir, symétries de couleurs, abattages et arbre compris.
#[test]
fn values_match_naive_enumeration() {
    let b = betting(10.0, 30.0, &[0.6], &[0.7]);
    for (board, oop, ip) in [
        ("Qs Jh 2h 8d", "QQ, KTs, 98s:0.5, A5s", "JJ, KQs, T9s, AJo:0.3"),
        // Deux couleurs absentes du tableau : le regroupement des cartes joue.
        ("Qs Js 2s 8s", "QQ, KTs, 98s, A5s", "JJ, KQs, T9s"),
        ("Qs Js 2h", "QQ, KTs", "JJ, T9s"),
    ] {
        let mut s = Solver::new(game(board, oop, ip, &b), 3);
        for _ in 0..25 {
            s.iterate();
        }
        let v = s.values();
        assert!((v[0] + v[1] - 10.0).abs() < 1e-3, "{board} : somme {v:?}");
        let n = naive(&mut s);
        assert!((v[0] - n).abs() < 2e-3, "{board} : {} contre {n}", v[0]);
    }
}

/// Regrouper les cartes équivalentes accélère le calcul sans déplacer l'équilibre.
#[test]
fn symmetry_does_not_change_the_solution() {
    let b = betting(10.0, 30.0, &[0.6], &[0.7]);
    let board = parse_cards("Qs Js 2s 8s").unwrap();
    let plain = [parse_range("QQ, KTs, 98s, A5s").unwrap(), parse_range("JJ, KQs, T9s").unwrap()];
    // Un poids à peine différent casse la symétrie, donc le regroupement, sans changer le jeu.
    let mut broken = plain.clone();
    for (i, w) in broken[0].iter_mut().enumerate() {
        *w *= 1.0 - (i % 11) as f32 * 1e-5;
    }
    let mut a = Solver::new(Game::new(&board, &plain, &b).unwrap(), 2);
    let mut c = Solver::new(Game::new(&board, &broken, &b).unwrap(), 2);
    assert!(a.game.runouts(&board).len() < c.game.runouts(&board).len());
    let (ga, _) = a.run(0.0005, 3000, |_, _| {});
    let (gc, _) = c.run(0.0005, 3000, |_, _| {});
    assert!(ga <= 0.0005 && gc <= 0.0005, "{ga} {gc}");
    assert!((a.values()[0] - c.values()[0]).abs() < 0.012);
}

/// Équité au flop comparée à une énumération directe des 990 suites.
#[test]
fn equity_matches_enumeration() {
    let board = parse_cards("Qs Jh 2h").unwrap();
    let ranges = [exact("AhKh AsAd"), exact("QdQc")];
    let g = Game::new(&board, &ranges, &betting(1.0, 0.0, &[], &[])).unwrap();
    let got = equity(&g, 0, &board, &g.weights[1]);
    for (h, e) in g.hands[0].iter().zip(&got) {
        let villain = g.hands[1][0];
        let used: Vec<Card> = board.iter().chain(h).chain(&villain).copied().collect();
        let (mut sum, mut count) = (0.0, 0.0);
        for a in (0..52u8).filter(|c| !used.contains(c)) {
            for b in (0..a).filter(|c| !used.contains(c)) {
                let force =
                    |h: &[Card; 2]| evaluate_cards(board.iter().chain(h).copied().chain([a, b]));
                let (x, y) = (force(h), force(&villain));
                sum += if x > y {
                    1.0
                } else if x == y {
                    0.5
                } else {
                    0.0
                };
                count += 1.0;
            }
        }
        assert_eq!(count, 990.0);
        assert!((*e as f64 - sum / count).abs() < 1e-5, "{h:?} {e} {}", sum / count);
    }
}

#[test]
fn memory_estimate_matches_tree() {
    let g = game("Qs Jh 2h", "22+, A2s+", "22+, A2s+", &betting(10.0, 100.0, &[0.5], &[0.6]));
    assert!(g.memory() > 1_000_000);
    // À tapis dès la première mise : plus aucune décision ensuite.
    let g = game("Qs Jh 2h", "AA", "KK", &betting(10.0, 5.0, &[1.0], &[]));
    assert!(g.tree.nodes.iter().any(|n| matches!(&n.kind, Kind::Action { moves, .. } if moves.iter().any(|m| m.0 == Move::Bet(5.0)))));
    let e = equity(&g, 0, &g.board, &g.weights[1]);
    assert!(e.iter().all(|x| (0.8..1.0).contains(x)), "{e:?}");
}

/// Meilleure réponse naïve de `player` : gain de chaque main, terme par terme, sans aucune astuce.
fn best_response(
    s: &mut Solver,
    player: usize,
    id: usize,
    path: &[usize],
    streets: &[(Card, Vec<usize>)],
    reach: &[f64],
    board: &[Card],
) -> Vec<f64> {
    let node = s.game.tree.nodes[id].clone();
    let (mine, theirs) = (s.game.hands[player].clone(), s.game.hands[1 - player].clone());
    let pot = s.game.pot as f64;
    let (own, other) = (node.put[player] as f64, node.put[1 - player] as f64);
    let force = |h: &[Card; 2]| evaluate_cards(board.iter().chain(h).copied());
    let against = |f: &dyn Fn(&[Card; 2], &[Card; 2]) -> f64| -> Vec<f64> {
        mine.iter()
            .map(|a| {
                let free = |b: &[Card; 2]| !a.iter().any(|c| b.contains(c) || board.contains(c));
                theirs.iter().zip(reach).filter(|(b, _)| free(b)).map(|(b, r)| r * f(a, b)).sum()
            })
            .collect()
    };
    match &node.kind {
        Kind::Fold { loser } => {
            let tax = s.game.rake.on((pot + 2.0 * other) as f32) as f64;
            against(&|_, _| if *loser == player { -own } else { pot + other - tax })
        }
        Kind::Showdown => {
            let tax = s.game.rake.on((pot + 2.0 * other) as f32) as f64;
            against(&|a, b| match force(a).cmp(&force(b)) {
                std::cmp::Ordering::Greater => pot + other - tax,
                std::cmp::Ordering::Equal => (pot - tax) / 2.0,
                std::cmp::Ordering::Less => -own,
            })
        }
        Kind::Chance { child, .. } => {
            let mut sum = vec![0.0; mine.len()];
            for c in (0..52u8).filter(|c| !board.contains(c)) {
                let next: Vec<f64> = reach
                    .iter()
                    .zip(&theirs)
                    .map(|(r, h)| if h.contains(&c) { 0.0 } else { *r })
                    .collect();
                let (mut full, mut streets) = (board.to_vec(), streets.to_vec());
                full.push(c);
                streets.push((c, vec![]));
                let v = best_response(s, player, *child, path, &streets, &next, &full);
                for ((o, v), h) in sum.iter_mut().zip(v).zip(&mine) {
                    if !h.contains(&c) {
                        *o += v / (48 - board.len()) as f64;
                    }
                }
            }
            sum
        }
        Kind::Action { player: p, moves, .. } => {
            let view = (*p != player).then(|| s.look(path, streets).unwrap());
            let mut out = vec![if view.is_some() { 0.0 } else { f64::MIN }; mine.len()];
            for (a, (_, child)) in moves.iter().enumerate() {
                let (mut path, mut streets) = (path.to_vec(), streets.to_vec());
                match streets.last_mut() {
                    Some(s) => s.1.push(a),
                    None => path.push(a),
                }
                let next: Vec<f64> = match &view {
                    Some(v) => {
                        let row = &v.strategy[a * reach.len()..];
                        reach.iter().zip(row).map(|(r, s)| r * *s as f64).collect()
                    }
                    None => reach.to_vec(),
                };
                let v = best_response(s, player, *child, &path, &streets, &next, board);
                for (o, v) in out.iter_mut().zip(v) {
                    *o = if view.is_some() { *o + v } else { o.max(v) };
                }
            }
            out
        }
    }
}

/// Problèmes au hasard : l'écart annoncé est bien celui d'une meilleure réponse calculée naïvement.
/// Calcul en 32 bits, réglages exacts de l'article : même équilibre que le calcul en 16 bits.
#[test]
fn wide_storage_reaches_the_same_equilibrium() {
    let b = betting(10.0, 30.0, &[0.6], &[0.7]);
    for board in ["Qs Jh 2h 8d 3c", "Qs Jh 2h 8d"] {
        let (oop, ip) = ("QQ, KTs, 98s, A5s, 87s", "JJ, KQs, T9s, A8s");
        let [wide, packed] = [true, false].map(|wide| {
            let mut g = game(board, oop, ip, &b);
            g.wide = wide;
            let mut s = Solver::new(g, 2);
            let (gap, _) = s.run(0.0005, 5000, |_, _| {});
            assert!(gap <= 0.0005, "{board} {wide} : {gap}");
            s.values()
        });
        assert!((wide[0] - packed[0]).abs() < 0.012, "{board} : {wide:?} {packed:?}");
    }
}

/// En tournoi, perdre son tapis coûte plus que le doubler ne rapporte : on suit moins, et les gains des
/// deux joueurs ne se compensent plus.
#[test]
fn tournament_prizes_change_the_river() {
    use solver::prize::{Bounty, Duel, Prizes};
    use solver::table::{MAX, Setup};
    let nuts = "AsAh AsAd AsAc AhAd AhAc AdAc";
    let air = "5s4s 5h4h 5d4d 5c4c 5s4h 5h4s 5d4c 5c4d 5s4d 5h4c 5d4s 5c4h";
    let ranges = [exact(&format!("{nuts} {air}")), exact("KsKh KsKd KsKc KhKd KhKc KdKc")];
    let board = parse_cards("Qs Jh 2h 8d 3c").unwrap();
    let call = |duel: Option<Duel>| {
        let mut g = Game::new(&board, &ranges, &betting(1000.0, 1000.0, &[1.0], &[])).unwrap();
        g.wide = true;
        if let Some(d) = duel {
            d.apply(&mut g);
        }
        let ends = g.prizes.clone();
        let mut s = Solver::new(g, 1);
        let (gap, _) = s.run(0.0005, 5000, |_, _| {});
        assert!(gap <= 0.0005, "{gap}");
        s.values();
        let view = s.look(&[1], &[]).unwrap();
        let n = s.game.hands[1].len();
        (view.strategy[n..2 * n].iter().sum::<f32>() / n as f32, ends)
    };
    let duel = |places: Vec<f64>, kind, head: f64| {
        let setup = Setup::even(4, 1500, 5, 10);
        let mut stacks = [0; MAX];
        stacks[..4].copy_from_slice(&[1000, 1000, 1500, 1500]);
        Duel { setup, prizes: Prizes { places, kind, heads: [head; MAX] }, stacks, seats: [0, 1] }
    };
    let (chips, _) = call(None);
    assert!((chips - 0.5).abs() < 0.03);
    // Un seul prix : l'ICM vaut les jetons.
    let (alone, ends) = call(Some(duel(vec![100.0], Bounty::None, 0.0)));
    assert!((alone - 0.5).abs() < 0.03, "{alone}");
    let near = |e: &[[f32; 3]; 2]| {
        e.iter().all(|x| (x[0] + 1000.0).abs() < 0.5 && (x[1] - 2000.0).abs() < 0.5)
    };
    assert!(ends.iter().any(near), "{ends:?}");
    // La mise est gagnée si l'adversaire se couche assez : le seuil d'indifférence change avec les gains.
    let (bubble, ends) = call(Some(duel(vec![50.0, 30.0, 20.0], Bounty::None, 0.0)));
    let last =
        ends.iter().map(|e| e[0]).filter(|e| e[0] < 0.0).min_by(|a, b| a[0].total_cmp(&b[0]));
    let [lose, win, _] = last.unwrap();
    assert!(-lose > win - 1000.0, "perdre coûte plus : {lose} {win}");
    // Le bluffeur est indifférent quand suivre × perte = se coucher × pot.
    let expected = 1000.0 / (1000.0 - lose);
    assert!((bubble - expected).abs() < 0.03, "{bubble} contre {expected}");
}

/// Une prime minuscule change à peine un flop entier : celui qui peut la gagner n'y perd rien. Les mains à égalité
/// se comptent rivière après rivière, dans les mêmes tableaux : rien ne doit passer de l'une à l'autre.
#[test]
fn a_small_bounty_barely_changes_a_flop() {
    use solver::prize::{Bounty, Duel, Prizes};
    use solver::table::{MAX, Setup};
    let ranges = [parse_range("22+, A2s+, K9s+, AJo+").unwrap(), parse_range("22+, A2o+").unwrap()];
    let board = parse_cards("Ts 7h 2d").unwrap();
    let values = |head: Option<f64>| {
        let mut g = Game::new(&board, &ranges, &betting(500.0, 1000.0, &[1.0], &[])).unwrap();
        (g.keep, g.shift) = (Some([6, 4]), Some(0.3));
        if let Some(head) = head {
            // Le second a plus de jetons : lui seul peut éliminer l'autre.
            let setup = Setup::even(4, 1500, 5, 10);
            let mut stacks = [0; MAX];
            stacks[..4].copy_from_slice(&[1000, 1100, 1500, 1500]);
            let prizes = Prizes { places: vec![60.0], kind: Bounty::Knockout, heads: [head; MAX] };
            Duel { setup, prizes, stacks, seats: [0, 1] }.apply(&mut g);
        }
        let mut s = Solver::new(g, 1);
        let (gap, _) = s.run(0.005, 400, |_, _| {});
        assert!(gap <= 0.005, "prime {head:?} : écart {gap}");
        s.values().map(|v| v / 500.0)
    };
    let (chips, small, large) = (values(None), values(Some(0.1)), values(Some(15.0)));
    for p in 0..2 {
        assert!((chips[p] - small[p]).abs() < 0.02, "{chips:?} contre {small:?}");
    }
    assert!(large[1] > chips[1] - 0.01, "la prime rapporte : {chips:?} contre {large:?}");
}

/// En tournoi, partager un pot ne vaut pas la moyenne entre le perdre et le gagner.
#[test]
fn tournament_ties_have_their_own_value() {
    use solver::prize::{Bounty, Duel, Prizes};
    use solver::table::{MAX, Setup};
    let duel = |kind, head: f64| {
        let setup = Setup::even(4, 1500, 5, 10);
        let mut stacks = [0; MAX];
        stacks[..4].copy_from_slice(&[1000, 1000, 1500, 1500]);
        let prizes = Prizes { places: vec![50.0, 30.0, 20.0], kind, heads: [head; MAX] };
        Duel { setup, prizes, stacks, seats: [0, 1] }
    };
    let ranges = [parse_range("22+, A2s+, K9s+, AJo+").unwrap(), parse_range("22+, A2o+").unwrap()];
    // La meilleure main est au tableau : suivre rapporte toujours une part du pot, se coucher rien.
    let royal = parse_cards("As Ks Qs Js Ts").unwrap();
    for (kind, head) in [(Bounty::None, 0.0), (Bounty::Knockout, 20.0), (Bounty::Progressive, 20.0)]
    {
        let mut g = Game::new(&royal, &ranges, &betting(1000.0, 1000.0, &[1.0], &[])).unwrap();
        g.wide = true;
        duel(kind, head).apply(&mut g);
        let mut s = Solver::new(g, 1);
        s.run(0.0005, 2000, |_, _| {});
        s.values();
        let view = s.look(&[1], &[]).unwrap();
        let n = s.game.hands[1].len();
        assert!(view.strategy[n..2 * n].iter().all(|x| *x > 0.99), "{kind:?}");
    }
    // Sans mise possible, le gain d'une main est une somme sur les mains adverses.
    let board = parse_cards("Qs Jh 2h 8d 2c").unwrap();
    let mut g = Game::new(&board, &ranges, &betting(1000.0, 1000.0, &[], &[])).unwrap();
    g.wide = true;
    duel(Bounty::None, 0.0).apply(&mut g);
    let mut s = Solver::new(g, 1);
    s.iterate();
    let end = s.game.tree.nodes.iter().position(|n| matches!(n.kind, Kind::Showdown)).unwrap();
    let force = |h: &[Card; 2]| evaluate_cards([&board[..], h].concat());
    for p in 0..2 {
        let fast = s.by_hand(p, solver::solve::Mode::Average);
        let [lose, win, tie] = s.game.prizes[end][p];
        assert!(tie > (lose + win) / 2.0, "l'ICM préfère le partage au tirage au sort");
        for (h, v) in s.game.hands[p].iter().zip(&fast) {
            let sum: f64 = s.game.hands[1 - p]
                .iter()
                .zip(&s.game.weights[1 - p])
                .filter(|(o, _)| !o.iter().any(|c| h.contains(c)))
                .map(|(o, w)| {
                    let gain = match force(h).cmp(&force(o)) {
                        std::cmp::Ordering::Less => lose,
                        std::cmp::Ordering::Equal => tie,
                        std::cmp::Ordering::Greater => win,
                    };
                    (*w * gain) as f64
                })
                .sum();
            assert!((sum - *v as f64).abs() < 1.0 + sum.abs() * 1e-4, "{h:?} : {v} contre {sum}");
        }
    }
}

#[test]
fn gap_matches_naive_best_response_on_random_games() {
    let mut seed = 2026u64;
    let mut next = |n: usize| {
        seed = seed.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
        (seed >> 33) as usize % n
    };
    for round in 0..40 {
        let mut deck: Vec<Card> = (0..52).collect();
        let mut board = vec![];
        for _ in 0..(if round % 4 == 0 { 4 } else { 5 }) {
            board.push(deck.swap_remove(next(deck.len())));
        }
        let ranges = [0, 1].map(|_| {
            let mut out = vec![0.0; COMBOS];
            for _ in 0..3 + next(25) {
                out[next(COMBOS)] = (1 + next(4)) as f32 / 4.0;
            }
            out
        });
        let pick = |i: usize| [&[0.3f32][..], &[0.75], &[0.5, 1.5], &[]][i];
        let mut b =
            betting(100.0 + next(900) as f32, next(3000) as f32, pick(next(4)), pick(next(4)));
        b.donk = next(2) == 0;
        b.max_raises = 1 + next(3) as u8;
        // Chaque joueur a ses tailles, et une partie sur deux est prélevée.
        b.sizes[1] = betting(1.0, 1.0, pick(next(4)), pick(next(4))).sizes[1].clone();
        b.sizes[0][2].all_in = next(2) == 0;
        b.sizes[1][2].all_in = next(2) == 0;
        if next(2) == 0 {
            b.rake = Rake { rate: 0.05, cap: 20.0 + next(80) as f32 };
        }
        // Deux ranges tirées au sort peuvent s'exclure : le solveur doit alors le dire.
        let Ok(g) = Game::new(&board, &ranges, &b) else { continue };
        let mut s = Solver::new(g, 2);
        for _ in 0..1 + next(40) {
            s.iterate();
        }
        let gap = s.exploitability();
        let v = s.values();
        let pot = b.pot as f64;
        let lost = pot - v[0] - v[1];
        let expected = if b.rake.rate > 0.0 { b.rake.cap as f64 } else { 0.0 };
        assert!(lost > -2e-3 * pot && lost < expected + 2e-3 * pot, "somme {v:?} pour {pot}");
        let mut best = 0.0;
        for p in 0..2 {
            let reach: Vec<f64> = s.game.weights[1 - p].iter().map(|w| *w as f64).collect();
            let values = best_response(&mut s, p, 0, &[], &[], &reach, &board);
            let (mut sum, mut pairs) = (0.0, 0.0);
            for ((h, w), v) in s.game.hands[p].iter().zip(&s.game.weights[p]).zip(&values) {
                let free = |o: &[Card; 2]| !h.contains(&o[0]) && !h.contains(&o[1]);
                let met: f64 = s.game.hands[1 - p]
                    .iter()
                    .zip(&reach)
                    .filter(|(o, _)| free(o))
                    .map(|x| x.1)
                    .sum();
                sum += *w as f64 * v;
                pairs += *w as f64 * met;
            }
            best += sum / pairs;
        }
        let naive = (best - v[0] - v[1]) / 2.0 / pot;
        assert!((gap - naive).abs() < 1e-4, "partie {round} : {gap} contre {naive}");
    }
}

/// L'outil en ligne de commande, tel que le README le montre, et ses refus.
#[test]
fn command_line_solves_and_explains_errors() {
    let run = |args: &[&str]| {
        let out = std::process::Command::new(env!("CARGO_BIN_EXE_solver")).args(args).output();
        let out = out.unwrap();
        let text = [out.stdout, out.stderr].concat();
        (out.status.success(), String::from_utf8(text).unwrap())
    };
    let spot = ["--tableau", "Qs Jh 2h", "--hors", "JJ, KTs", "--en", "AA, T9s", "--pot", "5.5"];
    for (donk, who) in [(false, "en position"), (true, "hors de position")] {
        let mut args = [&spot[..], &["--tapis", "20", "--mains"]].concat();
        if donk {
            args.push("--donk");
        }
        let (ok, text) = run(&args);
        assert!(ok && text.contains(&format!("Première décision, {who} :")), "{text}");
    }
    let (ok, text) = run(&spot);
    assert!(!ok && text.contains("--tapis manque"), "{text}");
    let (ok, text) = run(&[&spot[..], &["--tapis", "20", "--memoire", "0"]].concat());
    assert!(!ok && text.contains("Trop de mémoire"), "{text}");
}

/// Un joueur imposé garde sa stratégie, et l'autre trouve la meilleure réponse.
#[test]
fn a_locked_player_is_exploited() {
    let b = betting(10.0, 10.0, &[1.0], &[]);
    let mut s = Solver::new(game("Qs Jh 2h 8d 3c", "AA, 54o", "KK", &b), 1);
    let ask = |s: &Solver, path: &[usize]| {
        path.iter().fold(0, |id, a| match &s.game.tree.nodes[id].kind {
            Kind::Action { moves, .. } => moves[*a].1,
            _ => panic!(),
        })
    };
    // KK suit toujours : les bluffs disparaissent, les as misent toujours.
    let node = ask(&s, &[1]);
    let n = s.game.hands[1].len();
    let calls: Vec<f32> = (0..2 * n).map(|i| if i < n { 0.0 } else { 1.0 }).collect();
    s.lock(node, &calls);
    let (gap, _) = s.run(0.0005, 2000, |_, _| {});
    assert!(gap <= 0.0005, "{gap}");
    s.values();
    let reply = s.look(&[1], &[]).unwrap();
    assert!(reply.strategy[n..].iter().all(|x| (x - 1.0).abs() < 1e-3));
    let view = s.look(&[], &[]).unwrap();
    let m = s.game.hands[0].len();
    for (i, h) in s.game.hands[0].iter().enumerate() {
        let bet = view.strategy[m + i];
        assert!(if h[0] >> 2 == 12 { bet > 0.99 } else { bet < 0.01 }, "{h:?} {bet}");
    }
}

/// Ne garder qu'une partie des cartes à venir déplace peu les gains, et chaque main reste bien pesée.
#[test]
fn a_sample_of_runouts_stays_close() {
    let b = betting(10.0, 30.0, &[0.6], &[0.7]);
    let make = |keep: Option<[usize; 2]>| {
        let mut g = game("Qs Jh 2h", "QQ, KTs, A5s, 76s", "JJ, AQs, T9s, 88", &b);
        g.keep = keep;
        Solver::new(g, 3)
    };
    let (mut full, mut part) = (make(None), make(Some([16, 8])));
    let runouts = part.game.runouts(&part.game.board);
    let total: f32 = runouts.iter().map(|r| r.weight * r.twins.len() as f32).sum();
    assert!((total - 49.0).abs() < 1e-3 && runouts.len() <= 16);
    assert!(part.game.memory() * 10 < full.game.memory());
    full.run(0.003, 400, |_, _| {});
    part.run(0.003, 400, |_, _| {});
    let (a, c) = (full.values(), part.values());
    assert!((a[0] - c[0]).abs() < 0.3, "{a:?} {c:?}");
    assert!((c[0] + c[1] - 10.0).abs() < 0.05, "{c:?}");
}

/// Une main peut contenir les deux seules rivières gardées : elle ne doit pas donner de valeur infinie.
#[test]
fn a_hand_that_blocks_every_runout_stays_finite() {
    let mut game = game("Ts 8h 5c", "random", "random", &betting(5.5, 20.0, &[0.75], &[]));
    game.keep = Some([2, 2]);
    let mut s = Solver::new(game, 2);
    (0..3).for_each(|_| s.iterate());
    assert!(s.exploitability().is_finite());
    assert!(s.values().iter().all(|v| v.is_finite()));
}

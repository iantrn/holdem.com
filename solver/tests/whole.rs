//! Le coup entier face à des références qu'il ne partage pas : tapis ou rien déjà résolu par un autre
//! calcul, et parcours naïf main contre main.

use solver::audit::{After, audit};
use solver::deal::{Grouper, HANDS, Random, TYPES, canonical, hand_type};
use solver::flops::FLOPS;
use solver::joint::{Joint, Matchups};
use solver::range::parse_range;
use solver::train::Trainer;
use solver::tree::{Rake, Sizes};
use solver::whole::{Gains, Kind, Mode, River, Rules, Store, Walk, Whole, slice};

fn rules(stack: f32) -> Rules {
    let s = Sizes { bets: vec![0.75], raises: vec![0.6], all_in: false };
    Rules {
        stack,
        blinds: [50.0, 100.0],
        first: 1,
        limp: true,
        opens: vec![250.0],
        isos: vec![350.0],
        reraises: vec![vec![4.0], vec![2.3]],
        shove_from: 2,
        max_preflop: 4,
        sizes: [s.clone(), s.clone(), s],
        max_raises: 2,
        all_in_from: 0.67,
        min_bet: 100.0,
        dead: 0.0,
        rake: Rake::default(),
        opened: None,
        ranges: [vec![1.0; TYPES], vec![1.0; TYPES]],
    }
}

fn combos(t: usize) -> f64 {
    let (r, c) = (t / 13, t % 13);
    if r == c {
        6.0
    } else if r < c {
        4.0
    } else {
        12.0
    }
}

/// Même jeu que `src/strategy/data/pushfold.json`, résolu là-bas sur une table d'équités exactes.
#[test]
fn push_or_fold_matches_the_other_solver() {
    let game = Whole::new(Rules {
        opens: vec![],
        limp: false,
        shove_from: 0,
        max_preflop: 1,
        ..rules(1000.0)
    });
    let game = game.unwrap();
    assert!(game.rests.is_empty());
    let mut t = Trainer::new(game, 2, 3);
    while t.boards < 24_000 {
        t.learn();
    }
    let part = |f: &[f32]| (0..TYPES).map(|i| combos(i) * f[i] as f64).sum::<f64>() / 1326.0;
    let text = std::fs::read_to_string("../src/strategy/data/pushfold.json").unwrap();
    let at = text.split("\"stack\":").find(|x| x.trim_start().starts_with("10,")).unwrap();
    let field = |name: &str| at.split(&format!("\"{name}\":")).nth(1).unwrap().trim_start();
    for (id, name) in [(0, "push"), (2, "call")] {
        let range = field(name)[1..].split('"').next().unwrap();
        let weights = parse_range(range).unwrap();
        let expected = weights.iter().map(|x| *x as f64).sum::<f64>() / 1326.0;
        let found = part(&t.preflop(id)[1]);
        assert!((found - expected).abs() < 0.015, "{name} : {found:.3} au lieu de {expected:.3}");
    }
    // Gain de la petite blinde, estimé sur des tableaux tirés au hasard.
    let gains = &t.price(4000)[0];
    let Kind::Action { at, .. } = t.game.trunk.nodes[0].kind else { panic!() };
    let k = 2;
    let (mut sum, mut weight) = (0.0, 0.0);
    for i in 0..TYPES {
        let f = t.preflop(0);
        sum += (0..k).map(|a| gains.sum[at + i * k + a] * f[a][i] as f64).sum::<f64>();
        weight += gains.weight[i];
    }
    let expected: f64 = field("value").split([',', '}']).next().unwrap().trim().parse().unwrap();
    let found = sum / weight / 100.0;
    assert!((found - expected).abs() < 0.01, "gain {found:.4} au lieu de {expected:.4}");
}

/// Parcours naïf : une main contre une main, sans regroupement des calculs.
fn naive(w: &Walk, store: &Store, id: usize, mine: usize, theirs: usize) -> f64 {
    let node = &w.part.nodes[id];
    match &node.kind {
        Kind::Fold { loser } => w.game.fold_gain(node, *loser, w.player) as f64,
        Kind::Showdown => {
            let rank = |i: usize| w.deal.ties.iter().filter(|t| **t as usize <= i).count();
            let put = node.put[0] as f64;
            let pot = 2.0 * put + w.game.rules.dead as f64;
            let net = pot - w.game.rules.rake.on(pot as f32) as f64;
            match rank(mine).cmp(&rank(theirs)) {
                std::cmp::Ordering::Less => -put,
                std::cmp::Ordering::Equal => net / 2.0 - put,
                std::cmp::Ordering::Greater => net - put,
            }
        }
        Kind::Flop { .. } => unreachable!(),
        Kind::Action { player, moves, at } => {
            let hand = if *player == w.player { mine } else { theirs };
            let k = moves.len();
            let range = slice(w.deal.family[node.street], node.street, *at, k);
            let from = range.start + w.deal.group[node.street][hand] as usize * k;
            let row = &store.average[from..][..k];
            let total: f32 = row.iter().sum();
            let values = moves.iter().map(|m| naive(w, store, m.1, mine, theirs));
            values.zip(row).map(|(v, x)| v * (x / total) as f64).sum()
        }
    }
}

#[test]
fn walk_matches_a_naive_hand_by_hand_walk() {
    let base = rules(2000.0);
    let game =
        Whole::new(Rules { dead: 70.0, rake: Rake { rate: 0.05, cap: 60.0 }, ..base }).unwrap();
    let part = &game.rests[0];
    let mut random = Random(11);
    let mut store = Store::new(part);
    store.average.iter_mut().for_each(|x| *x = 0.05 + random.below(1000) as f32 / 1000.0);
    let deal = Grouper::default().deal(random.board());
    let reach: Vec<f32> = (0..HANDS).map(|_| random.below(100) as f32 / 100.0).collect();
    for player in 0..2 {
        let river = &mut River::default();
        let mode = Mode::Average;
        let mut walk =
            Walk { game: &game, part, deal: &deal, player, mode, flops: None, gains: None, river };
        let mut out = vec![0.0; HANDS];
        walk.run(0, &mut store, &reach, &mut out, &mut Walk::scratch(part));
        for mine in [0, 17, 400, 803, 1080] {
            let expected: f64 = (0..HANDS)
                .filter(|j| !deal.hands[*j].iter().any(|c| deal.hands[mine].contains(c)))
                .map(|j| reach[j] as f64 * naive(&walk, &store, 0, mine, j))
                .sum();
            let error = (out[mine] as f64 - expected).abs();
            assert!(
                error < 1.0 + expected.abs() * 1e-3,
                "{player} {mine}: {} {expected}",
                out[mine]
            );
        }
    }
}

#[test]
fn hand_types_and_flop_shapes() {
    // As et roi : assortis au-dessus de la diagonale, dépareillés en dessous.
    assert_eq!([hand_type(51, 47), hand_type(51, 46), hand_type(51, 50)], [1, 13, 0]);
    let mut shapes = std::collections::HashSet::new();
    for a in 0..52u8 {
        for b in 0..a {
            for c in 0..b {
                shapes.insert(canonical(&[a, b, c]).0);
            }
        }
    }
    assert_eq!(shapes.len(), 1755);
}

/// Sans prélèvement ni argent mort, ce qu'un joueur gagne, l'autre le perd.
#[test]
fn the_whole_hand_is_zero_sum() {
    let mut t = Trainer::new(Whole::new(rules(2000.0)).unwrap(), 2, 5);
    for _ in 0..4 {
        t.learn();
    }
    let deals = t.deals(1);
    let mut totals = [0.0; 2];
    for (player, total) in totals.iter_mut().enumerate() {
        let mut gains = Gains::new(&t.game.trunk);
        t.pass(&deals, player, Mode::Average, Some(&mut gains));
        let Kind::Action { player: first, moves, at } = &t.game.trunk.nodes[0].kind else {
            panic!()
        };
        if player == *first {
            let f = t.preflop(0);
            let k = moves.len();
            *total = (0..TYPES * k).map(|c| gains.sum[at + c] * f[c % k][c / k] as f64).sum();
        } else {
            // L'autre joueur : somme sur les nœuds où il parle en premier, et les abandons d'entrée.
            for (a, (_, child)) in moves.iter().enumerate() {
                let node = &t.game.trunk.nodes[*child];
                match &node.kind {
                    Kind::Action { moves, at, .. } => {
                        let g = t.preflop(*child);
                        let k = moves.len();
                        *total += (0..TYPES * k)
                            .map(|c| gains.sum[at + c] * g[c % k][c / k] as f64)
                            .sum::<f64>();
                    }
                    Kind::Fold { .. } => {
                        let f = t.preflop(0);
                        let mut out = vec![0.0; HANDS];
                        let reach: Vec<f32> =
                            deals[0].group[0].iter().map(|x| f[a][*x as usize]).collect();
                        solver::whole::fold(&deals[0], &reach, 50.0, &mut out);
                        *total += out.iter().map(|x| *x as f64).sum::<f64>();
                    }
                    _ => panic!(),
                }
            }
        }
    }
    assert!((totals[0] + totals[1]).abs() < 1e-3 * totals[0].abs().max(1e5), "{totals:?}");
}

/// Le contrôle : ce que gagne un joueur, l'autre le perd, que la suite soit regroupée ou résolue main
/// par main ; et un adversaire parfait ne trouve presque rien contre une solution de tapis ou rien.
#[test]
fn the_audit_is_zero_sum_and_finds_little_to_gain() {
    let narrow = |text: &str| {
        let w = parse_range(text).unwrap();
        let mut out = vec![0.0; TYPES];
        for [a, b] in solver::deal::all_hands() {
            out[hand_type(a, b)] = w[solver::cards::combo_index(a, b)];
        }
        out
    };
    let mut t = Trainer::new(
        Whole::new(Rules {
            blinds: [0.0, 100.0],
            dead: 50.0,
            opened: Some(250.0),
            ranges: [narrow("TT+, AQs+"), narrow("77+, ATs+, KQs, AQo")],
            ..rules(2000.0)
        })
        .unwrap(),
        2,
        5,
    );
    (0..40).for_each(|_| t.learn());
    for after in [After::Grouped, After::Solved(30)] {
        let a = audit(&mut t, after, 2, 2, 4);
        assert!((a.values[0] + a.values[1] - 50.0).abs() < 1.0, "{:?}", a.values);
        assert!(a.values.iter().all(|v| v.abs() < 400.0), "{:?}", a.values);
    }
    let push = Rules { opens: vec![], limp: false, shove_from: 0, max_preflop: 1, ..rules(1000.0) };
    let mut t = Trainer::new(Whole::new(push).unwrap(), 2, 3);
    (0..1500).for_each(|_| t.learn());
    let [low, high] = audit(&mut t, After::Grouped, 24, 2, 4).gap();
    assert!(low < 1.0 && (0.0..20.0).contains(&high), "{low} {high}");
}

#[test]
fn preflop_matchups_match_known_odds() {
    let m = Matchups::new(3000, 2, 1);
    let [aa, kk, ak] = [hand_type(51, 50), hand_type(47, 46), hand_type(51, 47)];
    assert_eq!([m.pairs(aa, kk), m.pairs(aa, aa), m.pairs(ak, aa)], [36.0, 6.0, 12.0]);
    let odds = |a, b| m.won(a, b) / m.pairs(a, b) / 2.0;
    assert!((odds(aa, kk) - 0.819).abs() < 0.03, "{}", odds(aa, kk));
    assert!((odds(aa, kk) + odds(kk, aa) - 1.0).abs() < 1e-9);
}

/// Le calcul main par main trouve le même tapis ou rien que l'autre solveur, à une fraction près.
#[test]
fn joint_solving_converges_and_shares_the_pot() {
    let all = |id: usize, game: &Whole| match &game.trunk.nodes[id].kind {
        Kind::Action { moves, .. } => vec![[true; TYPES]; moves.len()],
        _ => vec![],
    };
    let matchups = Matchups::new(5000, 4, 1);
    let push = Rules { opens: vec![], limp: false, shove_from: 0, max_preflop: 1, ..rules(1000.0) };
    let game = Whole::new(push).unwrap();
    let mut j = Joint::new(&game, &matchups, 2, FLOPS, [6, 3], |id| all(id, &game));
    (0..300).for_each(|_| j.iterate());
    let [value, best] = j.check();
    // Reste ce que coûtent les trois décisions sur mille jouées au hasard : environ 0,001 bb par joueur.
    assert!((value[0] + value[1]).abs() < 1e-6 && best[0] + best[1] < 0.3, "{value:?} {best:?}");
    let pushed: f64 = (0..TYPES).map(|t| combos(t) * j.strategy(0, false)[1][t]).sum();
    assert!((pushed / 1326.0 - 0.58).abs() < 0.03, "{}", pushed / 1326.0);

    // Avec un flop : deux ranges étroites, une ouverture déjà faite.
    let few = |list: &[usize]| {
        let mut out = vec![0.0; TYPES];
        list.iter().for_each(|t| out[*t] = 1.0);
        out
    };
    let game = Whole::new(Rules {
        blinds: [0.0, 100.0],
        dead: 50.0,
        opened: Some(250.0),
        reraises: vec![vec![4.0]],
        max_preflop: 2,
        ranges: [few(&[0, 14, 28, 1]), few(&[28, 42, 2, 16])],
        ..rules(2000.0)
    })
    .unwrap();
    let mut j = Joint::new(&game, &matchups, 2, FLOPS, [6, 3], |id| all(id, &game));
    (0..80).for_each(|_| j.iterate());
    let [value, best] = j.check();
    // Les flops ne bloquent pas tout à fait les mêmes mains pour les deux : le partage est exact à 2 % près.
    assert!((value[0] + value[1] - 50.0).abs() < 11.0, "{value:?}");
    let gap = (best[0] + best[1] - value[0] - value[1]) / 2.0;
    assert!((0.0..10.0).contains(&gap), "{gap}");
    // Les as ne se couchent pas ; une action écartée n'a pas de gain.
    assert!(j.gains()[0].iter().flatten().any(Option::is_some));
}

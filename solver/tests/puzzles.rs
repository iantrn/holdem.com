//! Le calcul des puzzles contre des réponses connues, et les seuils de notation.

use solver::cards::{COMBOS, Card, combo_index, evaluate_cards, parse_cards};
use solver::game::Game;
use solver::multiway::replay;
use solver::native::Solver;
use solver::puzzle::check::{Json, check};
use solver::puzzle::grade::{Grade, grade, sure};
use solver::puzzle::live::Live;
use solver::puzzle::post::share;
use solver::range::parse_range;
use solver::solve::equity;
use solver::table::{Act, Phase, Setup};
use solver::tree::{Betting, Rake, Sizes};

fn exact(hands: &str) -> Vec<f32> {
    let mut out = vec![0.0; COMBOS];
    for h in hands.split(' ') {
        let c = parse_cards(h).unwrap();
        out[combo_index(c[0], c[1])] = 1.0;
    }
    out
}
fn betting(pot: f32, stack: f32, bets: &[f32], raises: &[f32]) -> Betting {
    let s = Sizes { bets: bets.to_vec(), raises: raises.to_vec(), all_in: false };
    let all = [s.clone(), s.clone(), s];
    Betting {
        pot,
        stack,
        min_bet: 1.0,
        sizes: [all.clone(), all],
        max_raises: 2,
        all_in_from: 0.85,
        donk: true,
        leader: Some(1),
        rake: Rake::default(),
    }
}

/// Range polarisée contre une main qui ne bat que les bluffs. Pour une mise B dans un pot P, la théorie
/// donne une part de bluffs de B / (P + 2B) dans les mises et une défense de P / (P + B). Réglages des
/// rivières posées en puzzle : 200 itérations, puis cent par cent jusqu'à 0,05 % du pot.
#[test]
fn polarised_river_gives_the_known_bluff_share_and_defence() {
    let nuts = "AsAh AsAd AsAc AhAd AhAc AdAc";
    let air = "5s4s 5h4h 5d4d 5c4c 5s4h 5h4s 5d4c 5c4d 5s4d 5h4c 5d4s 5c4h";
    let middle = "KsKh KsKd KsKc KhKd KhKc KdKc";
    let ranges = [exact(&format!("{nuts} {air}")), exact(middle)];
    let board = parse_cards("Qs Jh 2h 8d 3c").unwrap();
    for size in [0.5f32, 1.0, 2.0] {
        let b = betting(100.0, 100.0 * size, &[size], &[]);
        let mut s = Live::new(Game::new(&board, &ranges, &b).unwrap());
        s.iterate(200);
        while s.gap() > 0.0005 && s.done < 2000 {
            s.iterate(100);
        }
        assert!(s.gap() <= 0.0005, "écart {}", s.gap());
        s.values();
        let play = |s: &Live, path: &[usize]| s.look(path).2.unwrap().strategy;
        let n = s.game.hands[0].len();
        let first = play(&s, &[]);
        let (mut value, mut bluff) = (0.0, 0.0);
        for (i, h) in s.game.hands[0].iter().enumerate() {
            if h[0] >= 48 { value += first[n + i] } else { bluff += first[n + i] }
        }
        let share = bluff / (value + bluff);
        assert!((share - size / (1.0 + 2.0 * size)).abs() < 0.01, "part de bluffs {share}");
        let m = s.game.hands[1].len();
        let call = play(&s, &[1])[m..2 * m].iter().sum::<f32>() / m as f32;
        assert!((call - 1.0 / (1.0 + size)).abs() < 0.03, "défense {call}");
    }
}

/// Trois tailles offertes à la fois : la plus grosse est la meilleure pour qui n'a que le jeu imbattable ou
/// rien, et les parts connues valent pour elle. Une défense qui s'écarte de d laisse chaque bluff gagner
/// d (P + B), soit 3 d pots ici sur les deux tiers des mains : un écart de 0,05 % du pot borne d à 0,03 %.
#[test]
fn polarised_river_picks_the_largest_of_three_sizes() {
    let nuts = "AsAh AsAd AsAc AhAd AhAc AdAc";
    let air = "5s4s 5h4h 5d4d 5c4c 5s4h 5h4s 5d4c 5c4d 5s4d 5h4c 5d4s 5c4h";
    let ranges = [exact(&format!("{nuts} {air}")), exact("KsKh KsKd KsKc KhKd KhKc KdKc")];
    let board = parse_cards("Qs Jh 2h 8d 3c").unwrap();
    let b = betting(100.0, 200.0, &[0.5, 1.0, 2.0], &[]);
    let mut s = Live::new(Game::new(&board, &ranges, &b).unwrap());
    s.iterate(2000);
    assert!(s.gap() <= 0.0005, "écart {}", s.gap());
    s.values();
    let (n, m) = (s.game.hands[0].len(), s.game.hands[1].len());
    let first = s.look(&[]).2.unwrap().strategy;
    assert_eq!(first.len(), 4 * n, "parole et trois tailles");
    let (mut value, mut bluff) = ([0.0f32; 4], [0.0f32; 4]);
    for (i, h) in s.game.hands[0].iter().enumerate() {
        let sum = if h[0] >= 48 { &mut value } else { &mut bluff };
        (0..4).for_each(|a| sum[a] += first[a * n + i]);
    }
    assert!(value[3] > 5.9, "jeu imbattable : {value:?}");
    let share = bluff[3] / (value[3] + bluff[3]);
    assert!((share - 0.4).abs() < 0.01, "part de bluffs {share}");
    let call = s.look(&[3]).2.unwrap().strategy[m..2 * m].iter().sum::<f32>() / m as f32;
    assert!((call - 1.0 / 3.0).abs() < 0.01, "défense {call}");
}

/// Poker de Kuhn, joué par le calcul même des puzzles : à la rivière, une seule paire de rois, de dames et de
/// valets, la même pour les deux joueurs. Chacun bloque la sienne, ce qui laisse les six donnes à trois cartes.
/// Un jeton chacun au pot, un jeton derrière. La valeur est recomptée ici à partir des seules fréquences.
#[test]
fn kuhn_is_solved_by_the_river_of_the_puzzles() {
    let range = exact("JdJc QdQc KdKc");
    let board = parse_cards("2s 7h 9c 4h Ts").unwrap();
    let game = Game::new(&board, &[range.clone(), range], &betting(2.0, 1.0, &[0.5], &[])).unwrap();
    // Du valet au roi.
    let order = [0, 1].map(|p| {
        let mut all: Vec<usize> = (0..game.hands[p].len()).collect();
        all.sort_by_key(|i| game.hands[p][*i][0]);
        all
    });
    assert_eq!(order.each_ref().map(Vec::len), [3, 3]);
    let mut s = Live::new(game);
    s.iterate(20_000);
    s.values();
    // Part de la seconde action (miser, ou suivre) selon la main.
    let second = |player: usize, path: &[usize]| {
        let play = s.look(path).2.unwrap().strategy;
        assert_eq!(play.len(), 6, "deux actions, trois mains");
        order[player].iter().map(|i| play[3 + i] as f64).collect::<Vec<_>>()
    };
    let (open, answer) = (second(0, &[]), second(1, &[1]));
    let (stab, call) = (second(1, &[0]), second(0, &[0, 1]));
    let mut value = 0.0;
    for a in 0..3 {
        for b in (0..3).filter(|b| *b != a) {
            let win = if a > b { 1.0 } else { -1.0 };
            let bet = 1.0 - answer[b] + answer[b] * 2.0 * win;
            let check = (1.0 - stab[b]) * win + stab[b] * (call[a] * 2.0 * win - (1.0 - call[a]));
            value += (open[a] * bet + (1.0 - open[a]) * check) / 6.0;
        }
    }
    assert!((value + 1.0 / 18.0).abs() < 1e-3, "{value}");
    // Les équilibres connus : le second joueur suit avec la dame et bluffe avec le valet une fois sur trois,
    // le premier mise le roi trois fois plus souvent que le valet et jamais la dame.
    let near = |x: f64, y: f64| (x - y).abs() < 0.02;
    assert!(near(answer[1], 1.0 / 3.0) && near(stab[0], 1.0 / 3.0), "{answer:?} {stab:?}");
    assert!(near(open[2], 3.0 * open[0]) && near(open[1], 0.0), "{open:?}");
    assert!(near(call[1], open[0] + 1.0 / 3.0), "{call:?} {open:?}");
}

/// Le calcul sur un fil des puzzles et le solveur complet trouvent le même équilibre à la turn.
#[test]
fn single_thread_turn_agrees_with_the_full_solver() {
    let ranges =
        ["AA,KK,QJs,T9s,87s,AQo", "QQ,JJ,ATs,KQs,98s,KJo"].map(|r| parse_range(r).unwrap());
    let board = parse_cards("Kh 9d 4s 2c").unwrap();
    let b = betting(100.0, 300.0, &[0.66], &[0.6]);
    let make = || Game::new(&board, &ranges, &b).unwrap();
    let mut one = Live::new(make());
    one.iterate(300);
    let mut other = Solver::new(make(), 2);
    let (gap, _) = other.run(0.001, 1000, |_, _| {});
    assert!(one.gap() < 0.002 && gap < 0.002, "écarts {} et {gap}", one.gap());
    one.values();
    other.values();
    // Le premier joueur mise aussi souvent, à l'incertitude des deux calculs près.
    let (a, c) = (one.look(&[]).2.unwrap().strategy, other.look(&[], &[]).unwrap().strategy);
    let n = one.game.hands[0].len();
    let mean = |x: &[f32]| x[n..2 * n].iter().sum::<f32>() / n as f32;
    assert!((mean(&a) - mean(&c)).abs() < 0.03, "{} et {}", mean(&a), mean(&c));
}

#[test]
fn grades_follow_the_published_thresholds() {
    assert_eq!(grade(0.005, 0.0), Grade::Best);
    assert_eq!(grade(0.006, 0.05), Grade::Fine);
    assert_eq!(grade(0.02, 0.05), Grade::Fine);
    // Peu coûteuse, mais presque jamais jouée : une erreur.
    assert_eq!(grade(0.006, 0.04), Grade::Wrong);
    assert_eq!(grade(0.021, 1.0), Grade::Wrong);
    // Près de la limite entre juste et faux, la main est écartée plutôt que notée au hasard. Entre
    // « meilleur » et « acceptable », les deux notes disent que l'action est bonne.
    // Une action presque sans perte mais rarement jouée est celle qu'un calcul plus long fait le plus
    // souvent passer de « meilleur » à « erreur » : elle n'est pas notée non plus.
    for (loss, play) in [
        (0.004, 0.1),
        (0.019, 1.0),
        (0.025, 0.0),
        (0.01, 0.06),
        (0.0, 0.05),
        (0.002, 0.2),
        (0.012, 0.9),
        // Bonnes réponses qu'un calcul dix fois plus long abandonne : elles y perdent 4,2, 0,6 et 2,6 % du pot.
        (0.0045, 0.37),
        (0.008, 0.42),
        (0.0, 0.49),
        // Pertes vues dans `puzzles auditer`, sur des actions presque jamais jouées : 0,1 %, 0,03 % et 0,3 %
        // du pot dans un calcul dix fois plus long. Les donner pour des erreurs était faux.
        (0.0521, 0.006),
        (0.0571, 0.0),
        (0.0375, 0.012),
    ] {
        assert!(!sure(loss, play, false), "{loss} {play}");
        assert!(!sure(loss, play, true), "{loss} {play}");
    }
    assert!(sure(0.0, 1.0, false) && sure(0.01, 0.5, false) && sure(0.065, 0.0, false));
    // Relances de turn données pour des erreurs : 0,41 et 0,02 % du pot dans un calcul dix fois plus long.
    assert!(!sure(0.0839, 0.0, true) && !sure(0.0707, 0.0, true));
    assert!(sure(0.0, 1.0, true) && sure(0.12, 0.0, true));
}

#[test]
fn equity_of_one_hand_is_the_one_of_the_whole_range() {
    let ranges = [
        parse_range("22+,A2s+,K9s+,QTs+,JTs,ATo+,KJo+").unwrap(),
        parse_range("55+,A8s+,KTs+,QJs,AJo+").unwrap(),
    ];
    for board in ["Ks 8d 3d", "Ks 8d 3d 9d", "Ks 8d 3d 9d Kc"] {
        let board = parse_cards(board).unwrap();
        let game = Game::new(&board, &ranges, &betting(10.0, 40.0, &[0.5], &[])).unwrap();
        // Un poids inégal, pour que chaque main adverse compte à sa mesure.
        let reach: Vec<f32> = (0..game.hands[1].len()).map(|i| (i % 7) as f32 / 6.0).collect();
        let all = equity(&game, 0, &board, &reach);
        for (hand, whole) in game.hands[0].iter().zip(&all).step_by(9) {
            let one = share(&board, *hand, &game.hands[1], &reach);
            assert!((one - whole).abs() < 2e-5, "{hand:?} : {one} au lieu de {whole}");
        }
    }
}

/// Rivières à trois : équité et gain d'un appel qui finit le coup, recomptés donne par donne à partir de ce
/// que la table garde, sans rien reprendre du calcul. Les poids y tiennent sur un octet : un point d'écart.
#[test]
fn three_way_rivers_match_a_plain_count() {
    use solver::puzzle::three::{BUTTON, LINE, RAKE, River, Rivers, STACK};
    use solver::three_way::{head, make};
    let made = make(4).unwrap();
    assert!(!made.loose);
    let bytes = [head(made.spots.len()), made.spots.concat()].concat();
    let all = Rivers::read(&bytes).unwrap();
    let start = || {
        let mut setup = Setup::even(9, STACK, 50, 100);
        setup.button = BUTTON as usize;
        setup
    };
    let mut calls = 0;
    for s in &all.spots {
        let me = s.hero as usize;
        let (a, b) = ((me + 1) % 3, (me + 2) % 3);
        let mut hand = replay(start(), &LINE).unwrap();
        for (street, act) in &s.log {
            while hand.street < *street as usize + 1 {
                hand.next_street().unwrap();
            }
            hand.act(*act).unwrap();
        }
        while hand.street < 3 {
            hand.next_street().unwrap();
        }
        assert_eq!(hand.to_act, BUTTON as usize + me);
        let out: [bool; 3] = std::array::from_fn(|p| !hand.alive().any(|i| i == 6 + p));
        // Après cet appel, l'abattage : son gain se compte à la main.
        let last = s.call > 0 && {
            let mut after = hand;
            after.act(Act::Call).unwrap();
            after.phase == Phase::Showdown
        };
        let force = |h: &[Card; 2]| evaluate_cards(s.board.iter().chain(h).copied());
        let list = |p: usize| -> Vec<([Card; 2], f64, u32)> {
            let rows = all.hands[p].iter().zip(&s.reach[p]).filter(|x| *x.1 > 0);
            rows.map(|(h, w)| (*h, *w as f64, force(h))).collect()
        };
        let (first, second) = (list(a), list(b));
        for r in s.rows.iter().step_by(7) {
            let mine = force(&r.hole);
            let (mut mass, mut open, mut share) = (0.0, 0.0, 0.0);
            for x in first.iter().filter(|x| !x.0.iter().any(|c| r.hole.contains(c))) {
                for y in &second {
                    if y.0.iter().any(|c| r.hole.contains(c) || x.0.contains(c)) {
                        continue;
                    }
                    let w = x.1 * y.1;
                    let part = |rivals: &[u32]| {
                        let top = rivals.iter().fold(mine, |m, v| m.max(*v));
                        let tied = 1 + rivals.iter().filter(|v| **v == top).count();
                        if mine == top { w / tied as f64 } else { 0.0 }
                    };
                    let still: Vec<u32> =
                        [(a, x.2), (b, y.2)].iter().filter(|v| !out[v.0]).map(|v| v.1).collect();
                    mass += w;
                    open += part(&[x.2, y.2]);
                    share += part(&still);
                }
            }
            assert!((open / mass - r.equity as f64 / 1e3).abs() < 0.01, "équité");
            if last {
                calls += 1;
                let k = s.moves.iter().position(|m| *m == Act::Call).unwrap();
                let fold = s.moves.iter().position(|m| *m == Act::Fold).unwrap();
                let (pot, call) = (s.pot as f64, s.call as f64);
                let rake = (RAKE[0] as f64 * (pot + call)).min(RAKE[1] as f64);
                let real = (share / mass * (pot + call - rake) - call) / pot;
                let told = (r.moves[fold][1] as f64 - r.moves[k][1] as f64) / 1e4;
                assert!((real - told).abs() < 0.02, "gain {real} au lieu de {told}");
            }
        }
    }
    assert!(all.spots.len() > 3 && calls > 20, "{} décisions, {calls} appels", all.spots.len());
    // Chaque puzzle est un coup permis, jusqu'à sa fin.
    let mut asked = 0;
    for seed in 0..300 {
        let river = River::make(&all, 20, seed).unwrap();
        let text = river.tell(&all, &[]).unwrap();
        check(&Json::parse(&text).unwrap(), true)
            .unwrap_or_else(|e| panic!("{seed} : {e}\n{text}"));
        let end = river.tell(&all, &[0]).unwrap();
        check(&Json::parse(&end).unwrap(), false).unwrap();
        asked += 1;
    }
    assert_eq!(asked, 300);
}

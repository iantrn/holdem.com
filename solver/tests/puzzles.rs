//! Le calcul des puzzles contre des réponses connues, et les seuils de notation.

use solver::cards::{COMBOS, combo_index, parse_cards};
use solver::game::Game;
use solver::native::Solver;
use solver::puzzle::grade::{Grade, grade, sure};
use solver::puzzle::live::Live;
use solver::puzzle::post::share;
use solver::range::parse_range;
use solver::solve::equity;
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
        // Pertes vues dans `puzzles auditer`, sur des actions presque jamais jouées : 0,1 %, 0,03 % et 0,3 %
        // du pot dans un calcul dix fois plus long. Les donner pour des erreurs était faux.
        (0.0521, 0.006),
        (0.0571, 0.0),
        (0.0375, 0.012),
    ] {
        assert!(!sure(loss, play), "{loss} {play}");
    }
    assert!(sure(0.0, 1.0) && sure(0.01, 0.5) && sure(0.065, 0.0));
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

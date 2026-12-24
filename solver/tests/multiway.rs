//! Équité et résolution à plusieurs, face à des calculs exacts et à des coups connus.

use solver::cards::{COMBOS, combo_index, parse_cards};
use solver::game::Game;
use solver::multiway::{Menu, Street, combos, odds, replay};
use solver::range::parse_range;
use solver::sampling::Rng;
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

#[test]
fn odds_match_exact_enumeration() {
    let none = || Sizes { bets: vec![], raises: vec![], all_in: false };
    let b = Betting {
        pot: 1.0,
        stack: 0.0,
        min_bet: 1.0,
        sizes: [[none(), none(), none()], [none(), none(), none()]],
        max_raises: 0,
        all_in_from: 1.0,
        donk: false,
        leader: None,
        rake: Rake::default(),
    };
    let all = vec![1.0; COMBOS];
    let theirs = parse_range("88+, A9s+, KTs+, AJo+").unwrap();
    for text in ["Qs Jh 2h", "Qs Jh 2h 8d", "Qs Jh 2h 8d 3c"] {
        let board = parse_cards(text).unwrap();
        let g = Game::new(&board, &[all.clone(), theirs.clone()], &b).unwrap();
        let reference = equity(&g, 0, &board, &g.weights[1]);
        let (got, seen) = odds(&board, &[&theirs], 20_000, &mut Rng::new(5)).unwrap();
        for (h, e) in g.hands[0].iter().zip(&reference) {
            let i = combo_index(h[0], h[1]);
            // Quatre écarts types de l'estimation, et un peu plus pour les 1 326 mains comparées.
            let limit = 5.0 * (e * (1.0 - e) / seen[i] as f32).sqrt() + 1e-3;
            assert!((got[i] - e).abs() <= limit, "{text} {h:?} : {} contre {e}", got[i]);
        }
        assert!(combos().zip(&got).all(|(h, x)| h.iter().any(|c| board.contains(c)) == x.is_nan()));
    }
}

#[test]
fn equal_ranges_share_the_pot() {
    // Huit ranges larges : en moyenne, chacun gagne sa part.
    let all = vec![1.0; COMBOS];
    for players in 2..=9usize {
        let others: Vec<&[f32]> = vec![&all; players - 1];
        let (share, seen) = odds(&[], &others, 3000, &mut Rng::new(players as u64)).unwrap();
        let total: f64 = seen.iter().map(|s| *s as f64).sum();
        let mean: f64 = share.iter().zip(&seen).map(|(x, s)| (*x * *s as f32) as f64).sum();
        assert!((mean / total - 1.0 / players as f64).abs() < 0.012, "{players} joueurs");
    }
    // Des ranges qui ne peuvent pas coexister sont refusées.
    let aces = exact("AsAh AsAd AsAc AhAd AhAc AdAc");
    assert!(odds(&[], &[&aces, &aces, &aces], 10, &mut Rng::new(1)).is_none());
}

fn menu() -> Menu {
    Menu { bets: vec![1.0], raises: vec![1.0], max_raises: 1 }
}

#[test]
fn heads_up_street_matches_theory() {
    // Même situation que la range polarisée du solveur exact : 6 mains gagnantes, 12 bluffs, mise du pot.
    let mut setup = Setup::even(2, 1010, 5, 10);
    setup.dead = 980;
    let mut h = replay(setup, &[Act::Call, Act::Check]).unwrap();
    for _ in 0..2 {
        h.next_street().unwrap();
        h.act(Act::Check).unwrap();
        h.act(Act::Check).unwrap();
    }
    h.next_street().unwrap();
    assert_eq!((h.pot(), h.to_act), (1000, 1));
    let nuts = "AsAh AsAd AsAc AhAd AhAc AdAc";
    let air = "5s4s 5h4h 5d4d 5c4c 5s4h 5h4s 5d4c 5c4d 5s4d 5h4c 5d4s 5c4h";
    let polar = exact(&format!("{nuts} {air}"));
    let middle = exact("KsKh KsKd KsKc KhKd KhKc KdKc");
    let board = parse_cards("Qs Jh 2h 8d 3c").unwrap();
    let mut s = Street::new(h, &board, &[&middle, &polar], &menu(), &[], None, 3).unwrap();
    for _ in 0..60 {
        s.step(10_000).unwrap();
    }
    let (who, play) = s.look(0).unwrap();
    assert_eq!(who, 1);
    let mean = |play: &[f32], row: usize, range: &[f32], from: usize| {
        let picked: Vec<f32> =
            (from..COMBOS).filter(|i| range[*i] > 0.0).map(|i| play[row * COMBOS + i]).collect();
        picked.iter().sum::<f32>() / picked.len() as f32
    };
    let first_ace = combo_index(48, 49);
    assert!(mean(&play, 1, &polar, first_ace) > 0.97);
    // Trois bluffs pour six mains de valeur : 3 sur 12.
    let bluffs = polar.iter().enumerate().map(|(i, w)| if i < first_ace { *w } else { 0.0 });
    let bluffs: Vec<f32> = bluffs.collect();
    let bluff = mean(&play, 1, &bluffs, 0);
    assert!((bluff - 0.25).abs() < 0.04, "{bluff}");
    let (who, play) = s.look(s.follow(&[1]).unwrap()).unwrap();
    assert!(who == 0 && (mean(&play, 1, &middle, 0) - 0.5).abs() < 0.05);
}

#[test]
fn three_players_with_a_side_pot() {
    // Le bouton est à tapis pour 300 ; les blindes jouent encore un pot annexe à la rivière.
    let mut setup = Setup::even(3, 2000, 5, 10);
    setup.stacks[0] = 300;
    let mut h = replay(setup, &[Act::To(300), Act::Call, Act::Call]).unwrap();
    for _ in 0..2 {
        h.next_street().unwrap();
        h.act(Act::Check).unwrap();
        h.act(Act::Check).unwrap();
    }
    h.next_street().unwrap();
    let board = parse_cards("Qs Jh 2h 8d 3c").unwrap();
    // La petite blinde a la meilleure main ou rien, la grosse bat le rien : elle seule gagne à miser.
    let small = exact("AsAh AsAd AsAc AhAd AhAc AdAc");
    let big = exact("KsKh KsKd KsKc KhKd KhKc KdKc");
    let button = exact("QhQd QhQc QdQc");
    let mut s = Street::new(h, &board, &[&button, &small, &big], &menu(), &[], None, 1).unwrap();
    assert_eq!(s.seats, [0, 1, 2]);
    for _ in 0..20 {
        s.step(5000).unwrap();
    }
    let all_in = s.follow(&[1]).unwrap();
    let (who, play) = s.look(all_in).unwrap();
    assert_eq!(who, 2);
    // Battue par le bouton au pot principal et par les as au pot annexe : la grosse blinde se couche.
    let i = big.iter().position(|w| *w > 0.0).unwrap();
    assert!(play[i] > 0.95, "{}", play[i]);
    // Une action réelle hors du menu remplace la taille la plus proche et mène quelque part.
    let line = [Act::To(777), Act::Call];
    let s = Street::new(h, &board, &[&button, &small, &big], &menu(), &line, None, 1).unwrap();
    assert_eq!(s.moves[0], [Act::Check, Act::To(777)]);
    assert_eq!(s.hands[s.follow(&[1, 1]).unwrap()].phase, Phase::Showdown);
}

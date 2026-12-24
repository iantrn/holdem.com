//! Règles de table, de 2 à 9 joueurs, et valeur des tapis en tournoi.

use solver::prize::{Bounty, Prizes, icm};
use solver::table::{Act, Hand, Legal, MAX, Phase, Setup, TableRake};

fn setup(stacks: &[i64], small: i64, big: i64) -> Setup {
    let mut s = Setup::even(stacks.len(), 1, small, big);
    s.stacks[..stacks.len()].copy_from_slice(stacks);
    s
}
fn hand(s: Setup) -> Hand {
    Hand::new(s).unwrap()
}
fn play(h: &mut Hand, acts: &[Act]) {
    for a in acts {
        h.act(*a).unwrap_or_else(|e| panic!("{a:?} : {e} {:?}", h.legal()));
    }
}
fn force(x: &[u32]) -> [u32; MAX] {
    let mut out = [0; MAX];
    out[..x.len()].copy_from_slice(x);
    out
}
use Act::*;

#[test]
fn heads_up_button_posts_the_small_blind() {
    let mut h = hand(setup(&[1000, 1000], 5, 10));
    assert_eq!((h.bets[0], h.bets[1], h.to_act), (5, 10, 0));
    play(&mut h, &[Call]);
    assert_eq!(h.to_act, 1, "la grosse blinde garde son option");
    assert_eq!(
        h.legal(),
        Some(Legal { fold: false, check: true, call: 0, raise: Some((20, 1000)) })
    );
    play(&mut h, &[Check]);
    assert_eq!(h.phase, Phase::Deal);
    h.next_street().unwrap();
    assert_eq!(h.to_act, 1, "après le flop, le bouton parle en dernier");
}

#[test]
fn order_of_play_from_two_to_nine() {
    for n in 3..=9 {
        let mut s = Setup::even(n, 1000, 5, 10);
        s.button = n - 1;
        let mut h = hand(s);
        assert_eq!(s.blinds(), [0, 1]);
        for k in 0..n {
            assert_eq!(h.to_act, (2 + k) % n, "{n} joueurs");
            let last = k + 1 == n;
            play(&mut h, &[if last { Check } else { Call }]);
        }
        assert_eq!((h.phase, h.pot()), (Phase::Deal, 10 * n as i64));
        h.next_street().unwrap();
        assert_eq!(h.to_act, 0, "la petite blinde parle la première");
    }
}

#[test]
fn minimum_raise_is_the_last_full_raise() {
    let mut h = hand(Setup::even(6, 100_000, 50, 100));
    assert_eq!(h.legal().unwrap().raise, Some((200, 100_000)));
    play(&mut h, &[To(300)]);
    assert_eq!(h.legal().unwrap().raise.unwrap().0, 500);
    play(&mut h, &[To(1000)]);
    assert_eq!(h.legal().unwrap().raise.unwrap().0, 1700);
    assert!(h.act(To(1699)).is_err());
    let before = format!("{h:?}");
    assert!(h.act(Check).is_err());
    assert_eq!(before, format!("{h:?}"), "une action refusée ne change rien");
}

#[test]
fn a_short_all_in_does_not_reopen() {
    // Bouton 0, blindes 1 et 2, la place 3 parle la première.
    let mut h = hand(setup(&[1000, 1000, 1000, 1000, 130], 5, 10));
    play(&mut h, &[To(100), To(130)]);
    // La place 0 n'a pas parlé : elle peut relancer, d'une relance complète au moins.
    assert_eq!(h.legal().unwrap().raise.unwrap().0, 220);
    play(&mut h, &[Fold, Fold, Fold]);
    let l = h.legal().unwrap();
    assert_eq!((h.to_act, l.call, l.raise), (3, 30, None));
    assert!(h.act(To(1000)).is_err());
}

#[test]
fn several_short_all_ins_reopen_together() {
    // 100, puis tapis à 150 et 200 : ensemble, une relance complète de 90 est dépassée.
    let mut h = hand(setup(&[200, 1000, 1000, 1000, 150], 5, 10));
    play(&mut h, &[To(100), To(150), To(200), Fold, Fold]);
    assert_eq!((h.to_act, h.legal().unwrap().call), (3, 100));
    assert_eq!(h.legal().unwrap().raise, None, "plus aucun adversaire n'a de jetons");
    let mut h = hand(setup(&[200, 1000, 1000, 1000, 150], 5, 10));
    play(&mut h, &[To(100), To(150), To(200), Call, Fold]);
    // Relance minimale : la dernière mise suivable plus la dernière relance complète.
    assert_eq!(h.legal().unwrap().raise, Some((290, 1000)));
    // Un seul des deux ne suffit pas.
    let mut h = hand(setup(&[160, 1000, 1000, 1000, 150], 5, 10));
    play(&mut h, &[To(100), To(150), To(160), Call, Fold]);
    assert_eq!(h.legal().unwrap().raise, None);
}

#[test]
fn antes_big_ante_straddles_and_dead_money() {
    let mut s = Setup::even(6, 1000, 5, 10);
    s.ante = 1;
    s.dead = 7;
    s.straddles[0] = 20;
    s.straddles[1] = 40;
    let mut h = hand(s);
    assert_eq!((h.to_act, h.current, h.pot()), (5, 40, 6 + 7 + 5 + 10 + 20 + 40));
    assert_eq!(h.legal().unwrap().raise.unwrap().0, 80);
    play(&mut h, &[Fold, Fold, Fold, Fold, Call]);
    // Le dernier straddle garde son option.
    assert_eq!((h.to_act, h.legal().unwrap().check), (4, true));

    let mut s = Setup::even(3, 1000, 5, 10);
    s.big_ante = 10;
    let mut h = hand(s);
    assert_eq!((h.pot(), h.stacks[2]), (25, 980));
    play(&mut h, &[Fold, Fold]);
    let end = h.settle(&[0; MAX]).unwrap();
    assert_eq!(&end.stacks[..3], &[1000, 995, 1005], "l'ante de table revient au gagnant");
    // Tapis trop court : la blinde d'abord, l'ante avec ce qui reste.
    let mut s = setup(&[1000, 1000, 12], 5, 10);
    s.big_ante = 10;
    let h = hand(s);
    assert_eq!((h.bets[2], h.dead, h.stacks[2]), (10, 2, 0));

    let mut bad = Setup::even(3, 1000, 5, 10);
    bad.straddles[1] = 40;
    assert!(Hand::new(bad).is_err());
}

#[test]
fn short_blind_and_nobody_left_to_act() {
    // Grosse blinde à tapis pour 3 : la petite a déjà mis plus, elle n'a rien à décider.
    let mut h = hand(setup(&[1000, 1000, 3], 5, 10));
    play(&mut h, &[Fold]);
    assert_eq!(h.phase, Phase::Runout);
    let end = h.settle(&force(&[0, 1, 2])).unwrap();
    assert_eq!((end.returned, &end.stacks[..3]), (Some((1, 2)), &[1000, 997, 6][..]));
    // Avec un joueur derrière, on doit suivre la blinde entière.
    let h = hand(setup(&[1000, 1000, 3], 5, 10));
    assert_eq!(h.legal().unwrap().call, 10);
}

#[test]
fn side_pots_uncalled_bet_and_odd_chip() {
    let mut h = hand(setup(&[100, 300, 700, 1000], 5, 10));
    play(&mut h, &[To(1000), Call, Call, Call]);
    assert_eq!(h.phase, Phase::Runout);
    let end = h.settle(&force(&[9, 5, 7, 1])).unwrap();
    let amounts: Vec<(i64, u16)> = end.pots.iter().map(|p| (p.amount, p.eligible)).collect();
    assert_eq!(amounts, [(400, 0b1111), (600, 0b1110), (800, 0b1100)]);
    assert_eq!(end.returned, Some((3, 300)));
    assert_eq!(&end.stacks[..4], &[400, 0, 1400, 300]);

    // Pot de 25 entre deux gagnants : le jeton impair va à la première place à gauche du bouton.
    let mut s = Setup::even(3, 1000, 5, 10);
    s.dead = 5;
    let mut h = hand(s);
    play(&mut h, &[Call, Fold, Check]);
    for _ in 0..3 {
        h.next_street().unwrap();
        play(&mut h, &[Check, Check]);
    }
    let end = h.settle(&force(&[4, 0, 4])).unwrap();
    assert_eq!(&end.stacks[..3], &[1005, 995, 1005]);
    let mut s = Setup::even(3, 1000, 5, 10);
    s.dead = 6;
    let mut h = hand(s);
    play(&mut h, &[Call, Fold, Check]);
    for _ in 0..3 {
        h.next_street().unwrap();
        play(&mut h, &[Check, Check]);
    }
    let end = h.settle(&force(&[4, 0, 4])).unwrap();
    assert_eq!((end.stacks[0], end.stacks[2]), (1005, 1006));
}

#[test]
fn rake_has_a_cap_and_no_flop_no_drop() {
    let mut s = Setup::even(3, 10_000, 50, 100);
    s.rake = TableRake { rate: 0.05, cap: 60, no_flop_no_drop: true };
    let mut h = hand(s);
    play(&mut h, &[To(300), Fold, Fold]);
    assert_eq!(h.settle(&[0; MAX]).unwrap().rake, 0);
    let mut h = hand(s);
    play(&mut h, &[To(300), Fold, Call]);
    h.next_street().unwrap();
    play(&mut h, &[Check, To(400), Fold]);
    let end = h.settle(&[0; MAX]).unwrap();
    // 5 % de 650 : la mise non suivie n'est pas prélevée.
    assert_eq!((end.returned, end.rake), (Some((0, 400)), 32));
    let mut h = hand(s);
    play(&mut h, &[To(10_000), Fold, Call]);
    assert_eq!(h.settle(&force(&[2, 0, 1])).unwrap().rake, 60);
}

/// Générateur simple, pour des parties au hasard mais rejouables.
fn random(seed: &mut u64) -> usize {
    *seed ^= *seed << 13;
    *seed ^= *seed >> 7;
    *seed ^= *seed << 17;
    (*seed >> 11) as usize
}

#[test]
fn random_hands_never_lose_a_chip() {
    let mut seed = 7u64;
    let mut sizes = [0; MAX + 1];
    for _ in 0..200_000 {
        let n = 2 + random(&mut seed) % 8;
        sizes[n] += 1;
        let stacks: Vec<i64> = (0..n).map(|_| 1 + (random(&mut seed) % 400) as i64).collect();
        let mut s = setup(&stacks, 5, 10);
        s.button = random(&mut seed) % n;
        s.ante = (random(&mut seed) % 3) as i64;
        s.big_ante = [0, 10][random(&mut seed) % 2];
        s.dead = (random(&mut seed) % 4) as i64;
        if n > 3 && random(&mut seed).is_multiple_of(4) {
            s.straddles[0] = 20;
        }
        s.rake = TableRake { rate: 0.05, cap: 15, no_flop_no_drop: true };
        let before: i64 = stacks.iter().sum::<i64>() + s.dead;
        let mut h = hand(s);
        let mut steps = 0;
        loop {
            steps += 1;
            assert!(steps < 500);
            match h.phase {
                Phase::Deal => h.next_street().unwrap(),
                Phase::Betting => {
                    let l = h.legal().unwrap();
                    assert!(l.fold != l.check && (l.call > 0) == l.fold);
                    let r = random(&mut seed);
                    let act = match (r % 5, l.raise) {
                        (0, Some((low, high))) => To(low + (r / 7) as i64 % (high - low + 1)),
                        (1, _) if l.fold => Fold,
                        _ if l.check => Check,
                        _ => Call,
                    };
                    play(&mut h, &[act]);
                }
                _ => break,
            }
            let there: i64 = h.stacks[..n].iter().sum::<i64>() + h.pot();
            assert_eq!(there, before);
        }
        let mut f = [0; MAX];
        f[..n].iter_mut().for_each(|x| *x = 1 + (random(&mut seed) % 4) as u32);
        let end = h.settle(&f).unwrap();
        assert_eq!(end.stacks[..n].iter().sum::<i64>() + end.rake, before);
        assert!(end.stacks.iter().all(|x| *x >= 0) && end.rake >= 0);
        // Personne ne gagne plus que sa mise prise à chacun, argent mort mis à part.
        for i in 0..n {
            let most: i64 = h.put[..n].iter().map(|x| (*x).min(h.put[i])).sum::<i64>() + h.dead;
            let back = end.returned.filter(|r| r.0 == i).map_or(0, |r| r.1);
            assert!(end.stacks[i] - h.stacks[i] - back <= most);
        }
    }
    assert!(sizes[2..].iter().all(|x| *x > 1000));
}

/// Même modèle, en énumérant tous les ordres d'arrivée.
fn naive_icm(stacks: &[f64], prizes: &[f64]) -> Vec<f64> {
    fn go(left: &mut Vec<usize>, s: &[f64], z: &[f64], p: f64, place: usize, out: &mut [f64]) {
        let total: f64 = left.iter().map(|i| s[*i]).sum();
        for k in 0..left.len() {
            let i = left.remove(k);
            let q = p * s[i] / total;
            out[i] += q * z.get(place).unwrap_or(&0.0);
            go(left, s, z, q, place + 1, out);
            left.insert(k, i);
        }
    }
    let mut out = vec![0.0; stacks.len()];
    go(&mut (0..stacks.len()).collect(), stacks, prizes, 1.0, 0, &mut out);
    out
}

#[test]
fn icm_matches_every_finishing_order() {
    // Cas calculable à la main : 50, 30, 20 jetons, prix 60 et 40.
    let (v, first) = icm(&[50.0, 30.0, 20.0], &[60.0, 40.0]);
    let expected = 0.5 * 60.0 + (0.3 * 0.5 / 0.7 + 0.2 * 0.5 / 0.8) * 40.0;
    assert!((v[0] - expected).abs() < 1e-12 && first == [0.5, 0.3, 0.2]);
    let stacks = [3.0, 1.0, 4.0, 1.5, 9.0, 2.0, 6.0, 5.0];
    for paid in 1..=8 {
        let prizes: Vec<f64> = (0..paid).map(|k| (paid - k) as f64).collect();
        let (fast, _) = icm(&stacks, &prizes);
        for (a, b) in fast.iter().zip(naive_icm(&stacks, &prizes)) {
            assert!((a - b).abs() < 1e-9);
        }
        assert!((fast.iter().sum::<f64>() - prizes.iter().sum::<f64>()).abs() < 1e-9);
    }
}

#[test]
fn busted_players_and_bounties() {
    let prizes = |kind| {
        let mut heads = [0.0; MAX];
        heads[..3].fill(10.0);
        Prizes { places: vec![70.0, 30.0], kind, heads }
    };
    // La place 1, à tapis pour 100, est éliminée par la place 0.
    let mut h = hand(setup(&[300, 100, 200], 5, 10));
    play(&mut h, &[To(300), Call, Fold]);
    let f = force(&[2, 1, 0]);
    let end = h.settle(&f).unwrap();
    assert_eq!(&end.stacks[..3], &[410, 0, 190]);
    let share = 410.0 / 600.0;
    let icm0 = share * 70.0 + (1.0 - share) * 30.0;
    let v = |kind| prizes(kind).after(&h.setup, &end, &f);
    let none = v(Bounty::None);
    assert!((none[0] - icm0).abs() < 1e-9 && none[1] == 0.0);
    let ko = v(Bounty::Knockout);
    // La prime gagnée, puis sa part de jetons des deux primes encore en jeu.
    assert!((ko[0] - (icm0 + 10.0 + share * 20.0)).abs() < 1e-9);
    let pko = v(Bounty::Progressive);
    assert!((pko[0] - (icm0 + 5.0 + share * 25.0)).abs() < 1e-9);
    // Primes comprises, rien ne se perd : 100 de prix et 30 de primes.
    for x in [ko, pko] {
        assert!((x.iter().sum::<f64>() - 130.0).abs() < 1e-9, "{x:?}");
    }
    // Deux éliminés à la fois : le plus gros tapis de départ passe devant.
    let mut h = hand(setup(&[300, 100, 200], 5, 10));
    play(&mut h, &[To(300), Call, Call]);
    let end = h.settle(&f).unwrap();
    let x = prizes(Bounty::None).after(&h.setup, &end, &f);
    assert_eq!((x[0], x[1], x[2]), (70.0, 0.0, 30.0));
}

//! Avant le flop à plusieurs : arbre, gains et bon sens des stratégies apprises.

use solver::cards::parse_cards;
use solver::deal::hand_type;
use solver::ring::{Config, Ring};
use solver::sampling::{Node, Rng, Trainer};
use solver::table::{Act, Setup};

fn ring(players: usize, bb: i64) -> Ring {
    let mut setup = Setup::even(players, bb * 100, 50, 100);
    setup.button = if players == 3 { 0 } else { players - 3 };
    Ring::new(Config {
        id: "essai".into(),
        setup,
        prizes: None,
        limps: true,
        jams: false,
        crowd: 2,
        shove: 25,
    })
}
/// Nœud atteint par une suite d'actions.
fn at(r: &Ring, line: &[Act]) -> usize {
    line.iter().fold(0, |id, m| {
        let Node::Act { kids, .. } = &r.tree.nodes[id] else { panic!("coup fini") };
        kids[r.moves[id].iter().position(|x| x == m).expect("action proposée")] as usize
    })
}
fn play(r: &Ring, t: &Trainer, id: usize, hand: &str) -> Vec<f32> {
    let c = parse_cards(hand).unwrap();
    t.strategy(&r.tree, id, hand_type(c[0], c[1])).to_vec()
}

#[test]
fn a_big_hand_can_always_continue() {
    // Partout, même face à des tapis déjà suivis : sinon les autres abusent d'un joueur forcé de passer.
    let r = ring(6, 20);
    for (id, moves) in r.moves.iter().enumerate() {
        if moves.first() == Some(&Act::Fold) && moves.len() == 1 {
            // Seul cas permis : arriver troisième ou plus derrière un tapis déjà suivi deux fois.
            let mut callers = 0;
            let mut now = id;
            while let Some((up, a)) = parent(&r, now) {
                match r.moves[up][a] {
                    Act::Call => callers += 1,
                    Act::To(_) => break,
                    _ => {}
                }
                now = up;
            }
            assert!(callers >= 2, "nœud {id} : seul se coucher est proposé");
        }
    }
}
fn parent(r: &Ring, id: usize) -> Option<(usize, usize)> {
    r.tree.nodes[..id].iter().enumerate().rev().find_map(|(up, n)| match n {
        Node::Act { kids, .. } => kids.iter().position(|k| *k as usize == id).map(|a| (up, a)),
        Node::End(_) => None,
    })
}

#[test]
fn learned_strategies_make_sense() {
    let r = ring(3, 15);
    let mut t = r.trainer(3);
    let caches = r.caches();
    for k in 1..=20 {
        r.learn(&mut t, 100_000, &caches);
        let keep = k as f32 / (k + 1) as f32;
        t.discount(keep, keep);
    }
    let fold = |line: &[Act], hand: &str| play(&r, &t, at(&r, line), hand)[0];
    assert!(fold(&[], "As Ah") < 0.01);
    assert!(fold(&[], "7s 2h") > 0.95);
    let jam = Act::To(1500);
    assert!(fold(&[jam, Act::Fold], "As Ah") < 0.01);
    assert!(fold(&[jam, Act::Fold], "7s 2h") > 0.95);
    // La petite blinde, qui n'a plus qu'un adversaire, joue plus de mains que le bouton.
    let opens = |line: &[Act]| -> f32 {
        let id = at(&r, line);
        let of = |g: usize| {
            let (a, b) = (12 - g / 13, 12 - g % 13);
            let w = if a == b {
                6.0
            } else if b < a {
                4.0
            } else {
                12.0
            };
            w * (1.0 - t.strategy(&r.tree, id, g)[0])
        };
        (0..169).map(of).sum::<f32>() / 1326.0
    };
    assert!(opens(&[Act::Fold]) > opens(&[]) + 0.1, "{} {}", opens(&[Act::Fold]), opens(&[]));
    // Une réponse apprise contre ces moyennes ne gagne presque rien de plus.
    let better = r.answer(&t, 0, 200_000, 8);
    let [gain, error] = r.compare(&t, &better, 0, 200_000, &mut Rng::new(4));
    assert!(gain < 0.05 + 3.0 * error, "gain {gain} ± {error}");
}

#[test]
fn a_bad_strategy_is_exposed() {
    // Contre des joueurs qui jouent au hasard, la réponse apprise gagne nettement.
    let r = ring(3, 10);
    let t = Trainer::new(&r.tree, 3, 1);
    let better = r.answer(&t, 0, 200_000, 8);
    let [gain, error] = r.compare(&t, &better, 0, 200_000, &mut Rng::new(4));
    // Avec quinze fois plus de donnes, elle gagne 0,93 grosse blinde par coup.
    assert!(gain > 0.5 && gain < 1.0 && gain > 10.0 * error, "gain {gain} ± {error}");
}

#[test]
fn a_jam_or_fold_table_has_no_other_move() {
    let mut setup = Setup::even(4, 800, 50, 100);
    setup.button = 1;
    let config = Config {
        id: "essai".into(),
        setup,
        prizes: None,
        limps: false,
        jams: true,
        crowd: 2,
        shove: 25,
    };
    let r = Ring::new(config);
    let mut deep = 0;
    for moves in r.moves.iter().filter(|m| !m.is_empty()) {
        assert!(
            moves.iter().all(|m| matches!(m, Act::Fold | Act::Check | Act::Call | Act::To(800))),
            "{moves:?}"
        );
        // Payer n'a de sens que face à un tapis.
        assert!(!(moves.contains(&Act::Call) && moves.contains(&Act::To(800))));
        deep += moves.contains(&Act::Call) as usize;
    }
    assert!(deep > 3);
}

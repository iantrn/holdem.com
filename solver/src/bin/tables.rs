//! Génère les tables de l'application. `tables` sans argument donne les commandes.

use solver::cards::{COMBOS, Card, combo_index};
use solver::deal::{TYPES, canonical, hand_type};
use solver::formats::{Line, configs, learned, opened, ranges};
use solver::game::Game;
use solver::multiway::{combos, replay};
use solver::native::Solver;
use solver::range::parse_range;
use solver::realization::SPRS;
use solver::ring::{Config, Ring};
use solver::sampling::{Node, Rng, Trainer};
use solver::solve::{Mode, fold};
use solver::table::{Act, Phase};
use solver::tree::{Betting, Move, Rake, Sizes};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::Instant;

const HELP: &str = "\
  tables calibrer            mesure ce que chaque main réalise de son équité, écrit src/realization.rs
  tables arbres              taille et durée estimée de chaque situation préflop
  tables preflop             résout les situations préflop qui manquent dans target/resolutions
      --id mtt-20            une seule situation, ou un format entier (--id mtt)
      --fils 4               situations calculées en même temps
      --effort 1             multiplie le nombre de donnes
  tables flop                résout les flops qui manquent, avec les ranges des tables préflop
      --id bouton-100         une seule situation
      --liste fichier        situations choisies par scripts/couverture-flops.ts
      --essai                mesure quelques flops sans rien écrire
      --perte 3              coût réel des décisions des tables, sur quelques flops
      --paquets 65           ne calcule que les premiers paquets de 27 flops
  Un calcul interrompu reprend au dernier point enregistré dans target/resolutions.";

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match args.first().map(String::as_str) {
        Some("calibrer") => calibrate(),
        Some("arbres") => trees(),
        Some("preflop") => preflop(&args),
        Some("flop") => flops(&args),
        _ => println!("{HELP}"),
    }
}

const WIDE: [&str; 2] = [
    "22-JJ, A2s-AJs, K2s-KJs, Q4s-QJs, J6s-JTs, T6s-T9s, 96s-98s, 85s-87s, 75s-76s, 64s-65s, 53s-54s, 43s, A2o-AJo, K8o-KQo, Q9o-QJo, J9o-JTo, T8o-T9o, 98o, 87o",
    "22+, A2s+, K2s+, Q4s+, J6s+, T6s+, 96s+, 85s+, 75s+, 64s+, 53s+, 43s, A2o+, K8o+, Q9o+, J9o+, T9o, 98o",
];
const TIGHT: [&str; 2] = [
    "77+, A2s+, K9s+, QTs+, JTs, T9s, 98s, 87s, 76s, AJo+, KQo",
    "22-QQ, A2s-AQs, K9s+, Q9s+, J9s+, T8s+, 97s+, 86s+, 76s, 65s, ATo-AQo, KJo+",
];
/// Poids d'une main absente des deux ranges : assez pour la mesurer, trop peu pour peser.
const TRACE: f32 = 0.02;

/// Flops de la calibration, tirés parmi tous.
const SAMPLE: usize = 256;

fn calibrate() {
    let started = Instant::now();
    let mut out = String::from(
        "//! Ce que chaque main réalise de son équité au flop, en millièmes du pot. Écrit par `tables calibrer`.\n//!\n//! Gain mesuré moins gain sans aucune mise sur les mêmes cartes, à deux joueurs, par rapport du tapis au\n//! pot, par place (hors de position, en position) et par type de main.\n\n",
    );
    out += &format!("pub const SPRS: [f32; {}] = {SPRS:?};\n#[rustfmt::skip]\n", SPRS.len());
    out += &format!("pub const PERMILLE: [[[i16; {TYPES}]; 2]; {}] = [\n", SPRS.len());
    for spr in SPRS {
        let rows = realized(spr);
        out += "    [\n";
        for (p, row) in rows.iter().enumerate() {
            let smooth = smoothed(row);
            let noise = row.iter().map(|x| x[1]).sum::<f64>() / TYPES as f64;
            eprintln!(
                "rapport {spr}, place {p} : erreur type moyenne {:.1} millièmes, {:.0} s",
                1000.0 * noise,
                started.elapsed().as_secs_f64()
            );
            let row: Vec<String> =
                smooth.iter().map(|x| format!("{}", (1000.0 * x).round() as i16)).collect();
            out += &format!("        [{}],\n", row.join(", "));
        }
        out += "    ],\n";
    }
    out += "];\n";
    std::fs::write("src/realization.rs", out).unwrap();
}

/// Moyenne et erreur type de chaque type de main, par place, pour un rapport du tapis au pot.
fn realized(spr: f32) -> [Vec<[f64; 2]>; 2] {
    let names = if spr >= 5.0 { WIDE } else { TIGHT };
    let ranges = names
        .map(|n| parse_range(n).unwrap().into_iter().map(|w| w.max(TRACE)).collect::<Vec<f32>>());
    let size = |bet: f32| Sizes { bets: vec![bet], raises: vec![0.6], all_in: false };
    let none = || Sizes { bets: vec![], raises: vec![], all_in: false };
    let betting = |sizes: [[Sizes; 3]; 2], max_raises| Betting {
        pot: 1000.0,
        stack: 1000.0 * spr,
        min_bet: 100.0,
        sizes,
        max_raises,
        all_in_from: 0.67,
        donk: false,
        leader: Some(1),
        rake: Rake::default(),
    };
    let street = || [size(0.4), size(0.7), size(0.75)];
    let played = betting([street(), street()], 2);
    let shown = betting([[none(), none(), none()], [none(), none(), none()]], 0);
    let flops = &all_flops()[..SAMPLE];
    let next = AtomicUsize::new(0);
    // Par flop : place, type de main, gain en part du pot multiplié par le poids, poids.
    type Part = [Vec<[f64; 2]>; 2];
    let parts: Vec<Part> = std::thread::scope(|s| {
        let work = || {
            let mut out: Vec<Part> = vec![];
            while let Some(flop) = flops.get(next.fetch_add(1, Ordering::Relaxed)) {
                let shift = Some((flop[0] as f32 * 0.37 + flop[1] as f32 * 0.71).fract());
                let make = |b: &Betting| {
                    let mut game = Game::new(flop, &ranges, b).unwrap();
                    (game.keep, game.shift) = (Some([8, 3]), shift);
                    Solver::new(game, 1)
                };
                let (mut s, mut plain) = (make(&played), make(&shown));
                (0..50).for_each(|_| s.iterate());
                out.push([0, 1].map(|p| {
                    let value = s.by_hand(p, Mode::Average);
                    let base = plain.by_hand(p, Mode::Average);
                    let g = &s.game;
                    let mut pairs = vec![0.0; value.len()];
                    fold(g, p, &g.weights[1 - p], 1.0, &mut pairs);
                    let mut sum = vec![[0.0; 2]; TYPES];
                    for (i, h) in g.hands[p].iter().enumerate() {
                        let cell = &mut sum[hand_type(h[0], h[1])];
                        let w = weight(flop);
                        cell[0] += w * ((value[i] - base[i]) / pairs[i] / 1000.0) as f64;
                        cell[1] += w;
                    }
                    sum
                }));
            }
            out
        };
        let list: Vec<_> = (0..4).map(|_| s.spawn(work)).collect();
        list.into_iter().flat_map(|h| h.join().unwrap()).collect()
    });
    [0, 1].map(|p| {
        (0..TYPES)
            .map(|t| {
                let total: f64 = parts.iter().map(|x| x[p][t][1]).sum();
                let mean = parts.iter().map(|x| x[p][t][0]).sum::<f64>() / total;
                let square: f64 =
                    parts.iter().map(|x| (x[p][t][0] - mean * x[p][t][1]).powi(2)).sum();
                [mean, square.sqrt() / total]
            })
            .collect()
    })
}

/// Nombre de flops identiques à celui-ci à un échange de couleurs près.
fn weight(flop: &[Card; 3]) -> f64 {
    let suits = [0, 1, 2].map(|i| flop[i] & 3);
    let ranks = [0, 1, 2].map(|i| flop[i] >> 2);
    let paired = ranks[0] == ranks[1] || ranks[1] == ranks[2];
    let count = suits.iter().collect::<std::collections::BTreeSet<_>>().len();
    match (count, paired) {
        (1, _) => 4.0,
        (_, _) if ranks[0] == ranks[2] => 4.0,
        (2, _) => 12.0,
        (_, true) => 12.0,
        _ => 24.0,
    }
}

/// Rapproche chaque mesure de la tendance des mains voisines, d'autant plus que son erreur type est grande
/// face à l'écart ordinaire entre une main et la tendance.
fn smoothed(row: &[[f64; 2]]) -> Vec<f64> {
    let near = |t: usize, u: usize| -> f64 {
        let place = |t: usize| {
            let (a, b) = (t / 13, t % 13);
            // Genre (paire, assortie, dépareillée), carte haute, carte basse.
            ((a > b) as u8 + 2 * (a == b) as u8, a.min(b) as f64, a.max(b) as f64)
        };
        let ((k, h, l), (m, i, j)) = (place(t), place(u));
        // Même genre ; une distance de un sur chaque carte divise le poids par deux environ.
        if k != m { 0.0 } else { (-0.7 * ((h - i).powi(2) + (l - j).powi(2))).exp() }
    };
    let trend: Vec<f64> = (0..TYPES)
        .map(|t| {
            let (mut a, mut b) = (0.0, 0.0);
            for u in (0..TYPES).filter(|u| *u != t) {
                let w = near(t, u) / (row[u][1].powi(2) + 1e-6);
                (a, b) = (a + w * row[u][0], b + w);
            }
            a / b
        })
        .collect();
    // Dispersion vraie autour de la tendance : celle qu'on observe, moins le bruit.
    let gap = |t: usize| (row[t][0] - trend[t]).powi(2) - row[t][1].powi(2);
    let own = ((0..TYPES).map(gap).sum::<f64>() / TYPES as f64).max(1e-6);
    (0..TYPES)
        .map(|t| {
            let trust = own / (own + row[t][1].powi(2));
            trust * row[t][0] + (1.0 - trust) * trend[t]
        })
        .collect()
}

/// Situations calculées : format, tapis, donnes en millions.
fn trees() {
    for (c, millions) in configs() {
        let id = c.id.clone();
        let r = Ring::new(c);
        let acts = r.tree.nodes.iter().filter(|n| matches!(n, Node::Act { .. })).count();
        let caches = r.caches();
        let mut t = r.trainer(1);
        r.learn(&mut t, 20_000, &caches);
        let at = Instant::now();
        r.learn(&mut t, 40_000, &caches);
        let speed = 40_000.0 / at.elapsed().as_secs_f64();
        println!(
            "{id} : {acts} décisions, {} Mo, {speed:.0} donnes/s, environ {:.0} min",
            r.tree.cells * 8 / 1_000_000,
            millions as f64 * 1e6 / speed / 60.0
        );
    }
}

const OUT: &str = "target/resolutions";
const WORK: &str = "target/resolutions";

fn text(args: &[String], name: &str) -> Option<String> {
    let i = args.iter().position(|a| a == name)?;
    args.get(i + 1).cloned()
}

/// Résout une situation, en reprenant au dernier point enregistré.
fn train(config: Config, millions: usize) -> String {
    let id = config.id.clone();
    let started = Instant::now();
    let setup = config.setup;
    let ring = Ring::new(config);
    let t = learned(&ring, 2026, millions, &format!("{WORK}/{id}.etat"));
    // Le paquet k garde au final un poids k / (BATCHES + 1).
    let weight = (millions * 1_000_000) as f32 / 2.0;
    let gaps = gaps(&ring, &t);
    let list: Vec<String> = gaps
        .iter()
        .map(|(seat, [gain, error])| {
            format!("{{\"seat\":{seat},\"gain\":{gain:.4},\"error\":{error:.4}}}")
        })
        .collect();
    let header = format!(
        "{{\"id\":\"{id}\",\"players\":{},\"stack\":{},\"deals\":{},\"gaps\":[{}]}}",
        setup.players,
        setup.stacks[0],
        millions * 1_000_000,
        list.join(",")
    );
    std::fs::write(format!("{OUT}/preflop-{id}.tab"), ring.write(&t, weight, &header)).unwrap();
    format!(
        "{id} :  en {:.0} s, gains d'une meilleure réponse {}",
        started.elapsed().as_secs_f64(),
        list.join(" ")
    )
}

/// Ce que gagnerait en plus, en grosses blindes par coup, une place qui saurait battre les autres : borne
/// basse, dans le jeu simplifié, pour le bouton et la grosse blinde.
fn gaps(ring: &Ring, t: &Trainer) -> Vec<(usize, [f64; 2])> {
    let setup = ring.config.setup;
    [setup.button, setup.blinds()[1]]
        .map(|seat| {
            let better = ring.answer(t, seat, 1_500_000, 99);
            (seat, ring.compare(t, &better, seat, 1_500_000, &mut Rng::new(12_345)))
        })
        .to_vec()
}

fn preflop(args: &[String]) {
    std::fs::create_dir_all(OUT).unwrap();
    std::fs::create_dir_all(WORK).unwrap();
    let only = text(args, "--id");
    let threads = text(args, "--fils").map_or(4, |x| x.parse().expect("--fils"));
    let scale: f64 = text(args, "--effort").map_or(1.0, |x| x.parse().expect("--effort"));
    let list: Vec<(Config, usize)> = configs()
        .into_iter()
        .filter(|(c, _)| {
            only.as_ref().is_none_or(|x| c.id == *x || c.id.starts_with(&format!("{x}-")))
        })
        .filter(|(c, _)| {
            only.is_some() || !std::path::Path::new(&format!("{OUT}/preflop-{}.tab", c.id)).exists()
        })
        .collect();
    let next = AtomicUsize::new(0);
    std::thread::scope(|s| {
        for _ in 0..threads {
            s.spawn(|| {
                while let Some((c, m)) = list.get(next.fetch_add(1, Ordering::Relaxed)) {
                    println!("{}", train(c.clone(), ((*m as f64 * scale).ceil() as usize).max(1)));
                }
            });
        }
    });
}

fn lines() -> Vec<Line> {
    // Par ordre d'utilité : le calcul peut s'arrêter à tout moment.
    vec![
        opened("bouton-100", "cash-100", 6, 250, &[Act::Call]),
        opened("bouton-relance-100", "cash-100", 6, 250, &[Act::To(1000), Act::Call]),
        opened("bouton-30", "mtt-30", 6, 210, &[Act::Call]),
        opened("cutoff-100", "cash-100", 5, 250, &[Act::Call]),
        opened("blindes-100", "cash-100", 7, 300, &[Act::Call]),
    ]
}

/// Tous les flops à un échange de couleurs près : 1 755.
fn all_flops() -> Vec<[Card; 3]> {
    let mut out: Vec<[Card; 3]> = (0..52u8)
        .flat_map(|a| (0..a).flat_map(move |b| (0..b).map(move |c| [c, b, a])))
        .filter(|f| canonical(f).0 == *f)
        .collect();
    // Mélangés : un jeu partiel couvre tous les genres de flops.
    let mut rng = Rng::new(1755);
    for i in (1..out.len()).rev() {
        out.swap(i, rng.below(i + 1));
    }
    out
}

/// Un fichier de flops fini contient des décisions après son en-tête.
fn complete(path: &str) -> bool {
    std::fs::read(path).is_ok_and(|b| {
        let head = b.get(4..8).map(|x| u32::from_le_bytes(x.try_into().unwrap()) as usize);
        head.is_some_and(|n| b.len() > 8 + n)
    })
}

/// Flops par fichier, et pas de fréquence.
const PACK: usize = 27;
const STEPS: f32 = 20.0;
/// Turns et rivières gardés, itérations : une à deux secondes et demie de calcul par flop.
const KEEP: [usize; 2] = [8, 4];
const ROUNDS: usize = 60;
/// Une main cent fois plus rare que les autres n'est pas résolue : elle est notée absente.
const RARE: f32 = 0.01;
const ABSENT: u8 = 255;

fn flop_betting(pot: f32, stack: f32, leader: Option<usize>, rake: Rake) -> Betting {
    let size = |bets: &[f32]| Sizes { bets: bets.to_vec(), raises: vec![0.6], all_in: false };
    let street = || [size(&[0.33, 0.75]), size(&[0.75]), size(&[0.75])];
    Betting {
        pot,
        stack,
        min_bet: 100.0,
        sizes: [street(), street()],
        max_raises: 3,
        all_in_from: 0.67,
        donk: false,
        leader,
        rake,
    }
}

/// Décisions du flop : suites d'actions, joueur, actions.
fn decisions(s: &mut Solver) -> Vec<(Vec<usize>, usize, Vec<Move>)> {
    let mut out = vec![];
    let mut todo = vec![vec![]];
    while let Some(path) = todo.pop() {
        let Some(view) = s.look(&path, &[]) else { continue };
        for a in (0..view.moves.len()).rev() {
            todo.push([&path[..], &[a]].concat());
        }
        out.push((path, view.player, view.moves));
    }
    out
}

/// Un flop à deux à résoudre d'avance.
struct Target {
    id: String,
    table: String,
    pot: i64,
    stack: i64,
    /// Dernier relanceur avant le flop. Vide : personne n'a relancé.
    leader: Option<usize>,
    rake: Rake,
    /// Range de chacun, hors de position d'abord.
    ranges: [[f32; TYPES]; 2],
}

/// Situations écrites par `scripts/couverture-flops.ts`, une par ligne : nom, table, pot, tapis, dernier
/// relanceur, part et plafond du prélèvement, puis 169 poids par joueur.
fn listed(file: &str) -> Vec<Target> {
    let text = std::fs::read_to_string(file).expect("--liste");
    text.lines()
        .map(|l| {
            let [id, table, pot, stack, leader, rate, cap, a, b]: [&str; 9] =
                l.split(';').collect::<Vec<_>>().try_into().expect("neuf champs");
            let row = |x: &str| {
                let list: Vec<f32> = x.split(' ').map(|w| w.parse().unwrap()).collect();
                list.try_into().expect("169 poids")
            };
            Target {
                id: id.into(),
                table: table.into(),
                pot: pot.parse().unwrap(),
                stack: stack.parse().unwrap(),
                leader: leader.parse().ok(),
                rake: Rake { rate: rate.parse().unwrap(), cap: cap.parse().unwrap() },
                ranges: [row(a), row(b)],
            }
        })
        .collect()
}

/// Les cinq situations de départ, avec les ranges des anciennes tables préflop.
fn built_in() -> Vec<Target> {
    let configs = configs();
    lines()
        .iter()
        .map(|line| {
            let (config, _) = configs.iter().find(|c| c.0.id == line.table).unwrap();
            let hand = replay(config.setup, &line.acts).expect("ligne valable");
            assert!(hand.phase == Phase::Deal, "la ligne doit mener au flop");
            let file =
                std::fs::read(format!("{OUT}/preflop-{}.tab", line.table)).expect("table préflop");
            let weights = ranges(&file, &line.acts, config.setup.players);
            let button = config.setup.button;
            let order: Vec<usize> = (1..=config.setup.players)
                .map(|k| (button + k) % config.setup.players)
                .filter(|i| !hand.folded[*i])
                .collect();
            let seats = [order[0], order[1]];
            let r = config.setup.rake;
            Target {
                id: line.id.into(),
                table: line.table.into(),
                pot: hand.pot(),
                stack: hand.stacks[seats[0]].min(hand.stacks[seats[1]]),
                leader: seats.iter().position(|s| Some(*s) == hand.leader),
                rake: Rake { rate: r.rate as f32, cap: r.cap as f32 },
                ranges: seats.map(|s| weights[s]),
            }
        })
        .collect()
}

fn flops(args: &[String]) {
    let only = text(args, "--id");
    let packs = text(args, "--paquets").map_or(usize::MAX, |x| x.parse().expect("--paquets"));
    let threads = text(args, "--fils").map_or(4, |x| x.parse().expect("--fils"));
    let all = all_flops();
    let targets = text(args, "--liste").map_or_else(built_in, |x| listed(&x));
    for line in targets.iter().filter(|l| only.as_ref().is_none_or(|x| l.id == *x)) {
        let Target { pot, stack, leader, rake, ranges: weights, .. } = line;
        let first = leader.map_or("null".into(), |x| x.to_string());
        let betting = flop_betting(*pot as f32, *stack as f32, *leader, *rake);
        let full: [Vec<f32>; 2] = [0, 1].map(|s| {
            let top = weights[s].iter().fold(0f32, |a, b| a.max(*b));
            combos()
                .map(|h| weights[s][hand_type(h[0], h[1])] / top)
                .map(|w| if w < RARE { 0.0 } else { w })
                .collect()
        });
        let jobs: Vec<(usize, &[[Card; 3]])> = all
            .chunks(PACK)
            .enumerate()
            .take(packs)
            .filter(|(k, _)| !complete(&format!("{OUT}/flop-{}-{k}.tab", line.id)))
            .collect();
        if args.iter().any(|a| a == "--essai") {
            trial(&all[..4], &full, &betting);
            continue;
        }
        if let Some(n) = text(args, "--perte") {
            loss(&all[..n.parse().expect("--perte")], &full, &betting, threads);
            continue;
        }
        let next = AtomicUsize::new(0);
        let started = Instant::now();
        std::thread::scope(|scope| {
            for _ in 0..threads {
                scope.spawn(|| {
                    while let Some((k, list)) = jobs.get(next.fetch_add(1, Ordering::Relaxed)) {
                        let head = format!(
                            "\"id\":\"{}\",\"table\":\"{}\",\"pot\":{pot},\"stack\":{stack},\"leader\":{first},\"iterations\":{ROUNDS},\"sample\":{KEEP:?},\"ranges\":{}",
                            line.id,
                            line.table,
                            range_text(weights)
                        );
                        let (out, gap) = pack(list, &full, &betting, &head);
                        let path = format!("{OUT}/flop-{}-{k}.tab", line.id);
                        std::fs::write(format!("{path}.part"), out).unwrap();
                        std::fs::rename(format!("{path}.part"), path).unwrap();
                        println!(
                            "{} {k} : écart moyen {:.2} % du pot, {:.0} s depuis le début",
                            line.id,
                            gap * 100.0,
                            started.elapsed().as_secs_f64()
                        );
                    }
                });
            }
        });
    }
}

/// Temps et écart selon les réglages, pour choisir ceux d'un jeu de tables.
fn trial(flops: &[[Card; 3]], ranges: &[Vec<f32>; 2], b: &Betting) {
    for keep in [[8, 4], [6, 3], [10, 3]] {
        let at = Instant::now();
        let mut line = String::new();
        for flop in flops {
            let mut game = Game::new(flop, ranges, b).unwrap();
            game.keep = Some(keep);
            let mut s = Solver::new(game, 1);
            let hands = [0, 1].map(|p| s.game.hands[p].len());
            for rounds in [20, 40] {
                (0..20).for_each(|_| s.iterate());
                line += &format!(" {rounds}:{:.2}%", s.exploitability() * 100.0);
            }
            line += &format!(" {hands:?}");
        }
        let each = at.elapsed().as_secs_f64() / flops.len() as f64;
        println!("{keep:?} {each:.2} s par flop{line}");
    }
}

/// Ce que coûtent les décisions de flop d'un calcul réduit : imposées à un calcul qui garde toutes les
/// cartes, où l'adversaire et la suite restent libres. Même mesure que `examples/seconde.rs`.
fn loss(flops: &[[Card; 3]], ranges: &[Vec<f32>; 2], b: &Betting, threads: usize) {
    const FULL: usize = 50;
    let mut totals: Vec<(String, Vec<f64>)> = vec![];
    for flop in flops {
        let solve = |keep, count: usize, locked: Option<(&Solver, usize)>| {
            let mut game = Game::new(flop, ranges, b).unwrap();
            game.keep = keep;
            let mut s = Solver::new(game, threads);
            if let Some((from, who)) = locked {
                s.lock_from(from, who);
            }
            (0..count).for_each(|_| s.iterate());
            s
        };
        let free = solve(None, FULL, None).values();
        for (i, keep) in [KEEP, [2 * KEEP[0], KEEP[1] + 2]].into_iter().enumerate() {
            let small = solve(Some(keep), ROUNDS, None);
            let lost = [0, 1].map(|p| {
                let forced = solve(None, FULL, Some((&small, p))).values();
                (free[p] - forced[p]) / b.pot as f64 * 100.0
            });
            println!("{flop:?} {keep:?} : {:.2} % et {:.2} % du pot", lost[0], lost[1]);
            if totals.len() == i {
                totals.push((format!("{keep:?}"), vec![]));
            }
            totals[i].1.push((lost[0] + lost[1]) / 2.0);
        }
    }
    for (name, list) in totals {
        let mean = list.iter().sum::<f64>() / list.len() as f64;
        let worst = list.iter().fold(0f64, |a, b| a.max(*b));
        println!("{name} : moyenne {mean:.2} %, au pire {worst:.2} % du pot");
    }
}

/// Deux ranges en pour cent, pour l'en-tête.
fn range_text(list: &[[f32; TYPES]; 2]) -> String {
    let rows = list.map(|r| {
        let top = r.iter().fold(0f32, |a, b| a.max(*b));
        let row: Vec<String> = r.iter().map(|w| format!("{:.0}", w / top * 100.0)).collect();
        format!("[{}]", row.join(","))
    });
    format!("[{}]", rows.join(","))
}

/// Résout un paquet de flops, un fil. Fichier : « HSF1 », longueur puis texte de l'en-tête, puis pour chaque
/// flop, chaque décision et chaque action sauf la dernière, une fréquence par paire de cartes.
fn pack(list: &[[Card; 3]], ranges: &[Vec<f32>; 2], b: &Betting, head: &str) -> (Vec<u8>, f64) {
    let mut body: Vec<u8> = vec![];
    let mut nodes = String::new();
    let mut gaps = vec![];
    for flop in list {
        let mut game = Game::new(flop, ranges, b).unwrap();
        game.keep = Some(KEEP);
        let mut s = Solver::new(game, 1);
        (0..ROUNDS).for_each(|_| s.iterate());
        gaps.push(s.exploitability());
        // `look` ne rend rien sans ce passage.
        s.values();
        let found = decisions(&mut s);
        assert!(!found.is_empty(), "aucune décision lue");
        if nodes.is_empty() {
            let list: Vec<String> = found
                .iter()
                .map(|(path, player, moves)| {
                    let moves: Vec<String> = moves
                        .iter()
                        .map(|m| match m {
                            Move::Fold => "[0,0]".into(),
                            Move::Check => "[1,0]".into(),
                            Move::Call => "[2,0]".into(),
                            Move::Bet(to) => format!("[3,{to}]"),
                        })
                        .collect();
                    format!(
                        "{{\"path\":{path:?},\"player\":{player},\"moves\":[{}]}}",
                        moves.join(",")
                    )
                })
                .collect();
            nodes = list.join(",");
        }
        for (path, player, moves) in &found {
            let view = s.look(path, &[]).unwrap();
            let hands = &s.game.hands[*player];
            let mut rows = vec![vec![ABSENT; COMBOS]; moves.len()];
            for (i, h) in hands.iter().enumerate() {
                let (mut upto, mut done) = (0.0, 0);
                for (a, row) in rows.iter_mut().enumerate() {
                    upto += view.strategy[a * hands.len() + i];
                    let total = (upto * STEPS).round() as u8;
                    row[combo_index(h[0], h[1])] = total - done;
                    done = total;
                }
            }
            rows[..moves.len() - 1].iter().for_each(|r| body.extend(r));
        }
    }
    let mean = gaps.iter().sum::<f64>() / gaps.len() as f64;
    let header = format!("{{{head},\"gap\":{mean:.5},\"flops\":{list:?},\"nodes\":[{nodes}]}}");
    let mut out = b"HSF1".to_vec();
    out.extend((header.len() as u32).to_le_bytes());
    out.extend(header.as_bytes());
    out.extend(body);
    (out, mean)
}

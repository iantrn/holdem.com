//! Génère les tables de l'application. `tables` sans argument donne les commandes.

use solver::deal::{TYPES, hand_type};
use solver::flops::FLOPS;
use solver::game::Game;
use solver::native::Solver;
use solver::prize::{Bounty, Prizes};
use solver::range::parse_range;
use solver::realization::SPRS;
use solver::ring::{Config, Ring};
use solver::sampling::{Node, Rng, Trainer};
use solver::solve::{Mode, equity, fold};
use solver::table::{MAX, Setup, TableRake};
use solver::tree::{Betting, Rake, Sizes};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::Instant;

const HELP: &str = "\
  tables calibrer            mesure ce que chaque main réalise de son équité, écrit src/realization.rs
  tables arbres              taille et durée estimée de chaque situation préflop
  tables preflop             résout les situations préflop qui manquent dans target/resolutions
      --id mtt-20            une seule situation, ou un format entier (--id mtt)
      --fils 4               situations calculées en même temps
      --effort 1             multiplie le nombre de donnes
  Un calcul interrompu reprend au dernier point enregistré dans target/resolutions.";

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match args.first().map(String::as_str) {
        Some("calibrer") => calibrate(),
        Some("arbres") => trees(),
        Some("preflop") => preflop(&args),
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

fn calibrate() {
    let started = Instant::now();
    let mut out = String::from(
        "//! Ce que chaque main réalise de son équité au flop, en millièmes du pot. Écrit par `tables calibrer`.\n//!\n//! Gain mesuré moins équité, sur les flops de `flops`, à deux joueurs, par rapport du tapis au pot, par\n//! place (hors de position, en position) et par type de main.\n\n",
    );
    out += &format!("pub const SPRS: [f32; {}] = {SPRS:?};\n#[rustfmt::skip]\n", SPRS.len());
    out += &format!("pub const PERMILLE: [[[i16; {TYPES}]; 2]; {}] = [\n", SPRS.len());
    for spr in SPRS {
        let names = if spr >= 5.0 { WIDE } else { TIGHT };
        let ranges = names.map(|n| {
            parse_range(n).unwrap().into_iter().map(|w| w.max(TRACE)).collect::<Vec<f32>>()
        });
        let size = |bet: f32| Sizes { bets: vec![bet], raises: vec![0.6], all_in: false };
        let street = || [size(0.4), size(0.7), size(0.75)];
        let b = Betting {
            pot: 1000.0,
            stack: 1000.0 * spr,
            min_bet: 100.0,
            sizes: [street(), street()],
            max_raises: 2,
            all_in_from: 0.67,
            donk: false,
            leader: Some(1),
            rake: Rake::default(),
        };
        let mut sum = [[0.0f64; TYPES]; 2];
        let mut weight = [[0.0f64; TYPES]; 2];
        for (flop, w) in FLOPS {
            let mut game = Game::new(flop, &ranges, &b).unwrap();
            game.keep = Some([8, 3]);
            let mut s = Solver::new(game, 4);
            (0..50).for_each(|_| s.iterate());
            for p in 0..2 {
                let value = s.by_hand(p, Mode::Average);
                let g = &s.game;
                let mut pairs = vec![0.0; value.len()];
                fold(g, p, &g.weights[1 - p], 1.0, &mut pairs);
                let share = equity(g, p, flop, &g.weights[1 - p]);
                for (i, h) in g.hands[p].iter().enumerate() {
                    let t = hand_type(h[0], h[1]);
                    sum[p][t] += *w as f64 * (value[i] / pairs[i] / b.pot - share[i]) as f64;
                    weight[p][t] += *w as f64;
                }
            }
        }
        out += "    [\n";
        for p in 0..2 {
            let row: Vec<String> = (0..TYPES)
                .map(|t| format!("{}", (1000.0 * sum[p][t] / weight[p][t]).round() as i16))
                .collect();
            out += &format!("        [{}],\n", row.join(", "));
        }
        out += "    ],\n";
        eprintln!("rapport {spr} : {:.0} s", started.elapsed().as_secs_f64());
    }
    out += "];\n";
    std::fs::write("src/realization.rs", out).unwrap();
}

/// Situations calculées : format, tapis, donnes en millions.
fn configs() -> Vec<(Config, usize)> {
    let mut out = vec![];
    let mut add = |format: &str, players: usize, bb: i64, millions: usize| {
        let mut s = Setup::even(players, bb * 100, 50, 100);
        s.button = if players == 3 { 0 } else { players - 3 };
        let mut prizes = None;
        // Valeur d'un tapis, puis prime sur chaque tête : autant que le tapis, comme un tournoi qui met
        // la moitié de l'inscription dans les primes. Gains comptés en grosses blindes.
        let value = bb as f64;
        let bounty = |kind| {
            Some(Prizes {
                places: vec![value * players as f64],
                kind,
                heads: std::array::from_fn(|i| if i < players { value } else { 0.0 }),
            })
        };
        match format {
            "cash" => s.rake = TableRake { rate: 0.05, cap: 300, no_flop_no_drop: true },
            "mtt" => s.big_ante = 100,
            "sng" => {
                let total = value * players as f64;
                prizes = Some(Prizes {
                    places: vec![0.5 * total, 0.3 * total, 0.2 * total],
                    kind: Bounty::None,
                    heads: [0.0; MAX],
                });
            }
            "ko" | "pko" => {
                s.big_ante = 100;
                prizes =
                    bounty(if format == "ko" { Bounty::Knockout } else { Bounty::Progressive });
            }
            _ => {}
        }
        out.push((Config { id: format!("{format}-{bb}"), setup: s, prizes }, millions));
    };
    for (bb, m) in [(100, 20), (200, 12), (40, 35)] {
        add("cash", 9, bb, m);
    }
    for (bb, m) in [(20, 60), (30, 50), (50, 30), (100, 20), (15, 60), (10, 60)] {
        add("mtt", 9, bb, m);
    }
    for (bb, m) in [(10, 50), (15, 50), (25, 50)] {
        add("sng", 9, bb, m);
    }
    for bb in [10, 15, 25] {
        add("spin", 3, bb, 60);
    }
    for (format, bb) in [("pko", 20), ("pko", 40), ("ko", 20)] {
        add(format, 9, bb, if bb > 30 { 30 } else { 50 });
    }
    out
}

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

/// Paquets d'une résolution : après chacun, le passé pèse un peu moins.
const BATCHES: usize = 100;
const OUT: &str = "target/resolutions";
const WORK: &str = "target/resolutions";

fn bytes(list: &[f32]) -> Vec<u8> {
    list.iter().flat_map(|x| x.to_le_bytes()).collect()
}
fn floats(data: &[u8]) -> impl Iterator<Item = f32> + '_ {
    data.chunks_exact(4).map(|c| f32::from_le_bytes(c.try_into().unwrap()))
}

/// Point de reprise : paquets faits, état du hasard, regrets, moyennes.
fn save(path: &str, done: usize, t: &Trainer) {
    let mut out = (done as u64).to_le_bytes().to_vec();
    out.extend(t.rng.0.to_le_bytes());
    out.extend(bytes(&t.regret));
    out.extend(bytes(&t.average));
    // Un arrêt pendant l'écriture ne doit pas abîmer le point précédent.
    let part = format!("{path}.part");
    std::fs::write(&part, out).unwrap();
    std::fs::rename(part, path).unwrap();
}
fn restore(path: &str, t: &mut Trainer) -> Option<usize> {
    let data = std::fs::read(path).ok()?;
    let word = |i: usize| u64::from_le_bytes(data[8 * i..8 * i + 8].try_into().unwrap());
    let cells = t.regret.len();
    if data.len() != 16 + 8 * cells {
        return None;
    }
    t.rng.0 = word(1);
    t.regret.iter_mut().zip(floats(&data[16..])).for_each(|(a, b)| *a = b);
    t.average.iter_mut().zip(floats(&data[16 + 4 * cells..])).for_each(|(a, b)| *a = b);
    Some(word(0) as usize)
}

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
    let caches = ring.caches();
    let mut t = ring.trainer(2026);
    let file = format!("{WORK}/{id}.etat");
    let mut done = restore(&file, &mut t).unwrap_or(0);
    let from = done;
    let mut saved = Instant::now();
    while done < BATCHES {
        ring.learn(&mut t, millions * 1_000_000 / BATCHES, &caches);
        done += 1;
        let keep = done as f32 / (done + 1) as f32;
        t.discount(keep, keep);
        if saved.elapsed().as_secs() > 60 || done == BATCHES {
            save(&file, done, &t);
            saved = Instant::now();
        }
    }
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
        "{id} : {} paquets en {:.0} s, gains d'une meilleure réponse {}",
        BATCHES - from,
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

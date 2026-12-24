//! Génère les tables de l'application. `tables` sans argument donne les commandes.

use solver::cards::{COMBOS, Card, combo_index};
use solver::deal::{TYPES, canonical, hand_type};
use solver::flops::FLOPS;
use solver::game::Game;
use solver::multiway::{combos, replay};
use solver::native::Solver;
use solver::prize::{Bounty, Prizes};
use solver::range::parse_range;
use solver::realization::SPRS;
use solver::ring::{Config, LEVELS, Ring};
use solver::sampling::{Node, Rng, Trainer};
use solver::solve::{Mode, equity, fold};
use solver::table::{Act, MAX, Phase, Setup, TableRake};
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

/// Une ligne préflop dont on résout tous les flops.
struct Line {
    id: &'static str,
    /// Table préflop d'où viennent les ranges.
    table: &'static str,
    acts: Vec<Act>,
}
fn lines() -> Vec<Line> {
    // `folds` joueurs se couchent, le suivant ouvre, les autres se couchent jusqu'à la grosse blinde.
    let line = |id, table, folds: usize, to, rest: &[Act]| {
        let mut acts = vec![Act::Fold; folds];
        acts.push(Act::To(to));
        acts.extend(vec![Act::Fold; 7 - folds]);
        acts.extend(rest);
        Line { id, table, acts }
    };
    // Par ordre d'utilité : le calcul peut s'arrêter à tout moment.
    vec![
        line("bouton-100", "cash-100", 6, 250, &[Act::Call]),
        line("bouton-relance-100", "cash-100", 6, 250, &[Act::To(1000), Act::Call]),
        line("bouton-30", "mtt-30", 6, 210, &[Act::Call]),
        line("cutoff-100", "cash-100", 5, 250, &[Act::Call]),
        line("blindes-100", "cash-100", 7, 300, &[Act::Call]),
    ]
}

/// Ranges d'une ligne, lues dans un fichier de `Ring::write` : poids par type de main, par place.
fn ranges(data: &[u8], line: &[Act], players: usize) -> Vec<[f32; TYPES]> {
    let int = |at: usize| u32::from_le_bytes(data[at..at + 4].try_into().unwrap());
    let mut at = 8 + int(4) as usize;
    let count = int(at) as usize;
    at += 4;
    // Joueur, puis pour chaque action son genre, son montant et le nœud suivant.
    let mut nodes = vec![];
    for _ in 0..count {
        let (player, n) = (data[at] as usize, data[at + 1] as usize);
        at += 2;
        let moves: Vec<(u8, u32, i32)> = (0..n)
            .map(|a| (data[at + 9 * a], int(at + 9 * a + 1), int(at + 9 * a + 5) as i32))
            .collect();
        at += 9 * n;
        nodes.push((player, moves));
    }
    let mut starts = vec![];
    for (_, moves) in &nodes {
        starts.push(at);
        at += moves.len() * TYPES;
    }
    let mut out = vec![[1.0; TYPES]; players];
    let mut id = 0;
    for m in line {
        let (player, moves) = &nodes[id];
        let a = moves
            .iter()
            .position(|(kind, to, _)| match m {
                Act::Fold => *kind == 0,
                Act::Check => *kind == 1,
                Act::Call => *kind == 2,
                Act::To(x) => *kind == 3 && *to as i64 == *x,
            })
            .expect("ligne absente de la table préflop");
        let row = &data[starts[id] + a * TYPES..][..TYPES];
        out[*player].iter_mut().zip(row).for_each(|(w, x)| *w *= *x as f32 / LEVELS);
        id = moves[a].2.max(0) as usize;
    }
    out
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

fn flop_betting(pot: f32, stack: f32, leader: usize, rake: Rake) -> Betting {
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
        leader: Some(leader),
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

fn flops(args: &[String]) {
    let only = text(args, "--id");
    let packs = text(args, "--paquets").map_or(usize::MAX, |x| x.parse().expect("--paquets"));
    let threads = text(args, "--fils").map_or(4, |x| x.parse().expect("--fils"));
    let all = all_flops();
    let configs = configs();
    for line in lines().iter().filter(|l| only.as_ref().is_none_or(|x| l.id == x)) {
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
        let leader = seats.iter().position(|s| Some(*s) == hand.leader).unwrap();
        let pot = hand.pot();
        let stack = hand.stacks[seats[0]].min(hand.stacks[seats[1]]);
        let r = config.setup.rake;
        let betting = flop_betting(
            pot as f32,
            stack as f32,
            leader,
            Rake { rate: r.rate as f32, cap: r.cap as f32 },
        );
        let full: [Vec<f32>; 2] = seats.map(|s| {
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
                            "\"id\":\"{}\",\"table\":\"{}\",\"pot\":{pot},\"stack\":{stack},\"leader\":{leader},\"iterations\":{ROUNDS},\"sample\":{KEEP:?},\"ranges\":{}",
                            line.id,
                            line.table,
                            range_text(&seats.map(|s| weights[s]))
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

//! Calcule une solution préflop et l'écrit en JSON. Lancé par `scripts/compute-preflop-solver.ts`.

use solver::audit::{After, Audit, audit};
use solver::cards::combo_index;
use solver::deal::TYPES;
use solver::flops::{FLOPS, MORE_FLOPS};
use solver::joint::{Joint, Matchups};
use solver::range::parse_range;
use solver::train::{BATCH, Trainer};
use solver::tree::{Move, Rake, Sizes};
use solver::whole::{Kind, Rules, Whole};
use std::fmt::Write;
use std::time::Instant;

struct Args(Vec<String>);
impl Args {
    fn text(&self, name: &str) -> Option<&str> {
        let i = self.0.iter().position(|a| a.strip_prefix("--") == Some(name))?;
        self.0.get(i + 1).map(String::as_str)
    }
    fn number(&self, name: &str, default: f32) -> f32 {
        self.text(name).map_or(default, |x| x.parse().unwrap_or_else(|_| panic!("--{name}")))
    }
    fn list(&self, name: &str) -> Vec<f32> {
        numbers(self.text(name).unwrap_or(""))
    }
}
fn numbers(text: &str) -> Vec<f32> {
    text.split(',').filter(|x| !x.is_empty()).map(|x| x.parse().expect("nombre")).collect()
}

/// Poids par type de main, dans l'ordre de la grille.
fn types(range: Option<&str>) -> Vec<f32> {
    let Some(text) = range else { return vec![1.0; TYPES] };
    let weights = parse_range(text).expect("range");
    (0..TYPES)
        .map(|t| {
            let (row, col) = (12 - t / 13, 12 - t % 13);
            // Assorties au-dessus de la diagonale : même couleur. Sinon deux couleurs différentes.
            let (high, low) = (row.max(col) as u8 * 4, row.min(col) as u8 * 4);
            weights[combo_index(high, low + u8::from(row <= col))]
        })
        .collect()
}

/// Stratégies d'un fichier écrit par ce programme : `[nœud][action][type]`, vide hors des décisions.
fn read_plays(game: &Whole, text: &str) -> Vec<Vec<[f64; TYPES]>> {
    let mut lists = text.split("\"play\":[").skip(1).map(|x| x.split(']').next().unwrap());
    let nodes = game.trunk.nodes.iter();
    nodes
        .map(|node| {
            let Kind::Action { moves, .. } = &node.kind else { return vec![] };
            let one = |_| {
                let list = numbers(lists.next().expect("fichier d'une autre situation"));
                std::array::from_fn(|t| list[t] as f64 / 1000.0)
            };
            moves.iter().map(one).collect()
        })
        .collect()
}

fn main() -> Result<(), String> {
    let args = Args(std::env::args().skip(1).collect());
    let bb = |x: f32| x * 100.0;
    let size = |name: &str, all_in| Sizes { bets: args.list(name), raises: vec![0.6], all_in };
    let rules = Rules {
        stack: bb(args.number("tapis", 100.0)),
        blinds: [bb(args.number("mise0", 0.5)), bb(args.number("mise1", 1.0))],
        first: args.number("premier", 1.0) as usize,
        limp: args.number("completer", 1.0) > 0.0,
        opens: args.list("ouvertures").into_iter().map(bb).collect(),
        isos: args.list("isolations").into_iter().map(bb).collect(),
        reraises: args.text("relances").unwrap_or("").split('/').map(numbers).collect(),
        shove_from: args.number("tapis-des", 3.0) as u8,
        max_preflop: args.number("max-relances", 4.0) as u8,
        sizes: [size("flop", false), size("turn", false), size("riviere", true)],
        max_raises: 2,
        all_in_from: 0.67,
        min_bet: 100.0,
        dead: bb(args.number("mort", 0.0)),
        rake: Rake { rate: args.number("prelevement", 0.0), cap: bb(args.number("plafond", 0.0)) },
        opened: args.text("ouvert").map(|x| bb(x.parse().expect("--ouvert"))),
        ranges: [types(args.text("range0")), types(args.text("range1"))],
    };
    let game = Whole::new(rules)?;
    let threads = args.number("fils", 4.0) as usize;
    let mut trainer = Trainer::new(game, threads, 1);
    let started = Instant::now();
    // Contrôle seul d'une solution déjà écrite.
    if let Some(file) = args.text("verifier") {
        let text = std::fs::read_to_string(file).map_err(|e| e.to_string())?;
        let plays = read_plays(&trainer.game, &text);
        trainer.replace_preflop(&plays);
        let flops = args.number("controle", 16.0) as usize;
        let solved = After::Solved(args.number("iterations", 40.0) as u32);
        let check = audit(&mut trainer, solved, flops, threads, args.number("graine", 99.0) as u64);
        let [low, high] = check.gap();
        println!("{low:.1} {high:.1}");
        eprintln!(
            "  gains {:.1?}, meilleure réponse {:.1?}, écart {:.1?} centièmes de bb, {:.0} s",
            check.values,
            check.best,
            check.gap(),
            started.elapsed().as_secs_f64()
        );
        return Ok(());
    }
    let boards = args.number("tableaux", 20_000.0) as u64;
    while trainer.boards < boards {
        trainer.learn();
        if trainer.boards.is_multiple_of(BATCH as u64 * 500) {
            eprintln!("  {} tableaux, {:.0} s", trainer.boards, started.elapsed().as_secs_f64());
        }
    }
    // Premier calcul, à mains regroupées : il dit seulement quelles actions valent la peine d'être étudiées.
    let gains = trainer.price(args.number("estimation", 1000.0) as usize);
    let margin = bb(args.number("marge", 0.75)) as f64;
    let open = |id: usize| -> Vec<[bool; TYPES]> {
        let Kind::Action { player, moves, at } = &trainer.game.trunk.nodes[id].kind else {
            return vec![];
        };
        let (f, k) = (trainer.preflop(id), moves.len());
        let g = &gains[*player];
        let of = |a: usize, t: usize| g.sum[at + t * k + a] / g.weight[id * TYPES + t].max(1e-9);
        (0..k)
            .map(|a| {
                std::array::from_fn(|t| {
                    let best = (0..k).map(|a| of(a, t)).fold(f64::MIN, f64::max);
                    f[a][t] > 0.05 || of(a, t) >= best - margin
                })
            })
            .collect()
    };
    let keep = [args.number("turns", 6.0) as usize, args.number("rivieres", 3.0) as usize];
    let flops = if args.number("flops", 0.0) as usize > FLOPS.len() { MORE_FLOPS } else { FLOPS };
    let matchups = Matchups::new(args.number("abattages", 20_000.0) as usize, threads, 7);
    let mut joint = Joint::new(&trainer.game, &matchups, threads, flops, keep, open);
    eprintln!("  {} Mo, {:.0} s", joint.megabytes(), started.elapsed().as_secs_f64());
    let rounds = args.number("tours", 200.0) as u32;
    while joint.iterations < rounds {
        joint.iterate();
        if joint.iterations.is_multiple_of(25) {
            let [value, best] = joint.check();
            eprintln!(
                "  {} tours : gains {value:.1?}, écart {:.2} centièmes de bb, {:.0} s",
                joint.iterations,
                (best[0] + best[1] - value[0] - value[1]) / 2.0,
                started.elapsed().as_secs_f64()
            );
        }
    }
    let plays: Vec<_> = (0..trainer.game.trunk.nodes.len())
        .map(|id| {
            if matches!(trainer.game.trunk.nodes[id].kind, Kind::Action { .. }) {
                joint.strategy(id, false)
            } else {
                vec![]
            }
        })
        .collect();
    let earned = joint.gains();
    let [value, best] = joint.check();
    let inside = (best[0] + best[1] - value[0] - value[1]) / 2.0;
    drop(joint);
    trainer.replace_preflop(&plays);
    // Contrôle sur d'autres flops, tirés au hasard et jamais vus par le calcul.
    let used = flops.len();
    let flops = args.number("controle", 8.0) as usize;
    let solved = After::Solved(args.number("iterations", 40.0) as u32);
    let check = audit(&mut trainer, solved, flops, threads, 99);
    let report = |name: &str, x: &Audit| {
        eprintln!(
            "  {name}, {} flops : gains {:.1?}, meilleure réponse {:.1?}, écart {:.1?} centièmes de bb, {:.0} s",
            x.flops,
            x.values,
            x.best,
            x.gap(),
            started.elapsed().as_secs_f64()
        )
    };
    report("préflop seul", &check);
    // Facultatif et long : la solution entière, avec ses mains regroupées après le flop.
    let whole = args.number("controle-entier", 0.0) as usize;
    if whole > 0 {
        let check = audit(&mut trainer, After::Grouped, whole, threads, 99);
        report("coup entier", &check);
    }
    let mut out = String::new();
    let numbers = |list: Vec<i32>| list.iter().map(|x| x.to_string()).collect::<Vec<_>>().join(",");
    let [low, high] = check.gap();
    write!(
        out,
        "{{\"rounds\":{rounds},\"flops\":{used},\"inside\":{inside:.2},\"checked\":{flops},\"gap\":[{low:.1},{high:.1}],\"values\":[{:.1},{:.1}],\"nodes\":[",
        value[0], value[1]
    )
    .unwrap();
    for (id, node) in trainer.game.trunk.nodes.iter().enumerate() {
        if id > 0 {
            out.push(',');
        }
        let kind = match node.kind {
            Kind::Action { .. } => "action",
            Kind::Fold { .. } => "fold",
            Kind::Showdown => "showdown",
            Kind::Flop { .. } => "flop",
        };
        write!(out, "{{\"kind\":\"{kind}\",\"put\":[{},{}]", node.put[0], node.put[1]).unwrap();
        if let Kind::Action { player, moves, .. } = &node.kind {
            let f = trainer.preflop(id);
            write!(out, ",\"player\":{player},\"moves\":[").unwrap();
            for (a, (m, child)) in moves.iter().enumerate() {
                let (name, to) = match m {
                    Move::Fold => ("fold", 0.0),
                    Move::Check => ("check", 0.0),
                    Move::Call => ("call", 0.0),
                    Move::Bet(x) => ("bet", *x),
                };
                let played = f[a].iter().map(|x| (x * 1000.0).round() as i32).collect();
                let gain: Vec<String> = earned[id][a]
                    .iter()
                    .map(|x| x.map_or("null".into(), |x| (x.round() as i32).to_string()))
                    .collect();
                write!(
                    out,
                    "{}{{\"type\":\"{name}\",\"to\":{to},\"child\":{child},\"play\":[{}],\"gain\":[{}]}}",
                    if a > 0 { "," } else { "" },
                    numbers(played),
                    gain.join(",")
                )
                .unwrap();
            }
            out.push(']');
        }
        out.push('}');
    }
    out.push_str("]}\n");
    std::fs::write(args.text("sortie").expect("--sortie"), out).map_err(|e| e.to_string())
}

//! Données et contrôles des puzzles. `puzzles` sans argument donne les commandes.

use solver::deal::TYPES;
use solver::formats::{Line, configs, duels, learned};
use solver::game::Game;
use solver::native::Solver;
use solver::puzzle::check::{Json, act, check};
use solver::puzzle::flop::{Head, Spot, Table, decisions, write_flop, write_head};
use solver::puzzle::grade::{BEST, FINE, Grade, SPREAD, grade, sure};
use solver::puzzle::post::{RARE_SPOT, rare};
use solver::puzzle::pre::{self, Action, Book, Node};
use solver::puzzle::scene::LINES;
use solver::puzzle::session::{COUNT as SCENES, Session, name};
use solver::puzzle::{VERSION, bench, lines};
use solver::ring::{Config, Ring};
use solver::table::{Act, Hand, Setup};
use solver::three_way;
use solver::tree::Kind;
use solver::worth::{Choice, Equity, REALIZED, Worth, after, choices};
use std::sync::Mutex;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::Instant;

const HELP: &str = "\
  puzzles mesurer            temps natif des calculs types, sur un cœur
  puzzles apprendre          stratégies préflop de chaque table, deux fois, avec un hasard différent
      --id cash-100          une seule table
      --fils 4               apprentissages en même temps
  puzzles flops              après « apprendre » : résout les flops qui manquent dans target/puzzles
      --id bouton-100        une seule ligne
      --nombre 50            flops par ligne
      --fils 4               flops résolus en même temps, un gigaoctet chacun
  puzzles preflop            après « apprendre » : mesure chaque action avant le flop
      --id cash-100          une seule table
  puzzles controler          vérifie des puzzles tirés des tables réunies : règles, notes, taux de rejet
      --scenario barrel      un seul scénario
      --graines 10000        graines par scénario, à partir de --depuis 0
      --mains 10             une main sur dix est jouée jusqu'au bout
      --empreinte            écrit aussi l'empreinte des textes, à comparer avec le navigateur
      --lots                 par lots de 500 graines gardés dans target/puzzles/qualif : reprend où il s'est
                             arrêté, et ajoute des graines tant qu'il manque des puzzles
  puzzles bilan              tableau des lots : rejets, doublons, fautes, accord avec WebAssembly
  puzzles auditer            résout de nouveau des puzzles de turn et de rivière, dix fois plus longtemps (--fois 10)
      --scenario barrel      un seul scénario
      --graines 100          graines par scénario, à partir de --depuis 1000000
      --flops 2              à la place : résout de nouveau autant de flops par ligne, écart trois fois plus petit
      --id bouton-100        une seule ligne ; --rang 25 : à partir du 25e flop de chaque liste, en reculant
      --avant                à la place : relit les notes d'avant le flop dans une stratégie apprise dix fois plus
      --id cash-100,mtt-30   ces tables seulement ; --mains 12 par décision, --donnes 64000 par main
  puzzles recompter          recompte leurs gains main par main, sans les sommes rapides du solveur
      --graines 200          graines par scénario
  puzzles trois              calcule les rivières à trois joueurs qui manquent, puis les réunit dans pret/
      --nombre 300           rivières essayées, --fils 4 en même temps
      --auditer 20           à la place : apprend de nouveau ces premières rivières, dix fois plus longtemps
  puzzles assembler          après `npx tsx scripts/puzzles-solveur.ts` : réunit les tables dans
                             target/puzzles/pret ; `npm run puzzles:pack` les publie";

const WORK: &str = "target/puzzles";
const OUT: &str = "target/puzzles/pret";
/// Écart visé, en part du pot, et itérations au plus : le même calcul partout, sans horloge.
const TARGET: f64 = 0.0035;
const LIMIT: u32 = 160;
const COUNT: usize = 50;

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match args.first().map(String::as_str) {
        Some("mesurer") => measure(),
        Some("flops") => flops(&args),
        Some("apprendre") => learn(&args),
        Some("preflop") => preflop(&args),
        Some("assembler") => assemble(&args),
        Some("controler") if args.iter().any(|a| a == "--lots") => qualify(&args),
        Some("controler") => control(&args),
        Some("bilan") => balance(),
        Some("auditer") => audit(&args),
        Some("recompter") => recount(&args),
        Some("trois") => three(&args),
        _ => println!("{HELP}"),
    }
}

fn text(args: &[String], name: &str) -> Option<String> {
    args.get(args.iter().position(|a| a == name)? + 1).cloned()
}
fn number(args: &[String], name: &str, default: usize) -> usize {
    text(args, name).map_or(default, |x| x.parse().unwrap_or_else(|_| panic!("{name}")))
}

fn measure() {
    let time = |name: &str, f: &dyn Fn() -> f64| {
        let at = Instant::now();
        let x = f();
        println!("{name} : {:.1} ms, contrôle {x:.6}", at.elapsed().as_secs_f64() * 1e3);
    };
    time("évaluateur, 1 M", &|| bench::evaluator(1_000_000));
    time("abattage, 10 000", &|| bench::showdowns(10_000));
    for i in 0..3 {
        time("rivière, 100 itérations", &|| bench::solve(&bench::board(i, 5), 100));
    }
    for i in 0..3 {
        time("turn, 60 itérations", &|| bench::solve(&bench::board(i, 4), 60));
    }
}

fn head(line: &Line) -> Head {
    let path = format!("{WORK}/{}.tab", line.table);
    lines::head(line, &std::fs::read(&path).unwrap_or_else(|_| panic!("{path} manque : apprendre")))
}
fn part(line: &str, flop: &[u8; 3]) -> String {
    format!("{WORK}/{line}-{}-{}-{}.flop", flop[0], flop[1], flop[2])
}

/// Un flop par fichier : un calcul interrompu reprend aux flops qui manquent.
fn flops(args: &[String]) {
    std::fs::create_dir_all(WORK).unwrap();
    let only = text(args, "--id");
    let count = number(args, "--nombre", COUNT);
    let threads = number(args, "--fils", 4);
    let list = lines::lines();
    // Un flop de chaque ligne à tour de rôle : un arrêt laisse des lignes également couvertes.
    let mut jobs = vec![];
    for k in 0..count {
        for line in list.iter().filter(|l| only.as_ref().is_none_or(|x| l.id == x)) {
            let flop = lines::flops(line.id, count)[k];
            if !std::path::Path::new(&part(line.id, &flop)).exists() {
                jobs.push((line, flop));
            }
        }
    }
    let next = AtomicUsize::new(0);
    let started = Instant::now();
    std::thread::scope(|scope| {
        for _ in 0..threads {
            scope.spawn(|| {
                while let Some((line, flop)) = jobs.get(next.fetch_add(1, Ordering::Relaxed)) {
                    let at = Instant::now();
                    let (data, gap, rounds) = solve(&head(line), flop, TARGET, LIMIT);
                    let path = part(line.id, flop);
                    std::fs::write(format!("{path}.part"), &data).unwrap();
                    std::fs::rename(format!("{path}.part"), path).unwrap();
                    println!(
                        "{} {flop:?} : écart {:.3} % du pot en {rounds} itérations, {:.0} s, {} Ko ; {:.0} s depuis le début",
                        line.id,
                        gap * 100.0,
                        at.elapsed().as_secs_f64(),
                        data.len() / 1000,
                        started.elapsed().as_secs_f64()
                    );
                }
            });
        }
    });
}

fn solve(head: &Head, flop: &[u8; 3], target: f64, limit: u32) -> (Vec<u8>, f64, u32) {
    let game = Game::new(flop, &head.full(), &head.betting()).unwrap();
    let mut s = Solver::new(game, 1);
    let (gap, rounds) = s.run(target, limit, |_, _| {});
    s.best_values();
    let pot = head.pot;
    let spots: Vec<Spot> = decisions(&s.game.tree)
        .iter()
        .map(|path| {
            let v = s.look(path, &[]).expect("décision du flop");
            let n = s.game.hands[v.player].len();
            // Une main qui n'arrive jamais face à une main adverse compatible n'a pas de gain.
            let gain = |a: usize, i: usize| {
                let x = v.gains[a * n + i] / pot;
                if x.is_finite() { x } else { 0.0 }
            };
            let best: Vec<f32> = (0..n)
                .map(|i| (0..v.moves.len()).map(|a| gain(a, i)).fold(f32::MIN, f32::max))
                .collect();
            let loss = (0..v.moves.len() * n).map(|k| best[k % n] - gain(k / n, k % n)).collect();
            Spot { play: v.strategy, best, loss }
        })
        .collect();
    (write_flop(flop, gap as f32, &spots), gap, rounds)
}

fn assemble(args: &[String]) {
    let count = number(args, "--nombre", COUNT);
    std::fs::create_dir_all(OUT).unwrap();
    let book = book();
    let data = book.write();
    std::fs::write(format!("{OUT}/preflop.bin"), &data).unwrap();
    println!("préflop : {} décisions, {} Ko", book.nodes.len(), data.len() / 1000);
    for line in lines::lines() {
        let mut data = write_head(&head(&line));
        let mut found = 0;
        for flop in lines::flops(line.id, count) {
            if let Ok(block) = std::fs::read(part(line.id, &flop)) {
                data.extend(block);
                found += 1;
            }
        }
        if found > 0 {
            std::fs::write(format!("{OUT}/{}.flops", line.id), &data).unwrap();
        }
        println!("{} : {found} flops sur {count}, {} Ko", line.id, data.len() / 1000);
    }
}

/// Base des seuils avant le flop : le pot, ou cinq grosses blindes s'il est plus petit. Le pot d'une
/// ouverture ne vaut qu'une blinde et demie, et 0,5 % de cela passe sous l'erreur des mesures.
const FLOOR: f32 = 500.0;

/// Pot que le joueur peut gagner : ce qui dépasse son tapis reviendra à celui qui l'a misé.
fn winnable(hand: &Hand) -> f32 {
    let me = hand.to_act;
    let most = hand.put[me] + hand.stacks[me];
    (hand.put.iter().map(|x| *x.min(&most)).sum::<i64>() + hand.dead) as f32
}
fn base(hand: &Hand) -> f32 {
    winnable(hand).max(FLOOR)
}
/// Équité pour suivre sans perdre, commission comprise.
fn need(hand: &Hand) -> f32 {
    let call = hand.legal().unwrap().call as f32;
    let (total, rake) = (winnable(hand) + call, hand.setup.rake);
    call / (total - (rake.rate as f32 * total).min(rake.cap as f32))
}
/// Appel après lequel un flop se jouerait encore : le modèle préflop l'estime trop mal pour le noter.
fn unsure(hand: &Hand, moves: &[Act]) -> Option<usize> {
    let left = hand.stacks[hand.to_act] > hand.legal().unwrap().call;
    let open = hand.leader.is_none_or(|i| hand.stacks[i] > 0);
    moves.iter().position(|m| *m == Act::Call).filter(|_| left && open)
}
/// Retire l'appel que le modèle ne sait pas noter. Se coucher reste une bonne réponse s'il bat aussi cet
/// appel, à coup sûr ; relancer, s'il le bat d'au moins `CALL`. Sinon la main n'est pas posée.
fn hide(call: usize, gains: &[f32], scale: f32, notes: &mut [u8]) {
    let top = (0..notes.len()).max_by(|a, b| gains[*a].total_cmp(&gains[*b])).unwrap();
    let beaten = notes[call] == Grade::Wrong as u8;
    let sure = if top == 0 { beaten } else { gains[top] - gains[call] >= CALL * scale };
    notes[call] = pre::HIDDEN;
    if !sure || !notes.contains(&(Grade::Best as u8)) {
        notes.iter_mut().filter(|n| **n != pre::HIDDEN).for_each(|n| *n = 3);
    }
}

/// Décisions de toutes les tables mesurées, notées. Une note qui change quand on change le modèle ou
/// le hasard vaut 3 : la main n'est pas posée.
fn book() -> Book {
    let mut book = Book::default();
    let equity = Equity::load(&format!("{WORK}/equites.bin"), 400_000, 4);
    for (config, millions) in tables() {
        let id = config.id.clone();
        let Ok(raw) = std::fs::read(format!("{WORK}/{id}.mesures")) else {
            println!("{id} : pas mesurée");
            continue;
        };
        let mut rows = raw.chunks_exact(4).map(|c| f32::from_le_bytes(c.try_into().unwrap()));
        let (ring, t) = trained(config, millions, false);
        let w = Worth::new(&ring, &t, &equity);
        let setup = ring.config.setup;
        let short = setup.stacks[0] <= 15 * setup.big;
        let list = choices(&w, SELDOM, MOST);
        let first = book.nodes.len();
        let mut asked = [0; 2];
        for c in &list {
            let (at, reach) = w.follow(&c.line).expect("ligne de la table");
            let mut hand = Hand::new(setup).unwrap();
            c.line.iter().for_each(|a| hand.act(*a).unwrap());
            let me = hand.to_act;
            let moves = &w.ring.moves[at];
            let (pot, call) = (hand.pot() as f32, hand.legal().unwrap().call as f32);
            let scale = base(&hand);
            let hidden = unsure(&hand, moves);
            let mut actions: Vec<Action> = (0..moves.len())
                .map(|a| Action {
                    act: moves[a],
                    next: after(&w, &c.line, a)
                        .into_iter()
                        .filter_map(|(line, p)| {
                            let k = list.iter().position(|x| x.line == line)?;
                            Some(((first + k) as u16, p))
                        })
                        .collect(),
                    play: vec![],
                    loss: vec![],
                    gain: vec![],
                })
                .collect();
            let mut grades = vec![0; moves.len() * TYPES];
            for kind in 0..TYPES {
                let m: Vec<Vec<f32>> =
                    moves.iter().map(|_| rows.by_ref().take(FIELDS).collect()).collect();
                for a in 0..moves.len() {
                    let (loss, note) = judge(&m, a, scale / 100.0);
                    grades[a * TYPES + kind] = note;
                    actions[a].play.push(if m[a][0].is_nan() { 0.0 } else { m[a][0] });
                    actions[a].loss.push(loss);
                    // Se coucher vaut ce qu'on a déjà mis : les gains se comptent depuis là.
                    let zero = if moves[0] == Act::Fold { m[0][2] } else { 0.0 };
                    let gain = m[a][2] - zero;
                    actions[a].gain.push(if gain.is_nan() { 0.0 } else { gain });
                }
                let losses: Vec<f32> = actions.iter().map(|a| a.loss[kind]).collect();
                let gains: Vec<f32> = actions.iter().map(|a| a.gain[kind]).collect();
                let mut row: Vec<u8> = (0..moves.len()).map(|a| grades[a * TYPES + kind]).collect();
                if !ring.config.jams {
                    doubt(&hand, moves, &losses, &gains, scale / 100.0, &mut row);
                }
                if let Some(call) = hidden {
                    hide(call, &gains, scale / 100.0, &mut row);
                }
                let shown = |a: &usize| row[*a] != pre::HIDDEN;
                let worst =
                    (0..moves.len()).filter(shown).map(|a| losses[a] * 100.0).fold(0.0, f32::max);
                asked[1] += (!row.contains(&3) && worst >= SPREAD * scale) as usize;
                for (a, g) in row.into_iter().enumerate() {
                    grades[a * TYPES + kind] = g;
                }
                asked[0] += 1;
            }
            let normal = |r: &[f32; TYPES]| {
                let top = r.iter().fold(1e-9f32, |a, b| a.max(*b));
                r.iter().map(|x| x / top).collect::<Vec<f32>>()
            };
            let rivals = (0..setup.players)
                .filter(|i| *i != me && !hand.folded[*i] && reach[*i].iter().any(|x| *x < 1.0))
                .map(|i| (i as u8, normal(&reach[i])))
                .collect();
            let scene = match () {
                _ if id.starts_with("sng") => 7,
                _ if short && c.theme < 4 => 6,
                _ => c.theme,
            };
            book.nodes.push(Node {
                scene,
                table: book.tables.len() as u8,
                seat: me as u8,
                line: c.line.clone(),
                odds: c.odds,
                pot,
                call,
                need: if hidden.is_none() && moves.contains(&Act::Call) {
                    need(&hand)
                } else {
                    -1.0
                },
                spare: pot - winnable(&hand),
                scale,
                actions,
                grades,
                reach: normal(&reach[me]),
                rivals,
            });
        }
        assert!(rows.next().is_none(), "{id} : mesures d'une autre version");
        println!(
            "{id} : {} décisions, {} mains sur {} assez sûres et disputées",
            list.len(),
            asked[1],
            asked[0]
        );
        book.tables.push(pre::Config {
            id,
            players: setup.players as u8,
            button: setup.button as u8,
            stack: setup.stacks[0] as f32,
            ante: setup.big_ante as f32,
            rake: [setup.rake.rate as f32, setup.rake.cap as f32],
        });
    }
    solved(&mut book);
    book
}

/// Décisions des solutions préflop à deux joueurs déjà publiées par l'application, résolues avec de vrais
/// flops. `scripts/puzzles-solveur.ts` les met à plat : montants en centièmes de grosse blinde.
fn solved(book: &mut Book) {
    let text = std::fs::read_to_string(format!("{WORK}/solveur.json"))
        .expect("lancer d'abord `npx tsx scripts/puzzles-solveur.ts`");
    let Some(Json::List(tables)) = Json::parse(text.trim()) else {
        panic!("solveur.json illisible")
    };
    let int = |j: &Json, key: &str| j.int(key).unwrap();
    let list = |j: &Json, key: &str| j.get(key).unwrap().numbers();
    for t in &tables {
        let Some(Json::Word(id)) = t.get("id") else { panic!("table sans nom") };
        let (players, stack) = (int(t, "players") as usize, int(t, "stack"));
        let mut setup = Setup::even(players, stack, 50, 100);
        setup.button = int(t, "button") as usize;
        let base_at = book.nodes.len();
        let mut asked = [0; 2];
        for n in t.list("nodes").unwrap() {
            let mut hand = Hand::new(setup).unwrap();
            let line: Vec<Act> = n
                .list("line")
                .unwrap()
                .iter()
                .map(|a| act(a.numbers()[0], a.numbers()[1]).unwrap())
                .collect();
            line.iter().for_each(|a| hand.act(*a).unwrap());
            let scale = base(&hand);
            let normal = |r: Vec<i64>| {
                let top = *r.iter().max().unwrap() as f32;
                r.iter().map(|x| *x as f32 / top).collect::<Vec<f32>>()
            };
            let raw = n.list("actions").unwrap();
            let gains: Vec<Vec<i64>> = raw.iter().map(|a| list(a, "gain")).collect();
            let plays: Vec<Vec<i64>> = raw.iter().map(|a| list(a, "play")).collect();
            let mut grades = vec![3; raw.len() * TYPES];
            let mut losses = vec![vec![0.0; TYPES]; raw.len()];
            for kind in 0..TYPES {
                let row: Vec<i64> = gains.iter().map(|g| g[kind]).collect();
                // Une action écartée d'entrée par le solveur n'a pas de gain à montrer.
                if row.contains(&UNKNOWN) {
                    continue;
                }
                let top = *row.iter().max().unwrap();
                let notes: Vec<u8> = (0..raw.len())
                    .map(|a| {
                        let loss = (top - row[a]) as f32;
                        losses[a][kind] = loss / 100.0;
                        precise(loss, plays[a][kind] as f32 / 1000.0, scale)
                    })
                    .collect();
                let sure = !notes.contains(&3);
                asked[0] += 1;
                asked[1] +=
                    (sure && row.iter().any(|x| (top - x) as f32 >= SPREAD * scale)) as usize;
                notes.into_iter().enumerate().for_each(|(a, g)| grades[a * TYPES + kind] = g);
            }
            let moves: Vec<Act> =
                raw.iter().map(|a| act(int(a, "kind"), int(a, "to")).unwrap()).collect();
            let actions = raw
                .iter()
                .zip(&moves)
                .enumerate()
                .map(|(a, (x, m))| Action {
                    act: *m,
                    next: x
                        .list("next")
                        .unwrap()
                        .iter()
                        .map(|p| {
                            let p = p.numbers();
                            ((base_at + p[0] as usize) as u16, p[1] as f32 / 1e6)
                        })
                        .collect(),
                    play: plays[a].iter().map(|x| *x as f32 / 1000.0).collect(),
                    loss: std::mem::take(&mut losses[a]),
                    gain: gains[a]
                        .iter()
                        .map(|x| if *x == UNKNOWN { 0.0 } else { *x as f32 / 100.0 })
                        .collect(),
                })
                .collect();
            let call = hand.legal().unwrap().call as f32;
            let theme = int(n, "theme") as u8;
            book.nodes.push(Node {
                scene: if stack <= 1500 && theme < 4 { 6 } else { theme },
                table: book.tables.len() as u8,
                seat: hand.to_act as u8,
                line,
                odds: int(n, "odds") as f32 / 1e6,
                pot: hand.pot() as f32,
                call,
                need: if moves.contains(&Act::Call) { need(&hand) } else { -1.0 },
                spare: 0.0,
                scale,
                actions,
                grades,
                reach: normal(list(n, "reach")),
                rivals: vec![(int(n, "rival") as u8, normal(list(n, "range")))],
            });
        }
        println!(
            "{id} : {} décisions, {} mains sur {} assez sûres et disputées",
            book.nodes.len() - base_at,
            asked[1],
            asked[0]
        );
        book.tables.push(pre::Config {
            id: id.clone(),
            players: players as u8,
            button: setup.button as u8,
            stack: stack as f32,
            ante: 0.0,
            rake: [0.0; 2],
        });
    }
}

/// Gain absent de la solution, dans `solveur.json`.
const UNKNOWN: i64 = -1_000_000;
/// Deux erreurs types d'un gain de cette solution, en centièmes : `GAIN_ERROR` de l'application, doublé.
const DOUBT: f32 = 20.0;
/// Avant le flop, le doute vient des gains estimés plus que du calcul : marges de l'action acceptable.
const SAFE_FINE: f32 = 0.012;
const SAFE_PLAYED: f32 = 0.15;

/// Note d'une action du solveur préflop, 3 si l'imprécision de ses gains la laisse incertaine. Perte et base
/// en centièmes de grosse blinde.
fn precise(loss: f32, play: f32, scale: f32) -> u8 {
    if loss <= BEST * scale {
        Grade::Best as u8
    } else if loss <= SAFE_FINE * scale && play >= SAFE_PLAYED {
        Grade::Fine as u8
    } else if loss >= FINE * scale + DOUBT {
        Grade::Wrong as u8
    } else {
        3
    }
}

/// Valeurs par action dans un fichier de mesures.
const FIELDS: usize = 4 + REALIZED.len();

/// Ce que le modèle peut se tromper en plus du hasard, en part de la base des seuils : autant que la marge
/// des puzzles d'après flop. Une note qui change à cette distance n'est pas sûre.
const MODEL: f32 = 0.015;

/// Perte d'une action en grosses blindes, et sa note. `scale` en grosses blindes.
fn judge(m: &[Vec<f32>], a: usize, scale: f32) -> (f32, u8) {
    if m[a][2].is_nan() {
        return (0.0, 3);
    }
    let loss = |v: usize| m.iter().map(|x| x[v]).fold(f32::MIN, f32::max) - m[a][v];
    let main = loss(2);
    let error = 2.0 * m[a][5] + MODEL * scale;
    let plays = [m[a][0], m[a][1]];
    let mut notes = vec![];
    for v in [2, 3, 4, 6] {
        if m.iter().any(|x| x[v].is_nan()) {
            continue;
        }
        for d in [-error, error] {
            notes.extend(plays.map(|p| grade((loss(v) + d) / scale, p)));
        }
    }
    let wrong = notes.iter().filter(|g| **g == Grade::Wrong).count();
    let sure = wrong == 0 || wrong == notes.len();
    (main, if sure { grade(main / scale, plays[0]) as u8 } else { 3 })
}

/// Écart demandé, en part de la base, entre la bonne action et une erreur une fois le pot ouvert : pour se
/// coucher ou non, puis entre suivre et relancer. Calibrés sur ce que le modèle se trompe face au solveur
/// préflop à deux joueurs, qui joue de vrais flops (docs/puzzles/DECISIONS.md).
const STAY: f32 = 0.12;
const RAISE: f32 = 0.20;
/// Même écart entre relancer et un appel qui n'est pas proposé.
const CALL: f32 = 0.05;

/// Retire les notes que le modèle d'après flop ne permet pas d'affirmer.
fn doubt(hand: &Hand, moves: &[Act], losses: &[f32], gains: &[f32], scale: f32, notes: &mut [u8]) {
    let all_in = |a: usize| matches!(moves[a], Act::To(x) if x == hand.bets[hand.to_act] + hand.stacks[hand.to_act]);
    let jammed = hand.leader.is_some_and(|i| hand.stacks[i] == 0);
    let good: Vec<usize> = (0..moves.len()).filter(|a| notes[*a] < 2).collect();
    for a in 0..moves.len() {
        if notes[a] != Grade::Wrong as u8 {
            continue;
        }
        for b in &good {
            let pair = [moves[a], moves[*b]];
            let need = if pair.contains(&Act::Fold) || jammed {
                // Ouvrir ou se coucher : aucun désaccord avec les chartes, la marge ordinaire suffit.
                if hand.raises == 0 { 0.0 } else { STAY }
            } else if pair.contains(&Act::Call) && gains[a] > 0.0 && (all_in(a) || all_in(*b)) {
                // Suivre pour piéger ou faire tapis tout de suite : trop proche pour ce modèle.
                f32::INFINITY
            } else {
                RAISE
            };
            if losses[a] - losses[*b] < need * scale {
                notes[a] = 3;
            }
        }
    }
}

/// Tables préflop des puzzles, et donnes du second apprentissage, en millions.
fn tables() -> Vec<(Config, usize)> {
    const USED: [&str; 11] = [
        "cash-100", "cash-40", "mtt-50", "mtt-30", "mtt-20", "mtt-15", "mtt-10", "sng-10",
        "sng-15", "spin-15", "spin-25",
    ];
    configs()
        .into_iter()
        .filter(|c| USED.contains(&c.0.id.as_str()))
        .chain(duels())
        .map(|(c, m)| {
            // Jusqu'à 10 bb : tapis ou fold. Rien ne se joue après le flop, le modèle n'y a rien à estimer.
            let jams = c.setup.stacks[0] <= 10 * c.setup.big;
            let id = if jams { format!("{}t", c.id) } else { c.id };
            (Config { id, limps: false, jams, ..c }, m)
        })
        .collect()
}

/// Une ligne n'est posée que si elle arrive au moins une fois sur 2 000.
const SELDOM: f32 = 5e-4;
/// Décisions gardées par thème et par table.
const MOST: usize = 10;
/// Donnes au plus par main.
const DEALS: usize = 128_000;
/// Poids sous lequel une main n'est plus dans la range, en part de la plus présente.
const IN_RANGE: f32 = 0.05;

/// Table telle qu'elle est publiée (`second` à faux), ou rejouée avec un autre hasard et des mains qui
/// réalisent moins leur équité : ce qui change entre les deux n'est pas une réponse sûre.
fn trained(config: Config, millions: usize, second: bool) -> (Ring, solver::sampling::Trainer) {
    let id = config.id.clone();
    let mut ring = Ring::new(config);
    let (seed, millions, file) = if second {
        ring.realized = 0.8;
        (77, millions / 2, format!("{WORK}/{id}-second.etat"))
    } else {
        (2026, millions, format!("{WORK}/{id}.etat"))
    };
    let t = learned(&ring, seed, millions, &file);
    (ring, t)
}

/// Les deux apprentissages de chaque table, et ses ranges au format des tables de l'application. Une table
/// dont partent des flops passe d'abord. Reprend au dernier point enregistré.
fn learn(args: &[String]) {
    std::fs::create_dir_all(WORK).unwrap();
    let only = text(args, "--id");
    let mut jobs: Vec<(Config, usize, bool)> = tables()
        .into_iter()
        .filter(|(c, _)| only.as_ref().is_none_or(|x| *x == c.id))
        .flat_map(|(c, m)| [(c.clone(), m, false), (c, m, true)])
        .collect();
    jobs.sort_by_key(|(c, _, second)| *second || LINES.iter().all(|l| l.table != c.id));
    let next = AtomicUsize::new(0);
    let started = Instant::now();
    std::thread::scope(|s| {
        for _ in 0..number(args, "--fils", 4) {
            s.spawn(|| {
                while let Some((c, m, second)) = jobs.get(next.fetch_add(1, Ordering::Relaxed)) {
                    let at = Instant::now();
                    let (ring, t) = trained(c.clone(), *m, *second);
                    if !second {
                        let weight = (m * 1_000_000) as f32 / 2.0;
                        let header = format!("{{\"id\":\"{}\"}}", c.id);
                        std::fs::write(
                            format!("{WORK}/{}.tab", c.id),
                            ring.write(&t, weight, &header),
                        )
                        .unwrap();
                    }
                    println!(
                        "{}{} : {:.0} s ; {:.0} s depuis le début",
                        c.id,
                        if *second { ", second" } else { "" },
                        at.elapsed().as_secs_f64(),
                        started.elapsed().as_secs_f64()
                    );
                }
            });
        }
    });
}

/// Mesures d'une table : pour chaque décision, chaque main et chaque action, les deux fréquences, les
/// gains, l'erreur type, puis le gain du second apprentissage.
fn preflop(args: &[String]) {
    std::fs::create_dir_all(WORK).unwrap();
    let only = text(args, "--id");
    let threads = number(args, "--fils", 4);
    let equity = Equity::load(&format!("{WORK}/equites.bin"), 400_000, threads);
    for (config, millions) in tables() {
        let id = config.id.clone();
        let out = format!("{WORK}/{id}.mesures");
        if only.as_ref().is_some_and(|x| *x != id) || std::path::Path::new(&out).exists() {
            continue;
        }
        let at = Instant::now();
        let (one, two) = std::thread::scope(|s| {
            let copy = config.clone();
            let other = s.spawn(|| trained(copy, millions, true));
            (trained(config, millions, false), other.join().unwrap())
        });
        let learning = at.elapsed().as_secs_f64();
        let main = Worth::new(&one.0, &one.1, &equity);
        let second = Worth::new(&two.0, &two.1, &equity);
        let list = choices(&main, SELDOM, MOST);
        let next = AtomicUsize::new(0);
        let mut rows: Vec<(usize, Vec<f32>)> = std::thread::scope(|s| {
            let work = || {
                let mut done = vec![];
                loop {
                    let k = next.fetch_add(1, Ordering::Relaxed);
                    let Some(c) = list.get(k) else { return done };
                    let at = Instant::now();
                    done.push((k, measures(&main, &second, c)));
                    eprintln!("  {id} {k}/{} : {:.1} s", list.len(), at.elapsed().as_secs_f64());
                }
            };
            let all: Vec<_> = (0..threads).map(|_| s.spawn(work)).collect();
            all.into_iter().flat_map(|h| h.join().unwrap()).collect()
        });
        rows.sort_by_key(|r| r.0);
        let data: Vec<u8> = rows.iter().flat_map(|r| &r.1).flat_map(|x| x.to_le_bytes()).collect();
        std::fs::write(&out, data).unwrap();
        println!(
            "{id} : {} décisions, {learning:.0} s d'apprentissage, {:.0} s en tout",
            list.len(),
            at.elapsed().as_secs_f64()
        );
    }
}

fn measures(main: &Worth, second: &Worth, c: &Choice) -> Vec<f32> {
    let (id, reach) = main.follow(&c.line).expect("ligne de la table");
    let (other, others) = second.follow(&c.line).expect("même arbre");
    let n = main.ring.moves[id].len();
    let mut hand = Hand::new(main.ring.config.setup).unwrap();
    c.line.iter().for_each(|a| hand.act(*a).unwrap());
    let mine = &reach[hand.to_act];
    let top = mine.iter().fold(1e-9f32, |a, b| a.max(*b));
    let scale = base(&hand) / 100.0;
    let hidden = unsure(&hand, &main.ring.moves[id]);
    // Une place qui ne joue jamais cette ligne au second apprentissage : aucun avis de sa part.
    let known = others.iter().all(|r| r.iter().sum::<f32>() > 1e-4);
    let mut out = vec![];
    for kind in 0..TYPES {
        // Une main que la place n'aurait plus ne sera jamais posée : sans mesure, elle est écartée.
        if mine[kind] < IN_RANGE * top {
            out.extend((0..n * FIELDS).map(|_| f32::NAN));
            continue;
        }
        let plays = [main.strategy(id, kind), second.strategy(other, kind)];
        let row = |gains: &[[f64; 3]], errors: &[f64]| -> Vec<Vec<f32>> {
            (0..n)
                .map(|a| {
                    let g = gains[a].map(|x| x as f32);
                    let e = errors[a] as f32;
                    vec![plays[0][a], plays[1][a], g[0], g[1], g[2], e, f32::NAN]
                })
                .collect()
        };
        // L'appel masqué ne compte que si se coucher semble juste : il faut alors qu'il soit mauvais.
        let postable = |m: &[Vec<f32>]| {
            let top = (0..n).max_by(|a, b| m[*a][2].total_cmp(&m[*b][2])).unwrap();
            (0..n).all(|a| (hidden == Some(a) && top != 0) || judge(m, a, scale).1 < 3)
        };
        let spread = |m: &[Vec<f32>], width: f32| {
            let best = (0..n).max_by(|a, b| m[*a][2].total_cmp(&m[*b][2])).unwrap();
            (0..n).any(|a| m[best][2] - m[a][2] + width * m[a][5] >= SPREAD * scale)
        };
        let enough = |gains: &[[f64; 3]], errors: &[f64], done: usize| {
            // Trois erreurs types ici, deux au jugement final.
            let wide: Vec<f64> = errors.iter().map(|e| 1.5 * e).collect();
            if postable(&row(gains, &wide)) {
                return true;
            }
            // Même avec toutes les donnes, la note resterait douteuse : la main est perdue d'avance.
            let left = (done as f64 / DEALS as f64).sqrt();
            let narrow: Vec<f64> = errors.iter().map(|e| e * left).collect();
            !spread(&row(gains, errors), 3.0) || (done >= 16_000 && !postable(&row(gains, &narrow)))
        };
        let a = main.measure(id, &reach, kind, DEALS, enough);
        let mut m = row(&a.gains, &a.errors);
        if known && postable(&m) && spread(&m, 0.0) {
            let b = second.measure(other, &others, kind, DEALS / 2, enough);
            for (k, x) in m.iter_mut().enumerate() {
                x[5] = x[5].max(b.errors[k] as f32);
                x[6] = b.gains[k][0] as f32;
            }
        }
        out.extend(m.into_iter().flatten());
    }
    out
}

/// Session avec les tables réunies, comme dans l'application.
fn session() -> Session {
    let mut s = Session::default();
    for (i, line) in LINES.iter().enumerate() {
        if let Ok(data) = std::fs::read(format!("{OUT}/{}.flops", line.id)) {
            assert!(s.flops(i, data), "{} illisible", line.id);
        }
    }
    if let Ok(data) = std::fs::read(format!("{OUT}/preflop.bin")) {
        assert!(s.preflop(&data), "préflop illisible");
    }
    if let Ok(data) = std::fs::read(format!("{OUT}/trois.bin")) {
        assert!(s.rivers(&data), "rivières à trois illisibles");
    }
    s
}

#[derive(Default)]
struct Tally {
    made: usize,
    /// Causes des graines sans puzzle, puis des tirages écartés.
    lost: [usize; 6],
    rejects: [usize; 6],
    steps: usize,
    ends: [usize; 3],
    faults: Vec<String>,
    /// Empreinte de chaque graine.
    prints: Vec<(u32, u64)>,
    /// Empreinte de la question seule : deux graines qui la partagent posent le même puzzle.
    keys: Vec<(u32, u64)>,
}

fn control(args: &[String]) {
    let only = text(args, "--scenario");
    let count = number(args, "--graines", 10_000);
    let from = number(args, "--depuis", 0);
    let threads = number(args, "--fils", 4);
    let whole = number(args, "--mains", 10);
    let print = args.iter().any(|a| a == "--empreinte");
    let mut bad = 0;
    for scene in 0..SCENES {
        let name = name(scene);
        if only.as_ref().is_some_and(|x| x != name) {
            continue;
        }
        let at = Instant::now();
        let next = AtomicUsize::new(from);
        let parts: Vec<Tally> = std::thread::scope(|s| {
            let work = || {
                let mut session = session();
                let mut t = Tally::default();
                loop {
                    let seed = next.fetch_add(1, Ordering::Relaxed);
                    if seed >= from + count {
                        return t;
                    }
                    try_seed(&mut session, scene, seed as u32, seed.is_multiple_of(whole), &mut t);
                }
            };
            let all: Vec<_> = (0..threads).map(|_| s.spawn(work)).collect();
            all.into_iter().map(|h| h.join().unwrap()).collect()
        });
        let sum = |f: &dyn Fn(&Tally) -> usize| parts.iter().map(f).sum::<usize>();
        let made = sum(&|t| t.made);
        let causes = |f: &dyn Fn(&Tally) -> [usize; 6]| {
            let all: Vec<usize> = (1..6).map(|i| sum(&|t| f(t)[i])).collect();
            format!(
                "calcul {}, sans enjeu {}, improbable {}, hors range {}, table {}",
                all[0], all[1], all[2], all[3], all[4]
            )
        };
        let drawn = made + sum(&|t| t.rejects.iter().sum());
        println!(
            "{name} : {made} puzzles sur {count} graines, {:.2} % des tirages écartés ({}) ; graines perdues ({}) ; {} suites, fins {:?} ; {} fautes ; {:.0} s",
            100.0 * (1.0 - made as f64 / drawn.max(1) as f64),
            causes(&|t| t.rejects),
            causes(&|t| t.lost),
            sum(&|t| t.steps),
            [0, 1, 2].map(|i| sum(&|t| t.ends[i])),
            sum(&|t| t.faults.len()),
            at.elapsed().as_secs_f64()
        );
        parts.iter().flat_map(|t| &t.faults).take(5).for_each(|f| println!("  {f}"));
        bad += sum(&|t| t.faults.len());
        if print {
            let mut all: Vec<(u32, u64)> = parts.iter().flat_map(|t| t.prints.clone()).collect();
            all.sort();
            let hash = all.iter().fold(FNV, |h, (_, x)| (h ^ x).wrapping_mul(PRIME));
            println!("  empreinte {hash:016x}");
        }
    }
    std::process::exit((bad > 0) as i32);
}

const FNV: u64 = 0xcbf2_9ce4_8422_2325;
const PRIME: u64 = 0x0000_0100_0000_01b3;

/// Ouvre un puzzle, contrôle son texte, et le joue jusqu'au bout si `whole`, avec des actions variées.
fn try_seed(session: &mut Session, scene: usize, seed: u32, whole: bool, t: &mut Tally) {
    let mut hash = FNV;
    let mut note = |text: &str| {
        text.bytes().for_each(|b| hash = (hash ^ b as u64).wrapping_mul(PRIME));
    };
    let opened = session.open(scene, seed);
    session.rejects.iter().enumerate().for_each(|(i, x)| t.rejects[i] += *x as usize);
    let mut said = match opened {
        Ok(text) => text,
        Err(r) => {
            t.lost[r as usize] += 1;
            return;
        }
    };
    t.made += 1;
    let mut path = vec![];
    loop {
        note(&said);
        let Some(j) = Json::parse(&said) else {
            t.faults.push(format!("{} {seed} {path:?} : texte illisible", name(scene)));
            return;
        };
        if path.is_empty() {
            let fields =
                ["players", "stack", "ante", "button", "absent", "line", "log", "board", "hole"];
            let ask = format!("{:?}{:?}", j.get("table"), fields.map(|f| j.get(f)));
            t.keys.push((seed, ask.bytes().fold(FNV, |h, b| (h ^ b as u64).wrapping_mul(PRIME))));
        }
        if let Err(e) = check(&j, path.is_empty()) {
            t.faults.push(format!("{} {seed} {path:?} : {e}", name(scene)));
            return;
        }
        let Some(ask) = j.get("ask") else {
            let Some(Json::Word(kind)) = j.get("end").and_then(|e| e.get("type")) else { return };
            t.ends[["fold", "showdown", "stop"].iter().position(|k| k == kind).unwrap()] += 1;
            break;
        };
        if !whole {
            break;
        }
        // Le joueur répond n'importe quoi ; la main suit la solution après une erreur.
        let options = ask.list("options").unwrap();
        let a = (seed as usize / 10 + path.len()) % options.len();
        path.push(options[a].int("next").unwrap() as usize);
        t.steps += 1;
        let Some(text) = session.step(&path) else {
            t.faults.push(format!("{} {seed} {path:?} : pas de suite", name(scene)));
            return;
        };
        said = text;
    }
    t.prints.push((seed, hash));
}

/// Répartit `count` tâches entre des fils.
fn share_out(count: usize, threads: usize, work: impl Fn(usize) + Sync) {
    let next = AtomicUsize::new(0);
    std::thread::scope(|s| {
        for _ in 0..threads {
            s.spawn(|| {
                loop {
                    let k = next.fetch_add(1, Ordering::Relaxed);
                    if k >= count {
                        return;
                    }
                    work(k);
                }
            });
        }
    });
}

/// Rivières à trois : un fichier par tableau, puis un seul pour l'application.
fn three(args: &[String]) {
    let threads = number(args, "--fils", 4);
    if let Some(count) = text(args, "--auditer") {
        let sum = Mutex::new([0.0; 3]);
        share_out(count.parse().expect("--auditer"), threads, |k| {
            let Some((x, gap)) = three_way::again(k as u32, 10) else { return };
            let share = |i: usize| 100.0 * x[i] / x[0].max(1e-9);
            println!(
                "rivière {k} : écart {:.3} % ; note changée {:.2} %, meilleur coup devenu erreur {:.2} %",
                100.0 * gap,
                share(1),
                share(2)
            );
            let mut s = sum.lock().unwrap();
            (0..3).for_each(|i| s[i] += share(i) / 100.0);
        });
        let s = sum.into_inner().unwrap();
        println!(
            "Total : {:.0} rivières, note changée {:.2} %, meilleur coup devenu erreur {:.2} % du poids des mains",
            s[0],
            100.0 * s[1] / s[0],
            100.0 * s[2] / s[0]
        );
        return;
    }
    let count = number(args, "--nombre", 300);
    let dir = format!("{WORK}/trois");
    std::fs::create_dir_all(&dir).unwrap();
    let file = |k: usize| format!("{dir}/{k}.bin");
    let done = AtomicUsize::new(0);
    share_out(count, threads, |k| {
        if std::fs::exists(file(k)).unwrap() {
            return;
        }
        let m = three_way::make(k as u32).unwrap_or_default();
        // Un compte rendu d'une ligne, puis les décisions.
        let mut out =
            format!("{:.5} {} {} {} {}\n", m.gap, m.loose as u8, m.rows, m.shaky, m.spots.len())
                .into_bytes();
        m.spots.iter().for_each(|s| out.extend(s));
        write_whole(&file(k), &out);
        let n = done.fetch_add(1, Ordering::Relaxed) + 1;
        if n.is_multiple_of(20) {
            println!("{n} rivières calculées");
        }
    });
    let (mut spots, mut sum, mut worst, mut body) = (0, [0usize; 3], 0f64, vec![]);
    for k in 0..count {
        let data = std::fs::read(file(k)).unwrap();
        let end = data.iter().position(|b| *b == b'\n').unwrap();
        let head = std::str::from_utf8(&data[..end]).unwrap();
        let x: Vec<f64> = head.split(' ').map(|x| x.parse().unwrap()).collect();
        (0..3).for_each(|i| sum[i] += x[i + 1] as usize);
        if x[1] == 0.0 {
            worst = worst.max(x[0]);
        }
        spots += x[4] as usize;
        body.extend(&data[end + 1..]);
    }
    let all = [three_way::head(spots), body].concat();
    write_whole(&format!("{OUT}/trois.bin"), &all);
    println!(
        "{count} rivières, {} écartées (écart au-dessus de 0,5 %) ; {spots} décisions, {} mains posables, {} écartées parce que les deux apprentissages les notent autrement ; écart au pire {:.3} % ; {:.0} Ko",
        sum[0],
        sum[1],
        sum[2],
        100.0 * worst,
        all.len() as f64 / 1e3
    );
}

const LOTS: &str = "target/puzzles/qualif";
const LOT: usize = 500;

/// Le contrôle, par lots écrits l'un après l'autre : une coupure ne perd que les lots en cours. Une ligne de
/// totaux, une par faute, puis graine, empreinte du texte et empreinte de la question.
fn qualify(args: &[String]) {
    let only = text(args, "--scenario");
    let count = number(args, "--graines", 10_000);
    let whole = number(args, "--mains", 10);
    std::fs::create_dir_all(LOTS).unwrap();
    let mut bad = 0;
    for scene in 0..SCENES {
        let name = name(scene);
        if only.as_ref().is_some_and(|x| x != name) {
            continue;
        }
        // Première graine à prendre, lots finis, lots en cours, puzzles obtenus.
        let state = Mutex::new((0, 0, 0, 0));
        let faults = AtomicUsize::new(0);
        let work = || {
            let mut session = session();
            loop {
                let from = {
                    let mut s = state.lock().unwrap();
                    let (from, done, open, made) = *s;
                    // Les lots en cours suffiront sans doute ; le dernier à finir complète s'il le faut.
                    if from >= count && made + open * made / done.max(1) >= count {
                        return;
                    }
                    s.0 += LOT;
                    s.2 += 1;
                    from
                };
                let file = format!("{LOTS}/{name}-{from:06}.txt");
                let lot = Lot::read(&file).unwrap_or_else(|| {
                    let at = Instant::now();
                    let mut t = Tally::default();
                    for seed in from..from + LOT {
                        let play = seed.is_multiple_of(whole);
                        try_seed(&mut session, scene, seed as u32, play, &mut t);
                    }
                    write_whole(&file, Lot::write(&t, at.elapsed().as_secs_f64()).as_bytes());
                    Lot::read(&file).unwrap()
                });
                let mut s = state.lock().unwrap();
                *s = (s.0, s.1 + 1, s.2 - 1, s.3 + lot.keys.len());
                faults.fetch_add(lot.faults.len(), Ordering::Relaxed);
            }
        };
        std::thread::scope(|s| {
            (0..number(args, "--fils", 4)).for_each(|_| {
                s.spawn(work);
            });
        });
        println!(
            "{name} : {} puzzles, {} fautes",
            state.into_inner().unwrap().3,
            faults.load(Ordering::Relaxed)
        );
        bad += faults.into_inner();
    }
    std::process::exit((bad > 0) as i32);
}

/// Un fichier à moitié écrit ne doit jamais passer pour un lot fini.
fn write_whole(file: &str, data: &[u8]) {
    std::fs::write(format!("{file}.part"), data).unwrap();
    std::fs::rename(format!("{file}.part"), file).unwrap();
}

#[derive(Default)]
struct Lot {
    rejects: Vec<usize>,
    ends: Vec<usize>,
    seconds: f64,
    faults: Vec<String>,
    keys: Vec<u64>,
}
impl Lot {
    fn write(t: &Tally, seconds: f64) -> String {
        let list = |x: &[usize]| x.iter().map(usize::to_string).collect::<Vec<_>>().join(" ");
        let (r, l, e) = (list(&t.rejects), list(&t.lost), list(&t.ends));
        let mut out = format!("{VERSION} {r} {l} {} {e} {seconds:.3}\n", t.steps);
        t.faults.iter().for_each(|f| out.push_str(&format!("! {f}\n")));
        for (seed, key) in &t.keys {
            // Une graine fautive a une question, mais pas d'empreinte.
            let print = t.prints.iter().find(|p| p.0 == *seed).map_or(0, |p| p.1);
            out.push_str(&format!("{seed} {print:016x} {key:016x}\n"));
        }
        out
    }
    /// Rien si le lot manque ou vient d'une autre version du générateur.
    fn read(file: &str) -> Option<Lot> {
        let text = std::fs::read_to_string(file).ok()?;
        let mut lines = text.lines();
        let head: Vec<f64> = lines.next()?.split(' ').map(|x| x.parse().unwrap()).collect();
        if head[0] as u32 != VERSION {
            return None;
        }
        let part = |a: usize, b: usize| head[a..b].iter().map(|x| *x as usize).collect::<Vec<_>>();
        let mut lot =
            Lot { rejects: part(1, 7), ends: part(14, 17), seconds: head[17], ..Lot::default() };
        for l in lines {
            match l.strip_prefix("! ") {
                Some(f) => lot.faults.push(f.into()),
                None => lot.keys.push(u64::from_str_radix(l.rsplit(' ').next()?, 16).ok()?),
            }
        }
        Some(lot)
    }
}

/// Le tableau du rapport, tiré des lots finis.
fn balance() {
    println!(
        "| Scénario | Graines | Puzzles | Graines servies | Tirages écartés | Écart à l'équilibre | Trop plate | Improbable | Hors range | Sans table | Doublons | Mains jouées | Fautes | Temps de calcul | WebAssembly |"
    );
    println!("|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|");
    for scene in 0..SCENES {
        let name = name(scene);
        let mut sum = Lot { rejects: vec![0; 6], ends: vec![0; 3], ..Lot::default() };
        let (mut seeds, mut same, mut other) = (0, 0, 0);
        for from in (0..).step_by(LOT) {
            let file = format!("{LOTS}/{name}-{from:06}");
            let Some(lot) = Lot::read(&format!("{file}.txt")) else { break };
            seeds += LOT;
            (0..6).for_each(|i| sum.rejects[i] += lot.rejects[i]);
            (0..3).for_each(|i| sum.ends[i] += lot.ends[i]);
            sum.seconds += lot.seconds;
            sum.keys.extend(lot.keys);
            sum.faults.extend(lot.faults);
            // Écrit par `npm run puzzles:compare -- --lots` : graines identiques, graines différentes.
            if let Ok(x) = std::fs::read_to_string(format!("{file}.wasm")) {
                let n: Vec<usize> =
                    x.split_whitespace().take(3).map(|x| x.parse().unwrap()).collect();
                if n[0] as u32 == VERSION {
                    same += n[1];
                    other += n[2];
                }
            }
        }
        if seeds == 0 {
            continue;
        }
        let made = sum.keys.len();
        let drawn = made + sum.rejects.iter().sum::<usize>();
        sum.keys.sort_unstable();
        sum.keys.dedup();
        println!(
            "| {name} | {seeds} | {made} | {:.1} % | {:.1} % | {} | {} | {} | {} | {} | {} | {} | {} | {:.0} min | {} |",
            100.0 * made as f64 / seeds as f64,
            100.0 * (1.0 - made as f64 / drawn as f64),
            sum.rejects[1],
            sum.rejects[2],
            sum.rejects[3],
            sum.rejects[4],
            sum.rejects[5],
            made - sum.keys.len(),
            sum.ends.iter().sum::<usize>(),
            sum.faults.len(),
            sum.seconds / 60.0,
            match (same, other) {
                (0, 0) => "non comparé".into(),
                (n, 0) => format!("{n} graines identiques"),
                (n, x) => format!("{x} graines différentes sur {}", n + x),
            }
        );
        sum.faults.iter().take(5).for_each(|f| println!("  {f}"));
    }
}

/// Turns et rivières recomptés main par main, sans les sommes rapides du solveur.
fn recount(args: &[String]) {
    let only = text(args, "--scenario");
    let count = number(args, "--graines", 200);
    let from = number(args, "--depuis", 2_000_000);
    let mut bad = 0;
    for scene in 0..SCENES {
        if only.as_ref().is_some_and(|x| x != name(scene)) {
            continue;
        }
        let next = AtomicUsize::new(from);
        let rows: Vec<(usize, f32)> = std::thread::scope(|s| {
            let work = || {
                let mut session = session();
                let mut out = vec![];
                loop {
                    let seed = next.fetch_add(1, Ordering::Relaxed);
                    if seed >= from + count {
                        return out;
                    }
                    if session.open(scene, seed as u32).is_err() {
                        continue;
                    }
                    if let Some(row) = session.recount() {
                        out.push((
                            seed,
                            row.iter().map(|[a, b]| (a - b).abs()).fold(0.0, f32::max),
                        ));
                    }
                }
            };
            let all: Vec<_> = (0..number(args, "--fils", 4)).map(|_| s.spawn(work)).collect();
            all.into_iter().flat_map(|h| h.join().unwrap()).collect()
        });
        let Some(worst) = rows.iter().max_by(|a, b| a.1.total_cmp(&b.1)) else { continue };
        println!(
            "{} : {} puzzles recomptés, écart le plus grand {:.5} % du pot (graine {})",
            name(scene),
            rows.len(),
            worst.1 * 100.0,
            worst.0
        );
        bad += rows.iter().filter(|r| r.1 > 2e-4 || r.1.is_nan()).count();
    }
    println!("{bad} écarts au-dessus de 0,02 % du pot");
    std::process::exit((bad > 0) as i32);
}

/// Même question pour les flops des tables : chaque main qui pourrait être posée est notée deux fois. Le
/// premier calcul s'arrête vers cent tours, le second en fait `--tours`. `--suffixe` nomme les fichiers
/// gardés, relus au lancement suivant.
fn audit_flops(args: &[String], count: usize) {
    let only = text(args, "--id");
    let list = lines::lines();
    let last = number(args, "--rang", COUNT) - 1;
    let jobs: Vec<_> = (0..count)
        .flat_map(|k| list.iter().map(move |l| (l, lines::flops(l.id, COUNT)[last - 3 * k])))
        .filter(|(l, _)| only.as_ref().is_none_or(|x| l.id == x))
        .collect();
    let suffix = text(args, "--suffixe").unwrap_or("long".into());
    let rounds = number(args, "--tours", 1000) as u32;
    let next = AtomicUsize::new(0);
    let total = Mutex::new(Shift::default());
    std::thread::scope(|scope| {
        for _ in 0..number(args, "--fils", 4) {
            scope.spawn(|| {
                while let Some((line, flop)) = jobs.get(next.fetch_add(1, Ordering::Relaxed)) {
                    let head = head(line);
                    let table = |block: Vec<u8>| {
                        let mut data = write_head(&head);
                        data.extend(block);
                        Table::read(data).unwrap()
                    };
                    let old = table(std::fs::read(part(line.id, flop)).unwrap());
                    let path = part(line.id, flop).replace(".flop", &format!(".{suffix}"));
                    let (block, gap, rounds) = match std::fs::read(&path) {
                        Ok(block) => (block, f64::NAN, 0),
                        Err(_) => solve(&head, flop, 0.0, rounds),
                    };
                    std::fs::write(&path, &block).unwrap();
                    let new = table(block);
                    let mut sum = Shift::default();
                    let said = compare(&old, &new, &mut sum);
                    println!(
                        "{} {flop:?} : écart {:.3} % puis {:.3} % en {rounds} itérations ; {}{said}",
                        line.id,
                        old.gaps[0] * 100.0,
                        gap * 100.0,
                        sum.text()
                    );
                    total.lock().unwrap().add(&sum);
                }
            });
        }
    });
    println!("Total : {}", total.lock().unwrap().text());
}

/// Ce que devient une note quand le calcul dure plus longtemps, en part des coups.
#[derive(Default)]
struct Shift {
    all: f32,
    asked: f32,
    /// Une note passe de bonne à erreur, ou l'inverse.
    moved: f32,
    /// Un meilleur coup devient une erreur.
    fallen: f32,
}
impl Shift {
    fn add(&mut self, x: &Shift) {
        self.all += x.all;
        self.asked += x.asked;
        self.moved += x.moved;
        self.fallen += x.fallen;
    }
    fn text(&self) -> String {
        let part = |x: f32, y: f32| 100.0 * x / y.max(1e-9);
        format!(
            "{:.1} % de mains posables, dont {:.2} % changent de note d'erreur et {:.2} % ont un meilleur coup devenu erreur",
            part(self.asked, self.all),
            part(self.moved, self.asked),
            part(self.fallen, self.asked)
        )
    }
}

/// Mains qui pourraient être posées d'après `old`, et ce qu'en dit `new`. Une ligne par décision : la part
/// des coups qui y mènent, le poids des mains dont une note d'erreur change, et la pire perte d'une action
/// donnée pour bonne.
fn compare(old: &Table, new: &Table, sum: &mut Shift) -> String {
    let game = old.game(0).unwrap();
    let mut out = String::new();
    for path in decisions(&game.tree) {
        let (mut id, mut reach, mut odds) = (0, game.weights.clone(), 1.0);
        let (mut later, mut then) = (game.weights.clone(), 1.0);
        let mut firm = true;
        let mut said = String::new();
        for (k, a) in path.iter().enumerate() {
            let Kind::Action { player, moves, .. } = &game.tree.nodes[id].kind else { break };
            let play = old.spot(0, &game, &path[..k]).unwrap().play;
            let n = reach[*player].len();
            let before: f32 = reach[*player].iter().sum();
            reach[*player].iter_mut().zip(&play[a * n..]).for_each(|(r, s)| *r *= s);
            let share = reach[*player].iter().sum::<f32>() / before.max(1e-9);
            odds *= share;
            firm &= share >= rare(moves.iter().map(|m| m.0));
            let play = new.spot(0, &game, &path[..k]).unwrap().play;
            let before: f32 = later[*player].iter().sum();
            later[*player].iter_mut().zip(&play[a * n..]).for_each(|(r, s)| *r *= s);
            then *= later[*player].iter().sum::<f32>() / before.max(1e-9);
            said += &format!("{:?} ", moves[*a].0);
            id = moves[*a].1;
        }
        // Aucune question n'est posée au bout d'une ligne aussi rare.
        if odds < RARE_SPOT || !firm {
            continue;
        }
        let Kind::Action { player, moves, .. } = &game.tree.nodes[id].kind else { continue };
        let put = game.tree.nodes[id].put;
        let scale = game.pot / (game.pot + put[0] + put[1]);
        let (a, b) = (old.spot(0, &game, &path).unwrap(), new.spot(0, &game, &path).unwrap());
        let reach = &reach[*player];
        let n = reach.len();
        let (mut asked, mut weight, mut flips, mut flipped, mut far) = (0, 0.0, 0, 0.0, 0f32);
        let mut fallen = 0.0;
        let top = reach.iter().fold(0f32, |x, y| x.max(*y));
        for i in (0..n).filter(|i| reach[*i] >= 0.05 * top && top > 0.0) {
            let cells: Vec<usize> = (0..moves.len()).map(|m| m * n + i).collect();
            let loss = |s: &Spot, k: usize| s.loss[k] * scale;
            if !cells.iter().all(|k| sure(loss(&a, *k), a.play[*k]))
                || !cells.iter().any(|k| loss(&a, *k) >= SPREAD)
            {
                continue;
            }
            (asked, weight) = (asked + 1, weight + reach[i]);
            let wrong = |s: &Spot, k: usize| grade(loss(s, k), s.play[k]) == Grade::Wrong;
            let best = |s: &Spot, k: usize| grade(loss(s, k), s.play[k]) == Grade::Best;
            if cells.iter().any(|k| best(&a, *k) && wrong(&b, *k)) {
                fallen += reach[i];
            }
            let bad: Vec<_> = cells.iter().filter(|k| wrong(&a, **k) != wrong(&b, **k)).collect();
            if !bad.is_empty() {
                (flips, flipped) = (flips + 1, flipped + reach[i]);
                let lost = |k: &usize| if wrong(&b, *k) { loss(&b, *k) * 100.0 } else { 0.0 };
                far = bad.iter().fold(far, |x, k| x.max(lost(k)));
            }
        }
        let all = reach.iter().sum::<f32>().max(1e-9);
        sum.add(&Shift {
            all: odds,
            asked: odds * weight / all,
            moved: odds * flipped / all,
            fallen: odds * fallen / all,
        });
        out += &format!(
            "\n  {:6.2} % des coups, puis {:.2}, {asked} mains, {flips} changent ({:.2} % du poids), pire {far:.2} % du pot : {said}",
            100.0 * odds,
            100.0 * then,
            100.0 * flipped / weight.max(1e-9)
        );
    }
    out
}

/// Notes d'avant le flop, relues dans une stratégie apprise sur `--fois` fois plus de donnes, avec un autre
/// hasard, puis mesurées sur `--donnes` donnes par main au lieu de s'arrêter dès qu'elles paraissent sûres.
/// Tables apprises seulement : celles du solveur préflop à deux ont leur propre contrôle.
fn audit_preflop(args: &[String]) {
    let only = text(args, "--id");
    let (times, threads) = (number(args, "--fois", 10), number(args, "--fils", 4));
    let (deals, most) = (number(args, "--donnes", 64_000), number(args, "--mains", 12));
    let equity = Equity::load(&format!("{WORK}/equites.bin"), 400_000, threads);
    let book = Book::read(&std::fs::read(format!("{OUT}/preflop.bin")).unwrap()).unwrap();
    let mut all = [0usize; 4];
    for (config, millions) in tables() {
        let id = config.id.clone();
        if only.as_ref().is_some_and(|x| !x.split(',').any(|x| x == id)) {
            continue;
        }
        let Some(rank) = book.tables.iter().position(|t| t.id == id) else { continue };
        let at = Instant::now();
        let ring = Ring::new(config);
        let t = learned(&ring, 4242, millions * times, &format!("{WORK}/{id}-long.etat"));
        let long = Worth::new(&ring, &t, &equity);
        // Mains que l'application peut poser, réparties sur toute la liste de chaque décision.
        let jobs: Vec<(&Node, usize)> = book
            .nodes
            .iter()
            .filter(|n| n.table as usize == rank)
            .flat_map(|n| {
                let ready: Vec<usize> = (0..TYPES)
                    .filter(|k| {
                        let row = || (0..n.actions.len()).map(|a| (a, n.grades[a * TYPES + k]));
                        let shown = || row().filter(|x| x.1 != pre::HIDDEN);
                        let worst =
                            shown().map(|x| n.actions[x.0].loss[*k] * 100.0).fold(0.0, f32::max);
                        n.reach[*k] >= IN_RANGE
                            && row().all(|x| x.1 != 3)
                            && worst >= SPREAD * n.scale
                    })
                    .collect();
                let step = ready.len().div_ceil(most).max(1);
                ready.into_iter().step_by(step).map(move |k| (n, k)).collect::<Vec<_>>()
            })
            .collect();
        let next = AtomicUsize::new(0);
        let rows: Vec<[usize; 4]> = std::thread::scope(|s| {
            let work = || {
                let mut sum = [0; 4];
                while let Some((n, kind)) = jobs.get(next.fetch_add(1, Ordering::Relaxed)) {
                    // Une ligne que la longue stratégie ne prend plus : comptée à part.
                    let reached = long
                        .follow(&n.line)
                        .filter(|(_, reach)| reach.iter().all(|r| r.iter().sum::<f32>() > 1e-4));
                    let Some((at, reach)) = reached else {
                        sum[3] += 1;
                        continue;
                    };
                    let m = long.measure(at, &reach, *kind, deals, |_, _, _| false);
                    let note = |a: usize| n.grades[a * TYPES + kind];
                    let shown: Vec<usize> =
                        (0..n.actions.len()).filter(|a| note(*a) != pre::HIDDEN).collect();
                    let top = shown.iter().map(|a| m.gains[*a][0]).fold(f64::MIN, f64::max);
                    let play = long.strategy(at, *kind);
                    let new = |a: usize| {
                        let loss = (top - m.gains[a][0]) as f32 * 100.0 / n.scale;
                        (loss, grade(loss, play[a]))
                    };
                    let wrong = |g: u8| g == Grade::Wrong as u8;
                    let moved = shown.iter().any(|a| wrong(note(*a)) != wrong(new(*a).1 as u8));
                    let fallen = shown
                        .iter()
                        .any(|a| note(*a) == Grade::Best as u8 && new(*a).1 == Grade::Wrong);
                    sum[0] += 1;
                    sum[1] += moved as usize;
                    sum[2] += fallen as usize;
                    if fallen {
                        let said: Vec<String> = shown
                            .iter()
                            .map(|a| {
                                let old = n.actions[*a].loss[*kind] * 100.0 / n.scale;
                                format!(
                                    "{:?} {} {:.2} % → {:.2} % (± {:.2}, jouée {:.2})",
                                    n.actions[*a].act,
                                    note(*a),
                                    old * 100.0,
                                    new(*a).0 * 100.0,
                                    m.errors[*a] as f32 * 1e4 / n.scale,
                                    play[*a]
                                )
                            })
                            .collect();
                        println!(
                            "  scène {} {:?} main {kind} : {}",
                            n.scene,
                            n.line,
                            said.join(" ; ")
                        );
                    }
                }
                sum
            };
            let all: Vec<_> = (0..threads).map(|_| s.spawn(work)).collect();
            all.into_iter().map(|h| h.join().unwrap()).collect()
        });
        let sum: [usize; 4] = std::array::from_fn(|i| rows.iter().map(|r| r[i]).sum());
        (0..4).for_each(|i| all[i] += sum[i]);
        println!(
            "{id} : {} mains relues, une note d'erreur change dans {}, un meilleur coup devient une erreur dans {}, {} sur une ligne disparue ; {:.0} s",
            sum[0],
            sum[1],
            sum[2],
            sum[3],
            at.elapsed().as_secs_f64()
        );
    }
    println!(
        "en tout : {} mains relues, {} notes d'erreur changées, {} meilleurs coups devenus erreurs, {} lignes disparues",
        all[0], all[1], all[2], all[3]
    );
}

/// Une note tient-elle quand le calcul dure bien plus longtemps ?
fn audit(args: &[String]) {
    if args.iter().any(|x| x == "--avant") {
        return audit_preflop(args);
    }
    if let Some(count) = text(args, "--flops") {
        return audit_flops(args, count.parse().expect("--flops"));
    }
    let only = text(args, "--scenario");
    let count = number(args, "--graines", 100);
    let threads = number(args, "--fils", 4);
    let times = number(args, "--fois", 10) as u32;
    let from = number(args, "--depuis", 1_000_000);
    for scene in 0..SCENES {
        if only.as_ref().is_some_and(|x| x != name(scene)) {
            continue;
        }
        let next = AtomicUsize::new(from);
        let rows: Vec<Vec<[[f32; 2]; 2]>> = std::thread::scope(|s| {
            let work = || {
                let mut session = session();
                let mut out = vec![];
                loop {
                    let seed = next.fetch_add(1, Ordering::Relaxed);
                    if seed >= from + count {
                        return out;
                    }
                    if session.open(scene, seed as u32).is_ok() {
                        out.extend(session.again(times));
                    }
                }
            };
            let all: Vec<_> = (0..threads).map(|_| s.spawn(work)).collect();
            all.into_iter().flat_map(|h| h.join().unwrap()).collect()
        });
        if rows.is_empty() {
            continue;
        }
        let mut moved: Vec<f32> =
            rows.iter().flatten().map(|[a, b]| (a[1] - b[1]).abs() * 100.0).collect();
        moved.sort_by(f32::total_cmp);
        let q = |x: f64| moved[((moved.len() - 1) as f64 * x) as usize];
        let wrong = |x: [f32; 2]| grade(x[1], x[0]) == Grade::Wrong;
        let flips: Vec<_> =
            rows.iter().filter(|r| r.iter().any(|[a, b]| wrong(*a) != wrong(*b))).collect();
        let best = |x: [f32; 2]| grade(x[1], x[0]) == Grade::Best;
        let fallen = flips.iter().filter(|r| r.iter().any(|[a, b]| best(*a) && wrong(*b))).count();
        let spared =
            flips.iter().filter(|r| r.iter().any(|[a, b]| wrong(*a) && !wrong(*b))).count();
        // Notes d'une action avant et après : meilleur coup, acceptable, erreur.
        let mut notes = [[0usize; 3]; 3];
        for [a, b] in rows.iter().flatten() {
            notes[grade(a[1], a[0]) as usize][grade(b[1], b[0]) as usize] += 1;
        }
        let up: usize = (0..3).map(|i| notes[i][..i].iter().sum::<usize>()).sum();
        let all: usize = notes.iter().flatten().sum();
        let same: usize = (0..3).map(|i| notes[i][i]).sum();
        let touched =
            rows.iter().filter(|r| r.iter().any(|[a, b]| grade(a[1], a[0]) != grade(b[1], b[0])));
        // Ce que coûte vraiment une action donnée pour bonne.
        let dear = rows
            .iter()
            .flatten()
            .filter(|[a, _]| !wrong(*a))
            .fold(0f32, |x, [_, b]| x.max(b[1] * 100.0));
        println!(
            "{} : {} puzzles, une note d'erreur change dans {}, un meilleur coup devient une erreur dans {fallen}, une erreur devient juste dans {spared}, une action donnée pour bonne perd {dear:.2} % du pot au pire ; perte déplacée de {:.3} % du pot (médiane), {:.3} (p90), {:.3} (p99), {:.3} (max)",
            name(scene),
            rows.len(),
            flips.len(),
            q(0.5),
            q(0.9),
            q(0.99),
            q(1.0)
        );
        println!(
            "  actions : {same} notes sur {all} inchangées, {up} relevées, {} abaissées ; mains touchées {:.2} % ; meilleur, acceptable, erreur → {notes:?}",
            all - same - up,
            100.0 * touched.count() as f64 / rows.len() as f64
        );
        for r in flips.iter().take(12) {
            println!(
                "  {}",
                r.iter()
                    .map(|[a, b]| format!(
                        "{:.3}/{:.2} % → {:.3}/{:.2} %",
                        a[0],
                        a[1] * 100.0,
                        b[0],
                        b[1] * 100.0
                    ))
                    .collect::<Vec<_>>()
                    .join(" ; ")
            );
        }
    }
}

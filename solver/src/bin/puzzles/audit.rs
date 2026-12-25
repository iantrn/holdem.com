use crate::args::Args;
use crate::control::session;
use crate::files::{OUT, WORK, part};
use crate::flops::{COUNT, head, solve};
use crate::preflop::{IN_RANGE, tables};
use solver::deal::TYPES;
use solver::formats::learned;
use solver::puzzle::flop::{Spot, Table, decisions, write_head};
use solver::puzzle::grade::{Grade, SPREAD, grade, sure};
use solver::puzzle::lines;
use solver::puzzle::post::{RARE_SPOT, raises, rare};
use solver::puzzle::pre::{self, Book, Node};
use solver::puzzle::session::{COUNT as SCENES, name};
use solver::ring::Ring;
use solver::tree::Kind;
use solver::worth::{Equity, Worth};
use std::sync::Mutex;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::Instant;

/// Même question pour les flops des tables : chaque main qui pourrait être posée est notée deux fois. Le
/// premier calcul s'arrête vers cent tours, le second en fait `--tours`. `--suffixe` nomme les fichiers
/// gardés, relus au lancement suivant.
fn audit_flops(args: &Args, count: usize) {
    let only = args.text("--id");
    let list = lines::lines();
    let last = args.number("--rang", COUNT) - 1;
    let jobs: Vec<_> = (0..count)
        .flat_map(|k| list.iter().map(move |l| (l, lines::flops(l.id, COUNT)[last - 3 * k])))
        .filter(|(l, _)| only.as_ref().is_none_or(|x| l.id == x))
        .collect();
    let suffix = args.text("--suffixe").unwrap_or("long".into());
    let rounds = args.number("--tours", 1000) as u32;
    let next = AtomicUsize::new(0);
    let total = Mutex::new(Shift::default());
    std::thread::scope(|scope| {
        for _ in 0..args.number("--fils", 4) {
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
            let kinds: Vec<_> = moves.iter().map(|m| m.0).collect();
            let firm = |k: &usize| sure(loss(&a, *k), a.play[*k], raises(&kinds, k / n, 3));
            if !cells.iter().all(firm) || !cells.iter().any(|k| loss(&a, *k) >= SPREAD) {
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
fn audit_preflop(args: &Args) {
    let only = args.text("--id");
    let (times, threads) = (args.number("--fois", 10), args.number("--fils", 4));
    let (deals, most) = (args.number("--donnes", 64_000), args.number("--mains", 12));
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
pub fn run(args: &Args) {
    if args.has("--avant") {
        return audit_preflop(args);
    }
    if let Some(count) = args.text("--flops") {
        return audit_flops(args, count.parse().expect("--flops"));
    }
    let only = args.text("--scenario");
    let count = args.number("--graines", 100);
    let threads = args.number("--fils", 4);
    let times = args.number("--fois", 10) as u32;
    let from = args.number("--depuis", 1_000_000);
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

use crate::args::Args;
use crate::control::{Tally, session, try_seed};
use crate::files::write_whole;
use solver::puzzle::VERSION;
use solver::puzzle::session::{COUNT as SCENES, name};
use std::sync::Mutex;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::Instant;

const LOTS: &str = "target/puzzles/qualif";

const LOT: usize = 500;

/// Le contrôle, par lots écrits l'un après l'autre : une coupure ne perd que les lots en cours. Une ligne de
/// totaux, une par faute, puis graine, empreinte du texte et empreinte de la question.
pub fn qualify(args: &Args) {
    let only = args.text("--scenario");
    let count = args.number("--graines", 10_000);
    let whole = args.number("--mains", 10);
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
            (0..args.number("--fils", 4)).for_each(|_| {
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
pub fn balance(_: &Args) {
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

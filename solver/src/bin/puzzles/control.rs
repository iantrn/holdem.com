use crate::args::Args;
use crate::files::OUT;
use crate::lots::qualify;
use solver::puzzle::check::{Json, check};
use solver::puzzle::scene::LINES;
use solver::puzzle::session::{COUNT as SCENES, Session, name};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::Instant;

/// Session avec les tables réunies, comme dans l'application.
pub fn session() -> Session {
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
pub struct Tally {
    pub made: usize,
    /// Causes des graines sans puzzle, puis des tirages écartés.
    pub lost: [usize; 6],
    pub rejects: [usize; 6],
    pub steps: usize,
    pub ends: [usize; 3],
    pub faults: Vec<String>,
    /// Empreinte de chaque graine.
    pub prints: Vec<(u32, u64)>,
    /// Empreinte de la question seule : deux graines qui la partagent posent le même puzzle.
    pub keys: Vec<(u32, u64)>,
}

pub fn run(args: &Args) {
    if args.has("--lots") {
        return qualify(args);
    }
    let only = args.text("--scenario");
    let count = args.number("--graines", 10_000);
    let from = args.number("--depuis", 0);
    let threads = args.number("--fils", 4);
    let whole = args.number("--mains", 10);
    let print = args.has("--empreinte");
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
pub fn try_seed(session: &mut Session, scene: usize, seed: u32, whole: bool, t: &mut Tally) {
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

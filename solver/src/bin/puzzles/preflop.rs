use crate::args::Args;
use crate::files::WORK;
use crate::notes::{base, judge, unsure};
use solver::deal::TYPES;
use solver::formats::{configs, duels, learned};
use solver::puzzle::grade::SPREAD;
use solver::puzzle::scene::LINES;
use solver::ring::{Config, Ring};
use solver::table::Hand;
use solver::worth::{Choice, Equity, REALIZED, Worth, choices};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::Instant;

/// Valeurs par action dans un fichier de mesures.
pub const FIELDS: usize = 4 + REALIZED.len();

/// Tables préflop des puzzles, et donnes du second apprentissage, en millions.
pub fn tables() -> Vec<(Config, usize)> {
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
pub const SELDOM: f32 = 5e-4;

/// Décisions gardées par thème et par table.
pub const MOST: usize = 10;

/// Donnes au plus par main.
const DEALS: usize = 128_000;

/// Poids sous lequel une main n'est plus dans la range, en part de la plus présente.
pub const IN_RANGE: f32 = 0.05;

/// Table telle qu'elle est publiée (`second` à faux), ou rejouée avec un autre hasard et des mains qui
/// réalisent moins leur équité : ce qui change entre les deux n'est pas une réponse sûre.
pub fn trained(config: Config, millions: usize, second: bool) -> (Ring, solver::sampling::Trainer) {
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
pub fn learn(args: &Args) {
    std::fs::create_dir_all(WORK).unwrap();
    let only = args.text("--id");
    let mut jobs: Vec<(Config, usize, bool)> = tables()
        .into_iter()
        .filter(|(c, _)| only.as_ref().is_none_or(|x| *x == c.id))
        .flat_map(|(c, m)| [(c.clone(), m, false), (c, m, true)])
        .collect();
    jobs.sort_by_key(|(c, _, second)| *second || LINES.iter().all(|l| l.table != c.id));
    let next = AtomicUsize::new(0);
    let started = Instant::now();
    std::thread::scope(|s| {
        for _ in 0..args.number("--fils", 4) {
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
pub fn run(args: &Args) {
    std::fs::create_dir_all(WORK).unwrap();
    let only = args.text("--id");
    let threads = args.number("--fils", 4);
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

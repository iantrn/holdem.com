use crate::args::Args;
use crate::files::{OUT, WORK, write_whole};
use solver::three_way;
use std::sync::Mutex;
use std::sync::atomic::{AtomicUsize, Ordering};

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
pub fn run(args: &Args) {
    let threads = args.number("--fils", 4);
    if let Some(count) = args.text("--auditer") {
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
    let count = args.number("--nombre", 300);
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

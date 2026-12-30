use solver::{flop_value::Pricer, library::Entry, ring::Ring, showdowns::Showdowns, vector::Field};
fn main() {
    let a: Vec<String> = std::env::args().collect();
    let cards = Showdowns::load("target/resolutions/equites.bin", 1);
    let f3: Vec<&str> = a[1].split('-').collect();
    let format: &'static str = Box::leak(f3[0].to_string().into_boxed_str());
    let ring = Ring::new(
        Entry { format, players: f3[1].parse().unwrap(), bb: f3[2].parse().unwrap() }.config(),
    );
    let mut f = Field::new(&ring, &cards);
    if let Some(x) = a.get(3) {
        f.doubt = x.parse().unwrap();
    }
    let mut price = Pricer::new(None);
    let mut next = 0;
    let t = std::time::Instant::now();
    println!(
        "noeuds {} fins à deux {}",
        ring.tree.nodes.len(),
        ring.ends.iter().filter(|e| e.two()).count()
    );
    for k in 0..a[2].parse().unwrap() {
        for _ in 0..100 {
            f.iterate();
            if f.rounds >= next {
                f.settle();
                price.run(&mut f, 1e-6, 0.2);
                f.resume();
                next = f.rounds + (f.rounds / 30).max(3);
            }
        }
        f.settle();
        let time = t.elapsed().as_secs_f64();
        price.run(&mut f, 1e-6, 0.2);
        let g = f.gaps();
        println!(
            "{} {:.0} s : {}",
            (k + 1) * 100,
            time,
            g.iter().map(|x| format!("{:.3}+{:.4}", x[0], x[1])).collect::<Vec<_>>().join(" ")
        );
        f.resume();
    }
}

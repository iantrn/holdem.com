//! Encadre l'écart d'une table : `ecart <table> <flops>…`. Même stratégie, plusieurs tirages de flops ; la meilleure
//! réponse à l'un est évaluée sur l'autre.
use solver::{flop_value::Pricer, library::*, ring::Ring, showdowns::Showdowns, vector::Field};
fn main() {
    let a: Vec<String> = std::env::args().collect();
    let cards = Showdowns::load("target/resolutions/equites.bin", 1);
    let e = entries().into_iter().find(|e| e.id() == a[1]).unwrap();
    let ring = Ring::new(e.config());
    let mut f = Field::new(&ring, &cards);
    learn(&mut f, &mut Pricer::new(None), if e.players <= 3 { 1500 } else { 300 });
    let show = |x: &[f64]| x.iter().map(|v| format!("{v:.4}")).collect::<Vec<_>>().join(" ");
    f.gaps();
    println!("réseau seul : {}", show(&f.gaps().iter().map(|g| g[1]).collect::<Vec<_>>()));
    let mut reply = f.reply.clone();
    for (k, n) in a[2..].iter().enumerate() {
        let t = std::time::Instant::now();
        let mut p = Pricer::new(None);
        let (lines, flops, noise) = check(&mut f, &mut p, n.parse().unwrap(), 100 + k as u64, 4);
        let cross = f.against(&reply);
        let g: Vec<f64> = f.gaps().iter().map(|g| g[1]).collect();
        reply = f.reply.clone();
        println!("{lines} lignes, {flops} flops, {:.0} s, bruit {noise:.4}\n   écart   {}\n   croisé  {}", t.elapsed().as_secs_f64(), show(&g), show(&cross));
    }
}

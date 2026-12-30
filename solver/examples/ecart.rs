//! Encadre l'écart d'une table : `ecart <table> <flops>…`. Même stratégie, de plus en plus de flops :
//! l'encadrement doit se resserrer autour du même milieu.
use solver::{flop_value::Pricer, library::*, ring::Ring, showdowns::Showdowns, vector::Field};
fn main() {
    let a: Vec<String> = std::env::args().collect();
    let cards = Showdowns::load("target/resolutions/equites.bin", 1);
    let e = entries().into_iter().find(|e| e.id() == a[1]).unwrap();
    let ring = Ring::new(e.config());
    let mut f = Field::new(&ring, &cards);
    learn(&mut f, &mut Pricer::new(None), if e.players <= 3 { 1500 } else { 300 });
    let mut price = Pricer::new(None);
    for (k, n) in a[2..].iter().enumerate() {
        let t = std::time::Instant::now();
        let x = bounds(&mut f, &mut price, n.parse().unwrap(), 100 + k as u64, 4);
        println!(
            "{} lignes, {} flops, {:.0} s, bruit {:.4}, écart {:.4} à {:.4}",
            x.lines,
            x.flops,
            t.elapsed().as_secs_f64(),
            x.noise,
            x.gap[0],
            x.gap[1]
        );
    }
}

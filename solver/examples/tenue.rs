//! L'apprentissage a-t-il fini de bouger ? Réseau seul, sans flop mesuré : `tenue <table> <itérations>…`.
use solver::{
    deal::TYPES, flop_value::Pricer, library::*, ring::Ring, showdowns::Showdowns, vector::Field,
};
fn main() {
    let a: Vec<String> = std::env::args().collect();
    let cards = Showdowns::load("target/resolutions/equites.bin", 1);
    let e = entries().into_iter().find(|e| e.id() == a[1]).unwrap();
    let ring = Ring::new(e.config());
    for net in 0..2 {
        let mut f = Field::new(&ring, &cards);
        let mut price = Pricer::new(Some(net));
        for n in &a[2..] {
            learn(&mut f, &mut price, n.parse().unwrap());
            let part = |r: usize| {
                (0..TYPES).map(|t| f.play[r].0[t] * cards.combos.0[t]).sum::<f32>() / 1326.0
            };
            let first: Vec<f32> = (0..ring.moves[0].len()).map(part).collect();
            println!("réseau {net}, {} itérations : {first:.4?}", f.rounds);
            f.resume();
        }
    }
}

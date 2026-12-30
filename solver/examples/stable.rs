use solver::{
    flop_value::Pricer, library::*, ring::Ring, sampling::Node, showdowns::Showdowns, vector::Field,
};
fn main() {
    let a: Vec<String> = std::env::args().collect();
    let cards = Showdowns::load("target/resolutions/equites.bin", 1);
    for id in ["spin-3-15", "spin-2-15", "cash-2-100", "spin-3-25", "mtt-2-20"] {
        let e = entries().into_iter().find(|e| e.id() == id).unwrap();
        let ring = Ring::new(e.config());
        for d in &a[2..] {
            let mut l: Vec<Field> = (0..2)
                .map(|k| {
                    let mut f = Field::new(&ring, &cards);
                    f.doubt = d.parse().unwrap();
                    learn(&mut f, &mut Pricer::new(Some(k)), a[1].parse().unwrap());
                    f
                })
                .collect();
            let (x, y) = (l[0].play.clone(), l[1].play.clone());
            let (odds, drift) = compare(&l[0], &x, &y);
            let (mut s, mut w) = (0.0, 0.0);
            for (id, n) in ring.tree.nodes.iter().enumerate() {
                if matches!(n, Node::Act { .. }) && odds[id] >= 1e-3 {
                    s += odds[id] * drift[id];
                    w += odds[id];
                }
            }
            let g = l[0].gaps();
            println!(
                "{id} {d} écart entre réseaux {:.4}, gain {:.4}",
                s / w,
                g.iter().map(|x| x[1]).fold(0.0, f64::max)
            );
        }
    }
}

//! Stabilité et écart d'une table selon le nombre de flops : `derive <flops> <mesures> <table>…`.
use solver::{library::*, ring::Ring, showdowns::Showdowns, vector::Field};
fn main() {
    let a: Vec<String> = std::env::args().collect();
    let cards = Showdowns::load("target/resolutions/equites.bin", 1);
    for id in &a[3..] {
        let e = entries().into_iter().find(|e| e.id() == *id).unwrap();
        let ring = Ring::new(e.config());
        let mut f = Field::new(&ring, &cards);
        let rounds = match e.players {
            2 => [6000, 1600],
            3 => [3000, 800],
            _ => [450, 100],
        };
        let s = solve(
            &mut f,
            &Plan { rounds, turns: a[2].parse().unwrap(), flops: a[1].parse().unwrap(), seed: 5 },
            4,
        );
        let c = checks(&f, &s);
        println!(
            "{id} {} flops, {} lignes, {:.0} s : écart {:.4} ({:.4} à {:.4}), dérive {:.4}, bruit {:.4}",
            s.flops, s.lines, s.seconds, c.gap, s.gap[0], s.gap[1], c.drift, s.noise
        );
        let mut worst: Vec<_> = (0..s.odds.len())
            .filter(|i| s.odds[*i] >= 1e-3)
            .map(|i| (s.odds[i] * s.drift[i], s.odds[i], s.drift[i], i))
            .collect();
        worst.sort_by(|a, b| b.0.total_cmp(&a.0));
        for w in &worst[..worst.len().min(4)] {
            println!(
                "   nœud {} : proba {:.3}, dérive {:.3}, {:?}",
                w.3, w.1, w.2, ring.moves[w.3]
            );
        }
    }
}

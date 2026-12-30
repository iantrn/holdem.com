//! Où se perd l'écart d'une table : par place, puis par décision. `ou <flops> <itérations avant la première mesure> <après chacune> <table>…`
use solver::{
    flop_value::Pricer, library::*, ring::Ring, sampling::Node, showdowns::Showdowns, vector::Field,
};
fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let flops: usize = args[0].parse().unwrap();
    let rounds = [1, 2].map(|k| args[k].parse().unwrap());
    let turns = std::env::var("PASSES").map_or(5, |x| x.parse().unwrap());
    let cards = Showdowns::load("target/resolutions/equites.bin", 2);
    for id in &args[3..] {
        let e = entries().into_iter().find(|e| e.id() == *id).unwrap();
        let ring = Ring::new(e.config());
        let mut f = Field::new(&ring, &cards);
        let plan = Plan { rounds, turns, flops, seed: 7 };
        let done = solve(&mut f, &plan, 2);
        let c = checks(&f, &done);
        println!(
            "{id} {rounds:?} : écart {:.4} à {:.4}, stabilité {:.4}, as {:.4}, {} lignes, {:.0} s",
            done.gap[0], done.gap[1], c.drift, c.aces, done.lines, done.seconds
        );
        for k in 0..2 {
            if k == 1 {
                Pricer::new(None).run(&mut f, 1e-6, 0.2);
            }
            let gaps = f.gaps();
            println!(
                "{} : {:?}",
                ["toutes les mesures", "réseau seul"][k],
                gaps.iter().map(|g| format!("{:.4}", g[1])).collect::<Vec<_>>()
            );
            let mut list = vec![];
            let (gains, play) = (f.gains.clone(), f.play.clone());
            f.visit(1e-6, &mut |id, odds, reach| {
                let Node::Act { player, kids, .. } = &ring.tree.nodes[id] else { return };
                let at = f.at[id];
                let (mut lost, mut all, mut top) = (0.0, 0.0, (0.0, 0));
                for t in 0..169 {
                    let g = |a: usize| gains[at + a].0[t];
                    if !g(1).is_finite() {
                        continue;
                    }
                    let w = reach[*player].0[t] * cards.combos.0[t];
                    let best = (0..kids.len()).map(g).fold(f32::MIN, f32::max);
                    let mean: f32 = (0..kids.len()).map(|a| play[at + a].0[t] * g(a)).sum();
                    lost += w * (best - mean);
                    all += w;
                    if w * (best - mean) > top.0 {
                        top = (w * (best - mean), t);
                    }
                }
                list.push((odds * lost / all, id, *player, odds, top.1));
            });
            list.sort_by(|a, b| b.0.total_cmp(&a.0));
            for (lost, id, who, odds, t) in list.iter().take(8) {
                let at = f.at[*id];
                println!(
                    "  perd {lost:.4} nœud {id} place {who} proba {odds:.4} {:?} main {t} : {:?}",
                    ring.moves[*id],
                    (0..ring.moves[*id].len())
                        .map(|a| format!("{:.2}/{:.2}", play[at + a].0[*t], gains[at + a].0[*t]))
                        .collect::<Vec<_>>()
                );
            }
        }
    }
}

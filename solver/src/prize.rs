//! Valeur d'un tapis en tournoi : modèle de Malmuth-Harville (ICM) et primes d'élimination.

use crate::game::Game;
use crate::order::sort_by;
use crate::table::{MAX, Pot, Settlement, Setup};
use crate::tree::{Kind, Rake};

/// Primes gagnées en éliminant un joueur, dans la même unité que les prix.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Bounty {
    None,
    /// La prime entière va à celui qui élimine.
    Knockout,
    /// La moitié va à celui qui élimine, l'autre moitié s'ajoute à sa propre tête.
    Progressive,
}

/// Probabilité que `k` tapis donnés prennent les `k` premières places, puis gain espéré de chacun.
///
/// Un joueur finit premier avec une probabilité égale à sa part des jetons ; la place suivante se joue de
/// même entre ceux qui restent. `prizes[k]` : prix de la place `k + 1`. Rend aussi la probabilité de
/// finir premier.
pub fn icm(stacks: &[f64], prizes: &[f64]) -> (Vec<f64>, Vec<f64>) {
    let n = stacks.len();
    let total: f64 = stacks.iter().sum();
    let mut value = vec![0.0; n];
    let first: Vec<f64> =
        stacks.iter().map(|s| if total > 0.0 { s / total } else { 0.0 }).collect();
    // `reach[m]` : probabilité que les joueurs de `m` occupent exactement les premières places.
    let mut reach = vec![0.0; 1 << n];
    reach[0] = 1.0;
    for m in 0..(1usize << n) - 1 {
        let place = m.count_ones() as usize;
        if reach[m] == 0.0 || place >= prizes.len() {
            continue;
        }
        let left: f64 = (0..n).filter(|i| m >> i & 1 == 0).map(|i| stacks[i]).sum();
        if left <= 0.0 {
            continue;
        }
        for i in (0..n).filter(|i| m >> i & 1 == 0) {
            let p = reach[m] * stacks[i] / left;
            value[i] += p * prizes[place];
            reach[m | 1 << i] += p;
        }
    }
    (value, first)
}

/// Règle de gain d'un tournoi.
#[derive(Clone, Debug)]
pub struct Prizes {
    /// Prix des places restantes, du premier au dernier. Vide : seuls les jetons comptent.
    pub places: Vec<f64>,
    pub kind: Bounty,
    /// Prime sur la tête de chacun.
    pub heads: [f64; MAX],
}

impl Prizes {
    /// Valeur de chaque place à la fin d'un coup : prix espérés, primes gagnées et primes encore en jeu.
    pub fn after(&self, setup: &Setup, end: &Settlement, force: &[u32; MAX]) -> [f64; MAX] {
        let n = setup.players;
        let alive: Vec<usize> = (0..n).filter(|i| end.stacks[*i] > 0).collect();
        let mut out = [0.0; MAX];
        let mut heads = self.heads;
        for i in (0..n).filter(|i| end.stacks[*i] == 0) {
            let winners = hunters(end, force, i);
            for w in &winners {
                let part = self.heads[i] / winners.len() as f64;
                match self.kind {
                    Bounty::None => {}
                    Bounty::Knockout => out[*w] += part,
                    Bounty::Progressive => {
                        out[*w] += part / 2.0;
                        heads[*w] += part / 2.0;
                    }
                }
            }
        }
        // Les éliminés du même coup se classent selon leur tapis de départ, à égalité ils partagent.
        let mut busted: Vec<usize> = (0..n).filter(|i| end.stacks[*i] == 0).collect();
        sort_by(&mut busted, |i| -setup.stacks[*i] as f64);
        let prize = |place: usize| self.places.get(place).copied().unwrap_or(0.0);
        let mut place = alive.len();
        for group in busted.chunk_by(|a, b| setup.stacks[*a] == setup.stacks[*b]) {
            let sum: f64 = (0..group.len()).map(|k| prize(place + k)).sum();
            group.iter().for_each(|i| out[*i] += sum / group.len() as f64);
            place += group.len();
        }
        let stacks: Vec<f64> = alive.iter().map(|i| end.stacks[*i] as f64).collect();
        let (value, first) = icm(&stacks, &self.places[..alive.len().min(self.places.len())]);
        for (k, i) in alive.iter().enumerate() {
            out[*i] += value[k];
        }
        if self.kind != Bounty::None {
            // Une prime encore en jeu revient à son porteur s'il finit premier, sinon aux autres en proportion
            // de leurs jetons : au total, chacun en attend sa part de jetons.
            let pool: f64 = alive.iter().map(|i| heads[*i]).sum();
            alive.iter().zip(&first).for_each(|(i, f)| out[*i] += f * pool);
        }
        out
    }
}

/// Qui touche la prime de `loser` : les gagnants du dernier pot où il avait encore des jetons.
fn hunters(end: &Settlement, force: &[u32; MAX], loser: usize) -> Vec<usize> {
    let Some(pot) = end.pots.iter().rev().find(|p| p.eligible >> loser & 1 == 1) else {
        return vec![];
    };
    let inside = (0..MAX).filter(|i| pot.eligible >> i & 1 == 1);
    let best = inside.clone().map(|i| force[i]).max().unwrap_or(0);
    inside.filter(|i| force[*i] == best).collect()
}

/// Un coup à deux dans un tournoi : la table avant la donne, et les tapis au début du calcul.
pub struct Duel {
    pub setup: Setup,
    pub prizes: Prizes,
    pub stacks: [i64; MAX],
    /// Places des deux joueurs, celui qui parle le premier d'abord.
    pub seats: [usize; 2],
}

impl Duel {
    /// Valeurs des deux joueurs si `winner` gagne `amount` et que chacun a mis `both` depuis la racine.
    /// Sans gagnant, ils partagent.
    fn value(&self, winner: Option<usize>, both: i64, amount: i64, showdown: bool) -> [f64; 2] {
        let mut stacks = self.stacks;
        let mut force = [0; MAX];
        for (p, s) in self.seats.iter().enumerate() {
            stacks[*s] -= both;
            match winner {
                None => stacks[*s] += (amount + 1 - p as i64) / 2,
                Some(w) if w == p => {
                    stacks[*s] += amount;
                    force[*s] = 1;
                }
                _ => {}
            }
        }
        let inside = match winner {
            Some(w) if !showdown => &self.seats[w..=w],
            _ => &self.seats[..],
        };
        let eligible = inside.iter().fold(0, |m, s| m | 1 << s);
        let end =
            Settlement { pots: vec![Pot { amount, eligible }], returned: None, rake: 0, stacks };
        let all = self.prizes.after(&self.setup, &end, &force);
        self.seats.map(|s| all[s])
    }

    /// Ce que valent perdre, gagner et partager pour chacun, quand chacun a mis `both` : même échelle que `apply`.
    pub fn stakes(&self, pot: f32, both: f32, rake: Rake, showdown: bool) -> [[f32; 3]; 2] {
        let root = [0, 1].map(|w| self.value(Some(w), 0, pot as i64, false));
        let (lose, win) = ([root[1][0], root[0][1]], [root[0][0], root[1][1]]);
        let total = pot + 2.0 * both;
        let amount = (total - rake.on(total)) as i64;
        let by = [Some(0), Some(1), None].map(|w| self.value(w, both as i64, amount, showdown));
        [0, 1].map(|p| {
            let scale = pot as f64 / (win[p] - lose[p]).max(1e-12);
            [by[1 - p][p], by[p][p], by[2][p]].map(|v| ((v - lose[p]) * scale) as f32)
        })
    }

    /// Remplace les jetons par la valeur en tournoi aux fins de coup de `game`. Chaque joueur garde une
    /// échelle où gagner le pot de départ sans autre mise vaut ce pot : les écarts restent lisibles.
    pub fn apply(&self, game: &mut Game) {
        let ends = game.tree.nodes.iter().map(|node| {
            let showdown = match node.kind {
                Kind::Fold { .. } => false,
                Kind::Showdown => true,
                _ => return [[0.0; 3]; 2],
            };
            self.stakes(game.pot, node.put[0].min(node.put[1]), game.rake, showdown)
        });
        game.prizes = ends.collect();
    }
}

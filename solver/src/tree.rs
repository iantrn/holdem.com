//! Arbre de mises. Il ne dépend pas des cartes : chaque nœud sert pour tous les tableaux.

use crate::order::sort_by;
/// Tailles permises sur une rue, en part du pot. Vide : la mise n'est pas proposée.
#[derive(Clone, Debug, Default)]
pub struct Sizes {
    pub bets: Vec<f32>,
    pub raises: Vec<f32>,
    /// Ajoute toujours le tapis aux tailles proposées.
    pub all_in: bool,
}

#[derive(Clone, Debug)]
pub struct Betting {
    pub pot: f32,
    /// Tapis effectif restant.
    pub stack: f32,
    /// Plus petite mise permise.
    pub min_bet: f32,
    /// Tailles de chaque joueur, par rue : flop, turn, rivière.
    pub sizes: [[Sizes; 3]; 2],
    /// Mises et relances au plus par rue. Ensuite, seulement suivre ou se coucher.
    pub max_raises: u8,
    /// Au-delà de cette part du tapis, la mise devient tapis.
    pub all_in_from: f32,
    /// Permet au joueur hors de position de miser quand l'autre a pris l'initiative sur la rue d'avant.
    pub donk: bool,
    /// Dernier à avoir misé avant le début du calcul.
    pub leader: Option<usize>,
    pub rake: Rake,
}

/// Prélèvement sur le pot final : une part, avec un plafond.
#[derive(Clone, Copy, Default, Debug)]
pub struct Rake {
    pub rate: f32,
    pub cap: f32,
}
impl Rake {
    pub fn on(&self, pot: f32) -> f32 {
        (self.rate * pot).min(self.cap)
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Move {
    Fold,
    Check,
    Call,
    /// Mise ou relance, total engagé sur la rue.
    Bet(f32),
}

#[derive(Clone, Debug)]
pub enum Kind {
    Action {
        player: usize,
        moves: Vec<(Move, usize)>,
        /// Début des données du nœud dans le bloc de sa rue, en nombre d'actions × mains de chaque joueur.
        first: [usize; 2],
        /// Rang du nœud parmi les nœuds d'action de sa rue.
        index: usize,
    },
    /// Une carte tombe. `slot` : rang parmi les tirages de sa rue.
    Chance {
        child: usize,
        slot: usize,
    },
    Fold {
        loser: usize,
    },
    Showdown,
}

#[derive(Clone, Debug)]
pub struct Node {
    /// 0 flop, 1 turn, 2 rivière.
    pub street: usize,
    /// Jetons ajoutés par chaque joueur depuis la racine.
    pub put: [f32; 2],
    pub kind: Kind,
}

/// Mesure d'un bloc : ce qu'il faut réserver pour une rue et un tableau.
#[derive(Clone, Copy, Debug, Default)]
pub struct Shape {
    /// Couples nœud × action, par joueur : à multiplier par son nombre de mains.
    pub actions: [usize; 2],
    pub nodes: usize,
    pub slots: usize,
}

#[derive(Clone, Debug)]
pub struct Tree {
    pub nodes: Vec<Node>,
    pub shapes: [Shape; 3],
    pub depth: usize,
    pub max_moves: usize,
}

/// Au-delà, l'arbre ne tiendrait de toute façon pas en mémoire.
const MAX_NODES: usize = 400_000;

struct State {
    street: usize,
    put: [f32; 2],
    /// Engagé avant cette rue, identique pour les deux joueurs.
    before: f32,
    player: usize,
    raises: u8,
    /// Vrai si le joueur précédent a dit parole.
    checked: bool,
    /// Dernier à avoir misé : sur la rue d'avant, puis sur celle-ci.
    leader: Option<usize>,
}

impl Tree {
    pub fn new(b: &Betting, first_street: usize) -> Result<Tree, String> {
        let mut tree =
            Tree { nodes: vec![], shapes: [Shape::default(); 3], depth: 0, max_moves: 0 };
        let s = State {
            street: first_street,
            put: [0.0; 2],
            before: 0.0,
            player: 0,
            raises: 0,
            checked: false,
            leader: b.leader,
        };
        tree.add(b, s, 1)?;
        Ok(tree)
    }

    fn push(&mut self, street: usize, put: [f32; 2], kind: Kind) -> usize {
        self.nodes.push(Node { street, put, kind });
        self.nodes.len() - 1
    }

    /// Fin d'une rue : carte suivante, ou abattage à la rivière.
    fn close(&mut self, b: &Betting, s: &State, depth: usize) -> Result<usize, String> {
        self.depth = self.depth.max(depth);
        if s.street == 2 {
            return Ok(self.push(s.street, s.put, Kind::Showdown));
        }
        let slot = self.shapes[s.street].slots;
        self.shapes[s.street].slots += 1;
        let id = self.push(s.street, s.put, Kind::Chance { child: 0, slot });
        let next = State {
            street: s.street + 1,
            put: s.put,
            before: s.put[0],
            player: 0,
            raises: 0,
            checked: false,
            leader: if s.raises > 0 { s.leader } else { None },
        };
        // À tapis, plus aucune décision : les cartes tombent jusqu'à l'abattage.
        let target = if s.put[0] >= b.stack {
            self.close(b, &next, depth + 1)?
        } else {
            self.add(b, next, depth + 1)?
        };
        let Kind::Chance { child, .. } = &mut self.nodes[id].kind else { unreachable!() };
        *child = target;
        Ok(id)
    }

    fn add(&mut self, b: &Betting, s: State, depth: usize) -> Result<usize, String> {
        if self.nodes.len() > MAX_NODES {
            return Err("Arbre trop grand : retirez des tailles de mise.".into());
        }
        self.depth = self.depth.max(depth);
        let (me, other) = (s.player, 1 - s.player);
        let to_call = s.put[other] - s.put[me];
        let totals = self.totals(b, &s, to_call);
        // Rien à choisir : le nœud n'existe pas.
        if to_call == 0.0 && totals.is_empty() {
            if s.checked {
                return self.close(b, &s, depth);
            }
            return self.add(b, State { player: other, checked: true, ..s }, depth);
        }
        let id = self.push(s.street, s.put, Kind::Showdown);

        let mut moves = vec![];
        if to_call > 0.0 {
            moves.push((Move::Fold, self.push(s.street, s.put, Kind::Fold { loser: me })));
            let mut put = s.put;
            put[me] = put[other];
            let next = State { put, ..s };
            moves.push((Move::Call, self.close(b, &next, depth + 1)?));
        } else {
            let next = State { player: other, checked: true, ..s };
            let child = if s.checked {
                self.close(b, &next, depth + 1)?
            } else {
                self.add(b, next, depth + 1)?
            };
            moves.push((Move::Check, child));
        }
        for total in totals {
            let mut put = s.put;
            put[me] = s.before + total;
            let next = State {
                put,
                player: other,
                raises: s.raises + 1,
                checked: false,
                leader: Some(me),
                ..s
            };
            moves.push((Move::Bet(total), self.add(b, next, depth + 1)?));
        }

        self.max_moves = self.max_moves.max(moves.len());
        let shape = &mut self.shapes[s.street];
        let kind = Kind::Action { player: me, first: shape.actions, index: shape.nodes, moves };
        if let Kind::Action { moves, .. } = &kind {
            shape.actions[me] += moves.len();
        }
        shape.nodes += 1;
        self.nodes[id].kind = kind;
        Ok(id)
    }

    /// Totaux possibles sur la rue pour une mise ou une relance, du plus petit au plus grand.
    fn totals(&self, b: &Betting, s: &State, to_call: f32) -> Vec<f32> {
        let max = b.stack - s.before;
        let facing = s.put[1 - s.player] - s.before;
        if facing >= max || s.raises >= b.max_raises {
            return vec![];
        }
        let lead = s.player == 0 && to_call == 0.0;
        if lead && !b.donk && s.leader == Some(1) {
            return vec![];
        }
        let sizes = &b.sizes[s.player][s.street];
        let pot = b.pot + s.put[0] + s.put[1] + to_call;
        let min = if to_call > 0.0 { facing + to_call } else { b.min_bet };
        let list = if to_call > 0.0 { &sizes.raises } else { &sizes.bets };
        let mut out: Vec<f32> = list
            .iter()
            .map(|f| {
                let to = (facing + f * pot).round().max(min);
                if to >= b.all_in_from * max { max } else { to }
            })
            .collect();
        if sizes.all_in && !(list.is_empty() && to_call == 0.0) {
            out.push(max);
        }
        sort_by(&mut out, |x| *x as f64);
        out.dedup();
        out
    }
}

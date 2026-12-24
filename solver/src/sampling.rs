//! MCCFR à échantillonnage externe, pour deux joueurs ou plus (Lanctot, Waugh, Zinkevich et Bowling, 2009) :
//! les cartes et les actions adverses sont tirées au sort, toutes celles du joueur calculé sont essayées.
//!
//! À plus de deux joueurs, rien ne garantit que la moyenne approche un équilibre.

pub const MOVES: usize = 8;

#[derive(Clone, Debug)]
pub enum Node {
    Act {
        player: usize,
        kids: Vec<u32>,
        /// Début des cases du nœud : une ligne d'actions par groupe de mains.
        first: usize,
    },
    /// Fin de coup, avec son rang parmi les fins.
    End(usize),
}

/// Arbre public. Les données de `Act` se suivent dans l'ordre d'ajout.
#[derive(Clone, Debug, Default)]
pub struct Tree {
    pub nodes: Vec<Node>,
    pub cells: usize,
    pub ends: usize,
}

impl Tree {
    /// Ajoute une décision. Ses suites se remplissent ensuite avec `link`.
    pub fn act(&mut self, player: usize, moves: usize, groups: usize) -> usize {
        assert!(moves <= MOVES);
        self.nodes.push(Node::Act { player, kids: vec![0; moves], first: self.cells });
        self.cells += moves * groups;
        self.nodes.len() - 1
    }
    pub fn end(&mut self) -> usize {
        self.nodes.push(Node::End(self.ends));
        self.ends += 1;
        self.nodes.len() - 1
    }
    pub fn link(&mut self, from: usize, a: usize, to: usize) {
        if let Node::Act { kids, .. } = &mut self.nodes[from] {
            kids[a] = to as u32;
        }
    }
}

/// Une donne : ce que chacun voit, et ce que rapporte chaque fin de coup.
pub trait Deal {
    fn group(&self, node: usize, player: usize) -> usize;
    fn payoff(&self, end: usize, player: usize) -> f32;
}

/// Générateur xorshift64*, rejouable.
#[derive(Clone, Copy, Debug)]
pub struct Rng(pub u64);
impl Rng {
    pub fn new(seed: u64) -> Rng {
        // Une graine nulle bloquerait la suite.
        Rng(seed.wrapping_mul(0x9E37_79B9_7F4A_7C15) | 1)
    }
    pub fn word(&mut self) -> u32 {
        self.0 ^= self.0 >> 12;
        self.0 ^= self.0 << 25;
        self.0 ^= self.0 >> 27;
        (self.0.wrapping_mul(0x2545_F491_4F6C_DD1D) >> 32) as u32
    }
    /// Entier de 0 à `n - 1`.
    pub fn below(&mut self, n: usize) -> usize {
        ((self.word() as u64 * n as u64) >> 32) as usize
    }
    pub fn unit(&mut self) -> f32 {
        (self.word() >> 8) as f32 / (1 << 24) as f32
    }
}

pub struct Trainer {
    pub players: usize,
    pub regret: Vec<f32>,
    pub average: Vec<f32>,
    /// Part d'actions au hasard chez les adversaires tirés au sort.
    pub tremble: f32,
    pub rng: Rng,
}

/// Part de chaque action selon les regrets positifs, ou parts égales.
pub fn matching(regret: &[f32], out: &mut [f32]) {
    let total: f32 = regret.iter().map(|r| r.max(0.0)).sum();
    let even = 1.0 / regret.len() as f32;
    for (o, r) in out.iter_mut().zip(regret) {
        *o = if total > 0.0 { r.max(0.0) / total } else { even };
    }
}

impl Trainer {
    pub fn new(tree: &Tree, players: usize, seed: u64) -> Trainer {
        Trainer {
            players,
            regret: vec![0.0; tree.cells],
            average: vec![0.0; tree.cells],
            tremble: 0.0,
            rng: Rng::new(seed),
        }
    }

    /// Une donne, apprise tour à tour par chaque joueur de `who`.
    pub fn learn(&mut self, tree: &Tree, deal: &impl Deal, who: impl Iterator<Item = usize>) {
        for player in who {
            self.walk(tree, deal, 0, player);
        }
    }

    fn walk(&mut self, tree: &Tree, deal: &impl Deal, id: usize, me: usize) -> f32 {
        match &tree.nodes[id] {
            Node::End(e) => deal.payoff(*e, me),
            Node::Act { player, kids, first } => {
                let n = kids.len();
                let at = first + deal.group(id, *player) * n;
                let mut play = [0.0; MOVES];
                matching(&self.regret[at..at + n], &mut play[..n]);
                if *player == me {
                    let mut gains = [0.0; MOVES];
                    let mut mean = 0.0;
                    for a in 0..n {
                        gains[a] = self.walk(tree, deal, kids[a] as usize, me);
                        mean += play[a] * gains[a];
                    }
                    for (r, g) in self.regret[at..at + n].iter_mut().zip(gains) {
                        *r += g - mean;
                    }
                    mean
                } else {
                    // La moyenne d'un joueur s'apprend pendant le tour de celui qui le précède : à deux, c'est
                    // la règle habituelle ; à plus, chacun n'est compté qu'une fois par donne.
                    if *player == (me + 1) % self.players {
                        let sums = &mut self.average[at..at + n];
                        sums.iter_mut().zip(play).for_each(|(s, p)| *s += p);
                    }
                    if self.tremble > 0.0 && self.rng.unit() < self.tremble {
                        let a = self.rng.below(n);
                        return self.walk(tree, deal, kids[a] as usize, me);
                    }
                    let mut x = self.rng.unit();
                    let mut a = 0;
                    while a + 1 < n && x >= play[a] {
                        x -= play[a];
                        a += 1;
                    }
                    self.walk(tree, deal, kids[a] as usize, me)
                }
            }
        }
    }

    /// Apprend à battre les moyennes de `others`, qui ne changent plus : la meilleure réponse de `me`.
    pub fn answer(
        &mut self,
        tree: &Tree,
        deal: &impl Deal,
        id: usize,
        me: usize,
        others: &Trainer,
    ) -> f32 {
        let Node::Act { player, kids, first } = &tree.nodes[id] else {
            let Node::End(e) = tree.nodes[id] else { unreachable!() };
            return deal.payoff(e, me);
        };
        let n = kids.len();
        let at = first + deal.group(id, *player) * n;
        let mut play = [0.0; MOVES];
        if *player != me {
            matching(&others.average[at..at + n], &mut play[..n]);
            let mut x = self.rng.unit();
            let mut a = 0;
            while a + 1 < n && x >= play[a] {
                x -= play[a];
                a += 1;
            }
            return self.answer(tree, deal, kids[a] as usize, me, others);
        }
        matching(&self.regret[at..at + n], &mut play[..n]);
        let mut gains = [0.0; MOVES];
        let mut mean = 0.0;
        for a in 0..n {
            gains[a] = self.answer(tree, deal, kids[a] as usize, me, others);
            mean += play[a] * gains[a];
        }
        for a in 0..n {
            self.regret[at + a] += gains[a] - mean;
            self.average[at + a] += play[a];
        }
        mean
    }

    /// Oublie une part du passé : les premières itérations pèsent moins.
    pub fn discount(&mut self, regret: f32, average: f32) {
        self.regret.iter_mut().for_each(|r| *r *= regret);
        self.average.iter_mut().for_each(|s| *s *= average);
    }

    /// Stratégie moyenne d'un groupe de mains à un nœud.
    pub fn strategy(&self, tree: &Tree, id: usize, group: usize) -> Vec<f32> {
        let Node::Act { kids, first, .. } = &tree.nodes[id] else { return vec![] };
        let n = kids.len();
        let mut out = vec![0.0; n];
        matching(&self.average[first + group * n..][..n], &mut out);
        out
    }
}

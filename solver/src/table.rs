//! Règles d'une main de No-Limit Hold'em, de 2 à 9 joueurs : mises forcées, tour de parole, relances,
//! pots annexes, prélèvement. Les montants sont entiers ; les cartes n'interviennent qu'au partage.

use crate::order::sort_by;
pub const MAX: usize = 9;

/// Données de départ. Un joueur est désigné par sa place, dans le sens du jeu.
#[derive(Clone, Copy, Debug)]
pub struct Setup {
    pub players: usize,
    pub button: usize,
    pub stacks: [i64; MAX],
    pub small: i64,
    pub big: i64,
    /// Ante payée par chacun.
    pub ante: i64,
    /// Ante de toute la table, payée par la grosse blinde.
    pub big_ante: i64,
    /// Straddles posés par les places qui suivent la grosse blinde, 0 : aucun.
    pub straddles: [i64; MAX],
    /// Argent déjà au milieu, que personne ne reprend.
    pub dead: i64,
    /// Plus petite unité partageable.
    pub chip: i64,
    pub rake: TableRake,
}

#[derive(Clone, Copy, Debug, Default)]
pub struct TableRake {
    pub rate: f64,
    pub cap: i64,
    /// Rien n'est prélevé sur un coup qui finit avant le flop.
    pub no_flop_no_drop: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Act {
    Fold,
    Check,
    Call,
    /// Mise ou relance : total engagé sur la rue.
    To(i64),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Phase {
    /// `seat` doit parler.
    Betting,
    /// La rue est finie : la suivante attend ses cartes.
    Deal,
    /// Plus aucune décision, les cartes tombent jusqu'à l'abattage.
    Runout,
    Showdown,
    /// Tous les autres sont couchés.
    Won,
}

/// Ce que peut faire la place qui parle.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Legal {
    pub fold: bool,
    pub check: bool,
    /// Jetons à ajouter pour suivre, 0 si rien à suivre.
    pub call: i64,
    /// Bornes du total d'une mise ou d'une relance. Sous la borne basse complète, seul le tapis est permis.
    pub raise: Option<(i64, i64)>,
}

#[derive(Clone, Copy, Debug)]
pub struct Hand {
    pub setup: Setup,
    /// 0 préflop, 1 flop, 2 turn, 3 rivière.
    pub street: usize,
    pub phase: Phase,
    pub to_act: usize,
    pub stacks: [i64; MAX],
    /// Engagé sur la rue.
    pub bets: [i64; MAX],
    /// Engagé depuis le début, antes comprises, hors argent mort.
    pub put: [i64; MAX],
    pub folded: [bool; MAX],
    /// Mise à égaler.
    pub current: i64,
    /// Dernière mise ou relance complète : la plus petite relance permise.
    pub step: i64,
    /// Mise en cours quand la place a parlé pour la dernière fois, -1 si elle n'a pas encore parlé.
    pub acted: [i64; MAX],
    pub dead: i64,
    /// Mises et relances de la rue, blindes non comprises.
    pub raises: usize,
    /// Dernière place à avoir misé ou relancé.
    pub leader: Option<usize>,
}

/// Un pot et les places qui peuvent le gagner (un bit par place).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Pot {
    pub amount: i64,
    pub eligible: u16,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Settlement {
    pub pots: Vec<Pot>,
    /// Part de mise que personne n'a suivie, rendue à sa place.
    pub returned: Option<(usize, i64)>,
    pub rake: i64,
    /// Tapis de chacun après partage.
    pub stacks: [i64; MAX],
}

impl Setup {
    /// Mises égales pour tous, sans ante ni prélèvement.
    pub fn even(players: usize, stack: i64, small: i64, big: i64) -> Setup {
        let mut stacks = [0; MAX];
        stacks[..players].fill(stack);
        Setup {
            players,
            button: 0,
            stacks,
            small,
            big,
            ante: 0,
            big_ante: 0,
            straddles: [0; MAX],
            dead: 0,
            chip: 1,
            rake: TableRake::default(),
        }
    }

    /// Place située `n` rangs après le bouton.
    pub fn seat(&self, n: usize) -> usize {
        (self.button + n) % self.players
    }

    /// Places des blindes : à deux, le bouton poste la petite.
    pub fn blinds(&self) -> [usize; 2] {
        if self.players == 2 { [self.seat(0), self.seat(1)] } else { [self.seat(1), self.seat(2)] }
    }

    fn check(&self) -> Result<(), &'static str> {
        const LIMIT: i64 = 1 << 40;
        if !(2..=MAX).contains(&self.players) {
            return Err("Il faut de 2 à 9 joueurs.");
        }
        if self.button >= self.players {
            return Err("Bouton hors de la table.");
        }
        if self.stacks[..self.players].iter().any(|s| *s <= 0 || *s > LIMIT) {
            return Err("Chaque joueur doit avoir un tapis positif.");
        }
        if self.big <= 0 || self.big > LIMIT || self.small < 0 || self.small > self.big {
            return Err("Blindes invalides.");
        }
        if [self.ante, self.big_ante, self.dead].iter().any(|x| *x < 0 || *x > LIMIT) {
            return Err("Ante ou argent mort invalide.");
        }
        if self.chip <= 0 || !(0.0..=1.0).contains(&self.rake.rate) || self.rake.cap < 0 {
            return Err("Jeton ou prélèvement invalide.");
        }
        let mut level = self.big;
        let mut over = false;
        for (i, s) in self.straddles.iter().enumerate() {
            if *s == 0 {
                over = true;
                continue;
            }
            // Le dernier straddle ne peut pas revenir sur une blinde.
            if over || self.players == 2 || i + 3 > self.players || *s < 2 * level || *s > LIMIT {
                return Err("Straddle invalide : chacun double au moins la mise précédente.");
            }
            level = *s;
        }
        Ok(())
    }
}

impl Hand {
    pub fn new(setup: Setup) -> Result<Hand, &'static str> {
        setup.check()?;
        let n = setup.players;
        let mut h = Hand {
            setup,
            street: 0,
            phase: Phase::Betting,
            to_act: 0,
            stacks: setup.stacks,
            bets: [0; MAX],
            put: [0; MAX],
            folded: [false; MAX],
            current: setup.big,
            step: setup.big,
            acted: [-1; MAX],
            dead: setup.dead,
            raises: 0,
            leader: None,
        };
        for i in 0..n {
            let x = setup.ante.min(h.stacks[i]);
            h.stacks[i] -= x;
            h.put[i] += x;
        }
        let [small, big] = setup.blinds();
        h.post(small, setup.small);
        // La blinde passe avant l'ante de table : elle seule se compare aux mises adverses.
        h.post(big, setup.big);
        let x = setup.big_ante.min(h.stacks[big]);
        h.stacks[big] -= x;
        h.dead += x;
        let mut last = big;
        for s in setup.straddles.into_iter().take_while(|s| *s > 0) {
            last = (last + 1) % n;
            h.post(last, s);
            h.current = s;
            h.step = s;
        }
        h.advance(last);
        Ok(h)
    }

    fn post(&mut self, seat: usize, amount: i64) {
        let x = amount.min(self.stacks[seat]);
        self.stacks[seat] -= x;
        self.bets[seat] += x;
        self.put[seat] += x;
    }

    pub fn pot(&self) -> i64 {
        self.put.iter().sum::<i64>() + self.dead
    }

    /// Places encore dans le coup.
    pub fn alive(&self) -> impl Iterator<Item = usize> + Clone + '_ {
        (0..self.setup.players).filter(|i| !self.folded[*i])
    }

    /// Plus grande mise adverse encore en jeu : au-delà, personne ne peut suivre.
    fn facing(&self, seat: usize) -> i64 {
        let others = self.alive().filter(|i| *i != seat);
        // Une blinde posée à tapis court ne réduit pas la mise à égaler tant que quelqu'un peut encore parler.
        if others.clone().any(|i| self.stacks[i] > 0) {
            self.current
        } else {
            others.map(|i| self.bets[i]).max().unwrap_or(0)
        }
    }

    fn must_act(&self, seat: usize) -> bool {
        if self.folded[seat] || self.stacks[seat] == 0 {
            return false;
        }
        let owes = self.bets[seat] < self.facing(seat);
        let rival = self.alive().any(|i| i != seat && self.stacks[i] > 0);
        owes || (self.acted[seat] < 0 && rival)
    }

    /// Donne la parole à la première place concernée après `from`, ou ferme la rue.
    fn advance(&mut self, from: usize) {
        let n = self.setup.players;
        if self.alive().count() == 1 {
            self.phase = Phase::Won;
            return;
        }
        for k in 1..=n {
            let seat = (from + k) % n;
            if self.must_act(seat) {
                self.to_act = seat;
                self.phase = Phase::Betting;
                return;
            }
        }
        self.phase = if self.street == 3 {
            Phase::Showdown
        } else if self.alive().filter(|i| self.stacks[*i] > 0).count() < 2 {
            Phase::Runout
        } else {
            Phase::Deal
        };
    }

    /// Passe à la rue suivante, une fois ses cartes posées.
    pub fn next_street(&mut self) -> Result<(), &'static str> {
        if self.phase != Phase::Deal {
            return Err("La rue n'est pas finie.");
        }
        self.street += 1;
        self.bets = [0; MAX];
        self.current = 0;
        self.step = self.setup.big;
        self.acted = [-1; MAX];
        self.raises = 0;
        self.advance(self.setup.button);
        Ok(())
    }

    pub fn legal(&self) -> Option<Legal> {
        if self.phase != Phase::Betting {
            return None;
        }
        let seat = self.to_act;
        let stack = self.stacks[seat];
        let owed = (self.facing(seat) - self.bets[seat]).max(0);
        let all_in = self.bets[seat] + stack;
        let rival = self.alive().any(|i| i != seat && self.stacks[i] > 0);
        // Un tapis incomplet ne rouvre pas les relances. Plusieurs, s'ils ajoutent ensemble une relance
        // complète depuis la dernière parole de la place, les rouvrent.
        let open = self.acted[seat] < 0 || self.current - self.acted[seat] >= self.step;
        let raise = (rival && open && all_in > self.current)
            .then(|| ((self.current + self.step).min(all_in), all_in));
        Some(Legal { fold: owed > 0, check: owed == 0, call: owed.min(stack), raise })
    }

    pub fn act(&mut self, act: Act) -> Result<(), &'static str> {
        let legal = self.legal().ok_or("Personne n'a la parole.")?;
        let seat = self.to_act;
        match act {
            Act::Fold if legal.fold => self.folded[seat] = true,
            Act::Check if legal.check => {}
            Act::Call if legal.call > 0 => self.post(seat, legal.call),
            Act::To(to) => {
                let (low, high) = legal.raise.ok_or("Relance interdite ici.")?;
                if to < low || to > high {
                    return Err("Montant hors limites.");
                }
                self.post(seat, to - self.bets[seat]);
                let by = to - self.current;
                if by >= self.step {
                    self.step = by;
                }
                self.current = to;
                self.raises += 1;
                self.leader = Some(seat);
            }
            _ => return Err("Action interdite ici."),
        }
        self.acted[seat] = self.current;
        self.advance(seat);
        Ok(())
    }

    /// Pots séparés, après retour de la mise non suivie, et prélèvement par pot.
    pub fn pots(&self) -> (Vec<Pot>, Option<(usize, i64)>, i64) {
        let n = self.setup.players;
        let mut put = self.put;
        let mut returned = None;
        let top = (0..n).max_by_key(|i| put[*i]).unwrap();
        let second = (0..n).filter(|i| *i != top).map(|i| put[i]).max().unwrap();
        if put[top] > second && !self.folded[top] {
            returned = Some((top, put[top] - second));
            put[top] = second;
        }
        let mut levels: Vec<i64> = self.alive().map(|i| put[i]).collect();
        sort_by(&mut levels, |x| *x as f64);
        levels.dedup();
        let mut pots: Vec<Pot> = vec![];
        let mut below = 0;
        for (k, level) in levels.iter().enumerate() {
            // Un joueur couché peut avoir mis plus que le dernier niveau : le dernier pot prend le reste.
            let cap = if k + 1 == levels.len() { i64::MAX } else { *level };
            let mut amount: i64 = put[..n].iter().map(|x| (x.min(&cap) - below).max(0)).sum();
            if k == 0 {
                amount += self.dead;
            }
            let eligible = self.alive().filter(|i| put[*i] >= *level).fold(0u16, |m, i| m | 1 << i);
            if amount > 0 {
                pots.push(Pot { amount, eligible });
            }
            below = *level;
        }
        let total: i64 = pots.iter().map(|p| p.amount).sum();
        let r = &self.setup.rake;
        let rake = if self.street == 0 && r.no_flop_no_drop && self.phase == Phase::Won {
            0
        } else {
            let x = (total as f64 * r.rate + 1e-9).floor() as i64;
            x.min(r.cap) / self.setup.chip * self.setup.chip
        };
        // Chaque pot paie sa part ; l'arrondi revient au pot principal.
        let mut left = rake;
        for p in pots.iter_mut().skip(1).rev() {
            let x = (rake as i128 * p.amount as i128 / total as i128) as i64;
            p.amount -= x;
            left -= x;
        }
        if let Some(p) = pots.first_mut() {
            p.amount -= left;
        }
        (pots, returned, rake)
    }

    /// Partage final. `force` : valeur de chaque main, plus grande = plus forte, ignorée si un seul reste.
    pub fn settle(&self, force: &[u32; MAX]) -> Result<Settlement, &'static str> {
        if matches!(self.phase, Phase::Betting | Phase::Deal) {
            return Err("Le coup n'est pas fini.");
        }
        let (pots, returned, rake) = self.pots();
        let mut stacks = self.stacks;
        if let Some((seat, x)) = returned {
            stacks[seat] += x;
        }
        for p in &pots {
            split(&self.setup, p, force, &mut stacks);
        }
        Ok(Settlement { pots, returned, rake, stacks })
    }
}

/// Partage un pot entre les meilleures mains. Les jetons impairs vont, un par un, aux premières places à
/// gauche du bouton.
pub fn split(setup: &Setup, pot: &Pot, force: &[u32; MAX], stacks: &mut [i64; MAX]) {
    let inside = |i: usize| pot.eligible >> i & 1 == 1;
    let best = (0..setup.players).filter(|i| inside(*i)).map(|i| force[i]).max().unwrap_or(0);
    let winner = |i: usize| inside(i) && force[i] == best;
    let count = (0..setup.players).filter(|i| winner(*i)).count() as i64;
    if count == 0 {
        return;
    }
    let share = pot.amount / setup.chip / count * setup.chip;
    let mut left = pot.amount - share * count;
    for k in 1..=setup.players {
        let i = setup.seat(k);
        if winner(i) {
            let extra = left.min(setup.chip);
            stacks[i] += share + extra;
            left -= extra;
        }
    }
}

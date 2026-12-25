//! Attaque des règles par une référence écrite à part : elle relit tout le coup depuis le début à chaque
//! question et partage les pots jeton par jeton. Lente, mais sans rien reprendre de `solver::table`.

use solver::prize::{Bounty, Prizes, icm};
use solver::table::{Act, Hand, MAX, Phase, Setup, TableRake};

fn random(seed: &mut u64) -> usize {
    *seed ^= *seed << 13;
    *seed ^= *seed >> 7;
    *seed ^= *seed << 17;
    (*seed >> 11) as usize
}

/// Ce que la référence sait d'un coup : les mises forcées et la liste des actions, rue par rue.
struct Slow {
    s: Setup,
    streets: Vec<Vec<(usize, Act)>>,
}

/// État de la rue en cours, refait à neuf.
#[derive(Debug)]
struct Seen {
    stacks: Vec<i64>,
    /// Engagé sur la rue, puis depuis le début.
    bets: Vec<i64>,
    put: Vec<i64>,
    dead: i64,
    folded: Vec<bool>,
    level: i64,
    /// Dernière mise ou relance complète.
    full: i64,
    /// Niveau de la mise à la dernière parole de chacun.
    heard: Vec<Option<i64>>,
    last: usize,
}

impl Slow {
    fn see(&self) -> Seen {
        let (s, n) = (&self.s, self.s.players);
        let mut x = Seen {
            stacks: s.stacks[..n].to_vec(),
            bets: vec![0; n],
            put: vec![0; n],
            dead: s.dead,
            folded: vec![false; n],
            level: s.big,
            full: s.big,
            heard: vec![None; n],
            last: 0,
        };
        for i in 0..n {
            let a = s.ante.min(x.stacks[i]);
            x.stacks[i] -= a;
            x.put[i] += a;
        }
        // À deux, le bouton est la petite blinde ; sinon les deux places qui le suivent paient.
        let small = if n == 2 { s.button } else { (s.button + 1) % n };
        let big = (small + 1) % n;
        let mut forced = vec![(small, s.small), (big, s.big)];
        let mut at = big;
        for bet in s.straddles.iter().filter(|b| **b > 0) {
            at = (at + 1) % n;
            forced.push((at, *bet));
            (x.level, x.full) = (*bet, *bet);
        }
        for (k, (i, amount)) in forced.into_iter().enumerate() {
            let paid = amount.min(x.stacks[i]);
            x.stacks[i] -= paid;
            x.bets[i] += paid;
            x.put[i] += paid;
            if k == 1 {
                let table = s.big_ante.min(x.stacks[i]);
                x.stacks[i] -= table;
                x.dead += table;
            }
        }
        x.last = at;
        for (street, acts) in self.streets.iter().enumerate() {
            if street > 0 {
                x.bets.fill(0);
                x.heard.fill(None);
                (x.level, x.full, x.last) = (0, s.big, s.button);
            }
            for (seat, act) in acts {
                let to = match act {
                    Act::Fold => {
                        x.folded[*seat] = true;
                        x.bets[*seat]
                    }
                    Act::Check => x.bets[*seat],
                    Act::Call => x.wanted(*seat).min(x.bets[*seat] + x.stacks[*seat]),
                    Act::To(to) => {
                        if to - x.level >= x.full {
                            x.full = to - x.level;
                        }
                        x.level = *to;
                        *to
                    }
                };
                let paid = to - x.bets[*seat];
                x.stacks[*seat] -= paid;
                x.bets[*seat] = to;
                x.put[*seat] += paid;
                x.heard[*seat] = Some(x.level);
                x.last = *seat;
            }
        }
        x
    }
}

impl Seen {
    fn inside(&self) -> Vec<usize> {
        (0..self.stacks.len()).filter(|i| !self.folded[*i]).collect()
    }
    fn can_answer(&self, seat: usize) -> bool {
        self.inside().iter().any(|i| *i != seat && self.stacks[*i] > 0)
    }
    /// Total à atteindre pour rester. Contre des adversaires tous à tapis, leur plus grosse mise suffit.
    fn wanted(&self, seat: usize) -> i64 {
        if self.can_answer(seat) {
            return self.level;
        }
        let most = self.inside().into_iter().filter(|i| *i != seat).map(|i| self.bets[i]).max();
        most.unwrap_or(0).max(self.bets[seat])
    }
    /// Place qui doit parler.
    fn speaker(&self) -> Option<usize> {
        let n = self.stacks.len();
        if self.inside().len() < 2 {
            return None;
        }
        (1..=n).map(|k| (self.last + k) % n).find(|i| {
            !self.folded[*i]
                && self.stacks[*i] > 0
                && (self.bets[*i] < self.wanted(*i)
                    || self.heard[*i].is_none() && self.can_answer(*i))
        })
    }
    /// À suivre, puis plus petite et plus grande relance.
    fn legal(&self, seat: usize) -> (i64, Option<(i64, i64)>) {
        let owed = (self.wanted(seat) - self.bets[seat]).min(self.stacks[seat]);
        let most = self.bets[seat] + self.stacks[seat];
        // Une place qui a déjà parlé ne relance que si la mise a monté, depuis, d'une relance complète.
        let open = self.heard[seat].is_none_or(|then| self.level - then >= self.full);
        let raise = open && self.can_answer(seat) && most > self.level;
        (owed, raise.then(|| ((self.level + self.full).min(most), most)))
    }
    /// Partage jeton par jeton : le jeton `k` de chacun va dans le pot de ceux qui en ont mis `k`.
    fn share(&self, s: &Setup, force: &[u32; MAX]) -> Vec<i64> {
        let n = self.stacks.len();
        let mut out = self.stacks.clone();
        // Jetons d'un même groupe de prétendants : un seul pot, donc un seul reste à répartir.
        let mut pots: Vec<(Vec<usize>, i64)> = vec![];
        let top = *self.put.iter().max().unwrap();
        for chip in 0..top {
            let payers: Vec<usize> = (0..n).filter(|i| self.put[*i] > chip).collect();
            let able: Vec<usize> = payers.iter().copied().filter(|i| !self.folded[*i]).collect();
            if able.is_empty() {
                // Au-dessus de tous ceux qui restent : l'argent d'un joueur couché rejoint le dernier pot.
                pots.last_mut().unwrap().1 += payers.len() as i64;
            } else if payers.len() == 1 {
                out[able[0]] += 1;
            } else if pots.last().is_some_and(|p| p.0 == able) {
                pots.last_mut().unwrap().1 += payers.len() as i64;
            } else {
                pots.push((able, payers.len() as i64));
            }
        }
        if pots.is_empty() {
            pots.push((self.inside(), 0));
        }
        pots[0].1 += self.dead;
        for (able, amount) in pots {
            let best = able.iter().map(|i| force[*i]).max().unwrap();
            let mut order: Vec<usize> = (1..=n).map(|k| (s.button + k) % n).collect();
            order.retain(|i| able.contains(i) && force[*i] == best);
            for k in 0..amount {
                out[order[k as usize % order.len()]] += 1;
            }
        }
        out
    }
}

fn deal(seed: &mut u64) -> Setup {
    let n = 2 + random(seed) % 8;
    let mut s = Setup::even(n, 1, 5, 10);
    // Tapis souvent courts et proches : c'est là que naissent les relances incomplètes.
    let most = [25, 60, 150, 400][random(seed) % 4];
    s.stacks[..n].iter_mut().for_each(|x| *x = 1 + (random(seed) % most) as i64);
    s.button = random(seed) % n;
    s.ante = [0, 0, 1, 3][random(seed) % 4];
    s.big_ante = [0, 0, 10][random(seed) % 3];
    s.dead = [0, 0, 7][random(seed) % 3];
    if n > 3 && random(seed).is_multiple_of(4) {
        s.straddles[0] = 20;
        if n > 4 && random(seed).is_multiple_of(2) {
            s.straddles[1] = 45;
        }
    }
    s
}

#[test]
fn rules_match_a_slow_reference() {
    let mut seed = 20_261_225;
    // Situations rares vues : tapis incomplet, relance refusée, pots annexes, partage.
    let (mut short, mut closed, mut side, mut split) = (0, 0, 0, 0);
    for _ in 0..60_000 {
        let s = deal(&mut seed);
        let mut fast = Hand::new(s).unwrap();
        let mut slow = Slow { s, streets: vec![vec![]] };
        loop {
            let seen = slow.see();
            let n = s.players;
            assert_eq!(&fast.stacks[..n], &seen.stacks[..], "{s:?} {:?}", slow.streets);
            assert_eq!(&fast.bets[..n], &seen.bets[..]);
            assert_eq!(fast.pot(), seen.put.iter().sum::<i64>() + seen.dead);
            let told = (fast.phase == Phase::Betting).then_some(fast.to_act);
            assert_eq!(told, seen.speaker(), "{s:?} {:?}", slow.streets);
            let Some(seat) = told else {
                if fast.phase != Phase::Deal {
                    break;
                }
                fast.next_street().unwrap();
                slow.streets.push(vec![]);
                continue;
            };
            let l = fast.legal().unwrap();
            let (owed, raise) = seen.legal(seat);
            assert_eq!((l.call, l.raise), (owed, raise), "{s:?} {:?}", slow.streets);
            assert_eq!((l.fold, l.check), (owed > 0, owed == 0));
            closed += usize::from(raise.is_none() && seen.heard[seat].is_some());
            // Hors des bornes, une relance est refusée.
            if let Some((low, high)) = raise {
                let mut other = fast;
                assert!(
                    other.act(Act::To(low - 1)).is_err() && other.act(Act::To(high + 1)).is_err()
                );
                short += usize::from(high < seen.level + seen.full);
            }
            let r = random(&mut seed);
            let act = match (r % 6, raise) {
                (0, Some((_, high))) => Act::To(high),
                (1, Some((low, high))) => Act::To(low + (r / 7) as i64 % (high - low + 1)),
                (2, _) if owed > 0 => Act::Fold,
                _ if owed == 0 => Act::Check,
                _ => Act::Call,
            };
            fast.act(act).unwrap();
            slow.streets.last_mut().unwrap().push((seat, act));
        }
        let mut force = [0; MAX];
        force[..s.players].iter_mut().for_each(|x| *x = 1 + (random(&mut seed) % 4) as u32);
        let end = fast.settle(&force).unwrap();
        let expected = slow.see().share(&s, &force);
        assert_eq!(&end.stacks[..s.players], &expected[..], "{s:?} {:?} {force:?}", slow.streets);
        side += usize::from(end.pots.len() > 1);
        split += usize::from(end.pots.iter().any(|p| {
            let best = (0..MAX).filter(|i| p.eligible >> i & 1 == 1).map(|i| force[i]).max();
            (0..MAX).filter(|i| p.eligible >> i & 1 == 1 && Some(force[*i]) == best).count() > 1
        }));
    }
    println!(
        "relances incomplètes {short}, fermées {closed}, pots annexes {side}, partages {split}"
    );
    assert!(short > 5_000 && closed > 5_000 && side > 5_000 && split > 5_000);
}

/// Prélèvement recompté à la main : part du pot disputé, plafonnée, nulle si le coup finit avant le flop.
#[test]
fn rake_matches_a_recount() {
    let mut seed = 77;
    let (mut free, mut capped) = (0, 0);
    for _ in 0..60_000 {
        let mut s = deal(&mut seed);
        let percent = random(&mut seed) % 11;
        let no_drop = random(&mut seed).is_multiple_of(2);
        s.rake = TableRake {
            rate: percent as f64 / 100.0,
            cap: (random(&mut seed) % 40) as i64,
            no_flop_no_drop: no_drop,
        };
        let mut h = Hand::new(s).unwrap();
        loop {
            match h.phase {
                Phase::Deal => h.next_street().unwrap(),
                Phase::Betting => {
                    let l = h.legal().unwrap();
                    let r = random(&mut seed);
                    let act = match (r % 5, l.raise) {
                        (0, Some((low, high))) => Act::To(low + (r / 7) as i64 % (high - low + 1)),
                        (1, _) if l.fold => Act::Fold,
                        _ if l.check => Act::Check,
                        _ => Act::Call,
                    };
                    h.act(act).unwrap();
                }
                _ => break,
            }
        }
        let n = s.players;
        // La mise non suivie d'un joueur encore là n'est pas dans le pot.
        let disputed: i64 = (0..n)
            .map(|i| {
                let other = (0..n).filter(|k| *k != i).map(|k| h.put[k]).max().unwrap();
                if h.folded[i] { h.put[i] } else { h.put[i].min(other) }
            })
            .sum::<i64>()
            + h.dead;
        let preflop_end = h.street == 0 && h.phase == Phase::Won;
        let due = if preflop_end && no_drop { 0 } else { disputed * percent as i64 / 100 };
        let expected = due.min(s.rake.cap);
        let mut force = [0; MAX];
        force[..n].iter_mut().for_each(|x| *x = 1 + (random(&mut seed) % 4) as u32);
        let end = h.settle(&force).unwrap();
        assert_eq!(end.rake, expected, "{s:?} {h:?}");
        let before: i64 = s.stacks[..n].iter().sum::<i64>() + s.dead;
        assert_eq!(end.stacks[..n].iter().sum::<i64>() + end.rake, before);
        assert!(end.pots.iter().all(|p| p.amount >= 0));
        free += usize::from(preflop_end && no_drop);
        capped += usize::from(due > s.rake.cap);
    }
    assert!(free > 1_000 && capped > 1_000, "{free} {capped}");
}

/// Valeur d'un tapis par tirage d'ordres d'arrivée, sans la récurrence sur les sous-ensembles.
fn every_order(stacks: &[f64], prizes: &[f64]) -> Vec<f64> {
    fn go(left: &[usize], s: &[f64], z: &[f64], p: f64, out: &mut [f64]) {
        let Some((prize, rest)) = z.split_first() else { return };
        let total: f64 = left.iter().map(|i| s[*i]).sum();
        for i in left {
            let q = p * s[*i] / total;
            out[*i] += q * prize;
            let next: Vec<usize> = left.iter().copied().filter(|k| k != i).collect();
            go(&next, s, rest, q, out);
        }
    }
    let mut out = vec![0.0; stacks.len()];
    go(&(0..stacks.len()).collect::<Vec<_>>(), stacks, prizes, 1.0, &mut out);
    out
}

#[test]
fn icm_matches_enumeration_on_random_tables() {
    let mut seed = 5;
    for _ in 0..4_000 {
        let n = 2 + random(&mut seed) % 5;
        let stacks: Vec<f64> = (0..n).map(|_| (1 + random(&mut seed) % 5_000) as f64).collect();
        let mut prizes: Vec<f64> =
            (0..1 + random(&mut seed) % n).map(|_| (random(&mut seed) % 100) as f64).collect();
        prizes.sort_by(|a, b| b.total_cmp(a));
        let (value, first) = icm(&stacks, &prizes);
        let total: f64 = stacks.iter().sum();
        for (i, v) in every_order(&stacks, &prizes).into_iter().enumerate() {
            assert!((v - value[i]).abs() < 1e-9 * (1.0 + v.abs()), "{stacks:?} {prizes:?}");
            assert!((first[i] - stacks[i] / total).abs() < 1e-12);
        }
    }
}

/// Un coup de tournoi entier, tapis incomplets et pots annexes compris : prix et primes se retrouvent.
#[test]
fn tournament_values_keep_every_prize() {
    let mut seed = 11;
    let mut busted = 0;
    for k in 0..30_000 {
        let mut s = deal(&mut seed);
        s.dead = 0;
        let n = s.players;
        let mut h = Hand::new(s).unwrap();
        while matches!(h.phase, Phase::Deal | Phase::Betting) {
            if h.phase == Phase::Deal {
                h.next_street().unwrap();
                continue;
            }
            let l = h.legal().unwrap();
            let act = match (random(&mut seed) % 4, l.raise) {
                (0, Some((_, high))) => Act::To(high),
                (1, _) if l.fold => Act::Fold,
                _ if l.check => Act::Check,
                _ => Act::Call,
            };
            h.act(act).unwrap();
        }
        let mut force = [0; MAX];
        force[..n].iter_mut().for_each(|x| *x = 1 + (random(&mut seed) % 5) as u32);
        let end = h.settle(&force).unwrap();
        let mut heads = [0.0; MAX];
        heads[..n].iter_mut().for_each(|x| *x = (random(&mut seed) % 30) as f64);
        let places: Vec<f64> = (0..n).map(|p| 100.0 / (p + 1) as f64).collect();
        let kind = [Bounty::None, Bounty::Knockout, Bounty::Progressive][k % 3];
        let all = places.iter().sum::<f64>()
            + if kind == Bounty::None { 0.0 } else { heads[..n].iter().sum() };
        let value = Prizes { places, kind, heads }.after(&s, &end, &force);
        assert!((value.iter().sum::<f64>() - all).abs() < 1e-6, "{kind:?} {s:?} {value:?}");
        assert!(value.iter().all(|v| *v >= 0.0));
        busted += usize::from(end.stacks[..n].contains(&0));
    }
    assert!(busted > 5_000);
}

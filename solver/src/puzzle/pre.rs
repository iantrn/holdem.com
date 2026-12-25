//! Puzzles avant le flop : décisions d'une table de 2 à 9 joueurs, mesurées en natif (`worth`), relues ici.

use crate::cards::Card;
use crate::deal::{TYPES, hand_type};
use crate::puzzle::grade::{Grade, Reject, SPREAD};
use crate::puzzle::post::{mix, pick};
use crate::puzzle::text::{Text, act};
use crate::table::Act;

pub const MAGIC: &[u8; 4] = b"HPP1";
/// Pas des fréquences, et des pertes et gains en centièmes de grosse blinde.
pub const PLAYS: f32 = 250.0;
pub const CENTS: f32 = 100.0;

/// Scénarios, dans l'ordre des thèmes de `worth` puis selon la table.
pub const SCENES: [&str; 8] = [
    "ouverture",
    "defense-blinde",
    "sur-relance",
    "squeeze",
    "face-3-bet",
    "face-4-bet",
    "push-fold",
    "icm",
];
/// Main plus rare que cela dans la range du héros : pas de puzzle.
const IN_RANGE: f32 = 0.05;
const TRIES: usize = 24;
/// Note d'une action que le calcul ne sait pas juger : elle n'est pas proposée au joueur.
pub const HIDDEN: u8 = 4;

/// Une action mesurée, main par main.
pub struct Action {
    pub act: Act,
    /// Prochaine décision possible du même joueur, et sa chance.
    pub next: Vec<(u16, f32)>,
    pub play: Vec<f32>,
    /// En grosses blindes. Perte par rapport à la meilleure, gain par rapport à « se coucher ».
    pub loss: Vec<f32>,
    pub gain: Vec<f32>,
}

/// Une décision. Montants des lignes : ceux de `Act`.
pub struct Node {
    pub scene: u8,
    pub table: u8,
    pub seat: u8,
    pub line: Vec<Act>,
    /// Chance d'arriver ici.
    pub odds: f32,
    /// Montants au moment de décider, en centièmes de grosse blinde.
    pub pot: f32,
    pub call: f32,
    /// Équité pour suivre sans perdre, commission comprise. Négative : suivre n'est pas proposé.
    pub need: f32,
    /// Part du pot qui dépasse le tapis du joueur, et ne peut pas lui revenir.
    pub spare: f32,
    /// Base des seuils de notation.
    pub scale: f32,
    pub actions: Vec<Action>,
    /// Note par action et par main : 0, 1, 2 ; 3 : pas assez sûr pour être posé ; `HIDDEN` : montrée dans
    /// la correction, pas proposée.
    pub grades: Vec<u8>,
    /// Poids de chaque main du héros, puis ranges des adversaires déjà entrés dans le coup.
    pub reach: Vec<f32>,
    pub rivals: Vec<(u8, Vec<f32>)>,
}

/// Une table : ce qu'il faut pour rejouer la donne.
pub struct Config {
    pub id: String,
    pub players: u8,
    pub button: u8,
    pub stack: f32,
    /// Ante de la table, payée par la grosse blinde.
    pub ante: f32,
    /// Commission : part du pot, et plafond en centièmes de grosse blinde.
    pub rake: [f32; 2],
}

#[derive(Default)]
pub struct Book {
    pub tables: Vec<Config>,
    pub nodes: Vec<Node>,
    /// Mains posables de chaque décision, selon que la bonne réponse est de se coucher, de rester ou de
    /// relancer. Compté à la lecture.
    asked: Vec<[usize; 3]>,
}

/* Écriture et lecture */

struct Out(Vec<u8>);
impl Out {
    fn byte(&mut self, x: usize) {
        self.0.push(u8::try_from(x).expect("un octet"));
    }
    fn word(&mut self, x: usize) {
        self.0.extend(u16::try_from(x).expect("deux octets").to_le_bytes());
    }
    fn float(&mut self, x: f32) {
        self.0.extend(x.to_le_bytes());
    }
    fn act(&mut self, a: &Act) {
        let (kind, to) = act(a);
        self.byte(kind as usize);
        self.0.extend((to as u32).to_le_bytes());
    }
    fn bytes(&mut self, list: &[f32], step: f32) {
        list.iter().for_each(|x| self.0.push((x * step).round().clamp(0.0, 255.0) as u8));
    }
}

struct In<'a>(&'a [u8]);
impl In<'_> {
    fn take(&mut self, n: usize) -> Option<&[u8]> {
        let (a, b) = self.0.split_at_checked(n)?;
        self.0 = b;
        Some(a)
    }
    fn byte(&mut self) -> Option<usize> {
        Some(self.take(1)?[0] as usize)
    }
    fn word(&mut self) -> Option<usize> {
        Some(u16::from_le_bytes(self.take(2)?.try_into().ok()?) as usize)
    }
    fn float(&mut self) -> Option<f32> {
        Some(f32::from_le_bytes(self.take(4)?.try_into().ok()?))
    }
    fn act(&mut self) -> Option<Act> {
        let kind = self.byte()?;
        let to = u32::from_le_bytes(self.take(4)?.try_into().ok()?) as i64;
        Some(match kind {
            0 => Act::Fold,
            1 => Act::Check,
            2 => Act::Call,
            _ => Act::To(to),
        })
    }
    fn bytes(&mut self, step: f32) -> Option<Vec<f32>> {
        Some(self.take(TYPES)?.iter().map(|x| *x as f32 / step).collect())
    }
    fn cents(&mut self) -> Option<Vec<f32>> {
        let list = self.take(2 * TYPES)?;
        Some(
            list.chunks_exact(2).map(|b| i16::from_le_bytes([b[0], b[1]]) as f32 / CENTS).collect(),
        )
    }
}

impl Book {
    pub fn write(&self) -> Vec<u8> {
        let mut o = Out(MAGIC.to_vec());
        o.byte(self.tables.len());
        for t in &self.tables {
            o.byte(t.id.len());
            o.0.extend(t.id.as_bytes());
            o.byte(t.players as usize);
            o.byte(t.button as usize);
            o.float(t.stack);
            o.float(t.ante);
            t.rake.iter().for_each(|x| o.float(*x));
        }
        o.word(self.nodes.len());
        for n in &self.nodes {
            [n.scene, n.table, n.seat].iter().for_each(|x| o.byte(*x as usize));
            [n.odds, n.pot, n.call, n.need, n.spare, n.scale].iter().for_each(|x| o.float(*x));
            o.byte(n.line.len());
            n.line.iter().for_each(|a| o.act(a));
            o.byte(n.actions.len());
            for a in &n.actions {
                o.act(&a.act);
                o.byte(a.next.len());
                for (k, p) in &a.next {
                    o.word(*k as usize);
                    o.float(*p);
                }
                o.bytes(&a.play, PLAYS);
                for list in [&a.loss, &a.gain] {
                    for x in list.iter() {
                        let x = (x * CENTS).round().clamp(-32767.0, 32767.0) as i16;
                        o.0.extend(x.to_le_bytes());
                    }
                }
            }
            o.0.extend(&n.grades);
            o.bytes(&n.reach, PLAYS);
            o.byte(n.rivals.len());
            for (seat, range) in &n.rivals {
                o.byte(*seat as usize);
                o.bytes(range, PLAYS);
            }
        }
        o.0
    }

    pub fn read(data: &[u8]) -> Option<Book> {
        let mut i = In(data);
        if i.take(4)? != MAGIC {
            return None;
        }
        let mut book = Book::default();
        for _ in 0..i.byte()? {
            let n = i.byte()?;
            let id = String::from_utf8(i.take(n)?.to_vec()).ok()?;
            let (players, button) = (i.byte()? as u8, i.byte()? as u8);
            let [stack, ante] = [i.float()?, i.float()?];
            let rake = [i.float()?, i.float()?];
            book.tables.push(Config { id, players, button, stack, ante, rake });
        }
        for _ in 0..i.word()? {
            let [scene, table, seat] = [i.byte()? as u8, i.byte()? as u8, i.byte()? as u8];
            let [odds, pot, call] = [i.float()?, i.float()?, i.float()?];
            let [need, spare, scale] = [i.float()?, i.float()?, i.float()?];
            let line = (0..i.byte()?).map(|_| i.act()).collect::<Option<Vec<Act>>>()?;
            let count = i.byte()?;
            let mut actions = vec![];
            for _ in 0..count {
                let act = i.act()?;
                let next = (0..i.byte()?)
                    .map(|_| Some((i.word()? as u16, i.float()?)))
                    .collect::<Option<Vec<_>>>()?;
                actions.push(Action {
                    act,
                    next,
                    play: i.bytes(PLAYS)?,
                    loss: i.cents()?,
                    gain: i.cents()?,
                });
            }
            let grades = i.take(count * TYPES)?.to_vec();
            let reach = i.bytes(PLAYS)?;
            let rivals = (0..i.byte()?)
                .map(|_| Some((i.byte()? as u8, i.bytes(PLAYS)?)))
                .collect::<Option<Vec<_>>>()?;
            book.nodes.push(Node {
                scene,
                table,
                seat,
                line,
                odds,
                pot,
                call,
                need,
                spare,
                scale,
                actions,
                grades,
                reach,
                rivals,
            });
        }
        book.asked = book.nodes.iter().map(Node::count).collect();
        (book.tables.len() < 256 && i.0.is_empty()).then_some(book)
    }
}

/* Puzzles */

pub struct Deal {
    pub scene: usize,
    pub seed: u32,
    node: usize,
    hole: [Card; 2],
    /// Joueurs couchés d'office avant le premier à parler, pour une table plus petite.
    absent: usize,
}

fn combos_of(kind: usize) -> f32 {
    let (row, col) = (kind / 13, kind % 13);
    if row == col {
        6.0
    } else if row < col {
        4.0
    } else {
        12.0
    }
}

/// Mains à partir desquelles une réponse sort aussi souvent que les autres.
const ENOUGH: usize = 40;
/// Se coucher, rester, relancer.
fn family(a: &Act) -> usize {
    match a {
        Act::Fold => 0,
        Act::Check | Act::Call => 1,
        Act::To(_) => 2,
    }
}

impl Node {
    /// Mains encore assez présentes dans la range, et posables.
    fn posable(&self) -> impl Iterator<Item = usize> + '_ {
        let least = IN_RANGE * self.reach.iter().fold(0f32, |a, b| a.max(*b));
        (0..TYPES).filter(move |h| self.reach[*h] >= least && self.asks(*h))
    }
    fn answer(&self, kind: usize) -> usize {
        family(&self.actions[self.best(kind)].act)
    }
    fn count(&self) -> [usize; 3] {
        let mut out = [0; 3];
        self.posable().for_each(|h| out[self.answer(h)] += 1);
        out
    }
    fn grade(&self, a: usize, kind: usize) -> u8 {
        self.grades[a * TYPES + kind]
    }
    /// Une main assez sûre, avec au moins une vraie erreur possible.
    fn asks(&self, kind: usize) -> bool {
        (0..self.actions.len()).all(|a| self.grade(a, kind) != 3)
            && (0..self.actions.len())
                .filter(|a| self.grade(*a, kind) != HIDDEN)
                .any(|a| self.actions[a].loss[kind] * CENTS >= SPREAD * self.scale)
    }
    fn best(&self, kind: usize) -> usize {
        (0..self.actions.len())
            .filter(|a| self.grade(*a, kind) == Grade::Best as u8)
            .max_by(|a, b| self.actions[*a].play[kind].total_cmp(&self.actions[*b].play[kind]))
            .unwrap_or(0)
    }
}

impl Deal {
    pub fn make(
        book: &Book,
        scene: usize,
        seed: u32,
        rejects: &mut [u32; 6],
    ) -> Result<Deal, Reject> {
        let all: Vec<usize> =
            (0..book.nodes.len()).filter(|k| book.nodes[*k].scene as usize == scene).collect();
        if all.is_empty() {
            return Err(Reject::Missing);
        }
        // Se coucher est presque toujours juste : tirée au hasard, la réponse se devinerait.
        let kinds: Vec<[usize; 3]> = all.iter().map(|k| book.asked[*k]).collect();
        // Une réponse que peu de mains demandent sort moins, sinon les mêmes mains reviendraient.
        let share: [f32; 3] =
            std::array::from_fn(|f| kinds.iter().map(|c| c[f]).sum::<usize>().min(ENOUGH) as f32);
        for k in 0..TRIES {
            let mut rng = mix(seed, &[1000 + scene, k]);
            let Some(answer) = pick(&mut rng, share.into_iter()) else {
                rejects[Reject::Flat as usize] += 1;
                continue;
            };
            let open = kinds.iter().map(|c| if c[answer] > 0 { 1.0 } else { 0.0 });
            let Some(at) = pick(&mut rng, open) else { continue };
            let node = all[at];
            let n = &book.nodes[node];
            // Une main facile pour trois mains disputées : la perte de la deuxième action le dit.
            let close = |h: usize| {
                let shown = (0..n.actions.len()).filter(|a| n.grade(*a, h) != HIDDEN);
                let mut list: Vec<f32> = shown.map(|a| n.actions[a].loss[h] * CENTS).collect();
                list.sort_by(f32::total_cmp);
                if list.get(1).is_some_and(|x| *x < 3.0 * SPREAD * n.scale) { 3.0 } else { 1.0 }
            };
            let mut row = [0.0; TYPES];
            for h in n.posable().filter(|h| n.answer(*h) == answer) {
                row[h] = n.reach[h] * combos_of(h) * close(h);
            }
            let Some(kind) = pick(&mut rng, row.into_iter()) else {
                rejects[Reject::Range as usize] += 1;
                continue;
            };
            let hands: Vec<[Card; 2]> =
                crate::multiway::combos().filter(|h| hand_type(h[0], h[1]) == kind).collect();
            let hole = hands[rng.below(hands.len())];
            // Les premiers couchés peuvent disparaître : la même décision à moins de joueurs. Jamais
            // avec des prix, où chaque tapis compte.
            let folds = n.line.iter().take_while(|a| **a == Act::Fold).count();
            let table = &book.tables[n.table as usize];
            let prized = table.id.starts_with("sng");
            // Il reste au moins trois places : à deux, les blindes changent de main.
            let spare = (table.players as usize).saturating_sub(3);
            let most = if prized { 0 } else { folds.min(n.seat as usize).min(spare) };
            let absent = rng.below(most + 1);
            return Ok(Deal { scene, seed, node, hole, absent });
        }
        Err(Reject::Flat)
    }

    /// Décision après les actions `path` du héros. `Err(true)` : le coup est fini.
    fn walk(&self, book: &Book, path: &[usize]) -> Result<usize, bool> {
        let mut at = self.node;
        for k in 0..path.len() {
            let a = book.nodes[at].actions.get(path[k]).ok_or(false)?;
            let mut rng = mix(self.seed, &[&[self.scene, 1099], &path[..=k]].concat());
            let mut x = rng.unit();
            let next = a.next.iter().find(|(_, p)| {
                x -= p;
                x < 0.0
            });
            let kind = hand_type(self.hole[0], self.hole[1]);
            at = next.map(|n| n.0 as usize).ok_or(true)?;
            // Une suite dont la note n'est pas sûre ne se pose pas.
            let n = &book.nodes[at];
            if (0..n.actions.len()).any(|a| n.grade(a, kind) == 3) {
                return Err(true);
            }
        }
        Ok(at)
    }

    pub fn tell(&self, book: &Book, path: &[usize]) -> Option<String> {
        let start = &book.nodes[self.node];
        let config = &book.tables[start.table as usize];
        let mut t = Text::default();
        t.open('{').word("kind", "preflop").word("scene", SCENES[self.scene]);
        t.put("seed", self.seed as i64).word("table", &config.id);
        t.put("absent", self.absent as i64).put("seat", start.seat as i64);
        t.key("hole").ints(self.hole.map(|c| c as i64));
        t.scaled("odds", start.odds, 1e4);
        let context = |t: &mut Text, line: &[Act]| {
            let (stack, ante) = (config.stack as i64, config.ante as i64);
            t.context(config.players, config.button, stack, ante, config.rake, line);
        };
        let at = match self.walk(book, path) {
            Ok(at) => at,
            Err(false) => return None,
            Err(true) => {
                // Le coup s'arrête sur la dernière action jouée.
                let (last, before) = path.split_last()?;
                let n = &book.nodes[self.walk(book, before).ok()?];
                context(&mut t, &[&n.line[..], &[n.actions[*last].act]].concat());
                t.key("end").open('{').word("type", "stop").put("loser", -1).close('}').close('}');
                return Some(t.0);
            }
        };
        let n = &book.nodes[at];
        let kind = hand_type(self.hole[0], self.hole[1]);
        context(&mut t, &n.line);
        let best = n.best(kind);
        t.key("ask").open('{');
        t.scaled("pot", n.pot, 1.0).scaled("call", n.call, 1.0).put("best", best as i64);
        t.scaled("scale", n.scale, 1.0).scaled("spare", n.spare, 1.0);
        t.key("options").open('[');
        let mut worst = 0.0f32;
        for (a, x) in n.actions.iter().enumerate() {
            let (code, to) = act(&x.act);
            let g = n.grade(a, kind);
            let loss = x.loss[kind] * CENTS / n.scale;
            if g != HIDDEN {
                worst = worst.max(loss);
            }
            t.open('{').put("kind", code).put("to", to);
            t.scaled("play", x.play[kind], 1000.0).scaled("gain", x.gain[kind] * CENTS, 10.0);
            t.scaled("loss", loss, 1e4).put("grade", g as i64);
            let next = if g < Grade::Wrong as u8 && x.play[kind] >= 0.05 { a } else { best };
            t.put("next", next as i64).close('}');
        }
        t.close(']').scaled("spread", worst, 1e4);
        if n.need >= 0.0 {
            t.scaled("need", n.need, 1000.0);
        }
        let (own, total): (f32, f32) = (0..TYPES).fold((0.0, 0.0), |(a, b), h| {
            let w = n.reach[h] * combos_of(h);
            (a + w * n.actions[0].play[h], b + w)
        });
        // Part de la range qui ne se couche pas, dans la solution.
        t.scaled("keeps", 1.0 - own / total.max(1e-9), 1000.0);
        t.key("rivals").open('[');
        for (seat, range) in &n.rivals {
            let top = range.iter().fold(0f32, |a, b| a.max(*b)).max(1e-9);
            t.open('{').put("seat", *seat as i64);
            t.key("range").ints(range.iter().map(|x| (x / top * 100.0).round() as i64));
            let (all, left) = combos_left(range, self.hole);
            t.scaled("combos", left / top, 10.0);
            t.scaled("blocked", 1.0 - left / all.max(1e-9), 1000.0).close('}');
        }
        t.close(']').close('}').close('}');
        Some(t.0)
    }
}

/// Combinaisons d'une range, en tout puis sans les cartes du héros.
fn combos_left(range: &[f32], hole: [Card; 2]) -> (f32, f32) {
    crate::multiway::combos().fold((0.0, 0.0), |(all, left), h| {
        let w = range[hand_type(h[0], h[1])];
        (all + w, left + if h.iter().any(|c| hole.contains(c)) { 0.0 } else { w })
    })
}

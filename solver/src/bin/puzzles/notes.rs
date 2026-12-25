use crate::files::WORK;
use crate::preflop::{FIELDS, MOST, SELDOM, tables, trained};
use solver::deal::TYPES;
use solver::puzzle::check::{Json, act};
use solver::puzzle::grade::{BEST, FINE, Grade, SPREAD, grade};
use solver::puzzle::pre::{self, Action, Book, Node};
use solver::table::{Act, Hand, Setup};
use solver::worth::{Equity, Worth, after, choices};

/// Base des seuils avant le flop : le pot, ou cinq grosses blindes s'il est plus petit. Le pot d'une
/// ouverture ne vaut qu'une blinde et demie, et 0,5 % de cela passe sous l'erreur des mesures.
const FLOOR: f32 = 500.0;

/// Pot que le joueur peut gagner : ce qui dépasse son tapis reviendra à celui qui l'a misé.
fn winnable(hand: &Hand) -> f32 {
    let me = hand.to_act;
    let most = hand.put[me] + hand.stacks[me];
    (hand.put.iter().map(|x| *x.min(&most)).sum::<i64>() + hand.dead) as f32
}

pub fn base(hand: &Hand) -> f32 {
    winnable(hand).max(FLOOR)
}

/// Équité pour suivre sans perdre, commission comprise.
fn need(hand: &Hand) -> f32 {
    let call = hand.legal().unwrap().call as f32;
    let (total, rake) = (winnable(hand) + call, hand.setup.rake);
    call / (total - (rake.rate as f32 * total).min(rake.cap as f32))
}

/// Appel après lequel un flop se jouerait encore : le modèle préflop l'estime trop mal pour le noter.
pub fn unsure(hand: &Hand, moves: &[Act]) -> Option<usize> {
    let left = hand.stacks[hand.to_act] > hand.legal().unwrap().call;
    let open = hand.leader.is_none_or(|i| hand.stacks[i] > 0);
    moves.iter().position(|m| *m == Act::Call).filter(|_| left && open)
}

/// Retire l'appel que le modèle ne sait pas noter. Se coucher reste une bonne réponse s'il bat aussi cet
/// appel, à coup sûr ; relancer, s'il le bat d'au moins `CALL`. Sinon la main n'est pas posée.
fn hide(call: usize, gains: &[f32], scale: f32, notes: &mut [u8]) {
    let top = (0..notes.len()).max_by(|a, b| gains[*a].total_cmp(&gains[*b])).unwrap();
    let beaten = notes[call] == Grade::Wrong as u8;
    let sure = if top == 0 { beaten } else { gains[top] - gains[call] >= CALL * scale };
    notes[call] = pre::HIDDEN;
    if !sure || !notes.contains(&(Grade::Best as u8)) {
        notes.iter_mut().filter(|n| **n != pre::HIDDEN).for_each(|n| *n = 3);
    }
}

/// Décisions de toutes les tables mesurées, notées. Une note qui change quand on change le modèle ou
/// le hasard vaut 3 : la main n'est pas posée.
pub fn book() -> Book {
    let mut book = Book::default();
    let equity = Equity::load(&format!("{WORK}/equites.bin"), 400_000, 4);
    for (config, millions) in tables() {
        let id = config.id.clone();
        let Ok(raw) = std::fs::read(format!("{WORK}/{id}.mesures")) else {
            println!("{id} : pas mesurée");
            continue;
        };
        let mut rows = raw.chunks_exact(4).map(|c| f32::from_le_bytes(c.try_into().unwrap()));
        let (ring, t) = trained(config, millions, false);
        let w = Worth::new(&ring, &t, &equity);
        let setup = ring.config.setup;
        let short = setup.stacks[0] <= 15 * setup.big;
        let list = choices(&w, SELDOM, MOST);
        let first = book.nodes.len();
        let mut asked = [0; 2];
        for c in &list {
            let (at, reach) = w.follow(&c.line).expect("ligne de la table");
            let mut hand = Hand::new(setup).unwrap();
            c.line.iter().for_each(|a| hand.act(*a).unwrap());
            let me = hand.to_act;
            let moves = &w.ring.moves[at];
            let (pot, call) = (hand.pot() as f32, hand.legal().unwrap().call as f32);
            let scale = base(&hand);
            let hidden = unsure(&hand, moves);
            let mut actions: Vec<Action> = (0..moves.len())
                .map(|a| Action {
                    act: moves[a],
                    next: after(&w, &c.line, a)
                        .into_iter()
                        .filter_map(|(line, p)| {
                            let k = list.iter().position(|x| x.line == line)?;
                            Some(((first + k) as u16, p))
                        })
                        .collect(),
                    play: vec![],
                    loss: vec![],
                    gain: vec![],
                })
                .collect();
            let mut grades = vec![0; moves.len() * TYPES];
            for kind in 0..TYPES {
                let m: Vec<Vec<f32>> =
                    moves.iter().map(|_| rows.by_ref().take(FIELDS).collect()).collect();
                for a in 0..moves.len() {
                    let (loss, note) = judge(&m, a, scale / 100.0);
                    grades[a * TYPES + kind] = note;
                    actions[a].play.push(if m[a][0].is_nan() { 0.0 } else { m[a][0] });
                    actions[a].loss.push(loss);
                    // Se coucher vaut ce qu'on a déjà mis : les gains se comptent depuis là.
                    let zero = if moves[0] == Act::Fold { m[0][2] } else { 0.0 };
                    let gain = m[a][2] - zero;
                    actions[a].gain.push(if gain.is_nan() { 0.0 } else { gain });
                }
                let losses: Vec<f32> = actions.iter().map(|a| a.loss[kind]).collect();
                let gains: Vec<f32> = actions.iter().map(|a| a.gain[kind]).collect();
                let mut row: Vec<u8> = (0..moves.len()).map(|a| grades[a * TYPES + kind]).collect();
                if !ring.config.jams {
                    doubt(&hand, moves, &losses, &gains, scale / 100.0, &mut row);
                }
                if let Some(call) = hidden {
                    hide(call, &gains, scale / 100.0, &mut row);
                }
                let shown = |a: &usize| row[*a] != pre::HIDDEN;
                let worst =
                    (0..moves.len()).filter(shown).map(|a| losses[a] * 100.0).fold(0.0, f32::max);
                asked[1] += (!row.contains(&3) && worst >= SPREAD * scale) as usize;
                for (a, g) in row.into_iter().enumerate() {
                    grades[a * TYPES + kind] = g;
                }
                asked[0] += 1;
            }
            let normal = |r: &[f32; TYPES]| {
                let top = r.iter().fold(1e-9f32, |a, b| a.max(*b));
                r.iter().map(|x| x / top).collect::<Vec<f32>>()
            };
            let rivals = (0..setup.players)
                .filter(|i| *i != me && !hand.folded[*i] && reach[*i].iter().any(|x| *x < 1.0))
                .map(|i| (i as u8, normal(&reach[i])))
                .collect();
            let scene = match () {
                _ if id.starts_with("sng") => 7,
                _ if short && c.theme < 4 => 6,
                _ => c.theme,
            };
            book.nodes.push(Node {
                scene,
                table: book.tables.len() as u8,
                seat: me as u8,
                line: c.line.clone(),
                odds: c.odds,
                pot,
                call,
                need: if hidden.is_none() && moves.contains(&Act::Call) {
                    need(&hand)
                } else {
                    -1.0
                },
                spare: pot - winnable(&hand),
                scale,
                actions,
                grades,
                reach: normal(&reach[me]),
                rivals,
            });
        }
        assert!(rows.next().is_none(), "{id} : mesures d'une autre version");
        println!(
            "{id} : {} décisions, {} mains sur {} assez sûres et disputées",
            list.len(),
            asked[1],
            asked[0]
        );
        book.tables.push(pre::Config {
            id,
            players: setup.players as u8,
            button: setup.button as u8,
            stack: setup.stacks[0] as f32,
            ante: setup.big_ante as f32,
            rake: [setup.rake.rate as f32, setup.rake.cap as f32],
        });
    }
    solved(&mut book);
    book
}

/// Décisions des solutions préflop à deux joueurs déjà publiées par l'application, résolues avec de vrais
/// flops. `scripts/puzzles-solveur.ts` les met à plat : montants en centièmes de grosse blinde.
fn solved(book: &mut Book) {
    let text = std::fs::read_to_string(format!("{WORK}/solveur.json"))
        .expect("lancer d'abord `npx tsx scripts/puzzles-solveur.ts`");
    let Some(Json::List(tables)) = Json::parse(text.trim()) else {
        panic!("solveur.json illisible")
    };
    let int = |j: &Json, key: &str| j.int(key).unwrap();
    let list = |j: &Json, key: &str| j.get(key).unwrap().numbers();
    for t in &tables {
        let Some(Json::Word(id)) = t.get("id") else { panic!("table sans nom") };
        let (players, stack) = (int(t, "players") as usize, int(t, "stack"));
        let mut setup = Setup::even(players, stack, 50, 100);
        setup.button = int(t, "button") as usize;
        let base_at = book.nodes.len();
        let mut asked = [0; 2];
        for n in t.list("nodes").unwrap() {
            let mut hand = Hand::new(setup).unwrap();
            let line: Vec<Act> = n
                .list("line")
                .unwrap()
                .iter()
                .map(|a| act(a.numbers()[0], a.numbers()[1]).unwrap())
                .collect();
            line.iter().for_each(|a| hand.act(*a).unwrap());
            let scale = base(&hand);
            let normal = |r: Vec<i64>| {
                let top = *r.iter().max().unwrap() as f32;
                r.iter().map(|x| *x as f32 / top).collect::<Vec<f32>>()
            };
            let raw = n.list("actions").unwrap();
            let gains: Vec<Vec<i64>> = raw.iter().map(|a| list(a, "gain")).collect();
            let plays: Vec<Vec<i64>> = raw.iter().map(|a| list(a, "play")).collect();
            let mut grades = vec![3; raw.len() * TYPES];
            let mut losses = vec![vec![0.0; TYPES]; raw.len()];
            for kind in 0..TYPES {
                let row: Vec<i64> = gains.iter().map(|g| g[kind]).collect();
                // Une action écartée d'entrée par le solveur n'a pas de gain à montrer.
                if row.contains(&UNKNOWN) {
                    continue;
                }
                let top = *row.iter().max().unwrap();
                let notes: Vec<u8> = (0..raw.len())
                    .map(|a| {
                        let loss = (top - row[a]) as f32;
                        losses[a][kind] = loss / 100.0;
                        precise(loss, plays[a][kind] as f32 / 1000.0, scale)
                    })
                    .collect();
                let sure = !notes.contains(&3);
                asked[0] += 1;
                asked[1] +=
                    (sure && row.iter().any(|x| (top - x) as f32 >= SPREAD * scale)) as usize;
                notes.into_iter().enumerate().for_each(|(a, g)| grades[a * TYPES + kind] = g);
            }
            let moves: Vec<Act> =
                raw.iter().map(|a| act(int(a, "kind"), int(a, "to")).unwrap()).collect();
            let actions = raw
                .iter()
                .zip(&moves)
                .enumerate()
                .map(|(a, (x, m))| Action {
                    act: *m,
                    next: x
                        .list("next")
                        .unwrap()
                        .iter()
                        .map(|p| {
                            let p = p.numbers();
                            ((base_at + p[0] as usize) as u16, p[1] as f32 / 1e6)
                        })
                        .collect(),
                    play: plays[a].iter().map(|x| *x as f32 / 1000.0).collect(),
                    loss: std::mem::take(&mut losses[a]),
                    gain: gains[a]
                        .iter()
                        .map(|x| if *x == UNKNOWN { 0.0 } else { *x as f32 / 100.0 })
                        .collect(),
                })
                .collect();
            let call = hand.legal().unwrap().call as f32;
            let theme = int(n, "theme") as u8;
            book.nodes.push(Node {
                scene: if stack <= 1500 && theme < 4 { 6 } else { theme },
                table: book.tables.len() as u8,
                seat: hand.to_act as u8,
                line,
                odds: int(n, "odds") as f32 / 1e6,
                pot: hand.pot() as f32,
                call,
                need: if moves.contains(&Act::Call) { need(&hand) } else { -1.0 },
                spare: 0.0,
                scale,
                actions,
                grades,
                reach: normal(list(n, "reach")),
                rivals: vec![(int(n, "rival") as u8, normal(list(n, "range")))],
            });
        }
        println!(
            "{id} : {} décisions, {} mains sur {} assez sûres et disputées",
            book.nodes.len() - base_at,
            asked[1],
            asked[0]
        );
        book.tables.push(pre::Config {
            id: id.clone(),
            players: players as u8,
            button: setup.button as u8,
            stack: stack as f32,
            ante: 0.0,
            rake: [0.0; 2],
        });
    }
}

/// Gain absent de la solution, dans `solveur.json`.
const UNKNOWN: i64 = -1_000_000;

/// Deux erreurs types d'un gain de cette solution, en centièmes : `GAIN_ERROR` de l'application, doublé.
const DOUBT: f32 = 20.0;

/// Avant le flop, le doute vient des gains estimés plus que du calcul : marges de l'action acceptable.
const SAFE_FINE: f32 = 0.012;

const SAFE_PLAYED: f32 = 0.15;

/// Note d'une action du solveur préflop, 3 si l'imprécision de ses gains la laisse incertaine. Perte et base
/// en centièmes de grosse blinde.
fn precise(loss: f32, play: f32, scale: f32) -> u8 {
    if loss <= BEST * scale {
        Grade::Best as u8
    } else if loss <= SAFE_FINE * scale && play >= SAFE_PLAYED {
        Grade::Fine as u8
    } else if loss >= FINE * scale + DOUBT {
        Grade::Wrong as u8
    } else {
        3
    }
}

/// Ce que le modèle peut se tromper en plus du hasard, en part de la base des seuils : autant que la marge
/// des puzzles d'après flop. Une note qui change à cette distance n'est pas sûre.
const MODEL: f32 = 0.015;

/// Perte d'une action en grosses blindes, et sa note. `scale` en grosses blindes.
pub fn judge(m: &[Vec<f32>], a: usize, scale: f32) -> (f32, u8) {
    if m[a][2].is_nan() {
        return (0.0, 3);
    }
    let loss = |v: usize| m.iter().map(|x| x[v]).fold(f32::MIN, f32::max) - m[a][v];
    let main = loss(2);
    let error = 2.0 * m[a][5] + MODEL * scale;
    let plays = [m[a][0], m[a][1]];
    let mut notes = vec![];
    for v in [2, 3, 4, 6] {
        if m.iter().any(|x| x[v].is_nan()) {
            continue;
        }
        for d in [-error, error] {
            notes.extend(plays.map(|p| grade((loss(v) + d) / scale, p)));
        }
    }
    let wrong = notes.iter().filter(|g| **g == Grade::Wrong).count();
    let sure = wrong == 0 || wrong == notes.len();
    (main, if sure { grade(main / scale, plays[0]) as u8 } else { 3 })
}

/// Écart demandé, en part de la base, entre la bonne action et une erreur une fois le pot ouvert : pour se
/// coucher ou non, puis entre suivre et relancer. Calibrés sur ce que le modèle se trompe face au solveur
/// préflop à deux joueurs, qui joue de vrais flops (docs/puzzles/DECISIONS.md).
const STAY: f32 = 0.12;

const RAISE: f32 = 0.20;

/// Même écart entre relancer et un appel qui n'est pas proposé.
const CALL: f32 = 0.05;

/// Retire les notes que le modèle d'après flop ne permet pas d'affirmer.
fn doubt(hand: &Hand, moves: &[Act], losses: &[f32], gains: &[f32], scale: f32, notes: &mut [u8]) {
    let all_in = |a: usize| matches!(moves[a], Act::To(x) if x == hand.bets[hand.to_act] + hand.stacks[hand.to_act]);
    let jammed = hand.leader.is_some_and(|i| hand.stacks[i] == 0);
    let good: Vec<usize> = (0..moves.len()).filter(|a| notes[*a] < 2).collect();
    for a in 0..moves.len() {
        if notes[a] != Grade::Wrong as u8 {
            continue;
        }
        for b in &good {
            let pair = [moves[a], moves[*b]];
            let need = if pair.contains(&Act::Fold) || jammed {
                // Ouvrir ou se coucher : aucun désaccord avec les chartes, la marge ordinaire suffit.
                if hand.raises == 0 { 0.0 } else { STAY }
            } else if pair.contains(&Act::Call) && gains[a] > 0.0 && (all_in(a) || all_in(*b)) {
                // Suivre pour piéger ou faire tapis tout de suite : trop proche pour ce modèle.
                f32::INFINITY
            } else {
                RAISE
            };
            if losses[a] - losses[*b] < need * scale {
                notes[a] = 3;
            }
        }
    }
}

//! Contrôle d'un puzzle à partir du texte que reçoit l'application : cartes, pot, tapis et tailles repassent
//! par les règles de `table`, sans rien reprendre du générateur. En natif seulement.

use crate::deal::TYPES;
use crate::puzzle::grade::{Grade, SAFE_GOOD, SAFE_PLAYED, SAFE_RAISE, SPREAD};
use crate::puzzle::pre::HIDDEN;
use crate::table::{Act, Hand, Phase, Setup};
use std::collections::HashMap;

/// Le peu de JSON que les puzzles emploient : entiers, mots, listes, objets.
#[derive(Clone, Debug, PartialEq)]
pub enum Json {
    Int(i64),
    Word(String),
    List(Vec<Json>),
    Map(HashMap<String, Json>),
}
impl Json {
    pub fn parse(text: &str) -> Option<Json> {
        let mut at = text.as_bytes();
        let x = value(&mut at)?;
        at.is_empty().then_some(x)
    }
    pub fn get(&self, key: &str) -> Option<&Json> {
        if let Json::Map(m) = self { m.get(key) } else { None }
    }
    pub fn int(&self, key: &str) -> Result<i64, String> {
        match self.get(key) {
            Some(Json::Int(x)) => Ok(*x),
            _ => Err(format!("« {key} » manque")),
        }
    }
    pub fn list(&self, key: &str) -> Result<&[Json], String> {
        match self.get(key) {
            Some(Json::List(x)) => Ok(x),
            _ => Err(format!("« {key} » manque")),
        }
    }
    fn number(&self) -> i64 {
        if let Json::Int(x) = self { *x } else { i64::MIN }
    }
    pub fn numbers(&self) -> Vec<i64> {
        if let Json::List(l) = self { l.iter().map(Json::number).collect() } else { vec![] }
    }
}

fn eat(at: &mut &[u8], c: u8) -> Option<()> {
    let (first, rest) = at.split_first()?;
    (*first == c).then(|| *at = rest)
}
fn word(at: &mut &[u8]) -> Option<String> {
    eat(at, b'"')?;
    let n = at.iter().position(|c| *c == b'"')?;
    let s = String::from_utf8(at[..n].to_vec()).ok()?;
    *at = &at[n + 1..];
    Some(s)
}
fn value(at: &mut &[u8]) -> Option<Json> {
    match at.first()? {
        b'"' => word(at).map(Json::Word),
        b'[' => {
            eat(at, b'[')?;
            let mut out = vec![];
            while eat(at, b']').is_none() {
                if !out.is_empty() {
                    eat(at, b',')?;
                }
                out.push(value(at)?);
            }
            Some(Json::List(out))
        }
        b'{' => {
            eat(at, b'{')?;
            let mut out = HashMap::new();
            while eat(at, b'}').is_none() {
                if !out.is_empty() {
                    eat(at, b',')?;
                }
                let key = word(at)?;
                eat(at, b':')?;
                let x = value(at)?;
                // Une clé en double cacherait une valeur.
                if out.insert(key, x).is_some() {
                    return None;
                }
            }
            Some(Json::Map(out))
        }
        _ => {
            let n = at.iter().position(|c| !matches!(c, b'-' | b'0'..=b'9')).unwrap_or(at.len());
            let x = std::str::from_utf8(&at[..n]).ok()?.parse().ok()?;
            *at = &at[n..];
            Some(Json::Int(x))
        }
    }
}

pub fn act(kind: i64, to: i64) -> Result<Act, String> {
    Ok(match kind {
        0 => Act::Fold,
        1 => Act::Check,
        2 => Act::Call,
        3 => Act::To(to),
        _ => return Err(format!("genre d'action {kind}")),
    })
}

macro_rules! must {
    ($x:expr, $($why:tt)*) => {
        if !$x {
            return Err(format!($($why)*));
        }
    };
}

/// `first` : c'est la première décision, celle qui doit coûter assez cher.
pub fn check(j: &Json, first: bool) -> Result<(), String> {
    let after = j.get("kind") == Some(&Json::Word("postflop".into()));
    let mut setup = Setup::even(j.int("players")? as usize, j.int("stack")?, 50, 100);
    setup.button = j.int("button")? as usize;
    setup.big_ante = j.int("ante")?;
    let mut hand = Hand::new(setup)?;
    // Les places retirées de la table se couchaient avant tout le monde, et il en reste au moins trois : à
    // deux, le bouton paierait la petite blinde.
    let absent = j.int("absent").unwrap_or(0) as usize;
    let line = j.list("line")?;
    let folds = line.iter().take_while(|a| a.numbers()[0] == 0).count();
    must!(
        absent == 0 || (absent <= folds && absent + 3 <= setup.players),
        "{absent} places retirées"
    );
    for a in line {
        let a = a.numbers();
        hand.act(act(a[0], a[1])?).map_err(|e| format!("avant le flop : {e}"))?;
    }

    let mut cards = j.get("hole").ok_or("main")?.numbers();
    let mut hero = j.int("seat").unwrap_or(-1);
    if after {
        // À trois joueurs, aucune main adverse n'est tirée.
        if hero < 0 {
            cards.extend(j.get("rival").ok_or("adversaire")?.numbers());
        }
        let board = j.get("board").ok_or("tableau")?.numbers();
        must!((3..=5).contains(&board.len()), "{} cartes au tableau", board.len());
        must!(hand.phase == Phase::Deal, "la ligne ne mène pas au flop");
        hand.next_street()?;
        if hero < 0 {
            // Le joueur 0 parle le premier.
            let other = hand.alive().find(|i| *i != hand.to_act).ok_or("un adversaire")?;
            hero = [hand.to_act, other][j.int("hero")? as usize] as i64;
        }
        for x in j.list("log")? {
            let x = x.numbers();
            while (hand.street as i64) < x[0] + 1 {
                hand.next_street().map_err(|e| format!("rue {} : {e}", x[0]))?;
            }
            let legal = hand.legal().ok_or("personne ne doit parler")?;
            let a = act(x[1], x[2])?;
            must!(a != Act::Fold || !legal.check, "se coucher sans mise en face");
            hand.act(a).map_err(|e| format!("{a:?} : {e}"))?;
        }
        if j.get("ask").is_some() {
            while hand.street + 2 < board.len() {
                hand.next_street()?;
            }
            must!(hand.street + 2 == board.len(), "{} cartes, rue {}", board.len(), hand.street);
        }
        cards.extend(board);
    }
    must!(cards.iter().all(|c| (0..52).contains(c)), "carte inconnue");
    must!((1..cards.len()).all(|i| !cards[..i].contains(&cards[i])), "carte en double {cards:?}");

    let Some(ask) = j.get("ask") else {
        let end = j.get("end").ok_or("ni question ni fin")?;
        let Some(Json::Word(kind)) = end.get("type") else { return Err("fin sans genre".into()) };
        match kind.as_str() {
            "fold" => must!(hand.phase == Phase::Won, "couché, mais le coup continue"),
            "showdown" => must!(
                matches!(hand.phase, Phase::Showdown | Phase::Runout),
                "abattage en pleine action"
            ),
            "stop" => {}
            other => return Err(format!("fin {other}")),
        }
        return Ok(());
    };

    let legal = hand.legal().ok_or("personne ne doit parler")?;
    must!(hand.to_act as i64 == hero, "place {} au lieu de {hero}", hand.to_act);
    must!(hand.pot() == ask.int("pot")?, "pot {} au lieu de {}", ask.int("pot")?, hand.pot());
    must!(legal.call == ask.int("call")?, "à suivre {} pour {}", ask.int("call")?, legal.call);
    let options = ask.list("options")?;
    let shown = |o: &&Json| o.int("grade") != Ok(HIDDEN as i64);
    must!(options.iter().filter(shown).count() >= 2, "une seule action");
    let mut seen = vec![];
    for o in options {
        let a = act(o.int("kind")?, o.int("to")?)?;
        must!(!seen.contains(&a), "action en double");
        match a {
            Act::Fold => must!(legal.fold && !legal.check, "se coucher"),
            Act::Check => must!(legal.check, "parole"),
            Act::Call => must!(legal.call > 0, "suivre"),
            Act::To(x) => {
                let (low, high) = legal.raise.ok_or("relance interdite")?;
                must!((low..=high).contains(&x) || x == high, "relance {x} hors de {low}..{high}");
            }
        }
        hand.clone().act(a).map_err(|e| format!("{a:?} : {e}"))?;
        seen.push(a);
        must!((0..=1000).contains(&o.int("play")?), "fréquence");
        // Seul un appel qui mène au flop peut n'être pas noté, et seulement avant le flop.
        let hidden = !shown(&o);
        must!(!hidden || (!after && a == Act::Call && legal.call > 0), "action non notée");
        must!(o.int("loss")? >= 0 && (hidden || (0..=2).contains(&o.int("grade")?)), "note");
        let next = o.int("next")?;
        must!(next >= 0 && (next as usize) < options.len(), "suite");
        must!(options[next as usize].int("grade")? < Grade::Wrong as i64, "suite sur une erreur");
        // Une relance avec des cartes à venir coûte presque rien, ou nettement. Un dix-millième d'arrondi.
        if after
            && j.get("seat").is_none()
            && cards.len() < 9
            && legal.call > 0
            && matches!(a, Act::To(_))
        {
            let loss = o.int("loss")?;
            let (low, high) = ((SAFE_GOOD * 1e4) as i64, (SAFE_RAISE * 1e4) as i64);
            must!(loss <= low + 1 || loss >= high - 1, "relance qui perd {loss}, trop peu sûre");
        }
        // Après le flop, une bonne réponse se joue plus souvent que toutes les autres réunies.
        if after && o.int("grade")? < Grade::Wrong as i64 {
            let floor = (SAFE_PLAYED * 1e3) as i64;
            must!(o.int("play")? >= floor, "bonne réponse jouée {} fois sur mille", o.int("play")?);
        }
        if o.int("grade")? == Grade::Best as i64 {
            must!(o.int("loss")? <= 50, "meilleur coup qui perd {}", o.int("loss")?);
        }
    }
    let total: i64 = options.iter().map(|o| o.int("play").unwrap()).sum();
    must!((990..=1010).contains(&total), "fréquences : {total}");
    must!(options.iter().filter(shown).any(|o| o.int("loss") == Ok(0)), "aucune action sans perte");
    let call = options.iter().find(|o| o.int("kind") == Ok(2)).filter(shown);
    must!(ask.get("need").is_some() == call.is_some(), "équité requise sans appel à noter");
    let best = &options[ask.int("best")? as usize];
    must!(best.int("grade")? == Grade::Best as i64, "solution mal notée");
    if first {
        let floor = (SPREAD * 1e4) as i64;
        must!(ask.int("spread")? >= floor, "écart {} sous le seuil", ask.int("spread")?);
    }
    let grid = |x: &Json| {
        let r = x.get("range").map(Json::numbers).unwrap_or_default();
        r.len() == TYPES && r.iter().all(|x| (0..=100).contains(x)) && r.contains(&100)
    };
    if after {
        must!(ask.int("gap")? <= 500, "écart à l'équilibre {}", ask.int("gap")?);
        must!((0..=1000).contains(&ask.int("equity")?), "équité");
    }
    match ask.list("rivals") {
        Ok(list) => must!(list.iter().all(grid), "range adverse"),
        _ => must!(after && grid(ask), "range adverse"),
    }
    Ok(())
}

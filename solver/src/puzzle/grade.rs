//! Notation d'une action, en part du pot au moment de décider.

/// Au plus cette perte : meilleur coup.
pub const BEST: f32 = 0.005;
/// Au plus cette perte, et jouée au moins `PLAYED` du temps : acceptable. Au-delà : erreur.
pub const FINE: f32 = 0.02;
pub const PLAYED: f32 = 0.05;
/// Une décision n'est posée que si la pire action coûte au moins cela.
pub const SPREAD: f32 = 0.05;
/// Écart à l'équilibre au-delà duquel un calcul n'est pas montré.
pub const GAP: f32 = 0.005;

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Grade {
    Best = 0,
    Fine = 1,
    Wrong = 2,
}

pub fn grade(loss: f32, play: f32) -> Grade {
    if loss <= BEST {
        Grade::Best
    } else if loss <= FINE && play >= PLAYED {
        Grade::Fine
    } else {
        Grade::Wrong
    }
}

/// Vrai si la note tient malgré l'imprécision du calcul : ou l'action coûte nettement, ou elle ne coûte
/// presque rien et se joue plus souvent que toutes les autres réunies. Entre deux actions presque égales,
/// un calcul plus long finit souvent par abandonner la moins jouée : une main partagée est donc écartée. À
/// l'inverse, la suite d'une action presque jamais jouée est mal calculée, et sa perte surestimée de 5 % du
/// pot et plus. Marges calibrées par `puzzles auditer`.
///
/// `raise` : une relance avec des cartes à venir. Sa suite est la moins jouée, donc la plus mal calculée.
pub fn sure(loss: f32, play: f32, raise: bool) -> bool {
    loss >= if raise { SAFE_RAISE } else { SAFE_WRONG }
        || (loss <= SAFE_GOOD && play >= SAFE_PLAYED)
}
pub const SAFE_WRONG: f32 = 0.06;
pub const SAFE_RAISE: f32 = 0.1;
pub const SAFE_GOOD: f32 = 0.01;
pub const SAFE_PLAYED: f32 = 0.5;

/// Pourquoi un tirage n'a pas donné de puzzle.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Reject {
    /// Calcul trop loin de l'équilibre.
    Loose = 1,
    /// Aucune main pour laquelle se tromper coûte assez.
    Flat = 2,
    /// Ligne que les joueurs prennent trop rarement.
    Unlikely = 3,
    /// Aucune main du bon genre dans la range.
    Range = 4,
    /// Table absente ou illisible.
    Missing = 5,
}

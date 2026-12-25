//! Scénarios écrits à la main. Le hasard choisit les cartes et les détails, jamais la situation.
//!
//! Ligne d'un scénario après le flop : une suite de gestes par rue. `x` parole, `b` mise, `c` suivre,
//! `r` relance. Le joueur 0 parle le premier. Le héros parle juste après la dernière suite.

use crate::table::Act;

/// Ce que la main du héros doit être, en plus d'être dans la range.
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Want {
    Any,
    /// Relancer doit être bon une fois sur deux.
    Raise,
    /// Tirage couleur ou quinte, sans paire.
    Draw,
    /// Assez forte pour miser contre ce que l'adversaire a.
    Strong,
    /// Presque toujours battue à l'abattage.
    Weak,
    /// Entre les deux : ne bat que des bluffs, ou presque.
    Middle,
    /// Il faut miser, et la taille change le gain.
    Size,
}

pub struct Scene {
    pub id: &'static str,
    pub want: Want,
    /// Vrai : le relanceur préflop est le premier à parler.
    pub paths: &'static [(bool, &'static [&'static str])],
}

/// Ligne préflop d'une table de flops. L'ordre fait partie de la version des puzzles.
pub struct Before {
    pub id: &'static str,
    /// Table préflop d'où viennent les ranges, à neuf joueurs, le bouton en place 6.
    pub table: &'static str,
    pub stack: i64,
    /// Ante de la table, payée par la grosse blinde.
    pub ante: i64,
    /// Vrai : le relanceur parle le premier après le flop.
    pub first: bool,
    pub acts: &'static [Act],
}
const F: Act = Act::Fold;
const C: Act = Act::Call;
/// Pas de bataille de blindes : un flop y demande trois à cinq fois plus de calcul que les autres.
pub const LINES: [Before; 5] = [
    Before {
        id: "bouton-100",
        table: "cash-100",
        stack: 10_000,
        ante: 0,
        first: IP,
        acts: &[F, F, F, F, F, F, Act::To(250), F, C],
    },
    Before {
        id: "bouton-relance-100",
        table: "cash-100",
        stack: 10_000,
        ante: 0,
        first: OOP,
        acts: &[F, F, F, F, F, F, Act::To(250), F, Act::To(1000), C],
    },
    Before {
        id: "cutoff-relance-100",
        table: "cash-100",
        stack: 10_000,
        ante: 0,
        first: IP,
        acts: &[F, F, F, F, F, Act::To(250), Act::To(750), F, F, C],
    },
    Before {
        id: "milieu-100",
        table: "cash-100",
        stack: 10_000,
        ante: 0,
        first: IP,
        acts: &[F, F, F, Act::To(250), F, F, F, F, C],
    },
    Before {
        id: "bouton-30",
        table: "mtt-30",
        stack: 3_000,
        ante: 100,
        first: IP,
        acts: &[F, F, F, F, F, F, Act::To(210), F, C],
    },
];

const IP: bool = false;
const OOP: bool = true;

/// Scénarios après le flop, du flop à la rivière. L'ordre fait partie de la version des puzzles.
pub const SCENES: &[Scene] = &[
    Scene { id: "cbet", want: Want::Any, paths: &[(IP, &["x"]), (OOP, &[""])] },
    Scene { id: "defense-cbet", want: Want::Any, paths: &[(IP, &["xb"]), (OOP, &["b"])] },
    Scene { id: "check-raise", want: Want::Raise, paths: &[(IP, &["xb"])] },
    Scene { id: "face-check-raise", want: Want::Any, paths: &[(IP, &["xbr"])] },
    Scene { id: "barrel", want: Want::Any, paths: &[(IP, &["xbc", "x"]), (OOP, &["bc", ""])] },
    Scene {
        id: "defense-barrel",
        want: Want::Any,
        paths: &[(IP, &["xbc", "xb"]), (OOP, &["bc", "b"])],
    },
    Scene {
        id: "semi-bluff",
        want: Want::Draw,
        paths: &[(IP, &["xbc", "x"]), (OOP, &["bc", ""]), (IP, &["xx", ""]), (IP, &["xbc", "xb"])],
    },
    Scene { id: "probe", want: Want::Any, paths: &[(IP, &["xx", ""])] },
    Scene {
        id: "value",
        want: Want::Strong,
        paths: &[
            (IP, &["xbc", "xbc", "x"]),
            (OOP, &["bc", "bc", ""]),
            (IP, &["xbc", "xx", ""]),
            (IP, &["xx", "bc", ""]),
        ],
    },
    Scene {
        id: "bluff",
        want: Want::Weak,
        paths: &[
            (IP, &["xbc", "xbc", "x"]),
            (OOP, &["bc", "bc", ""]),
            (IP, &["xbc", "xx", ""]),
            (IP, &["xx", "bc", ""]),
        ],
    },
    Scene {
        id: "bluff-catch",
        want: Want::Middle,
        paths: &[
            (IP, &["xbc", "xbc", "xb"]),
            (OOP, &["bc", "bc", "b"]),
            (IP, &["xbc", "xx", "b"]),
            (IP, &["xx", "bc", "b"]),
        ],
    },
    Scene {
        id: "taille",
        want: Want::Size,
        paths: &[
            (IP, &["xbc", "xbc", "x"]),
            (OOP, &["bc", "bc", ""]),
            (IP, &["xx", "bc", ""]),
            (IP, &["xbc", "xx", "x"]),
        ],
    },
];

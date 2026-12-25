//! Puzzles : situations tirées d'une graine, résolues, filtrées et notées. Voir docs/puzzles/DECISIONS.md.

pub mod bench;
#[cfg(not(target_arch = "wasm32"))]
pub mod check;
pub mod flop;
pub mod grade;
#[cfg(not(target_arch = "wasm32"))]
pub mod lines;
pub mod live;
pub mod post;
pub mod pre;
pub mod scene;
pub mod session;
pub mod text;
pub mod three;

/// Même graine, même version : même puzzle. À augmenter dès qu'un réglage ou une table change.
pub const VERSION: u32 = 6;

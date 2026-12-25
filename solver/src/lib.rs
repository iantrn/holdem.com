//! Solveur de No-Limit Hold'em de 2 à 9 joueurs, sans dépendance. Voir docs/solver/DECISIONS.md.

#[cfg(not(target_arch = "wasm32"))]
pub mod audit;
pub mod cards;
#[cfg(any(feature = "puzzle", not(target_arch = "wasm32")))]
pub mod deal;
#[cfg(not(target_arch = "wasm32"))]
pub mod flops;
#[cfg(not(target_arch = "wasm32"))]
pub mod formats;
pub mod game;
#[cfg(not(target_arch = "wasm32"))]
pub mod joint;
pub mod multiway;
#[cfg(not(target_arch = "wasm32"))]
pub mod native;
pub mod order;
pub mod prize;
#[cfg(any(feature = "puzzle", not(target_arch = "wasm32")))]
pub mod puzzle;
#[cfg(any(feature = "puzzle", not(target_arch = "wasm32")))]
pub mod puzzle_wasm;
pub mod range;
#[cfg(not(target_arch = "wasm32"))]
pub mod realization;
#[cfg(not(target_arch = "wasm32"))]
pub mod ring;
pub mod sampling;
pub mod solve;
pub mod table;
#[cfg(not(target_arch = "wasm32"))]
pub mod three_way;
#[cfg(not(target_arch = "wasm32"))]
pub mod train;
pub mod tree;
#[cfg(any(feature = "table", not(target_arch = "wasm32")))]
pub mod wasm;
#[cfg(not(target_arch = "wasm32"))]
pub mod whole;
#[cfg(not(target_arch = "wasm32"))]
pub mod worth;

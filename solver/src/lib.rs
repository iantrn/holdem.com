//! Solveur de No-Limit Hold'em de 2 à 9 joueurs, sans dépendance. Voir docs/solver/DECISIONS.md.

#[cfg(not(target_arch = "wasm32"))]
pub mod audit;
pub mod cards;
#[cfg(not(target_arch = "wasm32"))]
pub mod deal;
#[cfg(not(target_arch = "wasm32"))]
pub mod flops;
pub mod game;
#[cfg(not(target_arch = "wasm32"))]
pub mod joint;
#[cfg(not(target_arch = "wasm32"))]
pub mod native;
pub mod prize;
pub mod range;
pub mod sampling;
pub mod solve;
pub mod table;
#[cfg(not(target_arch = "wasm32"))]
pub mod train;
pub mod tree;
#[cfg(target_arch = "wasm32")]
pub mod wasm;
#[cfg(not(target_arch = "wasm32"))]
pub mod whole;

//! Solveur postflop à deux joueurs, sans dépendance. Voir docs/architecture/DECISIONS/0008-solveur.md.

pub mod cards;
pub mod game;
#[cfg(not(target_arch = "wasm32"))]
pub mod native;
pub mod range;
pub mod solve;
pub mod tree;
#[cfg(target_arch = "wasm32")]
pub mod wasm;

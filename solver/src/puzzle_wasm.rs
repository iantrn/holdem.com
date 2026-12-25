//! Interface du module des puzzles, à part de celui du solveur : chacun se télécharge quand il sert.

use crate::puzzle::bench;
use crate::puzzle::session::Session;
use std::cell::RefCell;

#[cfg_attr(target_arch = "wasm32", unsafe(no_mangle))]
pub extern "C" fn bench_evaluator(count: u32) -> f64 {
    bench::evaluator(count)
}
#[cfg_attr(target_arch = "wasm32", unsafe(no_mangle))]
pub extern "C" fn bench_showdown(count: u32) -> f64 {
    bench::showdowns(count)
}
#[cfg_attr(target_arch = "wasm32", unsafe(no_mangle))]
pub extern "C" fn bench_solve(index: u32, cards: usize, rounds: u32) -> f64 {
    bench::solve(&bench::board(index, cards), rounds)
}

#[derive(Default)]
struct State {
    session: Session,
    input: Vec<u8>,
    said: String,
}
thread_local! {
    static STATE: RefCell<State> = RefCell::default();
}

/// Tampon à remplir avant `flops`, `preflop` ou `step`.
#[cfg_attr(target_arch = "wasm32", unsafe(no_mangle))]
pub extern "C" fn puzzle_input(len: usize) -> *mut u8 {
    STATE.with_borrow_mut(|s| {
        s.input = vec![0; len];
        s.input.as_mut_ptr()
    })
}
/// Texte de la dernière réponse.
#[cfg_attr(target_arch = "wasm32", unsafe(no_mangle))]
pub extern "C" fn puzzle_output() -> *const u8 {
    STATE.with_borrow(|s| s.said.as_ptr())
}
#[cfg_attr(target_arch = "wasm32", unsafe(no_mangle))]
pub extern "C" fn puzzle_output_len() -> usize {
    STATE.with_borrow(|s| s.said.len())
}
#[cfg_attr(target_arch = "wasm32", unsafe(no_mangle))]
pub extern "C" fn puzzle_version() -> u32 {
    crate::puzzle::VERSION
}
/// Table de flops d'une ligne, ou, au rang suivant, rivières à trois joueurs.
#[cfg_attr(target_arch = "wasm32", unsafe(no_mangle))]
pub extern "C" fn puzzle_flops(line: usize) -> bool {
    STATE.with_borrow_mut(|s| {
        let data = std::mem::take(&mut s.input);
        if line == crate::puzzle::scene::LINES.len() {
            s.session.rivers(&data)
        } else {
            s.session.flops(line, data)
        }
    })
}
#[cfg_attr(target_arch = "wasm32", unsafe(no_mangle))]
pub extern "C" fn puzzle_preflop() -> bool {
    STATE.with_borrow_mut(|s| {
        let data = std::mem::take(&mut s.input);
        s.session.preflop(&data)
    })
}
/// 0 : le puzzle est prêt. Sinon la cause du rejet, voir `grade::Reject`.
#[cfg_attr(target_arch = "wasm32", unsafe(no_mangle))]
pub extern "C" fn puzzle_open(scene: usize, seed: u32) -> u32 {
    STATE.with_borrow_mut(|s| match s.session.open(scene, seed) {
        Ok(text) => {
            s.said = text;
            0
        }
        Err(r) => r as u32,
    })
}
/// Situation après les actions rangées dans le tampon, une par octet. Faux si elles sont impossibles.
#[cfg_attr(target_arch = "wasm32", unsafe(no_mangle))]
pub extern "C" fn puzzle_step() -> bool {
    STATE.with_borrow_mut(|s| {
        let path: Vec<usize> = s.input.iter().map(|x| *x as usize).collect();
        let text = s.session.step(&path);
        let good = text.is_some();
        s.said = text.unwrap_or_default();
        good
    })
}

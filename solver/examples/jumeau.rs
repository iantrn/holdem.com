//! Exécute en natif les mêmes appels que le navigateur, pour comparer les deux :
//! `npm run solver:compare`. Entrée : fichier d'appels écrit par `scripts/compare-native.ts`, une suite de
//! nombres (rang de l'appel, nombre d'arguments, arguments, longueur de l'entrée, entrée). Sortie : pour
//! chaque appel, sa valeur, la longueur de sa réponse, sa réponse.

use solver::wasm;

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let data = std::fs::read(&args[1]).expect("fichier d'appels");
    let list: Vec<f32> =
        data.chunks_exact(4).map(|c| f32::from_le_bytes(c.try_into().unwrap())).collect();
    let mut out: Vec<f32> = vec![];
    let mut at = 0;
    let mut next = |n: usize| {
        at += n;
        &list[at - n..at]
    };
    while let [call] = *next(1) {
        if call < 0.0 {
            break;
        }
        let count = next(1)[0] as usize;
        let a: Vec<usize> = next(count).iter().map(|x| *x as usize).collect();
        let size = next(1)[0] as usize;
        let input = next(size);
        let at = wasm::input(size);
        // `input` vient de réserver exactement `size` nombres à cette adresse.
        unsafe { std::slice::from_raw_parts_mut(at, size) }.copy_from_slice(input);
        let value = match call as usize {
            0 => wasm::create() as f32,
            1 => {
                wasm::hands(a[0]);
                0.0
            }
            2 => {
                wasm::open_trunk();
                0.0
            }
            3 => {
                wasm::open_branch(a[0]);
                0.0
            }
            4 => {
                wasm::pass_start(a[0], a[1] as u32);
                0.0
            }
            5 => {
                wasm::pass_respond(a[0], a[1] as u32);
                0.0
            }
            6 => wasm::pass_finish(a[0], a[1] as u32) as f32,
            7 => {
                wasm::keep_values();
                0.0
            }
            8 => {
                wasm::look_at_trunk();
                0.0
            }
            9 => wasm::look_at_branch() as f32,
            10 => {
                wasm::equities(a[0]);
                0.0
            }
            11 => wasm::replay_table() as f32,
            12 => wasm::table_odds(a[0], a[1] as u32) as f32,
            13 => wasm::street_open(a[0] as u32) as f32,
            14 => wasm::street_step(a[0] as u32) as f32,
            15 => wasm::street_look() as f32,
            _ => panic!("appel inconnu"),
        };
        let reply = unsafe { std::slice::from_raw_parts(wasm::output(), wasm::output_len()) };
        out.push(value);
        out.push(reply.len() as f32);
        out.extend_from_slice(reply);
    }
    let bytes: Vec<u8> = out.iter().flat_map(|x| x.to_le_bytes()).collect();
    std::fs::write(&args[2], bytes).expect("écriture");
}

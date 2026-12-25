pub const WORK: &str = "target/puzzles";

pub const OUT: &str = "target/puzzles/pret";

pub fn part(line: &str, flop: &[u8; 3]) -> String {
    format!("{WORK}/{line}-{}-{}-{}.flop", flop[0], flop[1], flop[2])
}

/// Un fichier à moitié écrit ne doit jamais passer pour un lot fini.
pub fn write_whole(file: &str, data: &[u8]) {
    std::fs::write(format!("{file}.part"), data).unwrap();
    std::fs::rename(format!("{file}.part"), file).unwrap();
}

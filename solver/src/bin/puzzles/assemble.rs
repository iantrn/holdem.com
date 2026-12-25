use crate::args::Args;
use crate::files::{OUT, part};
use crate::flops::{COUNT, head};
use crate::notes::book;
use solver::puzzle::flop::write_head;
use solver::puzzle::lines;

pub fn run(args: &Args) {
    let count = args.number("--nombre", COUNT);
    std::fs::create_dir_all(OUT).unwrap();
    let book = book();
    let data = book.write();
    std::fs::write(format!("{OUT}/preflop.bin"), &data).unwrap();
    println!("préflop : {} décisions, {} Ko", book.nodes.len(), data.len() / 1000);
    for line in lines::lines() {
        let mut data = write_head(&head(&line));
        let mut found = 0;
        for flop in lines::flops(line.id, count) {
            if let Ok(block) = std::fs::read(part(line.id, &flop)) {
                data.extend(block);
                found += 1;
            }
        }
        if found > 0 {
            std::fs::write(format!("{OUT}/{}.flops", line.id), &data).unwrap();
        }
        println!("{} : {found} flops sur {count}, {} Ko", line.id, data.len() / 1000);
    }
}

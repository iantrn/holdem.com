//! Données et contrôles des puzzles. `puzzles` sans argument donne les commandes.

mod args;
mod assemble;
mod audit;
mod control;
mod files;
mod flops;
mod lots;
mod measure;
mod notes;
mod preflop;
mod recount;
mod three;

use args::Args;

const HELP: &str = "\
  puzzles mesurer            temps natif des calculs types, sur un cœur
  puzzles apprendre          stratégies préflop de chaque table, deux fois, avec un hasard différent
      --id cash-100          une seule table
      --fils 4               apprentissages en même temps
  puzzles flops              après « apprendre » : résout les flops qui manquent dans target/puzzles
      --id bouton-100        une seule ligne
      --nombre 50            flops par ligne
      --fils 4               flops résolus en même temps, un gigaoctet chacun
  puzzles preflop            après « apprendre » : mesure chaque action avant le flop
      --id cash-100          une seule table
  puzzles controler          vérifie des puzzles tirés des tables réunies : règles, notes, taux de rejet
      --scenario barrel      un seul scénario
      --graines 10000        graines par scénario, à partir de --depuis 0
      --mains 10             une main sur dix est jouée jusqu'au bout
      --empreinte            écrit aussi l'empreinte des textes, à comparer avec le navigateur
      --lots                 par lots de 500 graines gardés dans target/puzzles/qualif : reprend où il s'est
                             arrêté, et ajoute des graines tant qu'il manque des puzzles
  puzzles bilan              tableau des lots : rejets, doublons, fautes, accord avec WebAssembly
  puzzles auditer            résout de nouveau des puzzles de turn et de rivière, dix fois plus longtemps (--fois 10)
      --scenario barrel      un seul scénario
      --graines 100          graines par scénario, à partir de --depuis 1000000
      --flops 2              à la place : résout de nouveau autant de flops par ligne, écart trois fois plus petit
      --id bouton-100        une seule ligne ; --rang 25 : à partir du 25e flop de chaque liste, en reculant
      --avant                à la place : relit les notes d'avant le flop dans une stratégie apprise dix fois plus
      --id cash-100,mtt-30   ces tables seulement ; --mains 12 par décision, --donnes 64000 par main
  puzzles recompter          recompte leurs gains main par main, sans les sommes rapides du solveur
      --graines 200          graines par scénario
  puzzles trois              calcule les rivières à trois joueurs qui manquent, puis les réunit dans pret/
      --nombre 300           rivières essayées, --fils 4 en même temps
      --auditer 20           à la place : apprend de nouveau ces premières rivières, dix fois plus longtemps
  puzzles assembler          après `npx tsx scripts/puzzles-solveur.ts` : réunit les tables dans
                             target/puzzles/pret ; `npm run puzzles:pack` les publie";

type Command = fn(&Args);
/// Nom, options reconnues, fonction.
const COMMANDS: [(&str, &str, Command); 11] = [
    ("mesurer", "", measure::run),
    ("apprendre", "--id --fils", preflop::learn),
    ("flops", "--id --nombre --fils", flops::run),
    ("preflop", "--id --fils", preflop::run),
    ("controler", "--scenario --graines --depuis --mains --empreinte --lots --fils", control::run),
    ("bilan", "", lots::balance),
    (
        "auditer",
        "--scenario --graines --depuis --fois --fils --flops --id --rang --suffixe --tours --avant --mains --donnes",
        audit::run,
    ),
    ("recompter", "--scenario --graines --depuis --fils", recount::run),
    ("trois", "--nombre --fils --auditer", three::run),
    ("assembler", "--nombre", assemble::run),
    ("aide", "", |_| println!("{HELP}")),
];

fn main() {
    let words: Vec<String> = std::env::args().skip(1).collect();
    let name = words.first().map_or("aide", String::as_str);
    let Some((_, known, run)) = COMMANDS.iter().find(|c| c.0 == name) else {
        eprintln!("commande inconnue : {name}\n{HELP}");
        std::process::exit(2);
    };
    match Args::read(&words[1.min(words.len())..], known) {
        Ok(args) => run(&args),
        Err(e) => {
            eprintln!("{e}");
            std::process::exit(2);
        }
    }
}

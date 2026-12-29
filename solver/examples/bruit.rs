use solver::{leaves::*, library::*, ring::Ring, sampling::Rng, showdowns::Showdowns, vector::Field, deal::TYPES};
use std::io::Write;
fn main(){
  let cards=Showdowns::load("target/resolutions/equites.bin",4);
  let a:Vec<String>=std::env::args().collect();
  let e=entries().into_iter().find(|e|e.id()==a[1]).unwrap();
  let (learnf,testf):(usize,usize)=(a[2].parse().unwrap(),a[3].parse().unwrap());
  let ring=Ring::new(e.config()); let mut f=Field::new(&ring,&cards);
  let method=Method{quick:Effort{keep:[5,2],rounds:16},fine:Effort{keep:[12,6],rounds:24},every:12};
  let t=std::time::Instant::now();
  let s=solve(&mut f,&Plan{warm:150,rounds:30,passes:20,flops:[learnf,100],method,seed:5},4);
  eprintln!("appris {:.0}s gaps {:?}",t.elapsed().as_secs_f64(),s.gaps);
  let list=spots(&f,2e-5,0.2);
  let mut o=std::io::BufWriter::new(std::fs::File::create(&a[4]).unwrap());
  let mut both=vec![];
  for k in 0..2u64 { let mut known=Known::default(); let mut rng=Rng::new(77+k);
    let (l,c)=known.shares(list.clone(),testf,6,&mut rng);
    measure(&mut f,&mut known,&l,&c,0.0,method,4,(k+9)<<50);
    eprintln!("mesure {k} {} flops {:.0}s gaps {:?}",c.iter().sum::<usize>(),t.elapsed().as_secs_f64(),f.gaps());
    both.push((known,l.iter().map(|s|s.end).zip(c).collect::<std::collections::HashMap<_,_>>())); }
  let combos=cards.combos.0;
  for s in &list { if !both.iter().all(|k|k.0.lines.contains_key(&s.end)) {continue}
    let end=&ring.ends[s.end]; let h=&end.hand; let stack=s.seats.iter().map(|x|h.stacks[*x]).min().unwrap() as f64;
    let lead=s.seats.iter().position(|x|Some(*x)==h.leader).map_or(-1.0,|x|x as f64);
    let mut row=vec![s.end as f64,s.seats[0] as f64,s.seats[1] as f64,s.odds as f64,s.pot as f64,stack,lead,both[0].1[&s.end] as f64];
    for p in 0..2 { row.extend((0..TYPES).map(|t|(s.ranges[p].0[t]*combos[t]) as f64)); }
    for k in &both { for p in 0..2 { row.extend(k.0.lines[&s.end].cells()[p].iter().flatten()); } }
    for x in row { o.write_all(&(x as f32).to_le_bytes()).unwrap(); } }
}

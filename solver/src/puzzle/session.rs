//! Ce que l'application demande : charger les tables, ouvrir un puzzle, avancer d'une action.
//! Le module du navigateur et les contrôles natifs passent par le même chemin.

use crate::puzzle::flop::Table;
use crate::puzzle::grade::Reject;
use crate::puzzle::post::Hand;
use crate::puzzle::pre::{self, Book, Deal};
use crate::puzzle::scene;

/// Scénarios : ceux d'avant le flop d'abord, puis les autres. L'ordre fait partie de la version.
pub const COUNT: usize = pre::SCENES.len() + scene::SCENES.len();

pub fn name(scene: usize) -> &'static str {
    match scene.checked_sub(pre::SCENES.len()) {
        None => pre::SCENES[scene],
        Some(k) => scene::SCENES[k].id,
    }
}

enum Current {
    Before(Deal),
    After(Box<Hand>),
}

#[derive(Default)]
pub struct Session {
    pub tables: Vec<Option<Table>>,
    pub book: Book,
    current: Option<Current>,
    /// Tirages écartés pour le dernier puzzle, par cause.
    pub rejects: [u32; 6],
}

impl Session {
    /// Table de flops de la ligne `line`. Faux si elle est illisible.
    pub fn flops(&mut self, line: usize, data: Vec<u8>) -> bool {
        self.tables.resize_with(scene::LINES.len(), || None);
        let (Ok(table), Some(place)) = (Table::read(data), self.tables.get_mut(line)) else {
            return false;
        };
        *place = Some(table);
        true
    }

    pub fn preflop(&mut self, data: &[u8]) -> bool {
        let book = Book::read(data);
        let good = book.is_some();
        self.book = book.unwrap_or_default();
        good
    }

    /// Première situation du puzzle d'une graine.
    pub fn open(&mut self, scene: usize, seed: u32) -> Result<String, Reject> {
        self.rejects = [0; 6];
        self.current = None;
        let next = match scene.checked_sub(pre::SCENES.len()) {
            None => Current::Before(Deal::make(&self.book, scene, seed, &mut self.rejects)?),
            Some(k) if k < scene::SCENES.len() => {
                Current::After(Box::new(Hand::make(&self.tables, k, seed, &mut self.rejects)?))
            }
            _ => return Err(Reject::Missing),
        };
        self.current = Some(next);
        self.step(&[]).ok_or(Reject::Flat)
    }

    /// Contrôle du puzzle ouvert par un calcul bien plus long, voir `Hand::again`.
    #[cfg(not(target_arch = "wasm32"))]
    pub fn again(&self, times: u32) -> Option<Vec<[[f32; 2]; 2]>> {
        let Some(Current::After(hand)) = &self.current else { return None };
        hand.again(&self.tables, times)
    }

    /// Contre-calcul main par main du puzzle ouvert, voir `Hand::recount`.
    #[cfg(not(target_arch = "wasm32"))]
    pub fn recount(&self) -> Option<Vec<[f32; 2]>> {
        let Some(Current::After(hand)) = &self.current else { return None };
        hand.recount(&self.tables)
    }

    /// Situation après les actions `path` du joueur.
    pub fn step(&mut self, path: &[usize]) -> Option<String> {
        match self.current.as_mut()? {
            Current::Before(deal) => deal.tell(&self.book, path),
            Current::After(hand) => hand.tell(&self.tables, path),
        }
    }
}

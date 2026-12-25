//! Écriture du texte JSON lu par l'application. Des entiers seulement : le même texte partout.

use crate::table::Act;

#[derive(Default)]
pub struct Text(pub String);

impl Text {
    pub fn open(&mut self, c: char) -> &mut Text {
        self.comma();
        self.0.push(c);
        self
    }
    pub fn close(&mut self, c: char) -> &mut Text {
        self.0.push(c);
        self
    }
    fn comma(&mut self) {
        if !matches!(self.0.chars().last(), None | Some('{' | '[' | ':')) {
            self.0.push(',');
        }
    }
    pub fn key(&mut self, name: &str) -> &mut Text {
        self.comma();
        self.0.push('"');
        self.0.push_str(name);
        self.0.push_str("\":");
        self
    }
    pub fn int(&mut self, x: i64) -> &mut Text {
        self.comma();
        self.0.push_str(&x.to_string());
        self
    }
    pub fn ints(&mut self, list: impl IntoIterator<Item = i64>) -> &mut Text {
        self.open('[');
        list.into_iter().for_each(|x| {
            self.int(x);
        });
        self.close(']')
    }
    pub fn put(&mut self, name: &str, x: i64) -> &mut Text {
        self.key(name).int(x)
    }
    pub fn word(&mut self, name: &str, x: &str) -> &mut Text {
        self.key(name);
        self.0.push('"');
        self.0.push_str(x);
        self.0.push('"');
        self
    }
    /// Une valeur sans unité, multipliée par `scale`. Rien de lisible : -1.
    pub fn scaled(&mut self, name: &str, x: f32, scale: f32) -> &mut Text {
        self.put(name, if x.is_finite() { (x * scale).round() as i64 } else { -1 })
    }
    /// Ce qu'il faut pour rejouer le coup avant le flop : la table, puis genre et montant de chaque action.
    /// `rake` : part du pot, et plafond en centièmes de grosse blinde.
    pub fn context(
        &mut self,
        players: u8,
        button: u8,
        stack: i64,
        ante: i64,
        rake: [f32; 2],
        line: &[Act],
    ) {
        self.key("rake").ints([(rake[0] * 1000.0).round() as i64, rake[1].round() as i64]);
        self.put("players", players as i64).put("button", button as i64);
        self.put("stack", stack).put("ante", ante).key("line").open('[');
        for a in line {
            let (kind, to) = act(a);
            self.ints([kind, to]);
        }
        self.close(']');
    }
}

/// Genre et montant d'une action : 0 se coucher, 1 parole, 2 suivre, 3 miser ou relancer à.
pub fn act(a: &Act) -> (i64, i64) {
    match a {
        Act::Fold => (0, 0),
        Act::Check => (1, 0),
        Act::Call => (2, 0),
        Act::To(x) => (3, *x),
    }
}

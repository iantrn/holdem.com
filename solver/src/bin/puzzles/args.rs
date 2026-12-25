/// Arguments d'une commande : `--nom valeur`, ou `--nom` seul.
pub struct Args(Vec<String>);

impl Args {
    /// Une option inconnue arrête tout : mal écrite, elle laisserait courir des heures la valeur par défaut.
    pub fn read(words: &[String], known: &str) -> Result<Args, String> {
        let mut options = words.iter().filter(|w| w.starts_with("--"));
        match options.find(|w| !known.split(' ').any(|k| k == *w)) {
            Some(w) => Err(format!("option inconnue : {w}. Options : {known}")),
            None => Ok(Args(words.to_vec())),
        }
    }
    pub fn has(&self, name: &str) -> bool {
        self.0.iter().any(|a| a == name)
    }
    pub fn text(&self, name: &str) -> Option<String> {
        self.0.get(self.0.iter().position(|a| a == name)? + 1).cloned()
    }
    pub fn number(&self, name: &str, default: usize) -> usize {
        self.text(name).map_or(default, |x| x.parse().unwrap_or_else(|_| panic!("{name}")))
    }
}

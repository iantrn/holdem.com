//! Tris du module WebAssembly. Celui de la bibliothèque standard se recopie pour chaque type d'élément :
//! un seul tri par clé allège le téléchargement.

/// Rangs de 0 à `n - 1`, par clé croissante. À clé égale, l'ordre de départ reste. Tri fusion.
pub fn order(n: usize, key: &dyn Fn(usize) -> f64) -> Vec<usize> {
    let mut from: Vec<(f64, usize)> = (0..n).map(|i| (key(i), i)).collect();
    let mut to = from.clone();
    let mut width = 1;
    while width < n {
        for start in (0..n).step_by(2 * width) {
            let middle = (start + width).min(n);
            let end = (start + 2 * width).min(n);
            let (mut a, mut b) = (start, middle);
            for slot in &mut to[start..end] {
                let left = b == end || (a < middle && from[a].0 <= from[b].0);
                *slot = from[if left { a } else { b }];
                if left { a += 1 } else { b += 1 }
            }
        }
        std::mem::swap(&mut from, &mut to);
        width *= 2;
    }
    from.into_iter().map(|x| x.1).collect()
}

/// Range une liste par clé croissante.
pub fn sort_by<T: Copy>(list: &mut [T], key: impl Fn(&T) -> f64) {
    let copy = list.to_vec();
    let ranks = order(copy.len(), &|i| key(&copy[i]));
    list.iter_mut().zip(ranks).for_each(|(x, r)| *x = copy[r]);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn meme_ordre_que_le_tri_stable_standard() {
        let mut rng = crate::sampling::Rng::new(5);
        for n in 0..200 {
            let list: Vec<(u32, usize)> = (0..n).map(|i| (rng.below(40) as u32, i)).collect();
            let mut expected = list.clone();
            expected.sort_by_key(|x| x.0);
            let mut found = list;
            sort_by(&mut found, |x| x.0 as f64);
            assert_eq!(found, expected);
        }
    }
}

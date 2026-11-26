//! Text embeddings: the `Embedder` trait, the vector codec and a deterministic fake for tests.
use super::Result;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Kind {
    Query,
    Passage,
}

pub trait Embedder {
    /// One L2-normalised vector per text, in order.
    fn embed(&self, texts: &[&str], kind: Kind) -> Result<Vec<Vec<f32>>>;
}

pub fn normalize(v: &mut [f32]) {
    let norm = v.iter().map(|x| x * x).sum::<f32>().sqrt();
    if norm > 0.0 {
        v.iter_mut().for_each(|x| *x /= norm);
    }
}

/// f32 little-endian, the on-disk format of `vectors.data`.
pub fn encode(v: &[f32]) -> Vec<u8> {
    v.iter().flat_map(|x| x.to_le_bytes()).collect()
}

pub fn decode(bytes: &[u8]) -> Option<Vec<f32>> {
    bytes.len().is_multiple_of(4).then(|| {
        bytes
            .as_chunks::<4>()
            .0
            .iter()
            .map(|b| f32::from_le_bytes(*b))
            .collect()
    })
}

/// Cosine similarity of two normalised vectors.
pub fn dot(a: &[f32], b: &[f32]) -> f32 {
    a.iter().zip(b).map(|(x, y)| x * y).sum()
}

#[cfg(test)]
pub use fake::Fake;

#[cfg(test)]
mod fake {
    use super::*;
    use sha2::{Digest, Sha256};

    /// Hashed bag of words: texts sharing words get a high cosine. Deterministic, no model.
    pub struct Fake;

    const DIM: usize = 64;

    impl Embedder for Fake {
        fn embed(&self, texts: &[&str], _: Kind) -> Result<Vec<Vec<f32>>> {
            Ok(texts
                .iter()
                .map(|text| {
                    let mut v = vec![0.0; DIM];
                    let lower = text.to_lowercase();
                    for word in lower
                        .split(|c: char| !c.is_alphanumeric())
                        .filter(|w| !w.is_empty())
                    {
                        let h = Sha256::digest(word.as_bytes());
                        v[h[0] as usize % DIM] += if h[1] & 1 == 0 { 1.0 } else { -1.0 };
                    }
                    normalize(&mut v);
                    v
                })
                .collect())
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn vectors_round_trip_through_bytes() {
        let v = vec![0.5, -1.25, 3.0e-3, 0.0];
        assert_eq!(decode(&encode(&v)).unwrap(), v);
        assert_eq!(encode(&[1.0])[..], 1.0f32.to_le_bytes());
        assert!(decode(&[1, 2, 3]).is_none());
    }

    #[test]
    fn normalize_gives_unit_length_and_keeps_zero() {
        let mut v = vec![3.0, 4.0];
        normalize(&mut v);
        assert!((dot(&v, &v) - 1.0).abs() < 1e-6);
        let mut zero = vec![0.0; 3];
        normalize(&mut zero);
        assert_eq!(zero, vec![0.0; 3]);
    }

    #[test]
    fn fake_is_deterministic_normalised_and_ranks_shared_words_higher() {
        let out = Fake
            .embed(
                &["red apple pie", "apple pie", "quantum field"],
                Kind::Passage,
            )
            .unwrap();
        let again = Fake.embed(&["red apple pie"], Kind::Query).unwrap();
        assert_eq!(out[0], again[0]);
        assert!((dot(&out[0], &out[0]) - 1.0).abs() < 1e-5);
        assert!(dot(&out[0], &out[1]) > dot(&out[0], &out[2]));
    }
}

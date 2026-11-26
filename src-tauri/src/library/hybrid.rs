//! Hybrid retrieval: FTS5 and cosine rankings fused with reciprocal rank fusion.
use super::embed::{Embedder, Kind};
use super::search::{self, Hit, Words};
use super::*;
use rusqlite::{Connection, OptionalExtension};
use std::collections::HashMap;

/// Candidates taken from each ranking before fusion.
const POOL: usize = 50;
/// Reciprocal rank fusion constant.
const RRF_K: f32 = 60.0;
const MAX_QUERY: usize = 2048;
pub(super) const MAX_LIMIT: usize = 50;
const MAX_DOCUMENTS: usize = 500;

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct ScoredHit {
    #[serde(flatten)]
    pub hit: Hit,
    pub score: f32,
}

/// A hit plus the full chunk text, for the tutor's prompt.
pub(crate) struct Passage {
    pub hit: ScoredHit,
    #[allow(dead_code)] // read by the tutor, which is not built yet
    pub text: String,
}

/// Sums 1/(k+rank) over the rankings; best first, ties in order of first appearance.
fn fuse(rankings: &[Vec<String>]) -> Vec<(String, f32)> {
    let mut scores: Vec<(String, f32)> = Vec::new();
    let mut position = HashMap::new();
    for ranking in rankings {
        for (rank, id) in ranking.iter().enumerate() {
            let at = *position.entry(id.clone()).or_insert_with(|| {
                scores.push((id.clone(), 0.0));
                scores.len() - 1
            });
            scores[at].1 += 1.0 / (RRF_K + rank as f32 + 1.0);
        }
    }
    scores.sort_by(|a, b| b.1.total_cmp(&a.1));
    scores
}

fn semantic_hit(db: &Connection, id: i64) -> Result<Option<Hit>> {
    Ok(db
        .query_row(
            "SELECT d.id,d.title,c.text,c.start,c.end,c.start_utf16,c.end_utf16
             FROM chunks c JOIN documents d ON d.id=c.document_id WHERE c.id=?",
            [id],
            |r| {
                let document_id: String = r.get(0)?;
                let start: i64 = r.get(3)?;
                Ok(Hit {
                    chunk_id: search::chunk_id(&document_id, start),
                    document_id,
                    title: r.get(1)?,
                    snippet: search::snippet(&r.get::<_, String>(2)?, ""),
                    start,
                    end: r.get(4)?,
                    start_utf16: r.get(5)?,
                    end_utf16: r.get(6)?,
                })
            },
        )
        .optional()?)
}

/// Lexical hits alone when there is no embedder or nothing is embedded yet.
pub(super) fn hybrid(
    db: &Connection,
    embedder: Option<&dyn Embedder>,
    query: &str,
    docs: Option<&[uuid::Uuid]>,
    limit: usize,
) -> Result<Vec<ScoredHit>> {
    if query.len() > MAX_QUERY {
        return Err(Error::InvalidQuery);
    }
    let docs: Option<Vec<String>> = docs.map(|d| d.iter().map(ToString::to_string).collect());
    if limit == 0 || query.trim().is_empty() || docs.as_ref().is_some_and(Vec::is_empty) {
        return Ok(Vec::new());
    }
    let mut by_id: HashMap<String, Hit> = HashMap::new();
    let mut rankings = Vec::new();
    let lexical = search::find_in(db, query, POOL as u32, docs.as_deref(), Words::Any)?;
    rankings.push(lexical.iter().map(|h| h.chunk_id.clone()).collect());
    by_id.extend(lexical.into_iter().map(|h| (h.chunk_id.clone(), h)));
    let vector = match embedder {
        Some(e) if vectors::counts(db)?.1 > 0 => e
            .embed(&[query], Kind::Query)
            .ok()
            .and_then(|mut v| v.pop()),
        _ => None,
    };
    if let Some(vector) = vector {
        let mut ranking = Vec::new();
        for id in vectors::nearest(db, &vector, docs.as_deref(), POOL)? {
            if let Some(hit) = semantic_hit(db, id)? {
                ranking.push(hit.chunk_id.clone());
                by_id.entry(hit.chunk_id.clone()).or_insert(hit);
            }
        }
        rankings.push(ranking);
    }
    Ok(fuse(&rankings)
        .into_iter()
        .take(limit)
        .filter_map(|(id, score)| by_id.remove(&id).map(|hit| ScoredHit { hit, score }))
        .collect())
}

pub(super) fn validate(query: &str, docs: Option<&[uuid::Uuid]>, limit: usize) -> Result<()> {
    if query.len() > MAX_QUERY || limit > MAX_LIMIT || docs.is_some_and(|d| d.len() > MAX_DOCUMENTS)
    {
        return Err(Error::InvalidQuery);
    }
    Ok(())
}

/// The best passages for the tutor. Call inside `blocking`; embeds the query on this thread.
pub(crate) fn retrieve(
    lib: &Library,
    query: &str,
    docs: Option<&[uuid::Uuid]>,
    limit: usize,
) -> Result<Vec<Passage>> {
    validate(query, docs, limit)?;
    let dir = lib.models_dir();
    lib.with_index(&lib.vault()?, |db| {
        let model = if vectors::counts(&db)?.1 > 0 {
            model::shared(&dir).ok()
        } else {
            None
        };
        let embedder = model.as_deref().map(|m| m as &dyn Embedder);
        hybrid(&db, embedder, query, docs, limit)?
            .into_iter()
            .map(|hit| {
                let text = db.query_row(
                    "SELECT text FROM chunks WHERE document_id=? AND start=?",
                    rusqlite::params![hit.hit.document_id, hit.hit.start],
                    |r| r.get(0),
                )?;
                Ok(Passage { hit, text })
            })
            .collect()
    })
}

#[cfg(test)]
mod tests {
    use super::super::embed::{normalize, Fake};
    use super::super::vectors_tests::{embed_all, indexed};
    use super::*;

    struct Fixed(Vec<f32>);
    impl Embedder for Fixed {
        fn embed(&self, texts: &[&str], _: Kind) -> Result<Vec<Vec<f32>>> {
            Ok(texts.iter().map(|_| self.0.clone()).collect())
        }
    }

    fn ids(hits: &[ScoredHit]) -> Vec<&str> {
        hits.iter().map(|h| h.hit.title.as_str()).collect()
    }

    fn list(items: &[&str]) -> Vec<String> {
        items.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn fusion_rewards_agreement_and_breaks_ties_by_first_appearance() {
        let fused = fuse(&[list(&["a", "b", "c"]), list(&["c", "a"])]);
        let order: Vec<_> = fused.iter().map(|f| f.0.as_str()).collect();
        // a: ranks 1 and 2, c: ranks 3 and 1, b: rank 2 only.
        assert_eq!(order, ["a", "c", "b"]);
        assert!((fused[0].1 - (1.0 / (RRF_K + 1.0) + 1.0 / (RRF_K + 2.0))).abs() < 1e-6);
        let single: Vec<_> = fuse(&[list(&["x"]), list(&["y"])])
            .into_iter()
            .map(|f| f.0)
            .collect();
        assert_eq!(single, ["x", "y"]);
    }

    const NOTES: [(&str, &str); 3] = [
        ("memory.md", "Spaced repetition strengthens memory"),
        ("palace.md", "A memory palace stores images"),
        ("physics.md", "Quantum field theory"),
    ];

    #[test]
    fn hybrid_combines_lexical_and_semantic_rankings() {
        let (_t, _lib, mut db) = indexed(&NOTES);
        embed_all(&mut db);
        let hits = hybrid(&db, Some(&Fake), "memory repetition", None, 10).unwrap();
        assert_eq!(ids(&hits)[0], "memory");
        assert!(hits[0].score > hits[1].score);
        assert!(
            hits[0].hit.snippet.contains('⟦'),
            "lexical highlight is kept"
        );
        assert_eq!(
            hits[0].hit.chunk_id,
            format!("{}:{}", hits[0].hit.document_id, hits[0].hit.start)
        );
        assert_eq!(
            hybrid(&db, Some(&Fake), "memory", None, 1).unwrap().len(),
            1
        );
    }

    #[test]
    fn semantic_neighbours_appear_without_a_lexical_match() {
        let (_t, _lib, mut db) = indexed(&NOTES);
        embed_all(&mut db);
        let mut target = Fake
            .embed(&["Quantum field theory"], Kind::Query)
            .unwrap()
            .remove(0);
        normalize(&mut target);
        let hits = hybrid(&db, Some(&Fixed(target)), "zzzz", None, 3).unwrap();
        assert_eq!(ids(&hits)[0], "physics");
        assert!(search::find(&db, "zzzz", 5).unwrap().is_empty());
    }

    #[test]
    fn results_are_restricted_to_the_given_documents() {
        let (_t, _lib, mut db) = indexed(&NOTES);
        embed_all(&mut db);
        let id = |title: &str| -> uuid::Uuid {
            db.query_row("SELECT id FROM documents WHERE title=?", [title], |r| {
                r.get::<_, String>(0)
            })
            .unwrap()
            .parse()
            .unwrap()
        };
        let only = [id("palace")];
        for embedder in [None, Some(&Fake as &dyn Embedder)] {
            let hits = hybrid(&db, embedder, "memory quantum", Some(&only), 10).unwrap();
            assert_eq!(ids(&hits), ["palace"]);
        }
        assert!(hybrid(&db, Some(&Fake), "memory", Some(&[]), 10)
            .unwrap()
            .is_empty());
    }

    #[test]
    fn falls_back_to_lexical_without_vectors_or_model() {
        let (_t, _lib, mut db) = indexed(&NOTES);
        let lexical = hybrid(&db, None, "memory", None, 10).unwrap();
        assert_eq!(lexical.len(), 2);
        // A model but nothing embedded yet: same answer.
        assert_eq!(
            hybrid(&db, Some(&Fake), "memory", None, 10).unwrap(),
            lexical
        );
        // Vectors of another dimension are ignored rather than failing.
        let rows = vectors::missing(&db, 10).unwrap();
        let odd: Vec<Vec<f32>> = rows.iter().map(|_| vec![1.0, 0.0]).collect();
        vectors::store(&mut db, &rows, &odd).unwrap();
        assert_eq!(
            hybrid(&db, Some(&Fake), "memory", None, 10).unwrap(),
            lexical
        );
    }

    #[test]
    fn long_natural_questions_match_any_word() {
        let (_t, _lib, db) = indexed(&NOTES);
        let q = "what is the best way to make my memory last longer when I study every day for the exam at school in the autumn term with friends and family";
        assert_eq!(hybrid(&db, None, q, None, 5).unwrap().len(), 2);
    }

    #[test]
    fn input_is_validated() {
        let docs = vec![uuid::Uuid::nil(); 501];
        assert_eq!(validate("q", Some(&docs), 5), Err(Error::InvalidQuery));
        assert_eq!(validate("q", None, 51), Err(Error::InvalidQuery));
        assert_eq!(
            validate(&"q".repeat(2049), None, 5),
            Err(Error::InvalidQuery)
        );
        assert_eq!(validate("q", Some(&docs[..500]), 50), Ok(()));
    }

    #[test]
    fn retrieve_returns_chunk_text_and_works_without_a_model() {
        let (_t, lib, db) = indexed(&NOTES);
        drop(db);
        let passages = retrieve(&lib, "quantum", None, 3).unwrap();
        assert_eq!(passages.len(), 1);
        assert_eq!(passages[0].text, "Quantum field theory");
        assert_eq!(
            retrieve(&lib, "x", None, 99).err(),
            Some(Error::InvalidQuery)
        );
    }
}

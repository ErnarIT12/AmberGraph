//! Hybrid retrieval: FTS5 and cosine rankings fused with reciprocal rank fusion.
use super::embed::{Embedder, Kind};
use super::search::{self, Hit, Words};
use super::*;
use rusqlite::Connection;
use std::collections::HashMap;

/// Candidates taken from each ranking before fusion.
const POOL: usize = 50;
// Reciprocal rank fusion, tuned on the RAG eval (docs/architecture/rag-eval.md, #36). With the
// usual k = 60 and equal weights, any passage found by both rankings beat every passage found
// by one, so the common words behind most keyword hits buried answers that only the vectors
// find (MRR .773 against .839 for vectors alone, 233 passages). A steep decay (k = 1) and a
// half-weight keyword vote keep an exact term worth about a third-place vector hit: it lifts a
// name, date or number to the top without outvoting a clear semantic match (MRR .855).
pub(super) const FUSION: Fusion = Fusion {
    k: 1.0,
    keyword_weight: 0.5,
};

/// The two settings of the rank fusion; the eval compares others.
#[derive(Clone, Copy, Debug)]
pub(super) struct Fusion {
    pub k: f32,
    pub keyword_weight: f32,
}
pub(crate) const MAX_QUERY: usize = 2048;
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
    pub text: String,
}

/// Ranks are zero-based here.
fn score(fusion: Fusion, lexical: Option<usize>, semantic: Option<usize>) -> f32 {
    let vote = |rank: usize| 1.0 / (fusion.k + 1.0 + rank as f32);
    lexical.map_or(0.0, |r| fusion.keyword_weight * vote(r)) + semantic.map_or(0.0, vote)
}

/// Batch lookup by the lexical document/offset keys and the vector rowids.
fn candidate_statement<'a>(
    db: &'a Connection,
    lexical: &[Hit],
    neighbors: &[vectors::Neighbor<'_>],
) -> Result<rusqlite::Statement<'a>> {
    let lexical_rows = if lexical.is_empty() {
        "SELECT NULL,NULL WHERE 0".to_owned()
    } else {
        format!("VALUES {}", vec!["(?,?)"; lexical.len()].join(","))
    };
    let rowids = vec!["?"; neighbors.len()].join(",");
    let sql = format!(
        "WITH lexical(doc,start) AS ({lexical_rows}), wanted(id) AS (
           SELECT c.id FROM lexical JOIN chunks c ON c.document_id=lexical.doc AND c.start=lexical.start
           UNION SELECT id FROM chunks WHERE id IN ({rowids}))
         SELECT c.id,d.id,d.title,c.text,c.start,c.end,c.start_utf16,c.end_utf16,v.data,c.page,c.page_end
         FROM wanted JOIN chunks c ON c.id=wanted.id JOIN documents d ON d.id=c.document_id
         LEFT JOIN vectors v ON v.chunk_id=c.id"
    );
    let mut statement = db.prepare(&sql)?;
    for (i, h) in lexical.iter().enumerate() {
        statement.raw_bind_parameter(2 * i + 1, &h.document_id)?;
        statement.raw_bind_parameter(2 * i + 2, h.start)?;
    }
    for (i, n) in neighbors.iter().enumerate() {
        statement.raw_bind_parameter(2 * lexical.len() + i + 1, n.id)?;
    }
    Ok(statement)
}

fn passages(
    db: &Connection,
    query: &str,
    docs: Option<&[String]>,
    neighbors: &[vectors::Neighbor<'_>],
    limit: usize,
    fusion: Fusion,
) -> Result<Vec<Passage>> {
    let lexical = search::find_in(db, query, POOL as u32, docs, Words::Any)?;
    if lexical.is_empty() && neighbors.is_empty() {
        return Ok(Vec::new());
    }
    let mut statement = candidate_statement(db, &lexical, neighbors)?;
    let mut rows = statement.raw_query();
    let mut highlights: HashMap<_, _> = lexical
        .into_iter()
        .enumerate()
        .map(|(rank, h)| (h.chunk_id.clone(), (rank, h)))
        .collect();
    let by_row: HashMap<_, _> = neighbors
        .iter()
        .enumerate()
        .map(|(rank, n)| (n.id, (rank, n.bytes)))
        .collect();
    let mut ranked = Vec::new();
    while let Some(row) = rows.next()? {
        let rowid: i64 = row.get(0)?;
        let document_id: String = row.get(1)?;
        if docs.is_some_and(|d| !d.contains(&document_id)) {
            continue;
        }
        let text: String = row.get(3)?;
        let start = row.get(4)?;
        let id = search::chunk_id(&document_id, start);
        let lexical_hit = highlights.remove(id.as_str());
        let bytes = row.get_ref(8)?.as_blob().ok();
        // A rebuild may reuse a rowid during the scan. Recheck the bytes and
        // the document scope before returning a semantic citation.
        let semantic_rank = by_row
            .get(&rowid)
            .filter(|(_, old)| bytes == Some(*old))
            .map(|&(rank, _)| rank);
        if semantic_rank.is_none() && lexical_hit.is_none() {
            continue;
        }
        let lexical_rank = lexical_hit.as_ref().map(|(rank, _)| *rank);
        let hit = match lexical_hit {
            Some((_, hit)) => hit,
            None => Hit {
                chunk_id: id.clone(),
                document_id,
                title: row.get(2)?,
                snippet: text.chars().take(150).collect(),
                start,
                end: row.get(5)?,
                start_utf16: row.get(6)?,
                end_utf16: row.get(7)?,
                page: row.get(9)?,
                page_end: row.get(10)?,
            },
        };
        let score = score(fusion, lexical_rank, semantic_rank);
        // Preserve first appearance (FTS, then vectors) when votes tie.
        let order = lexical_rank.unwrap_or(POOL + semantic_rank.unwrap_or_default());
        ranked.push((
            order,
            Passage {
                hit: ScoredHit { hit, score },
                text,
            },
        ));
    }
    ranked
        .sort_unstable_by(|(ao, a), (bo, b)| b.hit.score.total_cmp(&a.hit.score).then(ao.cmp(bo)));
    Ok(ranked.into_iter().take(limit).map(|(_, p)| p).collect())
}

pub(super) fn validate(query: &str, docs: Option<&[uuid::Uuid]>, limit: usize) -> Result<()> {
    if query.len() > MAX_QUERY || limit > MAX_LIMIT || docs.is_some_and(|d| d.len() > MAX_DOCUMENTS)
    {
        return Err(Error::InvalidQuery);
    }
    Ok(())
}

/// Called inside a blocking library operation. Release its file lock around
/// model loading/inference and scoring. No SQLite handle crosses either gap.
pub(crate) fn retrieve(
    lib: &Library,
    query: &str,
    docs: Option<&[uuid::Uuid]>,
    limit: usize,
) -> Result<Vec<Passage>> {
    let embed = || {
        model::shared(&lib.models_dir())
            .ok()?
            .embed(&[query], Kind::Query)
            .ok()?
            .pop()
    };
    retrieve_with(lib, query, docs, limit, FUSION, embed, || ())
}

/// `embed_query` and `before_scan` run in the two gaps where the library lock is released.
fn retrieve_with(
    lib: &Library,
    query: &str,
    docs: Option<&[uuid::Uuid]>,
    limit: usize,
    fusion: Fusion,
    embed_query: impl FnOnce() -> Option<Vec<f32>>,
    before_scan: impl FnOnce(),
) -> Result<Vec<Passage>> {
    validate(query, docs, limit)?;
    if limit == 0 || query.trim().is_empty() || docs.is_some_and(<[_]>::is_empty) {
        return Ok(Vec::new());
    }
    let vault = lib.vault()?;
    let docs = docs.map(|d| d.iter().map(ToString::to_string).collect::<Vec<_>>());
    let docs = docs.as_deref();
    let keywords_only = |db: Connection| passages(&db, query, docs, &[], limit, fusion);
    // One connection answers whether there is anything to embed for, and if not, the query.
    let embeddable = lib.with_index(&vault, |db| {
        if vectors::any(&db, docs)? {
            Ok(None)
        } else {
            keywords_only(db).map(Some)
        }
    })?;
    if let Some(found) = embeddable {
        return Ok(found);
    }
    let Some(vector) = lib.compute(&vault, embed_query)?.filter(|v| !v.is_empty()) else {
        return lib.with_index(&vault, keywords_only);
    };
    let snapshot = lib.with_index(&vault, |db| {
        vectors::Snapshot::read(&db, vector.len(), docs)
    })?;
    if snapshot.is_empty() {
        return lib.with_index(&vault, keywords_only);
    }
    let neighbors = lib.compute(&vault, || {
        before_scan();
        snapshot.nearest(&vector, POOL)
    })?;
    lib.with_index(&vault, |db| {
        passages(&db, query, docs, &neighbors, limit, fusion)
    })
}

#[cfg(test)]
pub(super) fn hybrid(
    lib: &Library,
    model: Option<&dyn Embedder>,
    query: &str,
    docs: Option<&[uuid::Uuid]>,
    limit: usize,
) -> Result<Vec<ScoredHit>> {
    hybrid_with(lib, model, query, docs, limit, FUSION)
}

#[cfg(test)]
pub(super) fn hybrid_with(
    lib: &Library,
    model: Option<&dyn Embedder>,
    query: &str,
    docs: Option<&[uuid::Uuid]>,
    limit: usize,
    fusion: Fusion,
) -> Result<Vec<ScoredHit>> {
    let embed = || model?.embed(&[query], Kind::Query).ok()?.pop();
    let found = retrieve_with(lib, query, docs, limit, fusion, embed, || ())?;
    Ok(found.into_iter().map(|p| p.hit).collect())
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

    #[test]
    fn fusion_keeps_exact_hits_near_the_top_and_gives_a_keyword_vote_half_the_weight() {
        let score = |l, s| super::score(FUSION, l, s);
        assert!(score(Some(0), None) > score(None, Some(4)));
        assert!(score(None, Some(0)) > score(Some(25), Some(2)));
        assert!(score(Some(0), Some(0)) > score(None, Some(0)));
    }

    const NOTES: [(&str, &str); 3] = [
        ("memory.md", "Spaced repetition strengthens memory"),
        ("palace.md", "A memory palace stores images"),
        ("physics.md", "Quantum field theory"),
    ];

    #[test]
    fn hybrid_combines_lexical_and_semantic_rankings() {
        let (_t, lib, mut db) = indexed(&NOTES);
        embed_all(&mut db);
        let hits = hybrid(&lib, Some(&Fake), "memory repetition", None, 10).unwrap();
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
            hybrid(&lib, Some(&Fake), "memory", None, 1).unwrap().len(),
            1
        );
    }

    #[test]
    fn semantic_neighbours_appear_without_a_lexical_match() {
        let (_t, lib, mut db) = indexed(&NOTES);
        embed_all(&mut db);
        let mut target = Fake
            .embed(&["Quantum field theory"], Kind::Query)
            .unwrap()
            .remove(0);
        normalize(&mut target);
        let hits = hybrid(&lib, Some(&Fixed(target)), "zzzz", None, 3).unwrap();
        assert_eq!(ids(&hits)[0], "physics");
        assert!(search::find(&db, "zzzz", 5).unwrap().is_empty());
    }

    #[test]
    fn a_passage_found_by_meaning_only_carries_its_pages() {
        let book = format!(
            "---\nid: {}\ntitle: Optics\nsource_sha256: abc\nimported_at: 0\nkind: pdf\n---\n\
             <!-- page 44 -->\nLight is a wave.\n<!-- page 45 -->\nIt travels fast.",
            uuid::Uuid::from_u128(7)
        );
        let (_t, lib, mut db) = indexed(&[("optics.md", &book)]);
        embed_all(&mut db);
        let mut target = Fake
            .embed(&[BookText::from_note(&book).text()], Kind::Query)
            .unwrap()
            .remove(0);
        normalize(&mut target);
        let hits = hybrid(&lib, Some(&Fixed(target)), "zzzz", None, 3).unwrap();
        assert!(search::find(&db, "zzzz", 5).unwrap().is_empty());
        assert_eq!(
            (hits[0].hit.page, hits[0].hit.page_end),
            (Some(44), Some(45))
        );
    }

    #[test]
    fn results_are_restricted_to_the_given_documents() {
        let (_t, lib, mut db) = indexed(&NOTES);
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
            let hits = hybrid(&lib, embedder, "memory quantum", Some(&only), 10).unwrap();
            assert_eq!(ids(&hits), ["palace"]);
        }
        assert!(hybrid(&lib, Some(&Fake), "memory", Some(&[]), 10)
            .unwrap()
            .is_empty());
    }

    #[test]
    fn falls_back_to_lexical_without_vectors_or_model() {
        let (_t, lib, mut db) = indexed(&NOTES);
        let lexical = hybrid(&lib, None, "memory", None, 10).unwrap();
        assert_eq!(lexical.len(), 2);
        // A model but nothing embedded yet: same answer.
        assert_eq!(
            hybrid(&lib, Some(&Fake), "memory", None, 10).unwrap(),
            lexical
        );
        // Vectors of another dimension are ignored rather than failing.
        let rows = vectors::missing(&db, 10).unwrap();
        let odd: Vec<Vec<f32>> = rows.iter().map(|_| vec![1.0, 0.0]).collect();
        vectors::store(&mut db, &rows, &odd).unwrap();
        assert_eq!(
            hybrid(&lib, Some(&Fake), "memory", None, 10).unwrap(),
            lexical
        );
    }

    #[test]
    fn long_natural_questions_match_any_word() {
        let (_t, lib, _db) = indexed(&NOTES);
        let q = "what is the best way to make my memory last longer when I study every day for the exam at school in the autumn term with friends and family";
        assert_eq!(hybrid(&lib, None, q, None, 5).unwrap().len(), 2);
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
    fn concurrent_reader_can_lock_and_list_documents_during_query_embedding() {
        let (_temp, mut lib, mut db) = indexed(&NOTES);
        embed_all(&mut db);
        drop(db);
        lib.operation_lock = Some(lib.lock().unwrap());
        let lock_path = lib.config.join("library.lock");
        let index_path = lib.cache.join("index.sqlite");
        let embed = || {
            std::thread::scope(|scope| {
                scope
                    .spawn(|| {
                        let reader = OpenOptions::new()
                            .read(true)
                            .write(true)
                            .open(&lock_path)
                            .unwrap();
                        reader
                            .try_lock()
                            .expect("retrieval blocked a concurrent library read");
                        let db = Connection::open(&index_path).unwrap();
                        assert_eq!(index::list(&db).unwrap().len(), NOTES.len());
                    })
                    .join()
                    .unwrap();
            });
            Fake.embed(&["memory"], Kind::Query).unwrap().pop()
        };
        let result = retrieve_with(&lib, "memory", None, 2, FUSION, embed, || ()).unwrap();
        assert!(!result.is_empty());
        let reader = OpenOptions::new()
            .read(true)
            .write(true)
            .open(lock_path)
            .unwrap();
        assert!(
            reader.try_lock().is_err(),
            "the enclosing operation must resume under its lock"
        );
    }

    /// A library whose current operation holds the lock, so retrieval has gaps to open.
    fn holding_the_lock(
        notes: &[(&str, &str)],
    ) -> (tempfile::TempDir, Library, std::path::PathBuf) {
        let (temp, mut lib, mut db) = indexed(notes);
        embed_all(&mut db);
        drop(db);
        lib.operation_lock = Some(lib.lock().unwrap());
        let vault = lib.vault().unwrap();
        (temp, lib, vault)
    }

    fn embed(text: &'static str) -> impl FnOnce() -> Option<Vec<f32>> {
        move || Fake.embed(&[text], Kind::Query).unwrap().pop()
    }

    #[test]
    fn a_vault_switch_in_either_gap_is_reported_as_such_not_as_busy() {
        assert_eq!(
            serde_json::to_string(&Error::VaultChanged).unwrap(),
            "\"vault_changed\""
        );
        let elsewhere = tempfile::TempDir::new().unwrap();
        for in_scan in [false, true] {
            let (_temp, lib, _) = holding_the_lock(&NOTES);
            let switch = || {
                lib.set(elsewhere.path()).unwrap();
            };
            let result = if in_scan {
                retrieve_with(&lib, "memory", None, 5, FUSION, embed("memory"), switch)
            } else {
                let embed = || {
                    switch();
                    embed("memory")()
                };
                retrieve_with(&lib, "memory", None, 5, FUSION, embed, || ())
            };
            assert_eq!(
                result.err(),
                Some(Error::VaultChanged),
                "in scan: {in_scan}"
            );
        }
    }

    #[test]
    fn a_rebuild_during_the_scan_cannot_return_a_deleted_note_or_a_stale_vector() {
        let (_temp, lib, vault) = holding_the_lock(&NOTES);
        let rebuild = || {
            fs::remove_file(vault.join("memory.md")).unwrap();
            lib.rebuild(&vault).unwrap();
        };
        let found =
            retrieve_with(&lib, "memory", None, 5, FUSION, embed("memory"), rebuild).unwrap();
        let titles: Vec<_> = found.iter().map(|p| p.hit.hit.title.as_str()).collect();
        assert_eq!(titles, ["palace"], "the deleted note is gone");
        // Rowid 2 was `palace` before and is `physics` now, and 1 was `memory`: no vector
        // vote may land on whatever holds a reused rowid, so `palace` has its words only.
        let keyword_only = score(FUSION, Some(0), None);
        assert!((found[0].hit.score - keyword_only).abs() < 1e-6);
    }

    #[test]
    fn a_reused_rowid_outside_the_documents_asked_for_is_never_returned() {
        let text = "tulips of the steppe";
        let (_temp, lib, vault) = holding_the_lock(&[("a.md", text), ("b.md", text)]);
        let a: uuid::Uuid = lib
            .with_index(&vault, |db| {
                Ok(
                    db.query_row("SELECT id FROM documents WHERE title='a'", [], |r| {
                        r.get::<_, String>(0)
                    })?,
                )
            })
            .unwrap()
            .parse()
            .unwrap();
        // `a` is deleted during the scan, so `b` takes its rowid with the very same vector.
        let rebuild = || {
            fs::remove_file(vault.join("a.md")).unwrap();
            lib.rebuild(&vault).unwrap();
        };
        let found =
            retrieve_with(&lib, "zzzz", Some(&[a]), 5, FUSION, embed(text), rebuild).unwrap();
        assert!(
            found.is_empty(),
            "{:?}",
            found.iter().map(|p| &p.hit.hit.title).collect::<Vec<_>>()
        );
    }

    #[test]
    fn a_chunk_without_a_vector_yet_is_still_found_by_its_words() {
        let (_temp, lib, mut db) = indexed(&NOTES);
        embed_all(&mut db);
        lib.import_text("pending", "Later inventory of manuscripts")
            .unwrap();
        let hits = hybrid(&lib, Some(&Fake), "inventory manuscripts", None, 10).unwrap();
        assert!(ids(&hits).contains(&"pending"), "{:?}", ids(&hits));
        assert_eq!(hits.len(), NOTES.len() + 1);
    }

    #[test]
    fn changed_vectors_and_reused_rowids_cannot_return_stale_semantic_hits() {
        let (_temp, _lib, mut db) = indexed(&NOTES);
        embed_all(&mut db);
        let q = Fake.embed(&["quantum"], Kind::Query).unwrap().remove(0);
        let snapshot = vectors::Snapshot::read(&db, q.len(), None).unwrap();
        let nearest = snapshot.nearest(&q, 1);
        let id = nearest[0].id;
        db.execute(
            "UPDATE vectors SET data=zeroblob(length(data)) WHERE chunk_id=?",
            [id],
        )
        .unwrap();
        assert!(passages(&db, "absent", None, &nearest, 1, FUSION)
            .unwrap()
            .is_empty());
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

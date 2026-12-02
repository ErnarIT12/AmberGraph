use super::embed::{Embedder, Fake, Kind};
use super::tests::{setup, write};
use super::vectors::{any, counts, missing, store, Snapshot};
use super::*;
use rusqlite::Connection;
use tempfile::TempDir;

pub(super) fn embed_all(db: &mut Connection) {
    let rows = missing(db, 1000).unwrap();
    let texts: Vec<&str> = rows.iter().map(|r| r.1.as_str()).collect();
    let vectors = Fake.embed(&texts, Kind::Passage).unwrap();
    store(db, &rows, &vectors).unwrap();
}

pub(super) fn indexed(notes: &[(&str, &str)]) -> (TempDir, Library, Connection) {
    let (temp, lib) = setup();
    let vault = lib.vault().unwrap();
    for (name, text) in notes {
        write(&vault, name, text.as_bytes());
    }
    lib.rebuild(&vault).unwrap();
    let db = lib.connection(&vault).unwrap();
    (temp, lib, db)
}

#[test]
fn embedding_is_incremental_and_resumable() {
    let (_t, _lib, mut db) = indexed(&[
        ("a.md", "alpha one"),
        ("b.md", "beta two"),
        ("c.md", "gamma"),
    ]);
    assert_eq!(counts(&db).unwrap(), (3, 0));
    // A first batch of one chunk, as if the run was cancelled, then resume.
    let rows = missing(&db, 1).unwrap();
    let v = Fake.embed(&[rows[0].1.as_str()], Kind::Passage).unwrap();
    store(&mut db, &rows, &v).unwrap();
    assert_eq!(counts(&db).unwrap(), (3, 1));
    assert_eq!(missing(&db, 10).unwrap().len(), 2);
    embed_all(&mut db);
    assert_eq!(counts(&db).unwrap(), (3, 3));
    assert!(missing(&db, 10).unwrap().is_empty());
}

#[test]
fn stale_text_is_not_stored() {
    let (_t, _lib, mut db) = indexed(&[("a.md", "alpha")]);
    let (id, _) = missing(&db, 1).unwrap().remove(0);
    store(&mut db, &[(id, "old text".into())], &[vec![1.0]]).unwrap();
    assert_eq!(counts(&db).unwrap().1, 0);
    store(&mut db, &[(999, "alpha".into())], &[vec![1.0]]).unwrap();
    assert_eq!(counts(&db).unwrap().1, 0);
}

#[test]
fn nearest_ranks_by_cosine_and_respects_documents() {
    let (_t, _lib, mut db) = indexed(&[
        ("a.md", "red apple pie"),
        ("b.md", "apple pie"),
        ("c.md", "quantum field"),
    ]);
    embed_all(&mut db);
    let q = Fake
        .embed(&["red apple pie"], Kind::Query)
        .unwrap()
        .remove(0);
    let text_of = |id: i64| -> String {
        db.query_row("SELECT text FROM chunks WHERE id=?", [id], |r| r.get(0))
            .unwrap()
    };
    let all: Vec<_> = Snapshot::read(&db, q.len(), None)
        .unwrap()
        .nearest(&q, 3)
        .into_iter()
        .map(|n| text_of(n.id))
        .collect();
    assert_eq!(all, ["red apple pie", "apple pie", "quantum field"]);
    let doc: String = db
        .query_row(
            "SELECT document_id FROM chunks WHERE text='quantum field'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    let snapshot = Snapshot::read(&db, q.len(), Some(&[doc])).unwrap();
    let only = snapshot.nearest(&q, 3);
    assert_eq!(
        only.into_iter().map(|n| text_of(n.id)).collect::<Vec<_>>(),
        ["quantum field"]
    );
    assert!(
        Snapshot::read(&db, 4, None)
            .unwrap()
            .nearest(&q[..4], 3)
            .is_empty(),
        "dimension mismatch is skipped"
    );
}

#[test]
fn a_query_of_another_width_than_the_snapshot_has_no_neighbours() {
    let (_t, _lib, mut db) = indexed(&[("a.md", "red apple pie")]);
    embed_all(&mut db);
    let q = Fake.embed(&["apple"], Kind::Query).unwrap().remove(0);
    let snapshot = Snapshot::read(&db, q.len(), None).unwrap();
    assert!(!snapshot.is_empty());
    assert_eq!(snapshot.nearest(&q, 3).len(), 1);
    assert!(
        snapshot.nearest(&[], 3).is_empty(),
        "no panic on an empty query"
    );
    assert!(snapshot.nearest(&q[..q.len() / 2], 3).is_empty());
    assert!(snapshot.nearest(&[q.clone(), q].concat(), 3).is_empty());
}

#[test]
fn any_vector_is_looked_for_in_the_given_documents_only() {
    let (_t, lib, mut db) = indexed(&[("a.md", "alpha"), ("b.md", "beta")]);
    let id = |title: &str| -> String {
        db.query_row("SELECT id FROM documents WHERE title=?", [title], |r| {
            r.get(0)
        })
        .unwrap()
    };
    let (a, b) = (id("a"), id("b"));
    assert!(!any(&db, None).unwrap());
    let rows: Vec<_> = missing(&db, 10)
        .unwrap()
        .into_iter()
        .filter(|r| r.1 == "alpha")
        .collect();
    let v = Fake.embed(&["alpha"], Kind::Passage).unwrap();
    store(&mut db, &rows, &v).unwrap();
    assert!(any(&db, None).unwrap());
    assert!(any(&db, Some(&[a.clone(), b.clone()])).unwrap());
    assert!(any(&db, Some(&[a])).unwrap());
    assert!(!any(&db, Some(&[b])).unwrap(), "b has no vector yet");
    assert!(!any(&db, Some(&[])).unwrap());
    drop(lib);
}

#[test]
fn rebuild_keeps_unchanged_vectors_and_drops_changed_ones() {
    let (_t, lib, mut db) = indexed(&[("a.md", "alpha one"), ("b.md", "beta two")]);
    embed_all(&mut db);
    drop(db);
    let vault = lib.vault().unwrap();
    write(&vault, "b.md", b"beta changed");
    write(&vault, "c.md", b"new note");
    lib.rebuild(&vault).unwrap();
    let mut db = lib.connection(&vault).unwrap();
    assert_eq!(
        counts(&db).unwrap(),
        (3, 1),
        "only the untouched chunk keeps its vector"
    );
    let pending: Vec<_> = missing(&db, 10).unwrap().into_iter().map(|r| r.1).collect();
    assert_eq!(pending, ["beta changed", "new note"]);
    embed_all(&mut db);
    assert_eq!(counts(&db).unwrap(), (3, 3));
}

#[test]
fn rebuild_survives_an_old_index_without_vectors_or_garbage() {
    let (_t, lib, db) = indexed(&[("a.md", "alpha")]);
    drop(db);
    let vault = lib.vault().unwrap();
    let file = lib.cache.join("index.sqlite");
    Connection::open(&file)
        .unwrap()
        .execute_batch("DROP TABLE vectors")
        .unwrap();
    lib.rebuild(&vault).unwrap();
    assert_eq!(counts(&lib.connection(&vault).unwrap()).unwrap(), (1, 0));
    fs::write(&file, b"not a database").unwrap();
    lib.rebuild(&vault).unwrap();
    assert_eq!(counts(&lib.connection(&vault).unwrap()).unwrap(), (1, 0));
}

#[test]
fn an_existing_index_gets_the_lookup_index_and_keeps_its_vectors() {
    let (_t, lib, mut db) = indexed(&[("a.md", "alpha one"), ("b.md", "beta two")]);
    embed_all(&mut db);
    drop(db);
    let indexes = |db: &Connection| -> Vec<String> {
        db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name LIKE 'chunks_%'")
            .unwrap()
            .query_map([], |r| r.get(0))
            .unwrap()
            .collect::<rusqlite::Result<_>>()
            .unwrap()
    };
    // The cache as the previous release wrote it: same version, index on `document_id` only.
    let file = lib.cache.join("index.sqlite");
    let old = Connection::open(&file).unwrap();
    old.execute_batch(
        "DROP INDEX chunks_document_start; CREATE INDEX chunks_document ON chunks(document_id);",
    )
    .unwrap();
    assert_eq!(indexes(&old), ["chunks_document"]);
    drop(old);
    let db = lib.connection(&lib.vault().unwrap()).unwrap();
    assert_eq!(indexes(&db), ["chunks_document_start"]);
    assert_eq!(counts(&db).unwrap(), (2, 2), "not rebuilt, vectors kept");
}

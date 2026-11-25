use super::*;
use notes::Outcome;
use tempfile::TempDir;

fn setup() -> (TempDir, Library) {
    let temp = TempDir::new().unwrap();
    let root = temp.path();
    let lib = Library {
        documents: root.join("Documents"),
        config: root.join("cfg"),
        cache: root.join("data/index-v1"),
    };
    (temp, lib)
}
fn write(root: &Path, name: &str, bytes: &[u8]) -> PathBuf {
    let file = root.join(name);
    fs::write(&file, bytes).unwrap();
    file
}

#[test]
fn batch_import_rebuild_and_citations() {
    let (temp, lib) = setup();
    let root = temp.path();
    let md = write(
        root,
        "Заметка.md",
        "# Память\r\n\r\nЭто повторение материала.".as_bytes(),
    );
    let txt = write(
        root,
        "қазақша.txt",
        "Қазақ тіліндегі Қазақстанның тарихы.".as_bytes(),
    );
    let pdf = write(
        root,
        "fixture.pdf",
        include_bytes!("../../tests/fixtures/tiny.pdf"),
    );
    let bad = write(root, "bad.pdf", b"Not PDF");
    let dupe = write(root, "different.txt", &fs::read(&md).unwrap());
    let paths = [md.clone(), bad, txt, pdf, dupe];
    let results = lib.import(&paths).unwrap();
    assert!(matches!(results[0].outcome, Outcome::Imported { .. }));
    assert!(matches!(
        results[1].outcome,
        Outcome::Failed {
            error: Error::InvalidPdf
        }
    ));
    assert!(matches!(results[2].outcome, Outcome::Imported { .. }));
    assert!(matches!(results[3].outcome, Outcome::Imported { .. }));
    assert!(matches!(results[4].outcome, Outcome::Existing { .. }));
    let vault = lib.vault().unwrap();
    let db = lib.connection(&vault).unwrap();
    let docs = index::list(&db).unwrap();
    assert_eq!(docs.len(), 3);
    let ru = search::find(&db, "повторения", 10).unwrap();
    assert_eq!(ru.len(), 1);
    assert!(ru[0].snippet.contains("⟦повторение⟧"));
    let kk = search::find(&db, "қазақст", 10).unwrap();
    assert_eq!(kk.len(), 1);
    assert!(kk[0].snippet.contains("⟦Қазақстанның⟧"));
    assert_eq!(search::find(&db, "fixture", 5).unwrap().len(), 1);
    let doc = docs.iter().find(|d| d.id == ru[0].document_id).unwrap();
    let note = fs::read_to_string(vault.join(&doc.path)).unwrap();
    assert_eq!(
        &note[ru[0].start as usize..ru[0].end as usize],
        "# Память\r\n\r\nЭто повторение материала."
    );
    assert!(note.starts_with("---\n"));
    for key in [
        "source_sha256:",
        "imported_at:",
        "source_path:",
        "kind: md",
        "id:",
        "title:",
    ] {
        assert!(note.contains(key));
    }
    drop(db);
    for input in paths {
        fs::remove_file(input).unwrap();
    }
    fs::remove_file(lib.cache.join("index.sqlite")).unwrap();
    lib.rebuild(&vault).unwrap();
    let db = lib.connection(&vault).unwrap();
    assert_eq!(index::list(&db).unwrap(), docs);
    assert_eq!(search::find(&db, "повторения", 10).unwrap(), ru);
    assert_eq!(search::find(&db, "қазақст", 10).unwrap(), kk);
}

#[test]
fn vault_switch_persists_and_indexes_handwritten_notes() {
    let (temp, lib) = setup();
    let _lock = lib.lock().unwrap();
    let old = lib.vault().unwrap();
    let note = write(&old, "plain.md", b"First vault.");
    assert_eq!(
        index::list(&lib.connection(&old).unwrap()).unwrap().len(),
        1
    );
    let next = temp.path().join("Another vault");
    fs::create_dir(&next).unwrap();
    assert_eq!(lib.set(&next).unwrap(), next.canonicalize().unwrap());
    let selected = lib.vault().unwrap();
    assert_eq!(selected, next.canonicalize().unwrap());
    assert!(index::list(&lib.connection(&selected).unwrap())
        .unwrap()
        .is_empty());
    assert!(matches!(lib.set(&note), Err(Error::InvalidPath)));
    assert!(matches!(
        lib.set(&next.join("..").join("Another vault")),
        Err(Error::InvalidPath)
    ));
    let r = lib
        .import(&[PathBuf::from("../x.md"), next.join("..").join("x.txt")])
        .unwrap();
    assert!(r.iter().all(|r| matches!(
        r.outcome,
        Outcome::Failed {
            error: Error::InvalidPath
        }
    )));
}

#[test]
fn chunk_boundaries_are_utf8_byte_offsets_and_respect_headings() {
    let paragraph = "слово ".repeat(150);
    let text = format!(
        "## Глава\n{paragraph}\n\n{}\n# New heading\nПоследний.",
        "ә".repeat(2500)
    );
    let parts: Vec<_> = search::chunks(&text).map(|(a, b)| &text[a..b]).collect();
    assert!(parts.iter().all(|s| s.chars().count() <= 1200));
    assert!(parts[0].ends_with("слово"));
    assert_eq!(*parts.last().unwrap(), "# New heading\nПоследний.");
    assert_eq!(
        parts.join("").split_whitespace().collect::<String>(),
        text.split_whitespace().collect::<String>()
    );
}

#[test]
fn oversized_file_does_not_block_following_items() {
    let (temp, lib) = setup();
    let big = temp.path().join("big.md");
    File::create(&big)
        .unwrap()
        .set_len(50 * 1024 * 1024 + 1)
        .unwrap();
    let ok = write(temp.path(), "ok.txt", b"valid");
    let results = lib.import(&[big, ok]).unwrap();
    assert!(matches!(
        results[0].outcome,
        Outcome::Failed {
            error: Error::TooLarge
        }
    ));
    assert!(matches!(results[1].outcome, Outcome::Imported { .. }));
}

#[cfg(unix)]
#[test]
fn redirected_sources_cannot_write_outside_vault() {
    let (temp, lib) = setup();
    let vault = lib.vault().unwrap();
    let external = temp.path().join("external");
    fs::create_dir(&external).unwrap();
    std::os::unix::fs::symlink(&external, vault.join("Sources")).unwrap();
    let source = write(temp.path(), "input.md", b"Hello");
    let results = lib.import(&[source]).unwrap();
    assert!(matches!(
        results[0].outcome,
        Outcome::Failed {
            error: Error::InvalidPath
        }
    ));
    assert_eq!(fs::read_dir(external).unwrap().count(), 0);
}

#[test]
fn moved_and_removed_sources_are_reconciled_before_reimport() {
    let (temp, lib) = setup();
    let input = write(temp.path(), "input.txt", b"Text to reconcile.");
    let paths = std::slice::from_ref(&input);
    lib.import(paths).unwrap();
    let vault = lib.vault().unwrap();
    let docs = index::list(&lib.connection(&vault).unwrap()).unwrap();
    let moved = vault.join("moved.md");
    fs::rename(vault.join(&docs[0].path), &moved).unwrap();
    let result = lib.import(paths).unwrap();
    assert!(
        matches!(&result[0].outcome, Outcome::Existing {document_id} if document_id == &docs[0].id)
    );
    fs::remove_file(moved).unwrap();
    let result = lib.import(paths).unwrap();
    assert!(
        matches!(&result[0].outcome, Outcome::Imported {document_id} if document_id == &docs[0].id)
    );
    assert_eq!(index::list(&lib.connection(&vault).unwrap()).unwrap(), docs);
}

#[test]
fn interrupted_import_reindexes_from_vault_and_failed_rebuild_keeps_previous_index() {
    let (temp, lib) = setup();
    let vault = lib.vault().unwrap();
    let db = lib.connection(&vault).unwrap();
    db.execute("UPDATE catalog SET dirty=1", []).unwrap();
    write(&vault, "published.md", b"Recovered after publication.");
    drop(db);
    let before = index::list(&lib.connection(&vault).unwrap()).unwrap();
    assert_eq!(before.len(), 1);
    let invalid = write(&vault, "invalid.md", &[0xff]);
    let valid = write(temp.path(), "valid.txt", b"An import still succeeds.");
    let results = lib.import(&[invalid, valid]).unwrap();
    assert!(matches!(
        results[0].outcome,
        Outcome::Failed {
            error: Error::InvalidText
        }
    ));
    assert!(matches!(results[1].outcome, Outcome::Imported { .. }));
    let before = index::list(&lib.connection(&vault).unwrap()).unwrap();
    let imported = before.iter().find(|doc| doc.kind == "txt").unwrap();
    fs::copy(vault.join(&imported.path), vault.join("duplicate.md")).unwrap();
    assert_eq!(lib.rebuild(&vault), Err(Error::ConflictingId));
    assert_eq!(
        index::list(&lib.connection(&vault).unwrap()).unwrap(),
        before
    );
}

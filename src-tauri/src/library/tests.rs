use super::*;
use notes::Outcome;
use tempfile::TempDir;

pub(crate) fn setup() -> (TempDir, Library) {
    let temp = TempDir::new().unwrap();
    let root = temp.path();
    let lib = Library {
        operation_lock: None,
        documents: Box::new({
            let docs = root.join("Documents");
            move || Ok(docs.clone())
        }),
        home: root.to_owned(),
        app_cache: root.join("cache"),
        config: root.join("cfg"),
        cache: root.join("data/index-v2"),
    };
    (temp, lib)
}
pub(crate) fn write(root: &Path, name: &str, bytes: &[u8]) -> PathBuf {
    let file = root.join(name);
    fs::write(&file, bytes).unwrap();
    file
}

/// A vault holding `notes` (file name, text), indexed; the second value lists the documents as
/// (title, id) for tests in other modules.
pub(crate) fn indexed_vault(
    notes: &[(&str, &str)],
) -> (TempDir, Library, Vec<(String, uuid::Uuid)>) {
    let (temp, lib) = setup();
    let vault = lib.vault().unwrap();
    for (name, text) in notes {
        write(&vault, name, text.as_bytes());
    }
    lib.rebuild(&vault).unwrap();
    let docs = index::list(&lib.connection(&vault).unwrap())
        .unwrap()
        .into_iter()
        .map(|d| (d.title, uuid::Uuid::parse_str(&d.id).unwrap()))
        .collect();
    (temp, lib, docs)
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
fn interrupted_import_reindexes_from_vault() {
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
}

#[test]
fn finder_duplicate_import_still_works() {
    let (temp, lib) = setup();
    let file = write(temp.path(), "first.txt", b"first source");
    lib.import(&[file]).unwrap();
    let vault = lib.vault().unwrap();
    let docs = index::list(&lib.connection(&vault).unwrap()).unwrap();
    let original = vault.join(&docs[0].path);
    let duplicate = original.with_file_name(format!("{} copy.md", docs[0].id));
    fs::copy(original, &duplicate).unwrap();
    let second = write(temp.path(), "second.txt", b"second source");
    assert!(matches!(
        lib.import(&[second]).unwrap()[0].outcome,
        Outcome::Imported { .. }
    ));
    let skipped = lib.rebuild(&vault).unwrap();
    assert_eq!(
        skipped,
        vec![scan::Skipped {
            path: scan::relative(&vault, &duplicate),
            error: Error::ConflictingId
        }]
    );
    let db = lib.connection(&vault).unwrap();
    let current = index::list(&db).unwrap();
    assert_eq!(current.len(), 2);
    assert!(current.contains(&docs[0]));
    assert!(index::inventory_matches(&db, &vault).unwrap());
}

#[test]
fn missing_documents_only_affects_default_vault() {
    let (temp, mut lib) = setup();
    let _lock = lib.lock().unwrap();
    lib.documents = Box::new(|| Err(Error::NoDefaultVault));
    assert_eq!(lib.vault(), Err(Error::NoDefaultVault));
    let other = temp.path().join("vault");
    fs::create_dir(&other).unwrap();
    lib.documents = Box::new(|| panic!("a custom vault must not resolve Documents"));
    let chosen = lib.set(&other).unwrap();
    assert_eq!(lib.vault().unwrap(), chosen);
    assert!(index::list(&lib.connection(&chosen).unwrap())
        .unwrap()
        .is_empty());
}

#[test]
fn search_recovers_from_garbage_and_missing_tables() {
    let (_temp, lib) = setup();
    let vault = lib.vault().unwrap();
    write(&vault, "a.md", b"recovery");
    lib.rebuild(&vault).unwrap();
    let file = lib.cache.join("index.sqlite");
    fs::write(&file, b"not a database").unwrap();
    for missing in [None, Some("DROP TABLE catalog"), Some("DROP TABLE chunks")] {
        if let Some(sql) = missing {
            rusqlite::Connection::open(&file)
                .unwrap()
                .execute_batch(sql)
                .unwrap();
        }
        let hits = lib
            .with_index(&vault, |db| search::find(&db, "recovery", 10))
            .unwrap();
        assert_eq!(hits.len(), 1);
    }
}

#[test]
fn utf16_citation_slices_the_complete_note() {
    let (_temp, lib) = setup();
    let vault = lib.vault().unwrap();
    let note = "---\ntitle: Ёж🪶\n---\n# Вступление\r\nЁж 🦔\r\n# Қазақша\r\nҚазақстан 🌍";
    write(&vault, "unicode.md", note.as_bytes());
    let hits = search::find(&lib.connection(&vault).unwrap(), "қазақст", 1).unwrap();
    let h = &hits[0];
    let units: Vec<u16> = note.encode_utf16().collect();
    assert_eq!(
        String::from_utf16(&units[h.start_utf16 as usize..h.end_utf16 as usize]).unwrap(),
        "# Қазақша\r\nҚазақстан 🌍"
    );
    assert_ne!(h.start, h.start_utf16);
}

#[test]
fn excluded_roots_directories_and_oversized_notes() {
    let (temp, lib) = setup();
    let _lock = lib.lock().unwrap();
    for p in [
        &lib.home,
        &lib.config,
        &lib.app_cache,
        lib.cache.parent().unwrap(),
    ] {
        ensure_dir(p).unwrap();
        assert_eq!(lib.set(p), Err(Error::InvalidPath));
    }
    let root = temp.path().ancestors().last().unwrap();
    assert_eq!(lib.set(root), Err(Error::InvalidPath));
    let vault = lib.vault().unwrap();
    for name in [".history", "node_modules"] {
        let dir = vault.join(name);
        ensure_dir(&dir).unwrap();
        write(&dir, "ignored.md", b"ignored");
    }
    File::create(vault.join("large.md"))
        .unwrap()
        .set_len(scan::MAX_NOTE_BYTES + 1)
        .unwrap();
    write(&vault, "kept.md", b"kept");
    assert_eq!(
        lib.rebuild(&vault).unwrap(),
        vec![scan::Skipped {
            path: "large.md".into(),
            error: Error::TooLarge
        }]
    );
    assert_eq!(
        index::list(&lib.connection(&vault).unwrap()).unwrap().len(),
        1
    );
}

#[cfg(unix)]
#[test]
fn non_utf8_and_unreadable_entries_are_reported() {
    use std::os::unix::{ffi::OsStrExt, fs::PermissionsExt};
    let (_temp, lib) = setup();
    let vault = lib.vault().unwrap();
    fs::write(
        vault.join(std::ffi::OsStr::from_bytes(b"name\xff.md")),
        b"unrepresentable",
    )
    .unwrap();
    let dir = vault.join("locked");
    ensure_dir(&dir).unwrap();
    let file = write(&vault, "locked.md", b"locked");
    fs::set_permissions(&dir, fs::Permissions::from_mode(0o000)).unwrap();
    fs::set_permissions(&file, fs::Permissions::from_mode(0o000)).unwrap();
    let restricted = File::open(&file).is_err();
    let result = lib.rebuild(&vault);
    fs::set_permissions(&dir, fs::Permissions::from_mode(0o700)).unwrap();
    fs::set_permissions(&file, fs::Permissions::from_mode(0o600)).unwrap();
    let skipped = result.unwrap();
    assert!(skipped.iter().any(|s| s.error == Error::InvalidPath));
    if restricted {
        for path in ["locked", "locked.md"] {
            assert!(skipped.contains(&scan::Skipped {
                path: path.into(),
                error: Error::PermissionDenied
            }));
        }
    }
}

#[test]
fn only_corruption_and_bad_catalog_trigger_rebuild() {
    let (_temp, lib) = setup();
    let vault = lib.vault().unwrap();
    write(&vault, "a.md", b"recovery");
    lib.rebuild(&vault).unwrap();
    let file = lib.cache.join("index.sqlite");
    // A generic SQLITE_ERROR during a normal query is a plain database error.
    let result = lib.with_index(&vault, |db| {
        db.execute("SELECT * FROM nothing", [])?;
        Ok(())
    });
    assert_eq!(result, Err(Error::Database));
    let unknown = rusqlite::Connection::open_in_memory()
        .unwrap()
        .execute("SELECT * FROM nothing", [])
        .unwrap_err();
    assert_eq!(Error::from(unknown), Error::Database);
    // A missing catalog table rebuilds the cache.
    rusqlite::Connection::open(&file)
        .unwrap()
        .execute_batch("DROP TABLE catalog")
        .unwrap();
    let hits = lib
        .with_index(&vault, |db| search::find(&db, "recovery", 10))
        .unwrap();
    assert_eq!(hits.len(), 1);
}

#[test]
fn bom_does_not_shift_offsets() {
    let (_temp, lib) = setup();
    let vault = lib.vault().unwrap();
    let text = "---\ntitle: Т\n---\n# Память\nПовторение материала.";
    let mut bytes = b"\xEF\xBB\xBF".to_vec();
    bytes.extend_from_slice(text.as_bytes());
    write(&vault, "bom.md", &bytes);
    let db = lib.connection(&vault).unwrap();
    let hit = &search::find(&db, "повторение", 5).unwrap()[0];
    assert_eq!(
        &bytes[hit.start as usize..hit.end as usize],
        "# Память\nПовторение материала.".as_bytes()
    );
    let id = hit.document_id.parse().unwrap();
    drop(db);
    let read = lib.read(id).unwrap();
    assert_eq!(read, text);
    let units: Vec<u16> = read.encode_utf16().collect();
    assert_eq!(
        String::from_utf16(&units[hit.start_utf16 as usize..hit.end_utf16 as usize]).unwrap(),
        "# Память\nПовторение материала."
    );
}

#[test]
fn read_note_matches_search_offsets_and_reports_missing() {
    let (_temp, lib) = setup();
    let vault = lib.vault().unwrap();
    write(
        &vault,
        "n.md",
        "Заметка 🦔\n# Слон\nСлоны любят воду".as_bytes(),
    );
    let hit = search::find(&lib.connection(&vault).unwrap(), "слоны", 5)
        .unwrap()
        .remove(0);
    let text = lib.read(hit.document_id.parse().unwrap()).unwrap();
    let units: Vec<u16> = text.encode_utf16().collect();
    assert_eq!(
        String::from_utf16(&units[hit.start_utf16 as usize..hit.end_utf16 as usize]).unwrap(),
        "# Слон\nСлоны любят воду"
    );
    assert_eq!(lib.read(uuid::Uuid::nil()), Err(Error::NotFound));
    fs::remove_file(vault.join("n.md")).unwrap();
    assert_eq!(
        lib.read(hit.document_id.parse().unwrap()),
        Err(Error::NotFound)
    );
}

#[cfg(unix)]
#[test]
fn read_note_rejects_symlink_escape() {
    let (temp, lib) = setup();
    let vault = lib.vault().unwrap();
    write(&vault, "n.md", b"secret");
    let id = index::list(&lib.connection(&vault).unwrap()).unwrap()[0]
        .id
        .parse()
        .unwrap();
    let outside = write(temp.path(), "outside.md", b"outside");
    fs::remove_file(vault.join("n.md")).unwrap();
    std::os::unix::fs::symlink(outside, vault.join("n.md")).unwrap();
    assert_eq!(lib.read(id), Err(Error::InvalidPath));
}

#[test]
fn skipped_notes_persist_after_automatic_rebuild() {
    let (temp, lib) = setup();
    let file = write(temp.path(), "first.txt", b"first source");
    lib.import(&[file]).unwrap();
    let vault = lib.vault().unwrap();
    let docs = index::list(&lib.connection(&vault).unwrap()).unwrap();
    let original = vault.join(&docs[0].path);
    let duplicate = original.with_file_name(format!("{} copy.md", docs[0].id));
    fs::copy(original, &duplicate).unwrap();
    let second = write(temp.path(), "second.txt", b"second source");
    lib.import(&[second]).unwrap();
    let db = lib.connection(&vault).unwrap();
    assert_eq!(
        index::skipped(&db).unwrap(),
        vec![scan::Skipped {
            path: scan::relative(&vault, &duplicate),
            error: Error::ConflictingId
        }]
    );
}

#[test]
fn oldest_copy_wins_duplicate_id_outside_sources() {
    let (_temp, lib) = setup();
    let vault = lib.vault().unwrap();
    let note = |body: &str| {
        format!(
            "---\nid: 6f1c0a3e-0000-4000-8000-000000000001\ntitle: T\nsource_path: /x\nsource_sha256: ab\nimported_at: 1\nkind: md\n---\n{body}"
        )
    };
    // The original is older by creation order and by mtime; its name sorts last.
    let first = write(&vault, "z.md", note("original").as_bytes());
    std::thread::sleep(std::time::Duration::from_millis(50));
    let second = write(&vault, "a.md", note("copy").as_bytes());
    let now = std::time::SystemTime::now();
    File::options()
        .write(true)
        .open(&first)
        .unwrap()
        .set_modified(now - std::time::Duration::from_secs(3600))
        .unwrap();
    File::options()
        .write(true)
        .open(&second)
        .unwrap()
        .set_modified(now)
        .unwrap();
    let skipped = lib.rebuild(&vault).unwrap();
    assert_eq!(
        skipped,
        vec![scan::Skipped {
            path: "a.md".into(),
            error: Error::ConflictingId
        }]
    );
    let db = lib.connection(&vault).unwrap();
    assert_eq!(search::find(&db, "original", 5).unwrap().len(), 1);
}

#[cfg(unix)]
#[test]
fn unreadable_vault_root_is_an_error() {
    use std::os::unix::fs::PermissionsExt;
    let (_temp, lib) = setup();
    let vault = lib.vault().unwrap();
    fs::set_permissions(&vault, fs::Permissions::from_mode(0o000)).unwrap();
    let restricted = fs::read_dir(&vault).is_err();
    let result = lib.rebuild(&vault);
    fs::set_permissions(&vault, fs::Permissions::from_mode(0o700)).unwrap();
    if restricted {
        assert_eq!(result, Err(Error::PermissionDenied));
    }
}

#[test]
fn scan_skips_only_the_top_level_concepts_folder() {
    let (_temp, lib) = setup();
    let _lock = lib.lock().unwrap();
    let vault = lib.vault().unwrap();
    for dir in ["Concepts", "Notes/Concepts"] {
        ensure_dir(&vault.join(dir)).unwrap();
    }
    write(&vault.join("Concepts"), "c.md", b"concept file");
    write(&vault.join("Notes/Concepts"), "n.md", b"nested note");
    write(&vault, "top.md", b"top note");
    assert!(lib.rebuild(&vault).unwrap().is_empty());
    let mut paths: Vec<_> = index::list(&lib.connection(&vault).unwrap())
        .unwrap()
        .into_iter()
        .map(|d| d.path.replace('\\', "/"))
        .collect();
    paths.sort();
    assert_eq!(paths, ["Notes/Concepts/n.md", "top.md"]);
}

#[test]
fn scan_skips_only_the_top_level_notebooks_folder() {
    let (_temp, lib) = setup();
    let _lock = lib.lock().unwrap();
    let vault = lib.vault().unwrap();
    for dir in ["Notebooks/Math/chats", "Notes/Notebooks"] {
        ensure_dir(&vault.join(dir)).unwrap();
    }
    write(&vault.join("Notebooks/Math"), "notebook.md", b"notebook");
    write(&vault.join("Notebooks/Math/chats"), "c.md", b"chat");
    write(&vault.join("Notes/Notebooks"), "n.md", b"nested note");
    write(&vault, "top.md", b"top note");
    assert!(lib.rebuild(&vault).unwrap().is_empty());
    let mut paths: Vec<_> = index::list(&lib.connection(&vault).unwrap())
        .unwrap()
        .into_iter()
        .map(|d| d.path.replace('\\', "/"))
        .collect();
    paths.sort();
    assert_eq!(paths, ["Notes/Notebooks/n.md", "top.md"]);
}

#[test]
fn import_rejects_more_than_a_thousand_paths() {
    let (_t, lib) = setup();
    let paths = vec![PathBuf::from("x.md"); 1001];
    assert_eq!(lib.import(&paths).unwrap_err(), Error::InvalidPath);
}

//! Imports of each format and of pasted text, end to end through the index.
use super::notes::Outcome;
use super::tests::{setup, write};
use super::*;

/// Imports one file named `name` holding `bytes`; returns the library, its outcome and note text.
pub(super) fn import_file(name: &str, bytes: &[u8]) -> (tempfile::TempDir, Library, Outcome) {
    let (temp, lib) = setup();
    let path = write(temp.path(), name, bytes);
    let outcome = lib.import(&[path]).unwrap().pop().unwrap().outcome;
    (temp, lib, outcome)
}

/// The saved note of a successful import.
pub(super) fn note_of(lib: &Library, outcome: &Outcome) -> String {
    let Outcome::Imported { document_id } = outcome else {
        panic!("{outcome:?}");
    };
    lib.read(document_id.parse().unwrap()).unwrap()
}

pub(super) fn failure(name: &str, bytes: &[u8]) -> Error {
    match import_file(name, bytes).2 {
        Outcome::Failed { error } => error,
        other => panic!("{other:?}"),
    }
}

#[test]
fn pasted_text_is_saved_searchable_and_deduplicated() {
    let (_temp, lib) = setup();
    let first = lib
        .import_text("  Моя заметка ", "Фотосинтез\r\nхлорофилл")
        .unwrap();
    let Outcome::Imported { document_id } = first.outcome else {
        panic!("{:?}", first.outcome);
    };
    let again = lib
        .import_text("Other", "\n Фотосинтез\nхлорофилл \n")
        .unwrap();
    assert!(
        matches!(again.outcome, Outcome::Existing { document_id: ref id } if *id == document_id)
    );
    let vault = lib.vault().unwrap();
    let db = lib.connection(&vault).unwrap();
    let docs = index::list(&db).unwrap();
    assert_eq!(docs.len(), 1);
    assert_eq!(
        (docs[0].title.as_str(), docs[0].kind.as_str()),
        ("Моя заметка", "text")
    );
    assert_eq!(search::find(&db, "хлорофилл", 5).unwrap().len(), 1);
    let note = lib.read(document_id.parse().unwrap()).unwrap();
    assert!(
        note.contains("kind: text")
            && !note.contains("source_path")
            && !note.contains("source_url")
    );
    assert!(note.ends_with("---\nФотосинтез\nхлорофилл"));
}

#[test]
fn pasted_text_limits_and_derived_title() {
    let (_temp, lib) = setup();
    let fail = |title: &str, text: &str| match lib.import_text(title, text).unwrap().outcome {
        Outcome::Failed { error } => error,
        other => panic!("{other:?}"),
    };
    assert_eq!(fail("t", " \n\t"), Error::NoText);
    assert_eq!(fail("t", "a\0b"), Error::InvalidText);
    assert_eq!(fail("t", &"a".repeat(2 * 1024 * 1024 + 1)), Error::TooLarge);
    assert_eq!(fail(&"t".repeat(201), "text"), Error::TitleTooLong);
    let long = format!("\n{}\nrest", "x".repeat(120));
    let Outcome::Imported { .. } = lib.import_text(" ", &long).unwrap().outcome else {
        panic!()
    };
    let Outcome::Imported { .. } = lib.import_text(&"t".repeat(200), "ok").unwrap().outcome else {
        panic!()
    };
    let db = lib.connection(&lib.vault().unwrap()).unwrap();
    let titles: Vec<_> = index::list(&db)
        .unwrap()
        .into_iter()
        .map(|d| d.title)
        .collect();
    assert!(titles.contains(&"x".repeat(80)));
    assert!(titles.contains(&"t".repeat(200)));
}

#[test]
fn only_listed_extensions_import() {
    assert_eq!(failure("a.exe", b"x"), Error::UnsupportedFormat);
    let (_temp, lib, outcome) = import_file("a.md", b"# Hi");
    assert!(note_of(&lib, &outcome).contains("kind: md"));
}

#[test]
fn html_files_become_markdown_with_their_title() {
    let page = "<html><head><title>Клетка</title></head><body><nav>menu</nav>\
        <article><h1>Ядро</h1><p>Хранит ДНК.</p></article><script>x()</script></body></html>";
    for name in ["a.html", "b.htm"] {
        let (_temp, lib, outcome) = import_file(name, page.as_bytes());
        let note = note_of(&lib, &outcome);
        assert!(note.contains("title: Клетка") && note.contains("kind: html"));
        assert!(note.ends_with("# Ядро\n\nХранит ДНК."), "{note}");
    }
    // A legacy charset named in <meta> is honoured; no title falls back to the file stem.
    let (bytes, _, _) = encoding_rs::WINDOWS_1251
        .encode("<meta charset=\"windows-1251\"><body><p>Привет</p></body>");
    let (_temp, lib, outcome) = import_file("урок.html", &bytes);
    let note = note_of(&lib, &outcome);
    assert!(
        note.contains("title: урок") && note.ends_with("Привет"),
        "{note}"
    );
    assert_eq!(
        failure("e.html", b"<body><nav>x</nav></body>"),
        Error::NoText
    );
}

#[test]
fn every_listed_extension_is_dispatched() {
    for ext in formats::EXTENSIONS {
        let error = match import_file(&format!("a.{ext}"), b"x").2 {
            Outcome::Failed { error } => Some(error),
            _ => None,
        };
        assert_ne!(error, Some(Error::UnsupportedFormat), "{ext}");
    }
}

#[test]
fn nul_is_stripped_from_extracted_text_but_rejects_raw_text() {
    let (_temp, lib, outcome) = import_file("a.rtf", b"{\\rtf1 a\\'00b}");
    assert!(note_of(&lib, &outcome).ends_with("ab"));
    let (_temp, lib, outcome) = import_file("a.html", b"<body><p>x\0y</p></body>");
    assert!(note_of(&lib, &outcome).ends_with("xy"));
    for name in ["a.md", "a.txt", "a.csv", "a.tsv", "a.py"] {
        assert_eq!(failure(name, b"a\0b"), Error::InvalidText, "{name}");
    }
}

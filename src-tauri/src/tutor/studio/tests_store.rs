//! Tests for studio files.
use super::data::{Data, Theory};
use super::render::markdown;
use super::store::{self, create, delete, list, load, set_progress};
use super::{Kind, StudioItem};
use crate::tutor::chats::Source;
use crate::tutor::notebook;
use crate::tutor::{Error, TutorError};
use serde_json::{json, Value};
use std::{fs, path::PathBuf};
use tempfile::TempDir;
use uuid::Uuid;

pub(super) fn source(n: u32) -> Source {
    Source {
        n,
        document_id: Uuid::from_u128(u128::from(n)),
        title: format!("Note {n}"),
        quote: format!("Quote number {n} with: colon and \"quotes\"."),
        start_utf16: 10 * n,
        end_utf16: 10 * n + 7,
        page: None,
        page_end: None,
    }
}

fn item(kind: Kind, created: &str) -> StudioItem {
    StudioItem {
        id: store::new_id(),
        kind,
        title: "Derivatives: a #topic".into(),
        topic: Some("Derivatives".into()),
        created: created.into(),
        sources: vec![source(1), source(2)],
        data: match kind {
            Kind::Quiz => json!({"questions": [{}, {}]}),
            Kind::Flashcards => json!({"cards": [{}]}),
            Kind::Plan => json!({"days": [{"tasks": ["a", "b"]}]}),
            _ => json!({"title": "T", "markdown": "Body [1]"}),
        },
        progress: None,
    }
}

fn setup() -> (TempDir, Uuid) {
    let tmp = TempDir::new().unwrap();
    let id = notebook::create(tmp.path(), "Math").unwrap().id;
    (tmp, id)
}

fn files(tmp: &TempDir) -> Vec<PathBuf> {
    let dir = tmp.path().join("Notebooks/Math/studio");
    let mut files: Vec<_> = fs::read_dir(dir)
        .unwrap()
        .map(|e| e.unwrap().path())
        .collect();
    files.sort();
    files
}

#[test]
fn an_item_is_written_as_markdown_with_a_data_block_and_reads_back() {
    let (tmp, nb) = setup();
    let made = item(Kind::Theory, "2026-11-26T10:00:00Z");
    let data = Data::Theory(Theory {
        title: "T".into(),
        markdown: "Body [1]".into(),
    });
    let md = markdown(&made.title, &data, &made.sources);
    let saved = create(tmp.path(), nb, made.clone(), &md).unwrap();
    assert_eq!(saved, made);

    let name = files(&tmp)[0]
        .file_name()
        .unwrap()
        .to_string_lossy()
        .to_string();
    assert_eq!(name, format!("theory-2026-11-26-{}.md", made.id));
    let text = fs::read_to_string(&files(&tmp)[0]).unwrap();
    assert!(text.starts_with("---\n"), "{text}");
    assert!(
        text.contains("# Derivatives: a #topic\n\nBody [1]"),
        "{text}"
    );
    assert!(text.contains("- [1] Note 1: Quote number 1"), "{text}");
    assert!(text.trim_end().ends_with("}\n```"), "{text}");

    assert_eq!(load(tmp.path(), nb, &made.id).unwrap(), made);
    let listed = list(tmp.path(), nb).unwrap();
    assert_eq!(listed.len(), 1);
    assert_eq!(
        (
            listed[0].id.as_str(),
            listed[0].kind,
            listed[0].title.as_str()
        ),
        (made.id.as_str(), Kind::Theory, "Derivatives: a #topic")
    );
}

#[test]
fn an_item_keeps_the_pages_of_its_sources() {
    let (tmp, nb) = setup();
    let mut made = item(Kind::Theory, "2026-11-26T10:00:00Z");
    (made.sources[0].page, made.sources[0].page_end) = (Some(44), Some(45));
    create(tmp.path(), nb, made.clone(), "x").unwrap();
    let loaded = load(tmp.path(), nb, &made.id).unwrap();
    let pages: Vec<_> = loaded
        .sources
        .iter()
        .map(|s| (s.page, s.page_end))
        .collect();
    assert_eq!(pages, [(Some(44), Some(45)), (None, None)]);
}

#[test]
fn deleting_a_notebook_with_studio_items_requires_force() {
    let (tmp, nb) = setup();
    let saved = create(
        tmp.path(),
        nb,
        item(Kind::Plan, "2026-12-01T12:00:00Z"),
        "Plan",
    )
    .unwrap();
    assert_eq!(
        notebook::delete(tmp.path(), nb, false),
        Err(TutorError::HasChats.into())
    );
    assert_eq!(load(tmp.path(), nb, &saved.id).unwrap(), saved);
    notebook::delete(tmp.path(), nb, true).unwrap();
    assert!(!tmp.path().join("Notebooks/Math").exists());
}

#[test]
fn deleting_a_notebook_without_force_cleans_up_an_empty_studio_folder() {
    let (tmp, nb) = setup();
    let dir = tmp.path().join("Notebooks/Math");
    fs::create_dir(dir.join("studio")).unwrap();
    notebook::delete(tmp.path(), nb, false).unwrap();
    assert!(!dir.exists());
}

#[test]
fn deleting_a_notebook_without_force_preserves_foreign_studio_files() {
    let (tmp, nb) = setup();
    let dir = tmp.path().join("Notebooks/Math/studio");
    fs::create_dir(&dir).unwrap();
    let foreign = dir.join("handwritten.txt");
    fs::write(&foreign, "my notes").unwrap();
    notebook::delete(tmp.path(), nb, false).unwrap();
    assert!(notebook::load_all(tmp.path()).unwrap().is_empty());
    assert_eq!(fs::read_to_string(foreign).unwrap(), "my notes");
}

#[test]
fn items_are_listed_newest_first_and_deleted() {
    let (tmp, nb) = setup();
    let old = create(
        tmp.path(),
        nb,
        item(Kind::Quiz, "2026-11-01T08:00:00Z"),
        "x",
    )
    .unwrap();
    let new = create(
        tmp.path(),
        nb,
        item(Kind::Plan, "2026-11-20T08:00:00Z"),
        "x",
    )
    .unwrap();
    let ids: Vec<_> = list(tmp.path(), nb)
        .unwrap()
        .into_iter()
        .map(|s| s.id)
        .collect();
    assert_eq!(ids, [new.id.clone(), old.id.clone()]);

    delete(tmp.path(), nb, &new.id).unwrap();
    assert_eq!(list(tmp.path(), nb).unwrap().len(), 1);
    let not_found = Error::Tutor(TutorError::NotFound);
    assert_eq!(load(tmp.path(), nb, &new.id).unwrap_err(), not_found);
    assert_eq!(delete(tmp.path(), nb, &new.id).unwrap_err(), not_found);
    assert_eq!(
        load(tmp.path(), nb, "../../x").unwrap_err(),
        Error::Tutor(TutorError::InvalidInput)
    );
    assert_eq!(list(tmp.path(), Uuid::new_v4()).unwrap_err(), not_found);
}

#[test]
fn a_clashing_id_is_replaced() {
    let (tmp, nb) = setup();
    let first = create(
        tmp.path(),
        nb,
        item(Kind::Quiz, "2026-11-01T08:00:00Z"),
        "x",
    )
    .unwrap();
    let mut again = item(Kind::Quiz, "2026-11-01T08:00:00Z");
    again.id = first.id.clone();
    let second = create(tmp.path(), nb, again, "x").unwrap();
    assert_ne!(second.id, first.id);
    assert_eq!(list(tmp.path(), nb).unwrap().len(), 2);
}

#[test]
fn progress_round_trips_and_only_the_data_block_changes() {
    let (tmp, nb) = setup();
    let made = create(
        tmp.path(),
        nb,
        item(Kind::Plan, "2026-11-26T10:00:00Z"),
        "Readable text",
    )
    .unwrap();
    let file = files(&tmp).remove(0);

    // The reader edits the text above and adds notes below the block.
    let edited = fs::read_to_string(&file).unwrap().replace(
        "Readable text",
        "Readable text, edited by hand\n\n```rust\nlet x = 1;\n```",
    ) + "\nMy own notes\n";
    fs::write(&file, &edited).unwrap();
    assert_eq!(load(tmp.path(), nb, &made.id).unwrap().data, made.data);

    let progress = json!({"done": ["0.1"]});
    set_progress(tmp.path(), nb, &made.id, progress.clone()).unwrap();
    let loaded = load(tmp.path(), nb, &made.id).unwrap();
    assert_eq!(loaded.progress, Some(progress));
    assert_eq!(loaded.data, made.data);

    let text = fs::read_to_string(&file).unwrap();
    assert!(text.contains("Readable text, edited by hand"));
    assert!(text.contains("let x = 1;"));
    assert!(text.ends_with("\nMy own notes\n"));
    assert_eq!(text.matches("```amber-json").count(), 1);

    // A second update replaces the first.
    set_progress(tmp.path(), nb, &made.id, json!({"done": []})).unwrap();
    assert_eq!(
        load(tmp.path(), nb, &made.id).unwrap().progress,
        Some(json!({"done": []}))
    );
}

#[test]
fn progress_must_be_a_small_object() {
    let (tmp, nb) = setup();
    let made = create(
        tmp.path(),
        nb,
        item(Kind::Plan, "2026-11-26T10:00:00Z"),
        "x",
    )
    .unwrap();
    let invalid = Error::Tutor(TutorError::InvalidInput);
    for bad in [
        json!([1]),
        json!("x"),
        Value::Null,
        json!({"done": vec!["0.0"; 12_000]}),
    ] {
        assert_eq!(
            set_progress(tmp.path(), nb, &made.id, bad).unwrap_err(),
            invalid
        );
    }
    assert!(load(tmp.path(), nb, &made.id).unwrap().progress.is_none());
    let ok = json!({"done": ["0.0"]});
    set_progress(tmp.path(), nb, &made.id, ok).unwrap();
    assert_eq!(
        set_progress(tmp.path(), nb, "00000000", json!({})).unwrap_err(),
        Error::Tutor(TutorError::NotFound)
    );
}

#[test]
fn the_last_data_block_wins_and_a_fence_in_the_text_cannot_hide_it() {
    let (tmp, nb) = setup();
    let data = Data::Theory(Theory {
        title: "T".into(),
        markdown: "Look:\n```amber-json\n{\"data\": {\"fake\": true}}\n```\nend".into(),
    });
    let made = item(Kind::Theory, "2026-11-26T10:00:00Z");
    let md = markdown(&made.title, &data, &[]);
    assert!(!md.contains("```amber-json"), "{md}");
    let saved = create(tmp.path(), nb, made, &md).unwrap();
    assert_eq!(load(tmp.path(), nb, &saved.id).unwrap().data, saved.data);

    // Two blocks written by hand: the last one is the data.
    let file = files(&tmp).remove(0);
    let text = fs::read_to_string(&file).unwrap();
    let extra = "\n```amber-json\n{\"data\": {\"title\": \"X\", \"markdown\": \"Y\"}}\n```\n";
    fs::write(&file, text + extra).unwrap();
    assert_eq!(
        load(tmp.path(), nb, &saved.id).unwrap().data,
        json!({"title": "X", "markdown": "Y"})
    );
}

#[test]
fn files_that_are_not_studio_items_are_skipped() {
    let (tmp, nb) = setup();
    let good = create(
        tmp.path(),
        nb,
        item(Kind::Quiz, "2026-11-26T10:00:00Z"),
        "x",
    )
    .unwrap();
    let dir = tmp.path().join("Notebooks/Math/studio");
    fs::write(dir.join("notes.md"), "just text").unwrap();
    fs::write(
        dir.join("bad.md"),
        "---\nid: 12345678\nkind: quiz\n---\nno block",
    )
    .unwrap();
    fs::write(
        dir.join("kind.md"),
        "---\nid: 87654321\nkind: poem\n---\n```amber-json\n{\"data\": {}}\n```\n",
    )
    .unwrap();
    fs::write(
        dir.join("id.md"),
        "---\nid: ../../x\nkind: quiz\n---\n```amber-json\n{\"data\": {}}\n```\n",
    )
    .unwrap();
    fs::write(dir.join("other.txt"), "x").unwrap();
    let ids: Vec<_> = list(tmp.path(), nb)
        .unwrap()
        .into_iter()
        .map(|s| s.id)
        .collect();
    assert_eq!(ids, [good.id]);
}

#[test]
fn progress_must_fit_the_stored_kind_and_item() {
    let (tmp, nb) = setup();
    for (kind, valid, invalid) in [
        (
            Kind::Quiz,
            Some(json!({"score": 1, "total": 2})),
            vec![
                json!({"kept":[]}),
                json!({"score":3, "total":2}),
                json!({"score":0, "total":1}),
            ],
        ),
        (
            Kind::Flashcards,
            Some(json!({"kept":[0]})),
            vec![
                json!({"kept":[1]}),
                json!({"kept":["0"]}),
                json!({"kept":[], "other": true}),
            ],
        ),
        (
            Kind::Plan,
            Some(json!({"done":["0.1"]})),
            vec![
                json!({"done":["0:1"]}),
                json!({"done":["1.0"]}),
                json!({"done":[1]}),
            ],
        ),
        (Kind::Theory, None, vec![json!({})]),
        (Kind::Mindmap, None, vec![json!({"done":[]})]),
    ] {
        let made = create(
            tmp.path(),
            nb,
            item(kind, "2026-11-26T10:00:00Z"),
            "content",
        )
        .unwrap();
        if let Some(progress) = &valid {
            set_progress(tmp.path(), nb, &made.id, progress.clone()).unwrap();
        }
        for bad in invalid {
            assert_eq!(
                set_progress(tmp.path(), nb, &made.id, bad).unwrap_err(),
                Error::Tutor(TutorError::InvalidInput)
            );
        }
        assert_eq!(load(tmp.path(), nb, &made.id).unwrap().progress, valid);
    }
}

#[test]
fn a_redirected_studio_folder_is_refused_for_reading_and_writing() {
    let (tmp, nb) = setup();
    let studio = tmp.path().join("Notebooks/Math/studio");
    let elsewhere = tmp.path().join("elsewhere");
    fs::create_dir(&elsewhere).unwrap();
    let _ = fs::remove_dir(&studio);
    crate::mdfile::link_dir(&elsewhere, &studio);
    let refused: Error = crate::library::Error::InvalidPath.into();
    assert_eq!(list(tmp.path(), nb).unwrap_err(), refused);
    let made = create(
        tmp.path(),
        nb,
        item(Kind::Theory, "2026-11-26T10:00:00Z"),
        "x",
    );
    assert_eq!(made.unwrap_err(), refused);
    assert_eq!(fs::read_dir(&elsewhere).unwrap().count(), 0);
}

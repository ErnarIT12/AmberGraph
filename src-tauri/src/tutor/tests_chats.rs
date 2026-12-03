//! Tests for chat files.
use super::chats::{append, delete, list, list_recent, load, Mode, Role, Source, Turn};
use super::notebook::create;
use super::{Error, TutorError};
use std::{fs, path::Path};
use tempfile::TempDir;
use uuid::Uuid;

fn turn(role: Role, text: &str) -> Turn {
    Turn {
        role,
        text: text.to_owned(),
        sources: vec![],
    }
}

fn source(n: u32, title: &str, quote: &str) -> Source {
    Source {
        n,
        document_id: Uuid::from_u128(u128::from(n)),
        title: title.to_owned(),
        quote: quote.to_owned(),
        start_utf16: 10 * n,
        end_utf16: 10 * n + 7,
        page: None,
        page_end: None,
    }
}

fn chat_file(vault: &Path, folder: &str) -> std::path::PathBuf {
    let dir = vault.join("Notebooks").join(folder).join("chats");
    let mut files: Vec<_> = fs::read_dir(dir)
        .unwrap()
        .map(|e| e.unwrap().path())
        .collect();
    files.sort();
    files.remove(0)
}

fn setup() -> (TempDir, Uuid) {
    let tmp = TempDir::new().unwrap();
    let id = create(tmp.path(), "Math").unwrap().id;
    (tmp, id)
}

#[test]
fn a_chat_round_trips_with_markers_unicode_and_sources() {
    let (tmp, nb) = setup();
    let tricky = "## You\n## Tutor\n  ## Sources  \n\\## You\nКөп сызық\n\n```\n## Tutor\n```";
    let mut answer = turn(
        Role::Tutor,
        "Ответ: интеграл [1] и ещё [2].\n\n## Example\n- a",
    );
    answer.sources = vec![
        source(
            1,
            "Calculus --> \"II\" <b>",
            "line one\nline two --> still the quote > <!-- x",
        ),
        source(2, "Қазақша", &"ұ".repeat(500)),
    ];
    let turns = vec![turn(Role::User, tricky), answer];
    let summary = append(tmp.path(), nb, None, turns.clone(), Mode::Tutor).unwrap();
    assert_eq!(summary.id.len(), 8);
    assert!(summary.created.ends_with('Z'));
    let loaded = load(tmp.path(), nb, &summary.id).unwrap();
    assert_eq!(loaded.turns, turns);
    assert_eq!(loaded.summary, summary);

    let file = chat_file(tmp.path(), "Math");
    let name = file.file_name().unwrap().to_string_lossy().into_owned();
    assert_eq!(
        name,
        format!("{}-{}.md", &summary.created[..10], summary.id)
    );
    let text = fs::read_to_string(file).unwrap();
    assert!(text.starts_with("---\n"), "{text}");
    assert!(text.contains("\n## Sources\n\n- <!--"), "{text}");
    assert!(
        text.contains("[1] Calculus --> \"II\" <b>: line one line two"),
        "{text}"
    );
}

#[test]
fn pages_of_a_cited_book_are_kept_and_older_sources_have_none() {
    let (tmp, nb) = setup();
    let mut answer = turn(Role::Tutor, "See [1] and [2].");
    let mut paged = source(1, "Physics 10", "quote");
    (paged.page, paged.page_end) = (Some(44), Some(45));
    answer.sources = vec![paged, source(2, "Old book", "quote")];
    let turns = vec![turn(Role::User, "Why?"), answer];
    let summary = append(tmp.path(), nb, None, turns.clone(), Mode::Tutor).unwrap();
    assert_eq!(load(tmp.path(), nb, &summary.id).unwrap().turns, turns);
    let text = fs::read_to_string(chat_file(tmp.path(), "Math")).unwrap();
    // A source without pages is written as it was before pages existed.
    assert_eq!(text.matches("\"page\":44").count(), 1, "{text}");
    assert_eq!(text.matches("\"page_end\":45").count(), 1, "{text}");
    assert_eq!(text.matches("\"page").count(), 2, "{text}");
}

#[test]
fn appending_extends_the_same_file_and_keeps_unknown_keys() {
    let (tmp, nb) = setup();
    let first = append(
        tmp.path(),
        nb,
        None,
        vec![turn(Role::User, "Hello\n there")],
        Mode::Tutor,
    )
    .unwrap();
    assert_eq!(first.title, "Hello there");
    let file = chat_file(tmp.path(), "Math");
    let text = fs::read_to_string(&file).unwrap();
    fs::write(
        &file,
        text.replacen("---\n", "---\ncssclasses: [wide]\n", 1),
    )
    .unwrap();

    let again = append(
        tmp.path(),
        nb,
        Some(&first.id),
        vec![turn(Role::User, "More"), turn(Role::Tutor, "Sure")],
        Mode::Tutor,
    )
    .unwrap();
    assert_eq!(again, first, "id, title and date stay");
    let chat = load(tmp.path(), nb, &first.id).unwrap();
    let roles: Vec<_> = chat
        .turns
        .iter()
        .map(|t| (t.role, t.text.as_str()))
        .collect();
    assert_eq!(
        roles,
        [
            (Role::User, "Hello\n there"),
            (Role::User, "More"),
            (Role::Tutor, "Sure")
        ]
    );
    assert_eq!(fs::read_dir(file.parent().unwrap()).unwrap().count(), 1);
    assert!(fs::read_to_string(&file).unwrap().contains("cssclasses"));
}

#[test]
fn titles_are_the_first_message_cut_to_sixty_characters() {
    let (tmp, nb) = setup();
    let long = format!("  {}  tail", "Ж".repeat(70));
    let summary = append(
        tmp.path(),
        nb,
        None,
        vec![turn(Role::User, &long)],
        Mode::Tutor,
    )
    .unwrap();
    assert_eq!(summary.title, "Ж".repeat(60));
}

#[test]
fn listing_is_newest_first_and_tolerates_odd_files() {
    let (tmp, nb) = setup();
    let chats = tmp.path().join("Notebooks/Math/chats");
    fs::create_dir_all(&chats).unwrap();
    let write = |name: &str, id: &str, created: &str| {
        fs::write(
            chats.join(name),
            format!("---\r\nid: {id}\r\ncreated: {created}\r\ntitle: T {id}\r\n---\r\n\r\n## You\r\n\r\nHi\r\n"),
        )
        .unwrap();
    };
    write("2026-01-01-aaaaaaaa.md", "aaaaaaaa", "2026-01-01T10:00:00Z");
    write("2026-03-01-bbbbbbbb.md", "bbbbbbbb", "2026-03-01T10:00:00Z");
    write("bad.md", "../../etc", "2026-05-01T10:00:00Z");
    fs::write(chats.join("none.md"), "no frontmatter").unwrap();
    fs::write(chats.join("note.txt"), "x").unwrap();
    let ids: Vec<_> = list(tmp.path(), nb)
        .unwrap()
        .into_iter()
        .map(|c| c.id)
        .collect();
    assert_eq!(ids, ["bbbbbbbb", "aaaaaaaa"]);
    let chat = load(tmp.path(), nb, "aaaaaaaa").unwrap();
    assert_eq!(chat.turns, [turn(Role::User, "Hi")]);
}

#[test]
fn load_and_delete_check_their_input() {
    let (tmp, nb) = setup();
    assert!(list(tmp.path(), nb).unwrap().is_empty());
    let summary = append(
        tmp.path(),
        nb,
        None,
        vec![turn(Role::User, "Hi")],
        Mode::Tutor,
    )
    .unwrap();
    for bad in ["../x", "ABCDEF12", "abc", ""] {
        assert_eq!(
            load(tmp.path(), nb, bad).unwrap_err(),
            Error::Tutor(TutorError::InvalidInput),
            "{bad}"
        );
    }
    let missing = Error::Tutor(TutorError::NotFound);
    assert_eq!(load(tmp.path(), nb, "00000000").unwrap_err(), missing);
    assert_eq!(list(tmp.path(), Uuid::new_v4()).unwrap_err(), missing);
    assert_eq!(
        append(tmp.path(), nb, Some("00000000"), vec![], Mode::Tutor).unwrap_err(),
        missing
    );
    delete(tmp.path(), nb, &summary.id).unwrap();
    assert!(list(tmp.path(), nb).unwrap().is_empty());
    assert_eq!(delete(tmp.path(), nb, &summary.id).unwrap_err(), missing);
}

#[test]
fn a_chat_that_would_outgrow_the_size_limit_is_refused() {
    let (tmp, nb) = setup();
    let big = turn(Role::Tutor, &"x".repeat(1024 * 1024));
    assert_eq!(
        append(tmp.path(), nb, None, vec![big], Mode::Tutor).unwrap_err(),
        Error::Tutor(TutorError::InvalidInput)
    );
    assert!(list(tmp.path(), nb).unwrap().is_empty());
}

#[test]
fn chat_shapes_serialise_for_the_frontend() {
    let (tmp, nb) = setup();
    let mut answer = turn(Role::Tutor, "A [1]");
    answer.sources = vec![source(1, "T", "q")];
    let summary = append(
        tmp.path(),
        nb,
        None,
        vec![turn(Role::User, "Q"), answer],
        Mode::Tutor,
    )
    .unwrap();
    let json = serde_json::to_value(load(tmp.path(), nb, &summary.id).unwrap()).unwrap();
    assert_eq!(json["id"], summary.id.as_str());
    assert_eq!(json["turns"][0]["role"], "user");
    assert_eq!(json["turns"][1]["role"], "tutor");
    let s = &json["turns"][1]["sources"][0];
    for field in [
        "n",
        "document_id",
        "title",
        "quote",
        "start_utf16",
        "end_utf16",
    ] {
        assert!(s.get(field).is_some(), "{field}");
    }
}

#[test]
fn the_mode_is_stored_updated_and_defaults_to_tutor() {
    let (tmp, nb) = setup();
    let first = append(
        tmp.path(),
        nb,
        None,
        vec![turn(Role::User, "Q")],
        Mode::Reference,
    )
    .unwrap();
    assert_eq!(first.mode, Mode::Reference);
    let file = chat_file(tmp.path(), "Math");
    assert!(fs::read_to_string(&file)
        .unwrap()
        .contains("mode: reference"));
    let again = append(
        tmp.path(),
        nb,
        Some(&first.id),
        vec![turn(Role::User, "More")],
        Mode::Tutor,
    )
    .unwrap();
    assert_eq!(again.mode, Mode::Tutor);
    assert_eq!(list(tmp.path(), nb).unwrap()[0].mode, Mode::Tutor);
    assert!(serde_json::to_string(&again)
        .unwrap()
        .contains(r#""mode":"tutor""#));
    // Old chats have no mode.
    let text = fs::read_to_string(&file)
        .unwrap()
        .replace("mode: tutor\n", "");
    fs::write(&file, text).unwrap();
    assert_eq!(
        load(tmp.path(), nb, &first.id).unwrap().summary.mode,
        Mode::Tutor
    );
}

#[test]
fn recent_chats_span_notebooks_newest_first_and_respect_the_limit() {
    let tmp = TempDir::new().unwrap();
    let a = create(tmp.path(), "Math").unwrap().id;
    let b = create(tmp.path(), "Physics").unwrap().id;
    for (nb, text) in [(a, "one"), (b, "two"), (a, "three")] {
        append(
            tmp.path(),
            nb,
            None,
            vec![turn(Role::User, text)],
            Mode::Tutor,
        )
        .unwrap();
    }
    let all = list_recent(tmp.path(), 50).unwrap();
    assert_eq!(all.len(), 3);
    assert!(all
        .windows(2)
        .all(|w| w[0].chat.created >= w[1].chat.created));
    assert!(all
        .iter()
        .any(|r| r.notebook_title == "Physics" && r.notebook_id == b));
    assert_eq!(list_recent(tmp.path(), 2).unwrap().len(), 2);
    assert_eq!(list_recent(tmp.path(), 1).unwrap().len(), 1);
}

#[test]
fn recent_chats_reject_a_limit_outside_one_to_fifty() {
    let (tmp, _) = setup();
    for limit in [0, 51] {
        assert_eq!(
            list_recent(tmp.path(), limit),
            Err(TutorError::InvalidInput.into())
        );
    }
}

#[test]
fn a_redirected_chats_folder_is_refused_for_reading_and_writing() {
    let (tmp, nb) = setup();
    let chats = tmp.path().join("Notebooks/Math/chats");
    let elsewhere = tmp.path().join("elsewhere");
    fs::create_dir(&elsewhere).unwrap();
    let _ = fs::remove_dir(&chats);
    crate::mdfile::link_dir(&elsewhere, &chats);
    let refused: Error = crate::library::Error::InvalidPath.into();
    assert_eq!(list(tmp.path(), nb).unwrap_err(), refused);
    let written = append(
        tmp.path(),
        nb,
        None,
        vec![turn(Role::User, "hi")],
        Mode::Tutor,
    );
    assert_eq!(written.unwrap_err(), refused);
    assert_eq!(fs::read_dir(&elsewhere).unwrap().count(), 0);
}

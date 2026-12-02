//! Tests for the notebook store.
use super::notebook::{create, delete, load_all, update};
use super::{Error, NotebookPatch, TutorError};
use std::{fs, path::Path};
use tempfile::TempDir;
use uuid::Uuid;

fn patch(json: serde_json::Value) -> NotebookPatch {
    serde_json::from_value(json).unwrap()
}

fn invalid<T: std::fmt::Debug>(result: super::Result<T>) {
    assert_eq!(
        result.unwrap_err(),
        Error::Tutor(TutorError::InvalidInput),
        "expected invalid input"
    );
}

fn file(vault: &Path, folder: &str) -> String {
    fs::read_to_string(vault.join("Notebooks").join(folder).join("notebook.md")).unwrap()
}

#[test]
fn create_list_update_and_delete() {
    let tmp = TempDir::new().unwrap();
    let vault = tmp.path();
    assert!(load_all(vault).unwrap().is_empty());
    let nb = create(vault, "  Calculus \n II ").unwrap();
    assert_eq!(nb.title, "Calculus II");
    assert_eq!(nb.path, "Notebooks/Calculus II");
    assert_eq!(nb.exam_date, None);
    assert_eq!(load_all(vault).unwrap(), std::slice::from_ref(&nb));

    let a = Uuid::new_v4();
    let b = Uuid::new_v4();
    let saved = update(
        vault,
        nb.id,
        patch(serde_json::json!({
            "goal": " End-term ",
            "exam_date": "2026-12-15",
            "sources": [a, b, a],
            "preferences": ["short sessions", "Short Sessions", " ", "examples first"],
            "notes": "Remember\r\nthis\n"
        })),
    )
    .unwrap();
    assert_eq!(saved.goal, "End-term");
    assert_eq!(saved.exam_date.as_deref(), Some("2026-12-15"));
    assert_eq!(saved.sources, [a, b]);
    assert_eq!(saved.preferences, ["short sessions", "examples first"]);
    assert_eq!(saved.notes, "Remember\nthis");
    assert_eq!(load_all(vault).unwrap(), std::slice::from_ref(&saved));

    // Absent fields stay; null clears the date.
    let cleared = update(vault, nb.id, patch(serde_json::json!({"exam_date": null}))).unwrap();
    assert_eq!(cleared.exam_date, None);
    assert_eq!(cleared.goal, "End-term");
    assert_eq!(cleared.sources, [a, b]);

    delete(vault, nb.id, false).unwrap();
    assert!(load_all(vault).unwrap().is_empty());
    assert!(!vault.join("Notebooks/Calculus II").exists());
    assert_eq!(
        delete(vault, nb.id, false).unwrap_err(),
        Error::Tutor(TutorError::NotFound)
    );
}

#[test]
fn same_titles_get_numbered_folders_and_a_new_title_renames_the_folder() {
    let tmp = TempDir::new().unwrap();
    let vault = tmp.path();
    let first = create(vault, "Physics").unwrap();
    let second = create(vault, "physics").unwrap();
    assert_eq!(second.path, "Notebooks/physics 2");
    let weird = create(vault, "A/B: ???").unwrap();
    assert_eq!(weird.path, "Notebooks/A B");

    let renamed = update(
        vault,
        first.id,
        patch(serde_json::json!({"title": "Optics"})),
    )
    .unwrap();
    assert_eq!(renamed.path, "Notebooks/Optics");
    assert!(!vault.join("Notebooks/Physics").exists());
    assert!(file(vault, "Optics").contains("title: Optics"));
    // Taking a name that exists numbers the folder; the same name keeps it.
    let again = update(
        vault,
        second.id,
        patch(serde_json::json!({"title": "optics"})),
    )
    .unwrap();
    assert_eq!(again.path, "Notebooks/optics 2");
    let same = update(
        vault,
        second.id,
        patch(serde_json::json!({"title": "optics"})),
    )
    .unwrap();
    assert_eq!(same.path, "Notebooks/optics 2");
}

#[test]
fn fields_are_validated_and_a_refused_patch_changes_nothing() {
    let tmp = TempDir::new().unwrap();
    let vault = tmp.path();
    invalid(create(vault, "   "));
    invalid(create(vault, &"x".repeat(201)));
    assert!(load_all(vault).unwrap().is_empty());
    let nb = create(vault, "Math").unwrap();
    let before = file(vault, "Math");
    let too_many: Vec<Uuid> = (0..501).map(|_| Uuid::new_v4()).collect();
    let bad = [
        serde_json::json!({"title": ""}),
        serde_json::json!({"goal": "x".repeat(4001)}),
        serde_json::json!({"exam_date": "2026-02-30"}),
        serde_json::json!({"exam_date": "15.12.2026"}),
        serde_json::json!({"sources": too_many}),
        serde_json::json!({"preferences": vec!["a"; 21]}),
        serde_json::json!({"preferences": ["x".repeat(301)]}),
        serde_json::json!({"notes": "x".repeat(100_001)}),
        // One bad field spoils the whole patch.
        serde_json::json!({"goal": "fine", "exam_date": "nope"}),
    ];
    for json in bad {
        invalid(update(vault, nb.id, patch(json)));
    }
    assert_eq!(file(vault, "Math"), before);
    assert!(
        serde_json::from_value::<NotebookPatch>(serde_json::json!({"sources": ["no"]})).is_err()
    );
    let ok = vec![Uuid::new_v4(); 500];
    assert_eq!(
        update(vault, nb.id, patch(serde_json::json!({"sources": ok})))
            .unwrap()
            .sources
            .len(),
        1,
        "repeats collapse"
    );
}

#[test]
fn unknown_frontmatter_keys_survive_and_odd_files_are_read_leniently() {
    let tmp = TempDir::new().unwrap();
    let vault = tmp.path();
    let id = Uuid::new_v4();
    let dir = vault.join("Notebooks/Mine");
    fs::create_dir_all(&dir).unwrap();
    fs::write(
        dir.join("notebook.md"),
        format!(
            "---\r\nid: {id}\r\ntitle: Mine\r\ncssclasses: [wide]\r\nowner:\r\n  name: Ana\r\n\
             exam_date: 2026-12-15\r\nsources: [not-an-id]\r\n---\r\nBody\r\n"
        ),
    )
    .unwrap();
    // Not notebooks: no frontmatter id, a duplicate id, a stray file, a non-UTF-8 file.
    for (folder, text) in [
        ("NoId", "---\ntitle: x\n---\n".to_owned()),
        ("ZDup", format!("---\nid: {id}\ntitle: ZDup\n---\n")),
    ] {
        fs::create_dir_all(vault.join("Notebooks").join(folder)).unwrap();
        fs::write(
            vault.join("Notebooks").join(folder).join("notebook.md"),
            text,
        )
        .unwrap();
    }
    fs::write(vault.join("Notebooks/stray.md"), "x").unwrap();
    fs::create_dir_all(vault.join("Notebooks/Binary")).unwrap();
    fs::write(
        vault.join("Notebooks/Binary/notebook.md"),
        [0xff, 0xfe, 0x00],
    )
    .unwrap();

    let all = load_all(vault).unwrap();
    assert_eq!(all.len(), 1);
    assert_eq!(all[0].title, "Mine");
    assert_eq!(all[0].exam_date.as_deref(), Some("2026-12-15"));
    assert!(all[0].sources.is_empty());
    assert_eq!(all[0].notes, "Body");

    update(vault, id, patch(serde_json::json!({"goal": "Pass"}))).unwrap();
    let text = file(vault, "Mine");
    assert!(text.contains("cssclasses:"), "{text}");
    assert!(text.contains("name: Ana"), "{text}");
    assert!(text.contains("goal: Pass"), "{text}");
    assert!(text.ends_with("---\nBody\n"), "{text}");
}

#[test]
fn deleting_a_notebook_with_chats_needs_force() {
    let tmp = TempDir::new().unwrap();
    let vault = tmp.path();
    let nb = create(vault, "Bio").unwrap();
    let chats = vault.join("Notebooks/Bio/chats");
    fs::create_dir_all(&chats).unwrap();
    fs::write(chats.join("2026-11-26-abcd1234.md"), "x").unwrap();
    assert_eq!(
        delete(vault, nb.id, false).unwrap_err(),
        Error::Tutor(TutorError::HasChats)
    );
    assert_eq!(load_all(vault).unwrap().len(), 1);
    delete(vault, nb.id, true).unwrap();
    assert!(!vault.join("Notebooks/Bio").exists());
}

#[test]
fn deleting_keeps_files_that_are_not_ours() {
    let tmp = TempDir::new().unwrap();
    let vault = tmp.path();
    let nb = create(vault, "Chem").unwrap();
    fs::write(vault.join("Notebooks/Chem/mine.txt"), "keep").unwrap();
    delete(vault, nb.id, false).unwrap();
    assert!(load_all(vault).unwrap().is_empty());
    assert!(vault.join("Notebooks/Chem/mine.txt").exists());
}

#[test]
fn notebook_serialises_with_snake_case_fields() {
    let tmp = TempDir::new().unwrap();
    let nb = create(tmp.path(), "Law").unwrap();
    let json = serde_json::to_value(&nb).unwrap();
    for field in [
        "id",
        "title",
        "goal",
        "exam_date",
        "sources",
        "preferences",
        "notes",
        "path",
        "created",
        "updated",
    ] {
        assert!(json.get(field).is_some(), "{field}");
    }
    assert!(json["exam_date"].is_null());
    assert_eq!(
        serde_json::to_value(Error::Tutor(TutorError::HasChats)).unwrap(),
        "has_chats"
    );
}

#[test]
fn excluded_sources_validate_and_follow_sources() {
    let tmp = TempDir::new().unwrap();
    let vault = tmp.path();
    let nb = create(vault, "Physics").unwrap();
    assert!(nb.excluded_sources.is_empty());
    let (a, b, c) = (Uuid::new_v4(), Uuid::new_v4(), Uuid::new_v4());
    update(vault, nb.id, patch(serde_json::json!({"sources": [a, b]}))).unwrap();
    invalid(update(
        vault,
        nb.id,
        patch(serde_json::json!({"excluded_sources": [c]})),
    ));
    let saved = update(
        vault,
        nb.id,
        patch(serde_json::json!({"excluded_sources": [a, a, b]})),
    )
    .unwrap();
    assert_eq!(saved.excluded_sources, [a, b]);
    assert_eq!(load_all(vault).unwrap(), std::slice::from_ref(&saved));
    // Dropping a source drops its exclusion.
    let saved = update(vault, nb.id, patch(serde_json::json!({"sources": [b, c]}))).unwrap();
    assert_eq!(saved.excluded_sources, [b]);
    // Sources and exclusions in one patch: checked against the new sources.
    let saved = update(
        vault,
        nb.id,
        patch(serde_json::json!({"sources": [a], "excluded_sources": [a]})),
    )
    .unwrap();
    assert_eq!(saved.excluded_sources, [a]);
    let saved = update(
        vault,
        nb.id,
        patch(serde_json::json!({"excluded_sources": []})),
    )
    .unwrap();
    assert!(saved.excluded_sources.is_empty());
}

#[test]
fn created_is_kept_in_the_file_and_updated_follows_the_newest_file() {
    let tmp = TempDir::new().unwrap();
    let nb = create(tmp.path(), "Law").unwrap();
    assert_eq!(nb.created.len(), 20);
    assert!(nb.updated >= nb.created);
    assert!(file(tmp.path(), "Law").contains(&format!("created: {}", nb.created)));

    // An older notebook without `created` falls back to the file's age and gets it on rewrite.
    let path = tmp.path().join("Notebooks/Law/notebook.md");
    let text = fs::read_to_string(&path).unwrap();
    let stripped: String = text
        .lines()
        .filter(|l| !l.starts_with("created:"))
        .collect::<Vec<_>>()
        .join("\n");
    fs::write(&path, stripped + "\n").unwrap();
    let old = &load_all(tmp.path()).unwrap()[0];
    assert_eq!(old.created.len(), 20);

    // A chat file newer than notebook.md moves `updated`.
    let chats = tmp.path().join("Notebooks/Law/chats");
    fs::create_dir_all(&chats).unwrap();
    let chat = chats.join("c.md");
    fs::write(&chat, "x").unwrap();
    let later = std::time::SystemTime::now() + std::time::Duration::from_secs(3600);
    fs::File::options()
        .write(true)
        .open(&chat)
        .unwrap()
        .set_modified(later)
        .unwrap();
    let again = &load_all(tmp.path()).unwrap()[0];
    assert!(again.updated > old.updated);
}

#[test]
fn creation_requires_an_existing_vault() {
    let tmp = TempDir::new().unwrap();
    let vault = tmp.path().join("missing");
    assert!(create(&vault, "Math").is_err());
    assert!(!vault.exists());
}

#[cfg(any(unix, windows))]
#[test]
fn redirected_notebooks_root_refuses_creation_and_deletion() {
    let tmp = TempDir::new().unwrap();
    let vault = tmp.path();
    let nb = create(vault, "Math").unwrap();
    let root = vault.join("Notebooks");
    let archive = vault.join("Archive");
    fs::rename(&root, &archive).unwrap();
    #[cfg(unix)]
    std::os::unix::fs::symlink(&archive, &root).unwrap();
    #[cfg(windows)]
    assert!(std::process::Command::new("cmd")
        .args(["/d", "/c", "mklink", "/j"])
        .arg(&root)
        .arg(&archive)
        .output()
        .unwrap()
        .status
        .success());

    assert!(create(vault, "New").is_err());
    for force in [false, true] {
        assert!(delete(vault, nb.id, force).is_err());
        assert!(archive.join("Math/notebook.md").is_file());
    }
    assert!(!archive.join("New").exists());
}

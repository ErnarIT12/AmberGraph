//! Storage tests: bank, attempts, and how ENT files interact with the notebook.
use super::attempt::{Attempt, AttemptItem, Mode, TaskResult};
use super::blueprint::Subject;
use super::model::{Content, Item, SCHEMA};
use super::scoring::Answer;
use super::store::{delete_records, load_attempt, load_item, save_attempt, save_item};
use super::tests::{context, item, matching, multiple, single};
use crate::tutor::notebook::{create, delete, load_all, update};
use crate::tutor::NotebookPatch;
use crate::tutor::{Error, TutorError};
use std::{
    fs,
    path::{Path, PathBuf},
};
use tempfile::TempDir;

fn subject() -> Subject {
    Subject::Mathematics
}

fn notebook() -> (TempDir, PathBuf) {
    let tmp = TempDir::new().unwrap();
    let nb = create(tmp.path(), "ENT").unwrap();
    let dir = tmp.path().join(nb.path);
    (tmp, dir)
}

fn right(item: &Item) -> Vec<TaskResult> {
    let task = |task_id, answer, points| TaskResult {
        task_id,
        answer,
        points,
        elapsed_ms: 1500,
        flagged: false,
    };
    match &item.content {
        Content::Single { correct, .. } => vec![task(item.id, Answer::Single(Some(*correct)), 1)],
        Content::Context { questions, .. } => questions
            .iter()
            .map(|q| task(q.id, Answer::Single(Some(q.correct)), 1))
            .collect(),
        Content::Matching { correct, .. } => {
            vec![task(item.id, Answer::Matching(correct.map(Some)), 2)]
        }
        Content::Multiple { correct, .. } => {
            vec![task(item.id, Answer::Multiple(correct.clone()), 2)]
        }
    }
}

fn attempt(started: u64) -> Attempt {
    let items = [
        single(4, 2),
        context(5),
        matching([1, 3]),
        multiple(&[0, 5]),
    ]
    .into_iter()
    .map(item)
    .map(|item| AttemptItem {
        results: right(&item),
        item,
    })
    .collect();
    Attempt {
        schema: SCHEMA,
        subject: subject(),
        mode: Mode::SubjectDrill,
        started,
        finished: started + 90_000,
        items,
        id: None,
        limit_ms: None,
        pauses: Default::default(),
    }
}

#[test]
fn bank_items_round_trip_through_a_markdown_file() {
    let (_tmp, dir) = notebook();
    let item = item(single(4, 1));
    save_item(&dir, subject(), &item).unwrap();
    let path = dir.join(format!("ent/bank/{}.md", item.id));
    let text = fs::read_to_string(&path).unwrap();
    assert!(text.starts_with("---\n") && text.contains("```amber-json\n"));
    assert_eq!(load_item(&dir, item.id).unwrap(), (subject(), item.clone()));
    // Saving again replaces it.
    save_item(&dir, subject(), &item).unwrap();
}

#[test]
fn a_bank_task_keeps_the_pages_of_its_citation() {
    let (_tmp, dir) = notebook();
    let mut task = item(single(4, 1));
    (task.cites[0].passage.page, task.cites[0].passage.page_end) = (Some(44), Some(45));
    save_item(&dir, subject(), &task).unwrap();
    let (_, loaded) = load_item(&dir, task.id).unwrap();
    let passage = &loaded.cites[0].passage;
    assert_eq!((passage.page, passage.page_end), (Some(44), Some(45)));
}

#[test]
fn bank_refuses_invalid_items_and_foreign_files() {
    let (_tmp, dir) = notebook();
    let bad = item(single(3, 0));
    assert!(save_item(&dir, subject(), &bad).is_err());
    assert!(!dir.join("ent").exists());

    let good = item(single(4, 0));
    let bank = dir.join("ent/bank");
    fs::create_dir_all(&bank).unwrap();
    fs::write(bank.join(format!("{}.md", good.id)), "mine").unwrap();
    assert!(save_item(&dir, subject(), &good).is_err());
    assert_eq!(
        fs::read_to_string(bank.join(format!("{}.md", good.id))).unwrap(),
        "mine"
    );
}

#[test]
fn a_bank_file_with_a_mismatched_id_or_shape_is_not_loaded() {
    let (_tmp, dir) = notebook();
    let first = item(single(4, 0));
    let second = item(single(4, 1));
    save_item(&dir, subject(), &first).unwrap();
    let bank = dir.join("ent/bank");
    let moved = bank.join(format!("{}.md", second.id));
    fs::copy(bank.join(format!("{}.md", first.id)), &moved).unwrap();
    assert!(load_item(&dir, second.id).is_err());

    let text = fs::read_to_string(bank.join(format!("{}.md", first.id)))
        .unwrap()
        .replace("\"correct\": 0", "\"correct\": 9");
    fs::write(bank.join(format!("{}.md", first.id)), text).unwrap();
    assert!(load_item(&dir, first.id).is_err());
}

#[test]
fn attempts_keep_a_snapshot_answers_points_and_times() {
    let (_tmp, dir) = notebook();
    let attempt = attempt(1_790_000_000_000);
    assert_eq!(attempt.totals().unwrap(), (5 + 1 + 2 + 2, 5 + 1 + 2 + 2));
    save_attempt(&dir, &attempt).unwrap();
    let path = dir.join("ent/attempts/1790000000000.md");
    let text = fs::read_to_string(path).unwrap();
    assert!(
        text.contains("score: 10")
            && text.contains("maximum: 10")
            && text.contains("subject: mathematics")
    );
    assert!(text.contains("elapsed_ms"));
    assert_eq!(load_attempt(&dir, 1_790_000_000_000).unwrap(), attempt);
}

#[test]
fn attempts_that_start_together_get_separate_files() {
    let (_tmp, dir) = notebook();
    let attempt = attempt(5);
    let first = save_attempt(&dir, &attempt).unwrap();
    let second = save_attempt(&dir, &attempt).unwrap();
    assert_eq!((first, second), (5, 6));
    assert_eq!(load_attempt(&dir, 5).unwrap(), attempt);
    assert_eq!(load_attempt(&dir, 6).unwrap(), attempt);
}

#[test]
fn an_attempt_with_wrong_points_or_answers_is_not_saved() {
    let (_tmp, dir) = notebook();
    let mut cheating = attempt(6);
    cheating.items[0].results[0].points = 0;
    assert!(save_attempt(&dir, &cheating).is_err());
    let mut missing = attempt(7);
    missing.items[1].results.pop();
    assert!(save_attempt(&dir, &missing).is_err());
    let mut ended_early = attempt(8);
    ended_early.finished = 7;
    assert!(save_attempt(&dir, &ended_early).is_err());
    let mut future = attempt(9);
    future.schema = SCHEMA + 1;
    assert!(save_attempt(&dir, &future).is_err());
    assert!(!dir.join("ent").exists());
}

#[test]
fn an_edited_attempt_file_is_refused() {
    let (_tmp, dir) = notebook();
    save_attempt(&dir, &attempt(9)).unwrap();
    let path = dir.join("ent/attempts/9.md");
    let text = fs::read_to_string(&path)
        .unwrap()
        .replace("score: 10", "score: 11");
    fs::write(&path, text).unwrap();
    assert!(load_attempt(&dir, 9).is_err());
}

#[test]
fn the_ent_folder_must_be_a_real_directory() {
    let (tmp, dir) = notebook();
    let elsewhere = tmp.path().join("elsewhere");
    fs::create_dir(&elsewhere).unwrap();
    crate::mdfile::link_dir(&elsewhere, &dir.join("ent"));
    assert!(save_item(&dir, subject(), &item(single(4, 0))).is_err());
    assert!(save_attempt(&dir, &attempt(1)).is_err());
    assert_eq!(fs::read_dir(&elsewhere).unwrap().count(), 0);
}

fn patch(json: serde_json::Value) -> NotebookPatch {
    serde_json::from_value(json).unwrap()
}

#[test]
fn ent_subject_is_unset_by_default_and_round_trips() {
    let tmp = TempDir::new().unwrap();
    let nb = create(tmp.path(), "Physics").unwrap();
    assert_eq!(nb.ent_subject, None);
    assert!(serde_json::to_value(&nb)
        .unwrap()
        .get("ent_subject")
        .is_none());
    let file = tmp.path().join(&nb.path).join("notebook.md");
    assert!(!fs::read_to_string(&file).unwrap().contains("ent_subject"));

    let set = update(
        tmp.path(),
        nb.id,
        patch(serde_json::json!({"ent_subject": "physics"})),
    )
    .unwrap();
    assert_eq!(set.ent_subject, Some(Subject::Physics));
    assert!(fs::read_to_string(&file)
        .unwrap()
        .contains("ent_subject: physics"));
    assert_eq!(load_all(tmp.path()).unwrap(), std::slice::from_ref(&set));

    // Absent keeps it, null clears it, and an unknown subject is refused.
    let kept = update(
        tmp.path(),
        nb.id,
        patch(serde_json::json!({"goal": "Pass"})),
    )
    .unwrap();
    assert_eq!(kept.ent_subject, Some(Subject::Physics));
    assert!(
        serde_json::from_value::<NotebookPatch>(serde_json::json!({"ent_subject": "art"})).is_err()
    );
    let cleared = update(
        tmp.path(),
        nb.id,
        patch(serde_json::json!({"ent_subject": null})),
    )
    .unwrap();
    assert_eq!(cleared.ent_subject, None);
    assert!(!fs::read_to_string(&file).unwrap().contains("ent_subject"));
}

fn files(dir: &Path) -> usize {
    fs::read_dir(dir).map_or(0, Iterator::count)
}

#[test]
fn deleting_a_notebook_removes_ent_records_but_not_foreign_files() {
    let tmp = TempDir::new().unwrap();
    let nb = create(tmp.path(), "History").unwrap();
    let dir = tmp.path().join(&nb.path);
    save_item(&dir, subject(), &item(single(4, 0))).unwrap();
    save_attempt(&dir, &attempt(11)).unwrap();
    fs::write(dir.join("ent/bank/readme.md"), "mine").unwrap();
    delete(tmp.path(), nb.id, false).unwrap();
    assert!(dir.join("ent/bank/readme.md").exists());
    assert_eq!(files(&dir.join("ent/attempts")), 0);
    assert_eq!(files(&dir.join("ent/bank")), 1);

    let nb = create(tmp.path(), "Law").unwrap();
    let law = tmp.path().join(&nb.path);
    save_item(&law, subject(), &item(single(4, 0))).unwrap();
    save_attempt(&law, &attempt(12)).unwrap();
    delete(tmp.path(), nb.id, false).unwrap();
    assert!(!law.exists());
}

#[test]
fn forced_deletion_and_a_notebook_without_ent_both_work() {
    let tmp = TempDir::new().unwrap();
    let plain = create(tmp.path(), "Plain").unwrap();
    delete(tmp.path(), plain.id, false).unwrap();
    assert!(!tmp.path().join(&plain.path).exists());

    let nb = create(tmp.path(), "Forced").unwrap();
    let dir = tmp.path().join(&nb.path);
    save_attempt(&dir, &attempt(13)).unwrap();
    delete(tmp.path(), nb.id, true).unwrap();
    assert!(!dir.exists());
}

#[test]
fn updated_follows_the_newest_ent_file() {
    let tmp = TempDir::new().unwrap();
    let nb = create(tmp.path(), "Chemistry").unwrap();
    let dir = tmp.path().join(&nb.path);
    save_attempt(&dir, &attempt(14)).unwrap();
    let later = std::time::SystemTime::now() + std::time::Duration::from_secs(7200);
    fs::File::options()
        .write(true)
        .open(dir.join("ent/attempts/14.md"))
        .unwrap()
        .set_modified(later)
        .unwrap();
    let again = &load_all(tmp.path()).unwrap()[0];
    assert!(again.updated > nb.updated);
}

#[test]
fn delete_records_only_touches_recognised_files() {
    let (_tmp, dir) = notebook();
    delete_records(&dir).unwrap();
    save_attempt(&dir, &attempt(15)).unwrap();
    fs::write(dir.join("ent/attempts/notes.md"), "keep").unwrap();
    delete_records(&dir).unwrap();
    assert!(dir.join("ent/attempts/notes.md").exists());
    assert!(!dir.join("ent/attempts/15.md").exists());
}

fn invalid() -> Error {
    Error::Tutor(TutorError::InvalidInput)
}

#[test]
fn a_missing_file_is_not_found_and_invalid_utf8_is_invalid_input() {
    let (_tmp, dir) = notebook();
    let missing = Error::Tutor(TutorError::NotFound);
    assert_eq!(load_item(&dir, uuid::Uuid::new_v4()).unwrap_err(), missing);
    assert_eq!(load_attempt(&dir, 1).unwrap_err(), missing);

    let item = item(single(4, 0));
    save_item(&dir, subject(), &item).unwrap();
    save_attempt(&dir, &attempt(2)).unwrap();
    let bank = dir.join(format!("ent/bank/{}.md", item.id));
    let mut bytes = fs::read(&bank).unwrap();
    bytes.extend([0xff, 0xfe]);
    fs::write(&bank, &bytes).unwrap();
    assert_eq!(load_item(&dir, item.id).unwrap_err(), invalid());
    fs::write(dir.join("ent/attempts/2.md"), [0xc3, 0x28]).unwrap();
    assert_eq!(load_attempt(&dir, 2).unwrap_err(), invalid());
}

#[test]
fn the_json_block_is_found_like_in_studio_files() {
    let (_tmp, dir) = notebook();
    let item = item(single(4, 0));
    save_item(&dir, subject(), &item).unwrap();
    let path = dir.join(format!("ent/bank/{}.md", item.id));
    let text = fs::read_to_string(&path).unwrap();
    // Spaces around the fences are fine; Windows line ends too.
    let spaced = text
        .replace("```amber-json\n", "```amber-json  \n")
        .replace("\n```\n", "\n ```\n")
        .replace('\n', "\r\n");
    fs::write(&path, spaced).unwrap();
    assert_eq!(load_item(&dir, item.id).unwrap().1, item);
    // A closing fence followed by text does not close the block.
    fs::write(&path, text.replace("\n```\n", "\n```rust\n")).unwrap();
    assert_eq!(load_item(&dir, item.id).unwrap_err(), invalid());
}

#[test]
fn stored_files_keep_working_when_a_newer_version_adds_fields() {
    let (_tmp, dir) = notebook();
    let item = item(context(5));
    save_item(&dir, subject(), &item).unwrap();
    let path = dir.join(format!("ent/bank/{}.md", item.id));
    let text = fs::read_to_string(&path)
        .unwrap()
        .replace(
            "\"kind\": \"context\",",
            "\"kind\": \"context\",\n    \"hint\": 1,",
        )
        .replace("schema: 1\n", "schema: 1\nnew_field: x\n");
    assert!(text.contains("hint") && text.contains("new_field"));
    fs::write(&path, &text).unwrap();
    assert_eq!(load_item(&dir, item.id).unwrap().1, item);
    // A newer schema is not read as if it were this one.
    fs::write(&path, text.replace("schema: 1\n", "schema: 2\n")).unwrap();
    assert_eq!(load_item(&dir, item.id).unwrap_err(), invalid());
}

#[test]
fn bank_and_attempts_folders_must_be_real_directories() {
    for sub in ["bank", "attempts"] {
        let (tmp, dir) = notebook();
        let elsewhere = tmp.path().join("elsewhere");
        fs::create_dir(&elsewhere).unwrap();
        fs::create_dir(dir.join("ent")).unwrap();
        crate::mdfile::link_dir(&elsewhere, &dir.join("ent").join(sub));
        if sub == "bank" {
            assert!(save_item(&dir, subject(), &item(single(4, 0))).is_err());
            assert!(load_item(&dir, uuid::Uuid::new_v4()).is_err());
        } else {
            assert!(save_attempt(&dir, &attempt(1)).is_err());
            assert!(load_attempt(&dir, 1).is_err());
        }
        assert_eq!(fs::read_dir(&elsewhere).unwrap().count(), 0, "{sub}");
    }
}

#[test]
fn an_attempt_keeps_its_snapshot_when_the_bank_item_changes() {
    let (_tmp, dir) = notebook();
    let attempt = attempt(3);
    save_attempt(&dir, &attempt).unwrap();
    let mut changed = attempt.items[0].item.clone();
    changed.explanation = "Rewritten.".into();
    save_item(&dir, subject(), &changed).unwrap();
    changed.topic = "Other".into();
    save_item(&dir, subject(), &changed).unwrap();
    fs::remove_file(dir.join(format!("ent/bank/{}.md", changed.id))).unwrap();
    assert_eq!(load_attempt(&dir, 3).unwrap(), attempt);
}

#[test]
fn records_with_an_uppercase_extension_are_still_ours_on_deletion() {
    let (_tmp, dir) = notebook();
    save_attempt(&dir, &attempt(4)).unwrap();
    let attempts = dir.join("ent/attempts");
    fs::rename(attempts.join("4.md"), attempts.join("4.MD")).unwrap();
    delete_records(&dir).unwrap();
    assert!(!dir.join("ent").exists());
}

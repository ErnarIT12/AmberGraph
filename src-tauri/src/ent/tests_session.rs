//! The open session with a passed-in clock, submitting, results and the commands behind IPC.
use super::assemble::TestRequest;
use super::attempt::{tasks, Attempt, Mode, Pauses};
use super::bank::source_hash;
use super::blueprint::Subject;
use super::model::{Content, Item};
use super::results::results;
use super::scoring::Answer;
use super::session::{act, Action, Session, State};
use super::session_commands::{detail, history, preview, start, Refusal, StartError};
use super::store::{
    delete_records, list_attempts, load_attempt, remove_session, save_attempt, save_item,
    save_session,
};
use super::tests::{context, item, matching, multiple, single};
use super::tests_assemble::topic_ids;
use super::view::SessionView;
use crate::library::{tests::indexed_vault, Library};
use crate::tutor::notebook::{self, create, update};
use crate::tutor::{Error, NotebookPatch, TutorError};
use serde_json::{json, Value};
use std::{
    fs,
    path::{Path, PathBuf},
};
use tempfile::TempDir;
use uuid::Uuid;

const MINUTE: u64 = 60_000;
const T: u64 = 1_790_000_000_000;

fn dir() -> (TempDir, PathBuf) {
    let tmp = TempDir::new().unwrap();
    let nb = create(tmp.path(), "ENT").unwrap();
    let dir = tmp.path().join(nb.path);
    (tmp, dir)
}

/// A single (key 2), a block of two, a matching (key 1, 3) and a multiple (key 0, 5).
fn items() -> Vec<Item> {
    [
        single(4, 2),
        context(5),
        matching([1, 3]),
        multiple(&[0, 5]),
    ]
    .into_iter()
    .map(item)
    .collect()
}

fn open(dir: &Path, mode: Mode, limit: Option<u64>) -> Vec<Item> {
    let items = items();
    let session = Session::new(Subject::Informatics, mode, items.clone(), limit, T);
    save_session(dir, &session).unwrap();
    items
}

fn drill(dir: &Path) -> Vec<Item> {
    open(dir, Mode::SubjectDrill, Some(16 * MINUTE))
}

fn view(state: State) -> SessionView {
    match state {
        State::Open { session } => *session,
        other => panic!("not open: {other:?}"),
    }
}

fn finished(state: State) -> u64 {
    match state {
        State::Finished { attempt } => attempt,
        other => panic!("not finished: {other:?}"),
    }
}

fn get(dir: &Path, now: u64) -> SessionView {
    view(act(dir, Action::Get, now).unwrap())
}

fn answer(task: Uuid, answer: Answer) -> Action {
    Action::Answer { task, answer }
}

fn time(task: Uuid, elapsed_ms: u64) -> Action {
    Action::Time { task, elapsed_ms }
}

fn question(item: &Item, n: usize) -> Uuid {
    tasks(item)[n].0
}

fn invalid() -> Error {
    Error::Tutor(TutorError::InvalidInput)
}

fn session_file(dir: &Path) -> PathBuf {
    dir.join("ent/session.md")
}

#[test]
fn the_deadline_is_stored_and_survives_a_restart() {
    let (_tmp, dir) = dir();
    drill(&dir);
    let seen = get(&dir, T + MINUTE);
    assert_eq!(seen.deadline, Some(T + 16 * MINUTE));
    assert_eq!(seen.remaining_ms, Some(15 * MINUTE));
    assert_eq!((seen.tasks, seen.answered, seen.items.len()), (8, 0, 4));
    // Reading does not rewrite the file; the time away still counts afterwards.
    let before = fs::read_to_string(session_file(&dir)).unwrap();
    assert_eq!(get(&dir, T + 10 * MINUTE).remaining_ms, Some(6 * MINUTE));
    assert_eq!(fs::read_to_string(session_file(&dir)).unwrap(), before);
}

#[test]
fn a_pause_keeps_the_remaining_time_and_resume_sets_a_new_deadline() {
    let (_tmp, dir) = dir();
    let items = drill(&dir);
    let paused = view(act(&dir, Action::Pause, T + 5 * MINUTE).unwrap());
    assert!(paused.paused && paused.items.is_empty() && paused.deadline.is_none());
    assert_eq!(paused.remaining_ms, Some(11 * MINUTE));
    let text = serde_json::to_string(&paused).unwrap();
    assert!(
        !text.contains("Question") && !text.contains("Option"),
        "{text}"
    );
    for refused in [
        answer(items[0].id, Answer::Single(Some(0))),
        Action::Flag {
            task: items[0].id,
            flagged: true,
        },
    ] {
        assert_eq!(act(&dir, refused, T + 6 * MINUTE).unwrap_err(), invalid());
    }
    // A second pause is not counted; the clock does not run for a day.
    let day = 24 * 60 * MINUTE;
    act(&dir, Action::Pause, T + 7 * MINUTE).unwrap();
    let resumed = view(act(&dir, Action::Resume, T + day).unwrap());
    assert_eq!(resumed.deadline, Some(T + day + 11 * MINUTE));
    assert_eq!(
        resumed.pauses,
        Pauses {
            count: 1,
            total_ms: day - 5 * MINUTE
        }
    );
    act(&dir, Action::Pause, T + day + MINUTE).unwrap();
    let stamp = finished(act(&dir, Action::Submit, T + day + 3 * MINUTE).unwrap());
    let attempt = load_attempt(&dir, stamp).unwrap();
    assert_eq!(attempt.limit_ms, Some(16 * MINUTE));
    assert_eq!(
        attempt.pauses,
        Pauses {
            count: 2,
            total_ms: day - 3 * MINUTE
        }
    );
    assert_eq!(attempt.finished, T + day + 3 * MINUTE);
}

#[test]
fn a_clock_going_backwards_gives_no_time_back_and_counting_goes_on() {
    let (_tmp, dir) = dir();
    drill(&dir);
    act(&dir, Action::Resume, T + 10 * MINUTE).unwrap();
    // Set back to before the start: still six minutes, never more than the limit.
    let back = T - 60 * MINUTE;
    let seen = get(&dir, back);
    assert_eq!(seen.remaining_ms, Some(6 * MINUTE));
    assert_eq!(seen.deadline, Some(back + 6 * MINUTE));
    assert_eq!(get(&dir, back + 2 * MINUTE).remaining_ms, Some(4 * MINUTE));
    let stamp = finished(act(&dir, Action::Get, back + 7 * MINUTE).unwrap());
    let attempt = load_attempt(&dir, stamp).unwrap();
    // The attempt never ends before it starts.
    assert_eq!(attempt.finished, T);
}

#[test]
fn a_late_answer_is_refused_and_the_test_is_submitted_at_the_deadline() {
    let (_tmp, dir) = dir();
    let items = drill(&dir);
    act(&dir, answer(items[0].id, Answer::Single(Some(2))), T + 1).unwrap();
    let late = answer(items[2].id, Answer::Matching([Some(1), Some(3)]));
    let stamp = finished(act(&dir, late, T + 16 * MINUTE).unwrap());
    assert!(!session_file(&dir).exists());
    let attempt = load_attempt(&dir, stamp).unwrap();
    assert_eq!(attempt.finished, T + 16 * MINUTE);
    assert_eq!(attempt.totals().unwrap(), (1, 10));
    assert_eq!(
        attempt.items[2].results[0].answer,
        Answer::Matching([None; 2])
    );
    assert!(matches!(act(&dir, Action::Get, T).unwrap(), State::None));
    assert_eq!(
        act(&dir, Action::Submit, T).unwrap_err(),
        Error::Tutor(TutorError::NotFound)
    );

    // The first call after the app was closed over the deadline submits too.
    drill(&dir);
    let stamp = finished(act(&dir, Action::Get, T + 600 * MINUTE).unwrap());
    assert_eq!(load_attempt(&dir, stamp).unwrap().finished, T + 16 * MINUTE);
}

#[test]
fn an_untimed_session_pauses_and_never_runs_out() {
    let (_tmp, dir) = dir();
    let items = open(&dir, Mode::SubjectDrill, None);
    let task = items[0].id;
    act(&dir, Action::Pause, T + MINUTE).unwrap();
    // The interval before the pause may arrive after it; the pause itself never counts.
    act(&dir, time(task, 99 * MINUTE), T + 50 * MINUTE).unwrap();
    act(&dir, Action::Resume, T + 60 * MINUTE).unwrap();
    let seen = get(&dir, T + 100_000 * MINUTE);
    assert_eq!((seen.deadline, seen.remaining_ms), (None, None));
    assert_eq!(seen.items[0].tasks[0].elapsed_ms, MINUTE);
}

#[test]
fn task_times_never_add_up_to_more_than_the_session_ran() {
    let (_tmp, dir) = dir();
    let items = drill(&dir);
    let (first, second) = (items[0].id, question(&items[1], 1));
    act(&dir, time(first, 40_000), T + MINUTE).unwrap();
    act(&dir, time(second, u64::MAX), T + MINUTE).unwrap();
    act(&dir, time(first, 5), T + MINUTE).unwrap();
    assert_eq!(
        act(&dir, time(Uuid::new_v4(), 5), T + MINUTE).unwrap_err(),
        invalid()
    );
    // Time reported with the call that finds the deadline passed still counts, up to it.
    let stamp = finished(act(&dir, time(second, u64::MAX), T + 99 * MINUTE).unwrap());
    let attempt = load_attempt(&dir, stamp).unwrap();
    assert_eq!(attempt.items[0].results[0].elapsed_ms, 40_000);
    assert_eq!(attempt.items[1].results[1].elapsed_ms, 16 * MINUTE - 40_000);
}

#[test]
fn answers_are_checked_against_the_task_and_can_be_changed_or_cleared() {
    let (_tmp, dir) = dir();
    let items = drill(&dir);
    for (task, bad) in [
        (items[0].id, Answer::Single(Some(4))),
        (items[0].id, Answer::Multiple(vec![0])),
        (items[1].id, Answer::Single(Some(0))),
        (items[2].id, Answer::Matching([Some(4), None])),
        (items[3].id, Answer::Multiple(vec![6])),
        (items[3].id, Answer::Multiple(vec![1, 1])),
        (Uuid::new_v4(), Answer::Single(Some(0))),
    ] {
        assert_eq!(act(&dir, answer(task, bad), T).unwrap_err(), invalid());
    }
    let partial = Answer::Matching([None, Some(3)]);
    act(&dir, answer(items[2].id, partial.clone()), T).unwrap();
    act(&dir, answer(items[0].id, Answer::Single(Some(0))), T).unwrap();
    act(&dir, answer(items[0].id, Answer::Single(Some(1))), T).unwrap();
    let flag = Action::Flag {
        task: question(&items[1], 0),
        flagged: true,
    };
    let seen = view(act(&dir, flag, T).unwrap());
    assert_eq!(seen.answered, 2);
    assert_eq!(seen.items[0].tasks[0].answer, Some(Answer::Single(Some(1))));
    assert_eq!(seen.items[2].tasks[0].answer, Some(partial));
    assert!(seen.items[1].tasks[0].flagged);
    let cleared = view(act(&dir, answer(items[0].id, Answer::Single(None)), T).unwrap());
    assert_eq!(cleared.answered, 1);
    assert_eq!(cleared.items[0].tasks[0].answer, None);
    let stamp = finished(act(&dir, Action::Submit, T + 1).unwrap());
    assert!(load_attempt(&dir, stamp).unwrap().items[1].results[0].flagged);
}

#[test]
fn a_drill_view_holds_nothing_of_the_key() {
    let (_tmp, dir) = dir();
    let items = drill(&dir);
    act(&dir, answer(items[0].id, Answer::Single(Some(2))), T).unwrap();
    let state = act(&dir, Action::Get, T).unwrap();
    let text = serde_json::to_string(&state).unwrap();
    assert!(text.contains(r#""state":"open""#) && text.contains("Question"));
    for secret in [
        "correct",
        "explanation",
        "Because",
        "cites",
        "A passage",
        "source_sha256",
        "difficulty",
        "reveal",
        "points",
        "\"key\"",
    ] {
        assert!(!text.contains(secret), "{secret}: {text}");
    }
}

#[test]
fn practice_reveals_the_answered_task_only_and_closes_it() {
    let (_tmp, dir) = dir();
    let items = open(&dir, Mode::TopicPractice, None);
    // Clearing is not answering.
    let empty = answer(items[3].id, Answer::Multiple(vec![]));
    let seen = view(act(&dir, empty, T).unwrap());
    assert!(seen.items[3].tasks[0].reveal.is_none());

    let task = question(&items[1], 1);
    let seen = view(act(&dir, answer(task, Answer::Single(Some(0))), T).unwrap());
    let revealed: Vec<Uuid> = seen
        .items
        .iter()
        .flat_map(|i| &i.tasks)
        .filter(|t| t.reveal.is_some())
        .map(|t| t.id)
        .collect();
    assert_eq!(revealed, [task]);
    let reveal = seen.items[1].tasks[1].reveal.as_ref().unwrap();
    assert_eq!((&reveal.key, reveal.points), (&Answer::Single(Some(1)), 0));
    assert_eq!(reveal.explanation, "Because.");
    assert_eq!(reveal.cites, items[1].cites);

    for again in [Answer::Single(Some(1)), Answer::Single(None)] {
        assert_eq!(act(&dir, answer(task, again), T).unwrap_err(), invalid());
    }
    let right = answer(items[2].id, Answer::Matching([Some(1), Some(3)]));
    let seen = view(act(&dir, right, T).unwrap());
    assert_eq!(seen.items[2].tasks[0].reveal.as_ref().unwrap().points, 2);
    // A paused practice shows no revealed key either.
    let paused = view(act(&dir, Action::Pause, T).unwrap());
    assert!(!serde_json::to_string(&paused).unwrap().contains("Because"));
}

#[test]
fn a_crash_after_saving_the_attempt_neither_loses_nor_doubles_it() {
    let (_tmp, dir) = dir();
    drill(&dir);
    let text = fs::read_to_string(session_file(&dir)).unwrap();
    let stamp = finished(act(&dir, Action::Submit, T + MINUTE).unwrap());
    // As if the app had stopped before removing the session.
    fs::write(session_file(&dir), &text).unwrap();
    let again = finished(act(&dir, Action::Resume, T + 2 * MINUTE).unwrap());
    assert_eq!(again, stamp);
    assert!(!session_file(&dir).exists());
    assert_eq!(list_attempts(&dir).unwrap().len(), 1);
    // Another session that started in the same millisecond is still saved.
    drill(&dir);
    let other = finished(act(&dir, Action::Submit, T + MINUTE).unwrap());
    assert_ne!(other, stamp);
    assert_eq!(list_attempts(&dir).unwrap().len(), 2);
}

#[test]
fn a_damaged_session_file_is_reported_and_can_be_discarded() {
    let (_tmp, dir) = dir();
    drill(&dir);
    let good = fs::read_to_string(session_file(&dir)).unwrap();
    for bad in [
        "garbage".to_owned(),
        good.replace("\"correct\": 2", "\"correct\": 9"),
        good.replace("schema: 1", "schema: 2"),
    ] {
        fs::write(session_file(&dir), bad).unwrap();
        assert!(matches!(act(&dir, Action::Get, T).unwrap(), State::Damaged));
        assert_eq!(act(&dir, Action::Submit, T).unwrap_err(), invalid());
    }
    // Deleting the notebook keeps a file Amber cannot recognise.
    delete_records(&dir).unwrap();
    assert!(session_file(&dir).exists());
    remove_session(&dir).unwrap();
    remove_session(&dir).unwrap();
    assert!(matches!(act(&dir, Action::Get, T).unwrap(), State::None));

    drill(&dir);
    delete_records(&dir).unwrap();
    assert!(!dir.join("ent").exists());
}

#[test]
fn a_session_file_that_does_not_add_up_is_damaged() {
    let (_tmp, dir) = dir();
    let items = drill(&dir);
    let good = fs::read_to_string(session_file(&dir)).unwrap();
    let with = |task: Uuid, state: &str| {
        good.replace(
            "\"tasks\": {}",
            &format!("\"tasks\": {{\"{task}\": {state}}}"),
        )
    };
    let read = |text: &str| {
        fs::write(session_file(&dir), text).unwrap();
        act(&dir, Action::Get, T).unwrap()
    };
    // An entry that holds no answer is fine.
    let noted = with(items[0].id, r#"{"flagged": true}"#);
    assert!(view(read(&noted)).items[0].tasks[0].flagged);
    let blank = |kind: &str, selected: &str| {
        format!(r#"{{"answer": {{"kind": "{kind}", "selected": {selected}}}}}"#)
    };
    for bad in [
        with(Uuid::new_v4(), r#"{"flagged": true}"#),
        with(items[0].id, &blank("single", "null")),
        with(items[2].id, &blank("matching", "[null, null]")),
        with(items[3].id, &blank("multiple", "[]")),
        good.replace("subject: informatics", "subject: physics"),
        good.replace("mode: subject_drill", "mode: topic_practice"),
        good.replace(&format!("started: {T}"), "started: 1"),
        format!("{good}{}", " ".repeat(33 * 1024 * 1024)),
    ] {
        assert_ne!(bad, good);
        assert!(matches!(read(&bad), State::Damaged));
    }
    remove_session(&dir).unwrap();
    assert!(!session_file(&dir).exists());
}

/// Keeps `path` from being read until the returned closure runs; deleting it stays possible.
#[cfg(windows)]
fn make_unreadable(path: &Path) -> impl FnOnce() {
    use std::os::windows::fs::OpenOptionsExt;
    const SHARE_DELETE_ONLY: u32 = 4;
    let held = fs::OpenOptions::new()
        .read(true)
        .share_mode(SHARE_DELETE_ONLY)
        .open(path)
        .unwrap();
    move || drop(held)
}

#[cfg(unix)]
fn make_unreadable(path: &Path) -> impl FnOnce() {
    use std::os::unix::fs::PermissionsExt;
    fs::set_permissions(path, fs::Permissions::from_mode(0o000)).unwrap();
    let path = path.to_owned();
    // The file may be gone by now.
    move || drop(fs::set_permissions(path, fs::Permissions::from_mode(0o600)))
}

#[test]
fn a_session_that_cannot_be_read_is_an_error_not_damage() {
    let (_tmp, dir) = dir();
    drill(&dir);
    let release = make_unreadable(&session_file(&dir));
    if fs::read(session_file(&dir)).is_ok() {
        return; // An administrator may read anything.
    }
    for action in [Action::Get, Action::Submit] {
        let error = act(&dir, action, T).unwrap_err();
        assert!(matches!(error, Error::Library(_)), "{error:?}");
    }
    // Deleting the notebook leaves what it cannot recognise.
    delete_records(&dir).unwrap();
    release();
    view(act(&dir, Action::Get, T).unwrap());

    let release = make_unreadable(&session_file(&dir));
    remove_session(&dir).unwrap();
    release();
    assert!(matches!(act(&dir, Action::Get, T).unwrap(), State::None));
}

#[test]
fn a_clock_going_backwards_during_a_pause_keeps_the_time_left_and_the_total() {
    let (_tmp, dir) = dir();
    drill(&dir);
    act(&dir, Action::Pause, T + 5 * MINUTE).unwrap();
    let back = T - 60 * MINUTE;
    let seen = get(&dir, back);
    assert!(seen.paused);
    assert_eq!(seen.remaining_ms, Some(11 * MINUTE));
    assert_eq!(seen.pauses.total_ms, 0);
    let resumed = view(act(&dir, Action::Resume, back + 10 * MINUTE).unwrap());
    assert_eq!(resumed.pauses.total_ms, 10 * MINUTE);
    assert_eq!(resumed.deadline, Some(back + 21 * MINUTE));
}

#[test]
fn the_session_is_not_written_through_a_link() {
    let (tmp, dir) = dir();
    let elsewhere = tmp.path().join("elsewhere");
    fs::create_dir(&elsewhere).unwrap();
    crate::mdfile::link_dir(&elsewhere, &dir.join("ent"));
    let session = Session::new(Subject::Informatics, Mode::SubjectDrill, items(), None, T);
    assert!(save_session(&dir, &session).is_err());
    assert!(act(&dir, Action::Get, T).is_err());
    assert_eq!(fs::read_dir(&elsewhere).unwrap().count(), 0);
}

fn submitted(dir: &Path, mode: Mode, started: u64) -> Attempt {
    let session = Session::new(Subject::Informatics, mode, items(), None, started);
    let attempt = session.attempt().unwrap();
    save_attempt(dir, &attempt).unwrap();
    attempt
}

#[test]
fn attempt_files_from_before_the_engine_still_load() {
    let (_tmp, dir) = dir();
    submitted(&dir, Mode::SubjectDrill, 50);
    let path = dir.join("ent/attempts/50.md");
    // Without the header fields and the flags that did not exist then.
    let added = ["id: ", "limit_ms:", "pauses:", "  count:", "  total_ms:"];
    let old = fs::read_to_string(&path)
        .unwrap()
        .lines()
        .filter(|line| !added.iter().any(|p| line.starts_with(p)))
        .filter(|line| !line.trim_start().starts_with("\"flagged\""))
        .map(|line| {
            format!(
                "{line}
"
            )
        })
        .collect::<String>()
        .replace(
            "\"elapsed_ms\": 0,
",
            "\"elapsed_ms\": 0
",
        );
    assert!(!old.contains("flagged") && !old.contains("pauses"));
    fs::write(&path, old).unwrap();
    let attempt = load_attempt(&dir, 50).unwrap();
    assert_eq!(
        (attempt.id, attempt.limit_ms, attempt.pauses),
        (None, None, Pauses::default())
    );
}

#[test]
fn an_attempt_file_must_be_named_after_its_start() {
    let (_tmp, dir) = dir();
    submitted(&dir, Mode::SubjectDrill, 5000);
    let attempts = dir.join("ent/attempts");
    for (stamp, ok) in [(4999, false), (6000, false), (5999, true)] {
        fs::copy(
            attempts.join("5000.md"),
            attempts.join(format!("{stamp}.md")),
        )
        .unwrap();
        assert_eq!(load_attempt(&dir, stamp).is_ok(), ok, "{stamp}");
    }
}

#[test]
fn only_the_name_amber_writes_makes_an_attempt() {
    let (_tmp, dir) = dir();
    submitted(&dir, Mode::SubjectDrill, 50);
    let attempts = dir.join("ent/attempts");
    for name in ["050.md", "+50.md", "50.copy.md"] {
        fs::copy(attempts.join("50.md"), attempts.join(name)).unwrap();
    }
    let stamps: Vec<u64> = history(&dir).unwrap().iter().map(|s| s.attempt).collect();
    assert_eq!(stamps, [50]);
}

#[test]
fn results_by_type_and_topic_match_a_hand_count() {
    let subject = Subject::Informatics;
    let ids = topic_ids(subject);
    let mut items = items();
    for (item, topic) in items.iter_mut().zip([0, 1, 0, 1]) {
        item.topic = ids[topic].clone();
        item.verified = true;
    }
    let mut session = Session::new(subject, Mode::SubjectDrill, items.clone(), None, T);
    let mut put = |task: Uuid, answer: Answer| {
        session.tasks.entry(task).or_default().answer = Some(answer);
    };
    put(items[0].id, Answer::Single(Some(2))); // 1 of 1
    for n in 0..3 {
        put(question(&items[1], n), Answer::Single(Some(1))); // 3 of 5
    }
    put(question(&items[1], 3), Answer::Single(Some(0)));
    put(items[2].id, Answer::Matching([Some(1), Some(0)])); // 1 of 2
    put(items[3].id, Answer::Multiple(vec![0, 5])); // 2 of 2
    session.tasks.get_mut(&items[0].id).unwrap().elapsed_ms = 1234;
    let found = results(&session.attempt().unwrap()).unwrap();
    assert_eq!((found.score, found.maximum, found.threshold), (7, 10, 5));
    assert!(!found.full && found.passed.is_none() && !found.unverified);
    let types: Vec<(u32, u32)> = found.types.iter().map(|t| (t.score, t.maximum)).collect();
    assert_eq!(types, [(1, 1), (3, 5), (1, 2), (2, 2)]);
    let of = |topic: &str| {
        let found = found.topics.iter().find(|t| t.topic == topic).unwrap();
        assert!(found.title.is_some());
        (found.score, found.maximum)
    };
    assert_eq!((of(&ids[0]), of(&ids[1])), ((2, 3), (5, 7)));
    assert_eq!(found.missed, [items[1].id, items[2].id]);
    assert_eq!(found.tasks.len(), 8);
    assert_eq!(found.tasks[0].elapsed_ms, 1234);
}

#[test]
fn only_a_full_drill_is_passed_or_failed() {
    let subject = Subject::HistoryOfKazakhstan;
    let items: Vec<Item> = std::iter::repeat_with(|| item(single(4, 0)))
        .take(10)
        .chain(std::iter::repeat_with(|| item(context(5))).take(2))
        .collect();
    let judge = |mode, items: &[Item], right: usize| {
        let mut session = Session::new(subject, mode, items.to_vec(), None, T);
        for item in items.iter().take(right) {
            let Content::Single { correct, .. } = item.content else {
                panic!("singles first");
            };
            session.tasks.entry(item.id).or_default().answer = Some(Answer::Single(Some(correct)));
        }
        results(&session.attempt().unwrap()).unwrap()
    };
    let passed = judge(Mode::SubjectDrill, &items, 5);
    assert!(passed.full && passed.passed == Some(true) && passed.unverified);
    assert_eq!(judge(Mode::SubjectDrill, &items, 4).passed, Some(false));
    let short = judge(Mode::SubjectDrill, &items[..11], 5);
    assert_eq!(
        (short.full, short.passed, short.threshold),
        (false, None, 5)
    );
    assert_eq!(judge(Mode::TopicPractice, &items, 5).passed, None);
}

#[test]
fn history_lists_the_newest_attempt_first() {
    let (_tmp, dir) = dir();
    submitted(&dir, Mode::SubjectDrill, 100);
    submitted(&dir, Mode::TopicPractice, 20_000);
    fs::write(dir.join("ent/attempts/7.md"), "not an attempt").unwrap();
    let found = history(&dir).unwrap();
    let stamps: Vec<u64> = found.iter().map(|s| s.attempt).collect();
    assert_eq!(stamps, [20_000, 100]);
    assert_eq!((found[0].score, found[0].maximum), (0, 10));
    let (_vault, lib, _) = indexed_vault(&[]);
    let one = detail(&lib, &dir, 100).unwrap();
    assert_eq!((one.attempt.started, one.results.maximum), (100, 10));
    assert_eq!(
        detail(&lib, &dir, 8).unwrap_err(),
        Error::Tutor(TutorError::NotFound)
    );
}

/// Saves verified bank items that cite the note `document`, and returns their ids.
fn bank_of(
    lib: &Library,
    dir: &Path,
    document: Uuid,
    subject: Subject,
    contents: Vec<Content>,
) -> Vec<Uuid> {
    let hash = source_hash(&lib.note_text(document).unwrap());
    contents
        .into_iter()
        .map(|content| {
            let mut item = item(content);
            item.verified = true;
            item.topic = topic_ids(subject)[0].clone();
            item.cites[0].passage.document_id = document;
            item.cites[0].source_sha256 = hash.clone();
            save_item(dir, subject, &item).unwrap();
            item.id
        })
        .collect()
}

#[test]
fn the_test_that_starts_is_the_one_previewed() {
    let (_tmp, lib, docs) = indexed_vault(&[("text.md", "# Text\n\nA passage to read.\n")]);
    let vault = lib.vault_root().unwrap();
    let nb = create(&vault, "Reading").unwrap();
    let subject = Subject::ReadingLiteracy;
    let patch = NotebookPatch {
        sources: Some(vec![docs[0].1]),
        ent_subject: Some(Some(subject)),
        ..Default::default()
    };
    update(&vault, nb.id, patch).unwrap();
    let dir = notebook::find(&vault, nb.id).unwrap().dir;
    let blocks = [2, 3, 5, 2, 3, 5, 2, 3, 5].map(context).to_vec();
    let saved = bank_of(&lib, &dir, docs[0].1, subject, blocks);
    let request = |test: Value| -> TestRequest {
        serde_json::from_value(json!({"lang": "ru", "timed": true, "test": test})).unwrap()
    };
    let ids = |view: &SessionView| view.items.iter().map(|i| i.id).collect::<Vec<_>>();
    // The same items in another order once a test is finished: the seed comes from the history.
    let listed = request(json!({"mode": "items", "ids": saved}));
    let mut orders = Vec::new();
    for now in [T - 2000, T - 1000] {
        orders.push(ids(&view(start(&lib, nb.id, &listed, now).unwrap())));
        act(&dir, Action::Submit, now + 500).unwrap();
    }
    assert_ne!(orders[0], orders[1]);

    let request = request(json!({"mode": "topic_practice", "types": ["context"], "count": 1}));
    let (mut now, mut last) = (T, Vec::new());
    for _ in 0..4 {
        let shown = preview(&lib, nb.id, &request).unwrap();
        let first = view(start(&lib, nb.id, &request, now).unwrap());
        assert_eq!((shown.tasks, shown.limit_ms), (first.tasks, first.limit_ms));
        // Finished: the next test differs.
        assert_ne!(ids(&first), last);
        last = ids(&first);
        // Discarded: the same test again.
        remove_session(&dir).unwrap();
        let second = view(start(&lib, nb.id, &request, now + 1234).unwrap());
        assert_eq!(ids(&second), ids(&first));
        act(&dir, Action::Submit, now + 2000).unwrap();
        now += 100 * MINUTE;
    }
}

#[test]
fn starting_takes_usable_bank_items_and_one_session_at_a_time() {
    let note = "# Numbers\n\nThe binary system uses two digits.\n";
    let (_tmp, lib, docs) = indexed_vault(&[("numbers.md", note)]);
    let vault = lib.vault_root().unwrap();
    let nb = create(&vault, "Informatics").unwrap();
    let request: TestRequest =
        serde_json::from_value(json!({"lang": "ru", "test": {"mode": "subject_drill"}})).unwrap();
    let refused = |error: StartError| serde_json::to_value(error).unwrap();
    // No subject yet.
    assert_eq!(
        refused(start(&lib, nb.id, &request, T).unwrap_err()),
        "invalid_input"
    );
    let patch = NotebookPatch {
        sources: Some(vec![docs[0].1]),
        ent_subject: Some(Some(Subject::Informatics)),
        ..Default::default()
    };
    update(&vault, nb.id, patch).unwrap();
    assert_eq!(
        start(&lib, nb.id, &request, T).unwrap_err(),
        StartError::Refused(Refusal::NoItems)
    );
    assert_eq!(refused(Refusal::NoItems.into()), "no_items");

    let dir = notebook::find(&vault, nb.id).unwrap().dir;
    let contents = vec![single(4, 0), single(4, 0)];
    let saved = bank_of(&lib, &dir, docs[0].1, Subject::Informatics, contents);
    assert_eq!(preview(&lib, nb.id, &request).unwrap().items, 2);
    assert!(!session_file(&dir).exists());

    let seen = view(start(&lib, nb.id, &request, T).unwrap());
    assert_eq!(seen.deadline, Some(T + 4 * MINUTE));
    let open = start(&lib, nb.id, &request, T + 1).unwrap_err();
    assert_eq!(refused(open), "session_open");
    // Past its deadline the old session is submitted and the next one starts.
    let next = view(start(&lib, nb.id, &request, T + 5 * MINUTE).unwrap());
    assert_ne!(next.id, seen.id);
    assert_eq!(history(&dir).unwrap().len(), 1);

    // An item seen in an attempt comes after one that was not.
    remove_session(&dir).unwrap();
    fs::remove_dir_all(dir.join("ent/attempts")).unwrap();
    let one: TestRequest =
        serde_json::from_value(json!({"lang": "ru", "test": {"mode": "items", "ids": [saved[0]]}}))
            .unwrap();
    start(&lib, nb.id, &one, T).unwrap();
    act(&dir, Action::Submit, T + 1).unwrap();
    let practice: TestRequest = serde_json::from_value(json!({
        "lang": "ru",
        "test": {"mode": "topic_practice", "types": ["single"], "count": 1}
    }))
    .unwrap();
    for now in T + 10..T + 15 {
        let seen = view(start(&lib, nb.id, &practice, now).unwrap());
        assert_eq!(seen.items[0].id, saved[1]);
        remove_session(&dir).unwrap();
    }
    // A changed source makes every item stale.
    let path = vault.join(lib.note_path(docs[0].1).unwrap().unwrap());
    let text = fs::read_to_string(&path).unwrap();
    fs::write(&path, text.replace("two digits", "ten digits")).unwrap();
    assert_eq!(preview(&lib, nb.id, &request).unwrap().items, 0);
}

#[test]
fn updated_follows_the_session_file() {
    let tmp = TempDir::new().unwrap();
    let nb = create(tmp.path(), "Chemistry").unwrap();
    let dir = tmp.path().join(&nb.path);
    drill(&dir);
    let later = std::time::SystemTime::now() + std::time::Duration::from_secs(7200);
    fs::File::options()
        .write(true)
        .open(session_file(&dir))
        .unwrap()
        .set_modified(later)
        .unwrap();
    let again = &notebook::load_all(tmp.path()).unwrap()[0];
    assert!(again.updated > nb.updated);
}

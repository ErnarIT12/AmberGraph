use super::*;
use tempfile::tempdir;

fn record(dir: &Path, id: u128, rating: Rating, now: u64) -> JournalResult {
    journal(
        dir,
        Uuid::nil(),
        Some((Uuid::from_u128(id), rating)),
        || Ok(now),
    )
    .unwrap()
}

fn replay(dir: &Path) -> JournalResult {
    journal(dir, Uuid::nil(), None, || {
        panic!("replay must not consult the clock")
    })
    .unwrap()
}

#[test]
fn first_review_intervals_match_fsrs6_defaults() {
    for (rating, days) in [
        (Rating::Again, 1),
        (Rating::Hard, 1),
        (Rating::Good, 2),
        (Rating::Easy, 8),
    ] {
        let dir = tempdir().unwrap();
        assert_eq!(replay(dir.path()), JournalResult::default());
        let state = record(dir.path(), 1, rating, DAY).state.unwrap();
        assert_eq!(state.due, DAY + days * DAY);
    }
}

#[test]
fn clock_rollback_is_persisted_as_a_same_day_review() {
    let dir = tempdir().unwrap();
    let first = record(dir.path(), 1, Rating::Good, DAY).state.unwrap();
    let second = record(dir.path(), 2, Rating::Hard, 42);
    let expected = FSRS::new(&FSRS6_DEFAULT_PARAMETERS)
        .unwrap()
        .next_states(Some(first.memory), DESIRED_RETENTION, 0)
        .unwrap()
        .hard;
    let state = second.state.as_ref().unwrap();
    assert_eq!(state.last_review, DAY);
    assert_eq!(state.memory, expected.memory);
    assert_eq!(second, replay(dir.path()));
}

#[test]
fn corrupt_middle_line_preserves_later_reviews_and_reports_damage() {
    let dir = tempdir().unwrap();
    let first = record(dir.path(), 1, Rating::Good, DAY).state.unwrap();
    let path = dir.path().join(format!("{}.jsonl", Uuid::nil()));
    OpenOptions::new()
        .append(true)
        .open(&path)
        .unwrap()
        .write_all(b"broken\n")
        .unwrap();
    let prefix = fs::read(&path).unwrap();
    let result = record(dir.path(), 2, Rating::Good, 11 * DAY);
    assert_eq!(
        result.warning,
        Some(JournalWarning::SkippedInvalidRecords { count: 1 })
    );
    let expected = FSRS::new(&FSRS6_DEFAULT_PARAMETERS)
        .unwrap()
        .next_states(Some(first.memory), DESIRED_RETENTION, 10)
        .unwrap()
        .good;
    assert_eq!(result.state.as_ref().unwrap().memory, expected.memory);
    assert_eq!(result, replay(dir.path()));
    assert_eq!(result, replay(dir.path()));
    assert!(fs::read(&path).unwrap().starts_with(&prefix));
}

#[test]
fn interrupted_append_recovers_and_retries_remain_idempotent() {
    let dir = tempdir().unwrap();
    let first = record(dir.path(), 1, Rating::Good, DAY);
    let path = dir.path().join(format!("{}.jsonl", Uuid::nil()));
    let prefix = fs::read(&path).unwrap();
    OpenOptions::new()
        .append(true)
        .open(&path)
        .unwrap()
        .write_all(b"partial")
        .unwrap();
    assert_eq!(first, replay(dir.path()));
    let second = record(dir.path(), 2, Rating::Easy, DAY * 4);
    assert_eq!(second, record(dir.path(), 1, Rating::Good, DAY * 5));
    assert!(journal(
        dir.path(),
        Uuid::nil(),
        Some((Uuid::from_u128(1), Rating::Hard)),
        || Ok(DAY)
    )
    .is_err());
    let bytes = fs::read(&path).unwrap();
    assert!(bytes.starts_with(&prefix));
    assert_eq!(bytes.iter().filter(|b| **b == b'\n').count(), 2);
    assert_eq!(second, replay(dir.path()));
}

#[test]
fn ipc_card_id_accepts_uuid_strings_and_rejects_invalid_arguments() {
    for value in [
        serde_json::json!("../invalid"),
        serde_json::json!(""),
        serde_json::json!(12),
        serde_json::Value::Null,
    ] {
        assert!(serde_json::from_value::<CardId>(value).is_err());
    }
    let id = serde_json::from_value::<CardId>(serde_json::json!(Uuid::nil())).unwrap();
    assert_eq!(id.0, Uuid::nil());
}

#[test]
fn simultaneous_retries_commit_once() {
    let dir = tempdir().unwrap();
    std::thread::scope(|scope| {
        for _ in 0..4 {
            scope.spawn(|| {
                journal(
                    dir.path(),
                    Uuid::nil(),
                    Some((Uuid::nil(), Rating::Hard)),
                    || Ok(DAY),
                )
                .unwrap()
            });
        }
    });
    let text = fs::read_to_string(dir.path().join(format!("{}.jsonl", Uuid::nil()))).unwrap();
    assert_eq!(text.lines().count(), 1);
}

fn journal_for(dir: &Path, id: Uuid, now: u64) {
    journal(dir, id, Some((Uuid::from_u128(1), Rating::Good)), || {
        Ok(now)
    })
    .unwrap();
}

#[test]
fn concept_memory_covers_missing_reviewed_duplicate_and_corrupt_cards() {
    let dir = tempdir().unwrap();
    let (a, b, c) = (
        Uuid::from_u128(10),
        Uuid::from_u128(11),
        Uuid::from_u128(12),
    );
    journal_for(dir.path(), a, DAY);
    journal_for(dir.path(), c, DAY);
    fs::write(dir.path().join(format!("{c}.jsonl")), b"\xff\xfe").unwrap();

    let at = |now| memory_at(dir.path(), &[b, a, b, c], now).unwrap();
    let fresh = at(DAY);
    assert_eq!(fresh.iter().map(|m| m.id).collect::<Vec<_>>(), [b, a, c]);
    assert_eq!(fresh[0].retrievability, None);
    assert_eq!((fresh[0].due, fresh[0].reviews), (None, 0));
    assert_eq!(fresh[1].retrievability, Some(1.));
    assert_eq!((fresh[1].due, fresh[1].reviews), (Some(3 * DAY), 1));
    assert_eq!(fresh[2].retrievability, None);

    let later = at(11 * DAY)[1].retrievability.unwrap();
    assert!(later > 0. && later < 0.9);
}

#[test]
fn concept_memory_rejects_oversized_batches() {
    let dir = tempdir().unwrap();
    let ids = vec![Uuid::nil(); MAX_MEMORY_BATCH + 1];
    assert!(matches!(
        memory_at(dir.path(), &ids, 0),
        Err(SchedulerError::InvalidInput)
    ));
    assert!(memory_at(dir.path(), &ids[..MAX_MEMORY_BATCH], 0).is_ok());
}

#[test]
fn preview_matches_what_recording_each_rating_stores() {
    let ratings = [Rating::Again, Rating::Hard, Rating::Good, Rating::Easy];
    let dir = tempdir().unwrap();
    let card = Uuid::from_u128(20);
    let new = preview_at(dir.path(), card, DAY).unwrap();
    assert_eq!(
        (new.again, new.hard, new.good, new.easy),
        (2 * DAY, 2 * DAY, 3 * DAY, 9 * DAY)
    );
    assert!(!dir.path().join(format!("{card}.jsonl")).exists());

    for seed in [None, Some(Rating::Good)] {
        let previews: Vec<ReviewPreview> = ratings
            .iter()
            .map(|&rating| {
                let dir = tempdir().unwrap();
                if let Some(first) = seed {
                    journal(dir.path(), card, Some((Uuid::nil(), first)), || Ok(DAY)).unwrap();
                }
                let before = fs::read(dir.path().join(format!("{card}.jsonl"))).ok();
                let preview = preview_at(dir.path(), card, 6 * DAY).unwrap();
                assert_eq!(
                    fs::read(dir.path().join(format!("{card}.jsonl"))).ok(),
                    before
                );
                let stored = journal(dir.path(), card, Some((Uuid::from_u128(1), rating)), || {
                    Ok(6 * DAY)
                })
                .unwrap()
                .state
                .unwrap()
                .due;
                let ReviewPreview {
                    again,
                    hard,
                    good,
                    easy,
                } = preview;
                assert_eq!(stored, [again, hard, good, easy][rating as usize]);
                preview
            })
            .collect();
        let p = &previews[0];
        assert!(p.again <= p.hard && p.hard <= p.good && p.good <= p.easy);
    }
}

#[test]
fn preview_never_predates_the_last_review() {
    let dir = tempdir().unwrap();
    journal_for(dir.path(), Uuid::nil(), 10 * DAY);
    let early = preview_at(dir.path(), Uuid::nil(), DAY).unwrap();
    assert_eq!(
        early,
        preview_at(dir.path(), Uuid::nil(), 10 * DAY).unwrap()
    );
}

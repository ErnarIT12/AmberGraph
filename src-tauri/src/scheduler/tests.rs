use super::*;
use tempfile::tempdir;

#[test]
fn each_rating_selects_its_fsrs6_interval() {
    let dir = tempdir().unwrap();
    let mut last = 0.;
    for (i, rating) in [Rating::Again, Rating::Hard, Rating::Good, Rating::Easy]
        .into_iter()
        .enumerate()
    {
        let card = Uuid::from_u128(i as u128);
        assert_eq!(journal(dir.path(), card, None, || Ok(0)).unwrap(), None);
        let state = journal(dir.path(), card, Some((Uuid::nil(), rating)), || Ok(DAY))
            .unwrap()
            .unwrap();
        assert!(state.memory.stability > last);
        assert!(state.due >= 2 * DAY);
        last = state.memory.stability;
    }
}

#[test]
fn replay_recovers_state_and_retries_do_not_repeat_reviews() {
    let dir = tempdir().unwrap();
    let card = Uuid::nil();
    let event = Some((Uuid::from_u128(1), Rating::Good));
    let first = journal(dir.path(), card, event, || Ok(DAY))
        .unwrap()
        .unwrap();
    let path = dir.path().join(format!("{card}.jsonl"));
    let prefix = fs::read(&path).unwrap();
    OpenOptions::new()
        .append(true)
        .open(&path)
        .unwrap()
        .write_all(b"{\"partial")
        .unwrap();
    assert_eq!(
        journal(dir.path(), card, None, || Ok(0)).unwrap(),
        Some(first.clone())
    );
    let second = journal(
        dir.path(),
        card,
        Some((Uuid::from_u128(2), Rating::Good)),
        || Ok(first.due),
    )
    .unwrap()
    .unwrap();
    assert!(second.memory.stability > first.memory.stability);
    assert_eq!(
        journal(dir.path(), card, None, || Ok(0)).unwrap(),
        Some(second.clone())
    );
    assert_eq!(
        journal(dir.path(), card, event, || Ok(first.due)).unwrap(),
        Some(second)
    );
    assert!(journal(
        dir.path(),
        card,
        Some((Uuid::from_u128(1), Rating::Easy)),
        || Ok(first.due)
    )
    .is_err());
    let bytes = fs::read(&path).unwrap();
    assert!(bytes.starts_with(&prefix));
    assert_eq!(bytes.iter().filter(|b| **b == b'\n').count(), 2);
    assert!(journal(
        dir.path(),
        card,
        Some((Uuid::from_u128(3), Rating::Hard)),
        || Ok(0)
    )
    .is_err());
    assert_eq!(bytes, fs::read(&path).unwrap());
}

#[test]
fn malformed_committed_record_is_preserved() {
    let dir = tempdir().unwrap();
    let card = Uuid::nil();
    let path = dir.path().join(format!("{card}.jsonl"));
    fs::write(&path, b"invalid\n").unwrap();
    assert!(
        journal(dir.path(), card, Some((Uuid::nil(), Rating::Good)), || Ok(
            DAY
        ))
        .is_err()
    );
    assert_eq!(fs::read(&path).unwrap(), b"invalid\n");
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

//! Assembling a test from a bank: blueprint, difficulty, topics, history and filters.
use super::assemble::{assemble, Assembly, TestRequest};
use super::attempt::{kind, tasks, Mode};
use super::bank::BankItem;
use super::blueprint::Subject;
use super::model::{Content, Difficulty, Item, Lang};
use super::plan::ItemType;
use super::tests::{context, item, matching, multiple, single};
use super::topics::{self, Medium};
use crate::tutor::{Error, TutorError};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use uuid::Uuid;

const MINUTE: u64 = 60_000;

pub(super) fn topic_ids(subject: Subject) -> Vec<String> {
    let list = topics::topic_list(subject, Medium::Native).unwrap();
    list.sections
        .iter()
        .flat_map(|s| &s.topics)
        .map(|t| t.id.clone())
        .collect()
}

/// A verified, usable bank item. Context questions take the item's difficulty.
fn usable(
    subject: Subject,
    mut content: Content,
    topic: usize,
    difficulty: Difficulty,
) -> BankItem {
    if let Content::Context { questions, .. } = &mut content {
        questions.iter_mut().for_each(|q| q.difficulty = difficulty);
    }
    let ids = topic_ids(subject);
    let mut item = item(content);
    item.topic = ids[topic % ids.len()].clone();
    item.difficulty = difficulty;
    item.verified = true;
    BankItem {
        subject,
        item,
        topic_title: None,
        stale: false,
    }
}

/// `count` items of one content, with difficulties and topics in turn.
fn many(subject: Subject, content: impl Fn() -> Content, count: usize) -> Vec<BankItem> {
    let difficulty = [Difficulty::A, Difficulty::B, Difficulty::C];
    (0..count)
        .map(|i| usable(subject, content(), i, difficulty[i % 3]))
        .collect()
}

fn profile_bank() -> Vec<BankItem> {
    let s = Subject::Informatics;
    let mut bank = many(s, || single(4, 0), 90);
    bank.extend(many(s, || context(5), 3));
    bank.extend(many(s, || matching([0, 1]), 15));
    bank.extend(many(s, || multiple(&[0]), 15));
    bank
}

fn request(test: Value) -> TestRequest {
    serde_json::from_value(json!({ "lang": "ru", "test": test })).unwrap()
}

fn drill() -> TestRequest {
    request(json!({"mode": "subject_drill"}))
}

fn practice(types: &[&str], count: u32, topics: &[&str]) -> TestRequest {
    let mut test = json!({"mode": "topic_practice", "types": types, "count": count});
    if !topics.is_empty() {
        test["topics"] = json!(topics);
    }
    request(test)
}

fn run(subject: Subject, request: &TestRequest, bank: &[BankItem]) -> Assembly {
    assemble(subject, request, bank, &HashMap::new(), 7).unwrap()
}

fn count(items: &[Item], wanted: ItemType) -> usize {
    items.iter().filter(|i| kind(i) == wanted).count()
}

fn mix(items: &[Item]) -> [usize; 3] {
    let mut out = [0; 3];
    for item in items {
        match &item.content {
            Content::Context { questions, .. } => questions
                .iter()
                .for_each(|q| out[q.difficulty as usize] += 1),
            _ => out[item.difficulty as usize] += 1,
        }
    }
    out
}

fn block_sizes(items: &[Item]) -> Vec<usize> {
    let mut out: Vec<usize> = items
        .iter()
        .filter(|i| kind(i) == ItemType::Context)
        .map(|i| tasks(i).len())
        .collect();
    out.sort_unstable();
    out
}

#[test]
fn a_full_bank_gives_the_profile_blueprint_in_the_official_order() {
    let made = run(Subject::Informatics, &drill(), &profile_bank());
    let items = &made.items;
    assert_eq!(made.mode, Mode::SubjectDrill);
    assert_eq!(count(items, ItemType::Single), 25);
    assert_eq!(block_sizes(items), [5]);
    assert_eq!(count(items, ItemType::Matching), 5);
    assert_eq!(count(items, ItemType::Multiple), 5);
    let order: Vec<ItemType> = items.iter().map(kind).collect();
    let mut expected = vec![ItemType::Single; 25];
    expected.push(ItemType::Context);
    expected.extend([ItemType::Matching; 5]);
    expected.extend([ItemType::Multiple; 5]);
    assert_eq!(order, expected);

    let p = &made.preview;
    assert_eq!((p.items, p.tasks, p.maximum, p.unverified), (36, 40, 50, 0));
    assert_eq!(p.limit_ms, Some(80 * MINUTE));
    assert!(p.full && p.types.iter().all(|t| t.missing == 0));
    assert!(p.missing_topics.is_empty() && p.missing_ids.is_empty());
    // 50/30/20 of 40 tasks.
    assert_eq!(mix(items), [20, 12, 8]);
    // Every topic of the programme is reached before one repeats too often.
    let used: HashSet<&str> = items.iter().map(|i| i.topic.as_str()).collect();
    assert_eq!(used.len(), topic_ids(Subject::Informatics).len().min(36));
    // The options stay as the item has them.
    let Content::Single {
        options, correct, ..
    } = &items[0].content
    else {
        panic!("single first");
    };
    assert_eq!((options[0].as_str(), *correct), ("Option 0", 0));
}

#[test]
fn a_short_bank_gives_a_shorter_test_and_says_what_is_missing() {
    let s = Subject::Informatics;
    let ids = topic_ids(s);
    let mut bank = many(s, || single(4, 0), 3);
    bank.extend(many(s, || matching([0, 1]), 2));
    let made = run(s, &drill(), &bank);
    let p = &made.preview;
    assert_eq!((p.items, p.tasks, p.maximum), (5, 5, 7));
    assert_eq!(p.limit_ms, Some(10 * MINUTE));
    assert!(!p.full);
    let missing: Vec<(ItemType, u32, u32)> = p
        .types
        .iter()
        .map(|t| (t.kind, t.items, t.missing))
        .collect();
    assert_eq!(
        missing,
        [
            (ItemType::Single, 3, 22),
            (ItemType::Context, 0, 1),
            (ItemType::Matching, 2, 3),
            (ItemType::Multiple, 0, 5),
        ]
    );
    // Topics 0 to 2 have items; every other official topic is named with its title.
    assert_eq!(p.missing_topics.len(), ids.len() - 3);
    assert!(p.missing_topics.iter().all(|t| !t.title.is_empty()));
    assert!(p.missing_topics.iter().all(|t| !ids[..3].contains(&t.id)));

    let empty = run(s, &drill(), &[]);
    assert!(empty.items.is_empty() && empty.preview.missing_topics.len() == ids.len());
}

#[test]
fn history_and_reading_literacy_take_blocks_of_their_own_sizes() {
    let history = Subject::HistoryOfKazakhstan;
    let mut bank = many(history, || single(4, 0), 20);
    bank.extend(many(history, || context(5), 3));
    let made = run(history, &drill(), &bank);
    assert_eq!(count(&made.items, ItemType::Single), 10);
    assert_eq!(block_sizes(&made.items), [5, 5]);
    assert_eq!((made.preview.tasks, made.preview.maximum), (20, 20));
    assert!(made.preview.full);
    assert_eq!(made.preview.types.len(), 2);

    let reading = Subject::ReadingLiteracy;
    let mut bank = Vec::new();
    for size in [2, 3, 5, 5] {
        bank.extend(many(reading, || context(size), 1));
    }
    let made = run(reading, &drill(), &bank);
    assert_eq!(block_sizes(&made.items), [2, 3, 5]);
    assert_eq!(made.preview.limit_ms, Some(20 * MINUTE));
    assert!(made.preview.full);

    // A second block of five does not stand in for the block of two.
    let short: Vec<BankItem> = bank.split_off(1);
    let made = run(reading, &drill(), &short);
    assert_eq!(block_sizes(&made.items), [3, 5]);
    assert_eq!(made.preview.types[0].missing, 1);
    assert!(!made.preview.full);
}

#[test]
fn unseen_items_come_first_then_those_seen_longest_ago() {
    let s = Subject::MathematicalLiteracy;
    let bank: Vec<BankItem> = (0..16)
        .map(|i| usable(s, single(4, 0), i, Difficulty::A))
        .collect();
    let id = |i: usize| bank[i].item.id;
    // 0..6 unseen; 6..16 seen, later ones more recently.
    let seen: HashMap<Uuid, u64> = (6..16).map(|i| (id(i), 100 + i as u64)).collect();
    for seed in 0..5 {
        let made = assemble(s, &drill(), &bank, &seen, seed).unwrap();
        let chosen: HashSet<Uuid> = made.items.iter().map(|i| i.id).collect();
        let expected: HashSet<Uuid> = (0..10).map(id).collect();
        assert_eq!(chosen, expected);
        let request = practice(&["single"], 7, &[]);
        let made = assemble(s, &request, &bank, &seen, seed).unwrap();
        assert!(made.items.iter().any(|i| i.id == id(6)));
        assert!(made.items[..].iter().all(|i| (0..7).any(|k| id(k) == i.id)));
    }
    // The same seed gives the same test.
    let order = |seed| -> Vec<Uuid> {
        let made = assemble(s, &drill(), &bank, &HashMap::new(), seed).unwrap();
        made.items.iter().map(|i| i.id).collect()
    };
    assert_eq!(order(3), order(3));
}

/// A context block whose questions have these difficulties; the item has the middle one.
fn block(subject: Subject, questions_of: &[Difficulty], topic: usize) -> BankItem {
    let middle = questions_of[questions_of.len() / 2];
    let mut made = usable(subject, context(questions_of.len()), topic, middle);
    if let Content::Context { questions, .. } = &mut made.item.content {
        for (question, &difficulty) in questions.iter_mut().zip(questions_of) {
            question.difficulty = difficulty;
        }
    }
    made
}

#[test]
fn drills_use_every_item_before_repeating_any_and_stay_balanced() {
    use Difficulty::{A, B, C};
    let s = Subject::Informatics;
    // 60, 36 and 24 tasks of A, B and C in all; the singles are what can even a drill out.
    let mut bank: Vec<BankItem> = (0..75)
        .map(|i| {
            let difficulty = match i {
                0..44 => A,
                44..64 => B,
                _ => C,
            };
            usable(s, single(4, 0), i, difficulty)
        })
        .collect();
    bank.extend((0..3).map(|i| block(s, &[A, A, B, B, C], i)));
    bank.extend(many(s, || matching([0, 1]), 15));
    bank.extend(many(s, || multiple(&[0]), 15));
    for first in 0..20 {
        let mut seen = HashMap::new();
        // The bank holds three tests; the second round goes through it again.
        for turn in 1..=6 {
            let made = assemble(s, &drill(), &bank, &seen, first + turn).unwrap();
            assert!(made.preview.full);
            for item in &made.items {
                let before = seen.insert(item.id, turn);
                if turn <= 3 {
                    assert_eq!(before, None, "repeated in drill {turn}: {item:?}");
                } else if kind(item) != ItemType::Single {
                    assert_eq!(before, Some(turn - 3), "drill {turn}: {item:?}");
                }
            }
            let found = mix(&made.items);
            let close = found
                .iter()
                .zip([20, 12, 8])
                .all(|(n, w)| n.abs_diff(w) <= 1);
            assert!(close, "drill {turn}: {found:?}");
        }
    }
}

#[test]
fn reading_literacy_blocks_reach_the_difficulty_mix() {
    use Difficulty::{A, B, C};
    let s = Subject::ReadingLiteracy;
    // Blocks of one difficulty each.
    let mut plain = Vec::new();
    for size in [2, 3, 5] {
        for difficulty in [A, B, C] {
            plain.push(usable(s, context(size), plain.len(), difficulty));
        }
    }
    let mixed: Vec<BankItem> = [
        &[A, A, B, B, C][..],
        &[A, A, A, A, B],
        &[B, B, B, C, C],
        &[A, A, B],
        &[A, B, C],
        &[C, C, C],
        &[A, C],
        &[A, A],
        &[B, B],
    ]
    .iter()
    .enumerate()
    .map(|(i, questions)| block(s, questions, i))
    .collect();
    for bank in [plain, mixed] {
        for seed in 0..10 {
            let made = assemble(s, &drill(), &bank, &HashMap::new(), seed).unwrap();
            assert_eq!(block_sizes(&made.items), [2, 3, 5]);
            assert_eq!(mix(&made.items), [5, 3, 2]);
        }
    }
}

#[test]
fn the_order_within_a_type_does_not_follow_the_difficulty_of_picking() {
    let s = Subject::MathematicalLiteracy;
    let bank = many(s, || single(4, 0), 10);
    let order = |seed| -> Vec<u8> {
        let made = assemble(s, &drill(), &bank, &HashMap::new(), seed).unwrap();
        made.items.iter().map(|i| i.difficulty as u8).collect()
    };
    let orders: HashSet<Vec<u8>> = (0..10).map(order).collect();
    assert!(orders.len() > 5, "{orders:?}");
}

#[test]
fn stale_unverified_and_foreign_items_are_left_out() {
    let s = Subject::MathematicalLiteracy;
    let mut bank = many(s, || single(4, 0), 5);
    bank[0].stale = true;
    bank[1].item.verified = false;
    bank[2].subject = Subject::Mathematics;
    bank[3].item.lang = Lang::Kk;
    let ids = |made: &Assembly| -> HashSet<Uuid> { made.items.iter().map(|i| i.id).collect() };

    let made = run(s, &drill(), &bank);
    assert_eq!(ids(&made), HashSet::from([bank[4].item.id]));

    let mut allowed = drill();
    allowed.unverified = true;
    let made = run(s, &allowed, &bank);
    assert_eq!(
        ids(&made),
        HashSet::from([bank[1].item.id, bank[4].item.id])
    );
    assert_eq!(made.preview.unverified, 1);

    let mut kazakh = drill();
    kazakh.lang = Lang::Kk;
    assert_eq!(
        ids(&run(s, &kazakh, &bank)),
        HashSet::from([bank[3].item.id])
    );
}

#[test]
fn a_second_programme_does_not_mix_into_the_native_one() {
    let s = Subject::KazakhLanguage;
    let title = |medium| {
        let list = topics::topic_list(s, medium).unwrap();
        list.sections[0].topics.iter().map(|t| t.id.clone())
    };
    let native: HashSet<String> = topic_ids(s).into_iter().collect();
    let foreign = title(Medium::Second)
        .find(|id| !native.contains(id))
        .expect("the second list has topics of its own");
    let mut bank = many(s, || single(4, 0), 2);
    bank[1].item.topic = foreign;
    let made = run(s, &drill(), &bank);
    assert_eq!(made.items, [bank[0].item.clone()]);
    let listed = request(json!({"mode": "items", "ids": [bank[1].item.id]}));
    assert_eq!(run(s, &listed, &bank).items, [bank[1].item.clone()]);
}

#[test]
fn practice_takes_the_chosen_types_topics_and_count_untimed() {
    let bank = profile_bank();
    let ids = topic_ids(Subject::Informatics);
    let request = practice(&["matching", "single"], 5, &[&ids[0], &ids[1]]);
    let made = run(Subject::Informatics, &request, &bank);
    assert_eq!(made.mode, Mode::TopicPractice);
    assert_eq!(count(&made.items, ItemType::Single), 2);
    assert_eq!(count(&made.items, ItemType::Matching), 3);
    assert_eq!(kind(&made.items[0]), ItemType::Single);
    assert!(made.items.iter().all(|i| ids[..2].contains(&i.topic)));
    assert!(made.preview.limit_ms.is_none() && !made.preview.full);

    let mut timed = practice(&["context"], 2, &[]);
    timed.timed = Some(true);
    let made = run(Subject::Informatics, &timed, &bank);
    assert_eq!(made.preview.limit_ms, Some(20 * MINUTE));
    let mut untimed = drill();
    untimed.timed = Some(false);
    assert_eq!(
        run(Subject::Informatics, &untimed, &bank).preview.limit_ms,
        None
    );

    // A requested topic without usable items is named.
    let mut one = many(Subject::Informatics, || single(4, 0), 1);
    one[0].item.topic = ids[0].clone();
    let request = practice(&["single"], 3, &[&ids[0], &ids[1]]);
    let made = run(Subject::Informatics, &request, &one);
    assert_eq!(made.preview.types[0].missing, 2);
    let missing: Vec<&str> = made
        .preview
        .missing_topics
        .iter()
        .map(|t| t.id.as_str())
        .collect();
    assert_eq!(missing, [ids[1].as_str()]);
}

#[test]
fn a_practice_of_listed_items_takes_those_that_are_still_usable() {
    let mut bank = profile_bank();
    bank[1].stale = true;
    let wanted = [
        bank.last().unwrap().item.id,
        bank[0].item.id,
        bank[1].item.id,
        Uuid::new_v4(),
    ];
    let request = request(json!({"mode": "items", "ids": wanted}));
    let made = run(Subject::Informatics, &request, &bank);
    assert_eq!(made.mode, Mode::TopicPractice);
    let chosen: Vec<Uuid> = made.items.iter().map(|i| i.id).collect();
    // Single before multiple.
    assert_eq!(chosen, [wanted[1], wanted[0]]);
    assert_eq!(made.preview.missing_ids, [wanted[2], wanted[3]]);
}

#[test]
fn requests_that_do_not_fit_the_subject_are_refused() {
    let invalid = Error::Tutor(TutorError::InvalidInput);
    let ids = topic_ids(Subject::Informatics);
    let id = Uuid::new_v4();
    let many: Vec<Uuid> = (0..61).map(|_| Uuid::new_v4()).collect();
    for (subject, test) in [
        (
            Subject::MathematicalLiteracy,
            json!({"mode": "topic_practice", "types": ["context"], "count": 1}),
        ),
        (
            Subject::Informatics,
            json!({"mode": "topic_practice", "types": [], "count": 1}),
        ),
        (
            Subject::Informatics,
            json!({"mode": "topic_practice", "types": ["single"], "count": 0}),
        ),
        (
            Subject::Informatics,
            json!({"mode": "topic_practice", "types": ["single"], "count": 61}),
        ),
        (
            Subject::Informatics,
            json!({"mode": "topic_practice", "types": ["single", "single"], "count": 2}),
        ),
        (
            Subject::Informatics,
            json!({"mode": "topic_practice", "types": ["single"], "count": 1, "topics": ["no_such"]}),
        ),
        (
            Subject::Informatics,
            json!({"mode": "topic_practice", "types": ["single"], "count": 1, "topics": [ids[0], ids[0]]}),
        ),
        (
            Subject::Informatics,
            json!({"mode": "topic_practice", "types": ["single"], "count": 1, "topics": []}),
        ),
        (Subject::Informatics, json!({"mode": "items", "ids": []})),
        (
            Subject::Informatics,
            json!({"mode": "items", "ids": [id, id]}),
        ),
        (Subject::Informatics, json!({"mode": "items", "ids": many})),
    ] {
        let found = assemble(subject, &request(test.clone()), &[], &HashMap::new(), 0);
        assert_eq!(found.unwrap_err(), invalid, "{test}");
    }
    for bad in [
        json!({"lang": "en", "test": {"mode": "subject_drill"}}),
        json!({"test": {"mode": "subject_drill"}}),
        json!({"lang": "ru", "test": {"mode": "mock"}}),
        json!({"lang": "ru", "test": {"mode": "items", "ids": ["x"]}}),
        json!({"lang": "ru", "test": {"mode": "topic_practice", "types": ["essay"], "count": 1}}),
        json!({"lang": "ru", "test": {"mode": "topic_practice", "types": ["single"], "count": -1}}),
    ] {
        assert!(
            serde_json::from_value::<TestRequest>(bad.clone()).is_err(),
            "{bad}"
        );
    }
}

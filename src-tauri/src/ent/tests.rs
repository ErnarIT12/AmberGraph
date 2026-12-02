//! Item validation and blueprint tests, and the fixtures the other ENT tests share.
use super::blueprint::*;
use super::model::*;
use crate::tutor::chats::Source;
use uuid::Uuid;

pub(super) fn options<const N: usize>() -> [String; N] {
    std::array::from_fn(|i| format!("Option {i}"))
}

pub(super) fn cite() -> Citation {
    Citation {
        passage: Source {
            n: 1,
            document_id: Uuid::new_v4(),
            title: "Textbook".into(),
            quote: "A passage.".into(),
            start_utf16: 0,
            end_utf16: 10,
        },
        source_sha256: "a".repeat(64),
    }
}

pub(super) fn item(content: Content) -> Item {
    Item {
        schema: SCHEMA,
        id: Uuid::new_v4(),
        topic: "Topic".into(),
        difficulty: Difficulty::A,
        lang: Lang::Ru,
        explanation: "Because.".into(),
        cites: vec![cite()],
        content,
    }
}

pub(super) fn single(count: usize, correct: u8) -> Content {
    Content::Single {
        stem: "Question".into(),
        options: (0..count).map(|i| format!("Option {i}")).collect(),
        correct,
    }
}

pub(super) fn context(questions: usize) -> Content {
    Content::Context {
        stimulus: "Text".into(),
        questions: (0..questions)
            .map(|_| ContextQuestion {
                id: Uuid::new_v4(),
                stem: "Question".into(),
                options: options(),
                correct: 1,
            })
            .collect(),
    }
}

pub(super) fn matching(correct: [u8; 2]) -> Content {
    Content::Matching {
        stem: "Match".into(),
        left: options(),
        right: options(),
        correct,
    }
}

pub(super) fn multiple(correct: &[u8]) -> Content {
    Content::Multiple {
        stem: "Choose".into(),
        options: options(),
        correct: correct.to_vec(),
    }
}

fn profile() -> Format {
    Format::from(Subject::Mathematics)
}

fn ok(content: Content) -> bool {
    item(content).validate(profile()).is_ok()
}

#[test]
fn every_ent_shape_is_accepted() {
    assert!(ok(single(4, 3)));
    assert!(ok(context(2)) && ok(context(5)));
    assert!(ok(matching([3, 0])));
    assert!(ok(multiple(&[5])) && ok(multiple(&[0, 2, 4])));
}

#[test]
fn single_needs_the_subjects_option_count_and_an_in_range_key() {
    assert!(!ok(single(3, 0)) && !ok(single(5, 0)) && !ok(single(4, 4)));
    let history = Format {
        subject: Subject::HistoryOfKazakhstan,
        single_options: 5,
    };
    assert!(item(single(5, 4)).validate(history).is_ok());
    assert!(item(single(4, 0)).validate(history).is_err());
    // Profile subjects always have four options.
    let profile5 = Format {
        subject: Subject::Physics,
        single_options: 5,
    };
    assert!(item(single(5, 0)).validate(profile5).is_err());
}

#[test]
fn options_must_be_distinct_and_not_empty() {
    let Content::Single {
        stem,
        mut options,
        correct,
    } = single(4, 0)
    else {
        unreachable!()
    };
    options[1] = " option   0 ".into();
    assert!(!ok(Content::Single {
        stem: stem.clone(),
        options: options.clone(),
        correct
    }));
    options[1] = "  ".into();
    assert!(!ok(Content::Single {
        stem,
        options,
        correct
    }));
}

#[test]
fn context_blocks_have_two_to_five_questions_with_their_own_ids() {
    assert!(!ok(context(1)) && !ok(context(6)));
    let Content::Context {
        stimulus,
        mut questions,
    } = context(3)
    else {
        unreachable!()
    };
    questions[2].id = questions[0].id;
    assert!(!ok(Content::Context {
        stimulus: stimulus.clone(),
        questions
    }));
    let Content::Context { mut questions, .. } = context(3) else {
        unreachable!()
    };
    questions[1].correct = 4;
    assert!(!ok(Content::Context {
        stimulus,
        questions
    }));
}

#[test]
fn matching_is_two_by_four_with_two_different_right_options() {
    assert!(!ok(matching([4, 0])) && !ok(matching([2, 2])));
    let Content::Matching {
        stem,
        left,
        mut right,
        correct,
    } = matching([0, 1])
    else {
        unreachable!()
    };
    right[3] = right[0].clone();
    assert!(!ok(Content::Matching {
        stem,
        left,
        right,
        correct
    }));
}

#[test]
fn multiple_has_one_to_three_distinct_keys_out_of_six() {
    assert!(!ok(multiple(&[])) && !ok(multiple(&[0, 1, 2, 3])));
    assert!(!ok(multiple(&[1, 1])) && !ok(multiple(&[6])));
}

#[test]
fn citations_are_required_and_must_be_sound() {
    let reject = |edit: &dyn Fn(&mut Item)| {
        let mut bad = item(single(4, 0));
        edit(&mut bad);
        assert!(bad.validate(profile()).is_err());
    };
    reject(&|i| i.cites.clear());
    reject(&|i| i.cites[0].source_sha256 = "abc".into());
    reject(&|i| i.cites[0].source_sha256 = "z".repeat(64));
    reject(&|i| i.cites[0].passage.quote = " ".into());
    reject(&|i| i.cites[0].passage.end_utf16 = 0);
    reject(&|i| {
        // The same document cannot have two different content hashes.
        let mut other = i.cites[0].clone();
        other.passage.n = 2;
        other.source_sha256 = "b".repeat(64);
        i.cites.push(other);
    });
    reject(&|i| i.schema = SCHEMA + 1);
    reject(&|i| i.topic = " ".into());
    reject(&|i| i.explanation.clear());
}

#[test]
fn a_subject_refuses_shapes_its_blueprint_lacks() {
    let history = Format::from(Subject::HistoryOfKazakhstan);
    let reading = Format::from(Subject::ReadingLiteracy);
    let maths = Format::from(Subject::MathematicalLiteracy);
    assert!(item(multiple(&[0])).validate(history).is_err());
    assert!(item(matching([0, 1])).validate(history).is_err());
    assert!(item(context(5)).validate(history).is_ok());
    assert!(item(single(4, 0)).validate(reading).is_err());
    assert!(item(context(3)).validate(reading).is_ok());
    assert!(item(context(3)).validate(maths).is_err());
    assert!(item(single(4, 0)).validate(maths).is_ok());
}

#[test]
fn items_serialise_with_a_kind_and_reject_unknown_fields() {
    let item = item(multiple(&[1, 2]));
    let json = serde_json::to_value(&item).unwrap();
    assert_eq!(json["schema"], 1);
    assert_eq!(json["difficulty"], "A");
    assert_eq!(json["lang"], "ru");
    assert_eq!(json["content"]["kind"], "multiple");
    assert_eq!(json["cites"][0]["source_sha256"], "a".repeat(64));
    assert_eq!(serde_json::from_value::<Item>(json.clone()).unwrap(), item);
    let mut extra = json;
    extra["extra"] = true.into();
    assert!(serde_json::from_value::<Item>(extra).is_err());
}

#[test]
fn blueprints_match_the_2026_format() {
    let counts = |s: Subject| {
        let b = s.blueprint();
        (b.tasks(), b.maximum(), b.threshold)
    };
    let history = Subject::HistoryOfKazakhstan.blueprint();
    assert_eq!(counts(Subject::HistoryOfKazakhstan), (20, 20, 5));
    assert_eq!((history.single, history.context_blocks), (10, &[5, 5][..]));
    assert_eq!(counts(Subject::ReadingLiteracy), (10, 10, 3));
    assert_eq!(
        Subject::ReadingLiteracy.blueprint().context_blocks,
        [2, 3, 5]
    );
    assert_eq!(counts(Subject::MathematicalLiteracy), (10, 10, 3));
    for subject in PROFILE_SUBJECTS {
        let b = subject.blueprint();
        assert_eq!(
            (b.single, b.context_blocks, b.matching, b.multiple),
            (25, &[5][..], 5, 5)
        );
        assert_eq!(counts(*subject), (40, 50, 5));
        assert_eq!(b.single_options, 4);
    }
}

#[test]
fn profile_subjects_are_thirteen_ids_without_the_compulsory_three() {
    assert_eq!(PROFILE_SUBJECTS.len(), 13);
    let ids: std::collections::HashSet<String> = PROFILE_SUBJECTS
        .iter()
        .map(|s| serde_json::to_string(s).unwrap())
        .collect();
    assert_eq!(ids.len(), 13);
    for compulsory in [
        Subject::HistoryOfKazakhstan,
        Subject::ReadingLiteracy,
        Subject::MathematicalLiteracy,
    ] {
        assert!(!PROFILE_SUBJECTS.contains(&compulsory));
    }
    assert_eq!(
        serde_json::to_string(&Subject::FundamentalsOfLaw).unwrap(),
        "\"fundamentals_of_law\""
    );
}

#[test]
fn timing_difficulty_and_thresholds_are_the_official_ones() {
    assert_eq!(MINUTES_PER_TASK, 2);
    assert_eq!(DIFFICULTY_PERCENT, [50, 30, 20]);
    assert_eq!(
        [
            OVERALL_THRESHOLD,
            NATIONAL_UNIVERSITY_THRESHOLD,
            HEALTHCARE_THRESHOLD,
            EDUCATION_AND_LAW_THRESHOLD
        ],
        [50, 65, 70, 75]
    );
}

#[test]
fn only_compulsory_subjects_may_use_five_options() {
    assert!(Subject::HistoryOfKazakhstan.supports_single_options(5));
    assert!(Subject::MathematicalLiteracy.supports_single_options(4));
    assert!(!Subject::Chemistry.supports_single_options(5));
    assert!(!Subject::HistoryOfKazakhstan.supports_single_options(3));
}

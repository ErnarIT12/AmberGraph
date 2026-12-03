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
            page: None,
            page_end: None,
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
        verified: false,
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
            .map(|i| ContextQuestion {
                id: Uuid::new_v4(),
                difficulty: Difficulty::B,
                explanation: "Because.".into(),
                stem: format!("Question {i}"),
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

fn profile() -> Subject {
    Subject::Mathematics
}

fn ok(content: Content) -> bool {
    item(content).validate(profile()).is_ok()
}

#[test]
fn every_ent_shape_is_accepted() {
    assert!(ok(single(4, 3)));
    assert!(ok(context(5)));
    assert!(ok(matching([3, 0])));
    assert!(ok(multiple(&[5])) && ok(multiple(&[0, 2, 4])));
}

#[test]
fn single_has_four_options_in_every_subject_and_an_in_range_key() {
    assert!(!ok(single(3, 0)) && !ok(single(5, 0)) && !ok(single(4, 4)));
    for subject in [
        Subject::HistoryOfKazakhstan,
        Subject::MathematicalLiteracy,
        Subject::Physics,
    ] {
        assert!(item(single(4, 3)).validate(subject).is_ok());
        assert!(item(single(5, 4)).validate(subject).is_err());
    }
}

#[test]
fn texts_are_bounded_and_the_questions_of_a_block_differ() {
    let long = |max: usize| "я".repeat(max);
    let stem = |length| {
        ok(Content::Single {
            stem: long(length),
            options: (0..4).map(|i| format!("Option {i}")).collect(),
            correct: 0,
        })
    };
    assert!(stem(MAX_STEM) && !stem(MAX_STEM + 1));
    let option = |length| {
        let mut content = single(4, 0);
        if let Content::Single { options, .. } = &mut content {
            options[0] = long(length);
        }
        ok(content)
    };
    assert!(option(MAX_OPTION) && !option(MAX_OPTION + 1));
    let block = |change: &dyn Fn(&mut String, &mut Vec<ContextQuestion>)| {
        let mut content = context(5);
        if let Content::Context {
            stimulus,
            questions,
        } = &mut content
        {
            change(stimulus, questions);
        }
        ok(content)
    };
    assert!(block(&|text, _| *text = long(MAX_STIMULUS)));
    assert!(!block(&|text, _| *text = long(MAX_STIMULUS + 1)));
    assert!(!block(&|_, q| q[1].explanation = long(MAX_EXPLANATION + 1)));
    assert!(!block(&|_, q| q[1].stem = format!(" {} ", q[0].stem)));

    let mut explained = item(single(4, 0));
    explained.explanation = long(MAX_EXPLANATION + 1);
    assert!(explained.validate(profile()).is_err());
    // A block's own explanation may join those of its questions.
    let mut joined = item(context(5));
    joined.explanation = vec![long(MAX_EXPLANATION); 5].join("\n\n");
    joined.validate(profile()).unwrap();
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
    options[1] = " Option   0 ".into();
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
fn options_that_differ_only_in_case_are_different_options() {
    for pair in [
        ["CO", "Co"],
        ["HF", "Hf"],
        ["$t$", "$T$"],
        ["$\\Omega$", "$\\omega$"],
    ] {
        let content = Content::Single {
            stem: "Question".into(),
            options: vec![pair[0].into(), pair[1].into(), "x".into(), "y".into()],
            correct: 0,
        };
        assert!(ok(content), "{pair:?}");
    }
}

#[test]
fn context_blocks_follow_the_subjects_blueprint() {
    let sizes = |subject: Subject| {
        (1..=6)
            .filter(|&n| item(context(n)).validate(subject).is_ok())
            .collect::<Vec<_>>()
    };
    assert_eq!(sizes(Subject::HistoryOfKazakhstan), [5]);
    assert_eq!(sizes(Subject::ReadingLiteracy), [2, 3, 5]);
    assert_eq!(sizes(Subject::Chemistry), [5]);
    assert!(sizes(Subject::MathematicalLiteracy).is_empty());
}

#[test]
fn context_questions_have_their_own_ids_and_metadata() {
    let bad = |edit: &dyn Fn(&mut ContextQuestion)| {
        let Content::Context {
            stimulus,
            mut questions,
        } = context(5)
        else {
            unreachable!()
        };
        edit(&mut questions[2]);
        !ok(Content::Context {
            stimulus,
            questions,
        })
    };
    assert!(bad(&|q| q.correct = 4));
    assert!(bad(&|q| q.explanation = " ".into()));
    assert!(bad(&|q| q.stem.clear()));
    let Content::Context {
        stimulus,
        mut questions,
    } = context(5)
    else {
        unreachable!()
    };
    questions[2].id = questions[0].id;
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
    let (history, reading, maths) = (
        Subject::HistoryOfKazakhstan,
        Subject::ReadingLiteracy,
        Subject::MathematicalLiteracy,
    );
    assert!(item(multiple(&[0])).validate(history).is_err());
    assert!(item(matching([0, 1])).validate(history).is_err());
    assert!(item(context(5)).validate(history).is_ok());
    assert!(item(single(4, 0)).validate(reading).is_err());
    assert!(item(context(3)).validate(reading).is_ok());
    assert!(item(context(3)).validate(maths).is_err());
    assert!(item(single(4, 0)).validate(maths).is_ok());
}

#[test]
fn items_serialise_with_a_kind() {
    let item = item(multiple(&[1, 2]));
    let json = serde_json::to_value(&item).unwrap();
    assert_eq!(json["schema"], 1);
    assert_eq!(json["difficulty"], "A");
    assert_eq!(json["lang"], "ru");
    assert_eq!(json["content"]["kind"], "multiple");
    assert_eq!(json["cites"][0]["source_sha256"], "a".repeat(64));
    assert_eq!(serde_json::from_value::<Item>(json).unwrap(), item);
}

#[test]
fn stored_items_may_have_new_fields_but_model_output_may_not() {
    let item = item(context(5));
    let mut json = serde_json::to_value(&item).unwrap();
    // Model output has no `verified`: only Amber sets it.
    json.as_object_mut().unwrap().remove("verified");
    assert_eq!(Item::from_model_json(&json.to_string()).unwrap(), item);
    let mut extras = [json.clone(), json.clone(), json.clone(), json];
    extras[0]["extra"] = true.into();
    extras[1]["content"]["extra"] = true.into();
    extras[2]["content"]["questions"][0]["extra"] = true.into();
    extras[3]["cites"][0]["extra"] = true.into();
    for extra in extras {
        assert_eq!(serde_json::from_value::<Item>(extra.clone()).unwrap(), item);
        assert!(Item::from_model_json(&extra.to_string()).is_err());
    }
    assert!(Item::from_model_json("not json").is_err());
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
    }
}

#[test]
fn profile_subjects_are_fifteen_ids_without_the_compulsory_three() {
    assert_eq!(PROFILE_SUBJECTS.len(), 15);
    let ids: std::collections::HashSet<String> = PROFILE_SUBJECTS
        .iter()
        .map(|s| serde_json::to_string(s).unwrap())
        .collect();
    assert_eq!(ids.len(), 15);
    for compulsory in [
        Subject::HistoryOfKazakhstan,
        Subject::ReadingLiteracy,
        Subject::MathematicalLiteracy,
    ] {
        assert!(!PROFILE_SUBJECTS.contains(&compulsory));
    }
    for (subject, id) in [
        (Subject::FundamentalsOfLaw, "fundamentals_of_law"),
        (Subject::ForeignLanguageEnglish, "foreign_language_english"),
        (Subject::ForeignLanguageGerman, "foreign_language_german"),
        (Subject::ForeignLanguageFrench, "foreign_language_french"),
    ] {
        assert_eq!(
            serde_json::to_string(&subject).unwrap(),
            format!("\"{id}\"")
        );
    }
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

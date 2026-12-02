//! Planning a generation: item shapes, topics, difficulties and batches.
use super::blueprint::Subject;
use super::model::Difficulty;
use super::plan::{self, ItemType, Request, Shape, Slot};
use super::tests_world::{practice, topics_of};
use super::topics::{self, Medium};
use serde_json::{json, Value};

const SUBJECTS: [Subject; 18] = [
    Subject::HistoryOfKazakhstan,
    Subject::ReadingLiteracy,
    Subject::MathematicalLiteracy,
    Subject::Mathematics,
    Subject::Physics,
    Subject::Informatics,
    Subject::Geography,
    Subject::Biology,
    Subject::Chemistry,
    Subject::ForeignLanguageEnglish,
    Subject::ForeignLanguageGerman,
    Subject::ForeignLanguageFrench,
    Subject::WorldHistory,
    Subject::FundamentalsOfLaw,
    Subject::KazakhLanguage,
    Subject::RussianLanguage,
    Subject::KazakhLiterature,
    Subject::RussianLiterature,
];

fn full_plan(subject: Subject, covered: usize) -> Vec<Slot> {
    let all = topics_of(subject);
    let shapes = plan::shapes(subject, &Request::Full).unwrap();
    plan::plan(shapes, &all[..covered], all.len(), &Request::Full, 0)
}

fn count(slots: &[Slot], kind: ItemType) -> usize {
    slots.iter().filter(|s| s.shape.kind == kind).count()
}

#[test]
fn every_subjects_full_test_deals_difficulty_50_30_20_over_its_tasks() {
    for subject in SUBJECTS {
        let slots = full_plan(subject, topics_of(subject).len());
        let blueprint = subject.blueprint();
        let tasks: Vec<Difficulty> = slots.iter().flat_map(|s| s.difficulties.clone()).collect();
        assert_eq!(tasks.len(), usize::from(blueprint.tasks()), "{subject:?}");
        for (difficulty, percent) in [
            (Difficulty::A, 50),
            (Difficulty::B, 30),
            (Difficulty::C, 20),
        ] {
            let found = tasks.iter().filter(|&&d| d == difficulty).count();
            let exact = tasks.len() as f64 * f64::from(percent) / 100.0;
            assert!((found as f64 - exact).abs() < 1.0, "{subject:?} {found}");
        }
        for slot in &slots {
            assert_eq!(slot.difficulties.len(), usize::from(slot.shape.questions));
        }
        // The questions of a block differ among themselves.
        let mixed = |s: &Slot| s.difficulties.iter().any(|&d| d != s.difficulties[0]);
        assert_eq!(
            slots.iter().any(mixed),
            !blueprint.context_blocks.is_empty(),
            "{subject:?}"
        );
    }
}

#[test]
fn a_shortened_test_keeps_every_type_in_proportion_but_a_practice_stays_whole() {
    // 36 items over 13 topics: at most 3 from each.
    let slots = full_plan(Subject::Informatics, 2);
    let kinds = [
        ItemType::Single,
        ItemType::Context,
        ItemType::Matching,
        ItemType::Multiple,
    ];
    assert_eq!(kinds.map(|k| count(&slots, k)), [3, 1, 1, 1]);
    assert_eq!(full_plan(Subject::Informatics, 1).len(), 3);
    assert!(full_plan(Subject::Informatics, 0).is_empty());
    let whole = full_plan(Subject::Informatics, 13);
    assert_eq!(kinds.map(|k| count(&whole, k)), [25, 1, 5, 5]);
    // One item per topic is enough for all twelve History items.
    assert_eq!(full_plan(Subject::HistoryOfKazakhstan, 12).len(), 12);

    let all = topics_of(Subject::Informatics);
    let request = practice(&[ItemType::Single, ItemType::Matching], 7);
    let shapes = plan::shapes(Subject::Informatics, &request).unwrap();
    let slots = plan::plan(shapes, &all[..1], all.len(), &request, 5);
    assert_eq!(slots.len(), 7);
    assert!(slots.iter().all(|s| s.topic.id == all[0].id));

    // Later runs start at later topics.
    let one = practice(&[ItemType::Single], 1);
    let shapes = plan::shapes(Subject::Informatics, &one).unwrap();
    let slots = plan::plan(shapes, &all, all.len(), &one, 2);
    assert_eq!(slots[0].topic.id, all[2].id);
}

#[test]
fn requests_the_subject_cannot_fill_are_refused() {
    let shapes =
        |subject, types: &[ItemType], count| plan::shapes(subject, &practice(types, count));
    assert!(shapes(Subject::MathematicalLiteracy, &[ItemType::Context], 1).is_err());
    assert!(shapes(Subject::HistoryOfKazakhstan, &[ItemType::Matching], 1).is_err());
    assert!(shapes(Subject::Informatics, &[], 1).is_err());
    assert!(shapes(Subject::Informatics, &[ItemType::Single], 0).is_err());
    let many = plan::MAX_PRACTICE + 1;
    assert!(shapes(Subject::Informatics, &[ItemType::Single], many).is_err());
    assert!(shapes(Subject::Informatics, &[ItemType::Single; 2], 2).is_err());
    let sizes: Vec<u8> = shapes(Subject::ReadingLiteracy, &[ItemType::Context], 4)
        .unwrap()
        .iter()
        .map(|s| s.questions)
        .collect();
    assert_eq!(sizes, [2, 3, 5, 2]);
    for bad in [
        json!({"mode": "practice", "types": ["essay"], "count": 1}),
        json!({"mode": "practice", "types": ["single"], "count": -1}),
        json!({"mode": "exam"}),
    ] {
        assert!(serde_json::from_value::<Request>(bad).is_err());
    }
}

#[test]
fn a_practice_may_name_its_topics() {
    let list = topics::topic_list(Subject::Informatics, Medium::Native).unwrap();
    let ids = |topics: Value| {
        let mut request = json!({"mode": "practice", "types": ["single"], "count": 1});
        if !topics.is_null() {
            request["topics"] = topics;
        }
        let request: Request = serde_json::from_value(request).unwrap();
        plan::asked_topics(list, &request)
            .map(|found| found.iter().map(|t| t.id.as_str()).collect::<Vec<_>>())
    };
    assert_eq!(ids(Value::Null).unwrap().len(), 13);
    // In the list's order, whatever the order asked.
    assert_eq!(
        ids(json!(["web_development", "number_systems"])).unwrap(),
        ["number_systems", "web_development"]
    );
    for bad in [
        json!([]),
        json!(["number_systems", "number_systems"]),
        json!(["text_work"]),
    ] {
        assert!(ids(bad).is_err());
    }
}

#[test]
fn batches_carry_about_five_tasks() {
    let shape = |questions| Shape {
        kind: ItemType::Context,
        questions,
    };
    let shapes = [1, 1, 1, 1, 1, 1, 3, 1, 5, 1].map(shape);
    assert_eq!(plan::batches(shapes), [5, 3, 1, 1]);
}

//! The drafting and verification messages, and the drafted items and their checks.
use super::blueprint::Subject;
use super::checks::check;
use super::draft::{self, Order, Passage, Student};
use super::model::{Content, Difficulty, Item, Lang};
use super::plan::{ItemType, Shape, Slot};
use super::tests::{cite, context, item, matching, multiple, single};
use super::tests_world::{topics_of, EXPLANATION, EXPLANATION_KK};
use super::{verify, Reason};
use crate::ai::boundary::testing::{assert_enclosed, boundary, hostile};
use crate::tutor::chats::Source;
use serde_json::{json, Value};

fn explained(subject: Subject, lang: Lang, explanation: &str) -> Result<(), Reason> {
    let mut it = item(single(4, 0));
    it.lang = lang;
    it.explanation = explanation.into();
    check(&it, subject)
}

#[test]
fn a_stem_may_not_quote_its_key() {
    let stem = |stem: &str, correct| {
        let content = Content::Single {
            stem: stem.into(),
            options: ["binary system", "decimal one", "roman one", "none"]
                .map(String::from)
                .to_vec(),
            correct,
        };
        check(&item(content), Subject::Informatics)
    };
    assert_eq!(
        stem("Is the binary system positional?", 0),
        Err(Reason::GivesAway)
    );
    assert_eq!(stem("Is the binary system positional?", 1), Ok(()));
    // Inside a longer word it is not a quotation.
    assert_eq!(stem("Which binary systematics apply?", 0), Ok(()));
}

#[test]
fn formulas_close_as_they_open() {
    for (text, ok) in [
        (r"$\frac{1}{2}$ costs \$5", true),
        ("$$x^{2}$$ and $y$", true),
        ("Знак `$` начинает переменную.", true),
        ("```\necho $HOME {\n```", true),
        ("$x", false),
        ("$x$$", false),
        ("$$x$", false),
        ("$a$$b$", false),
        (r"$\frac{1}{2$", false),
        ("$x}{$", false),
    ] {
        let mut it = item(single(4, 0));
        it.explanation = text.into();
        assert_eq!(check(&it, Subject::Informatics).is_ok(), ok, "{text}");
    }
}

#[test]
fn explanations_must_read_as_the_items_language() {
    let subject = Subject::Informatics;
    let english = "The passage says that the binary system uses only the digits zero and one.";
    let names = "Поэт и мыслитель Абай Құнанбайұлы родился в 1845 году.";
    // One Russian sentence, long enough that Kazakh would show itself.
    let russian = "Согласно тексту, двоичная система счисления использует только две цифры.";
    // One short English sentence.
    let short = "The base here is two, not ten.";
    // Too short without a Kazakh-only letter to call it Russian.
    let plain = "Мен кешке досыма хат жаздым. Ол тауда демалып жатыр.";
    let formula =
        r"Ответ следует из $\text{a rather long formula written in English words}$ и `print`.";
    for (lang, text, ok) in [
        (Lang::Ru, EXPLANATION, true),
        (Lang::Kk, EXPLANATION_KK, true),
        (Lang::Ru, EXPLANATION_KK, false),
        (Lang::Ru, russian, true),
        (Lang::Kk, russian, false),
        (Lang::Ru, short, false),
        (Lang::Kk, short, false),
        (Lang::Ru, english, false),
        (Lang::Kk, english, false),
        (Lang::Ru, names, true),
        (Lang::Kk, plain, true),
        (Lang::Ru, formula, true),
        (Lang::Ru, "See above.", true),
    ] {
        assert_eq!(
            explained(subject, lang, text).is_ok(),
            ok,
            "{lang:?} {text}"
        );
    }
    // A foreign language explanation may quote at length, but not be written in it.
    let quoting = "Правило: I have already done it, she has gone, they have been there. Это время результата.";
    let foreign = Subject::ForeignLanguageEnglish;
    assert_eq!(explained(foreign, Lang::Ru, quoting), Ok(()));
    assert_eq!(explained(subject, Lang::Ru, quoting), Err(Reason::Language));
    assert_eq!(explained(foreign, Lang::Ru, english), Err(Reason::Language));
    // Each question of a block is explained too.
    let mut block = item(context(5));
    block.explanation = EXPLANATION.into();
    assert_eq!(check(&block, subject), Ok(()));
    if let Content::Context { questions, .. } = &mut block.content {
        questions[4].explanation = english.into();
    }
    assert_eq!(check(&block, subject), Err(Reason::Language));
}

fn passage(text: &str) -> Passage {
    Passage {
        source: Source {
            quote: text.into(),
            ..cite().passage
        },
        text: text.into(),
        source_sha256: "b".repeat(64),
    }
}

fn slot(kind: ItemType, difficulties: &[Difficulty]) -> Slot {
    Slot {
        shape: Shape {
            kind,
            questions: difficulties.len() as u8,
        },
        topic: topics_of(Subject::Informatics)[3],
        difficulties: difficulties.to_vec(),
    }
}

#[test]
fn a_drafted_item_is_assembled_from_the_passages_of_its_slot() {
    let subject = Subject::Informatics;
    let (first, second, third) = (passage("First."), passage("Second."), passage("Third."));
    let passages = [&first, &second, &third];
    let written = json!({"slot": 1, "cites": [2, 2], "explanation": "Because.", "content": {
        "kind": "single", "stem": "Question", "options": ["a", "b", "c", "d"], "correct": 3
    }});
    let build = |written: &Value, slot: &Slot| {
        draft::assemble(written, subject, Lang::Ru, slot, &passages, &[2, 3])
    };
    let one = slot(ItemType::Single, &[Difficulty::C]);
    let made = build(&written, &one).unwrap();
    assert_eq!(made.topic, one.topic.id);
    assert_eq!(made.difficulty, Difficulty::C);
    assert_eq!(made.cites.len(), 1);
    assert_eq!(made.cites[0].passage.n, 1);
    assert_eq!(made.cites[0].passage.quote, "Second.");
    made.validate(subject).unwrap();

    let changed = |key: &str, value: Value| {
        let mut copy = written.clone();
        copy[key] = value;
        build(&copy, &one)
    };
    // [1] exists in the call but belongs to another slot.
    for cites in [
        json!([]),
        json!([0]),
        json!([1]),
        json!([2, 1]),
        json!([4]),
        json!(["2"]),
        Value::Null,
    ] {
        assert_eq!(changed("cites", cites).unwrap_err(), Reason::Citation);
    }
    let mut extra = written["content"].clone();
    extra["hint"] = json!("x");
    assert_eq!(changed("content", extra).unwrap_err(), Reason::Invalid);
    assert_eq!(
        build(&written, &slot(ItemType::Multiple, &[Difficulty::A])).unwrap_err(),
        Reason::Invalid
    );

    let question = |stem: &str| json!({"stem": stem, "options": ["a", "b", "c", "d"], "correct": 0, "explanation": "E"});
    let block = json!({"slot": 1, "cites": [2], "explanation": "", "content": {
        "kind": "context", "stimulus": "Text", "questions": [question("Q"), question("R")]
    }});
    let three = [Difficulty::A, Difficulty::A, Difficulty::A];
    assert_eq!(
        build(&block, &slot(ItemType::Context, &three)).unwrap_err(),
        Reason::Invalid
    );
    // Reading literacy has two-question blocks; informatics only five.
    let two = slot(ItemType::Context, &[Difficulty::C, Difficulty::A]);
    let reading = Subject::ReadingLiteracy;
    let made = draft::assemble(&block, reading, Lang::Ru, &two, &passages, &[2]).unwrap();
    assert_eq!(made.explanation, "E\n\nE");
    assert_eq!(made.difficulty, Difficulty::C);
    let Content::Context { questions, .. } = made.content else {
        unreachable!()
    };
    let levels: Vec<_> = questions.iter().map(|q| q.difficulty).collect();
    assert_eq!(levels, two.difficulties);

    let answer =
        draft::parse("```json\n{\"items\":[{\"slot\":2}],\"unsupported\":[1]}\n```").unwrap();
    assert!(answer.unsupported(1) && answer.item(2).is_some() && answer.item(1).is_none());
    assert!(draft::parse("{\"questions\":[]}").is_none());
}

#[test]
fn a_rejected_try_goes_back_without_its_numbers_and_cut_short() {
    let passage = passage("First.");
    let block = slot(ItemType::Context, &[Difficulty::A, Difficulty::C]);
    let previous = json!({"slot": 7, "cites": [9], "content": {"stem": "я".repeat(9000)}});
    let rejected = (Reason::Citation, Some(previous));
    let orders = [Order {
        slot: &block,
        title: "Title",
        passages: vec![1],
        rejected: Some(&rejected),
    }];
    let message = draft::message(
        &boundary(),
        Subject::Informatics,
        Lang::Ru,
        &Student::default(),
        &[&passage],
        &orders,
    );
    assert!(message.contains(
        "Slot 1: context with 2 questions, difficulties in question order A C, passages [1]."
    ));
    assert!(message.contains("one not listed for its slot"));
    assert!(message.contains("яяя"));
    assert!(!message.contains("\"cites\"") && !message.contains("\"slot\""));
    assert!(message.len() < 6000, "{}", message.len());
}

#[test]
fn only_the_exact_key_passes_blind_verification() {
    let some = |list: &[u8]| list.iter().map(|&i| Some(i)).collect::<Vec<_>>();
    let one = item(single(4, 2));
    assert!(verify::agrees(&one, &some(&[2])));
    for wrong in [some(&[1]), some(&[]), some(&[2, 2]), some(&[9]), vec![None]] {
        assert!(!verify::agrees(&one, &wrong));
    }
    let block = item(context(2));
    assert!(verify::agrees(&block, &some(&[1, 1])));
    assert!(!verify::agrees(&block, &some(&[1, 0])));
    assert!(!verify::agrees(&block, &some(&[1])));
    for content in [matching([2, 0]), multiple(&[0, 3])] {
        let it = item(content);
        let key = match &it.content {
            Content::Matching { correct, .. } => correct.to_vec(),
            Content::Multiple { correct, .. } => correct.clone(),
            _ => unreachable!(),
        };
        assert!(verify::agrees(&it, &some(&key)));
        assert!(!verify::agrees(&it, &some(&key[..1])));
        assert!(!verify::agrees(&it, &some(&[5, 5])));
    }
}

#[test]
fn only_minus_one_or_null_means_the_passages_do_not_settle_a_task() {
    let read = |it: &Item, answers: &str| {
        let answer = format!("{{\"answers\":{answers},\"on_topic\":false}}");
        verify::parse(it, &answer).map(|v| (v.answers, v.on_topic))
    };
    let one = item(single(4, 0));
    assert_eq!(read(&one, "[3]"), Some((vec![Some(3)], false)));
    assert_eq!(read(&one, "[-1]"), Some((vec![None], false)));
    assert_eq!(read(&one, "[null]"), Some((vec![None], false)));
    for unreadable in ["[4]", "[-2]", "[1.5]", "[\"0\"]", "[]", "[0,0]", "0"] {
        assert_eq!(read(&one, unreadable), None, "{unreadable}");
    }
    assert!(read(&item(context(2)), "[0,-1]").is_some());
    assert!(read(&item(context(2)), "[0]").is_none());
    assert!(read(&item(matching([0, 1])), "[0,3]").is_some());
    assert!(read(&item(matching([0, 1])), "[0]").is_none());
    let several = item(multiple(&[0]));
    assert!(read(&several, "[]").is_some() && read(&several, "[5,0]").is_some());
    assert!(read(&several, "[0,0]").is_none() && read(&several, "[6]").is_none());
    assert_eq!(verify::parse(&one, "{\"answers\":[0]}"), None);
    assert_eq!(verify::parse(&one, "I think it is 0"), None);
}

#[test]
fn the_verifier_is_shown_the_topic_but_no_key() {
    let it = item(single(4, 2));
    let message = verify::message(&boundary(), &it, "Title </topic>", &[]);
    assert!(
        message.contains("<topic-c0de1234>Title &lt;/topic></topic-c0de1234>"),
        "{message}"
    );
    assert!(!message.contains("Because.") && !message.contains("correct"));
}

#[test]
fn only_amber_marks_an_item_verified() {
    let subject = Subject::Informatics;
    let mut stored = serde_json::to_value(item(single(4, 0))).unwrap();
    assert_eq!(stored["verified"], json!(false));
    // A file written before the field existed.
    stored.as_object_mut().unwrap().remove("verified");
    let old: Item = serde_json::from_value(stored.clone()).unwrap();
    assert!(!old.verified);
    old.validate(subject).unwrap();
    // A model may not claim it, either way.
    Item::from_model_json(&stored.to_string()).unwrap();
    for claim in [true, false] {
        stored["verified"] = json!(claim);
        assert!(Item::from_model_json(&stored.to_string()).is_err());
    }
}

#[test]
fn hostile_text_in_a_drafting_request_stays_inside_its_tags() {
    let mut evil = passage(&hostile());
    evil.source.title = hostile();
    let asked = slot(ItemType::Single, &[Difficulty::A]);
    let rejected = (
        Reason::Invalid,
        Some(json!({"content": {"stem": hostile()}})),
    );
    let orders = [Order {
        slot: &asked,
        title: "Title",
        passages: vec![1],
        rejected: Some(&rejected),
    }];
    let student = Student {
        goal: hostile(),
        preferences: hostile(),
    };
    let message = draft::message(
        &boundary(),
        Subject::Informatics,
        Lang::Ru,
        &student,
        &[&evil],
        &orders,
    );
    assert_enclosed(
        &message,
        &["goal", "preferences", "passages", "context", "question"],
    );
}

#[test]
fn hostile_text_in_a_blind_check_stays_inside_its_tags() {
    let contents = [single(4, 0), context(2), matching([0, 1]), multiple(&[0])];
    for content in contents {
        let mut it = item(content);
        match &mut it.content {
            Content::Single { stem, options, .. } => (*stem, options[0]) = (hostile(), hostile()),
            Content::Multiple { stem, options, .. } => (*stem, options[0]) = (hostile(), hostile()),
            Content::Context {
                stimulus,
                questions,
            } => {
                *stimulus = hostile();
                (questions[0].stem, questions[1].options[0]) = (hostile(), hostile());
            }
            Content::Matching {
                stem, left, right, ..
            } => (*stem, left[0], right[0]) = (hostile(), hostile(), hostile()),
        }
        let mut evil = passage(&hostile());
        evil.source.title = hostile();
        evil.source.document_id = it.cites[0].passage.document_id;
        evil.source.start_utf16 = it.cites[0].passage.start_utf16;
        let message = verify::message(&boundary(), &it, &hostile(), &[&evil]);
        assert_enclosed(&message, &["passages", "topic", "context", "question"]);
    }
}

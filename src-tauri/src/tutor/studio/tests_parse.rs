//! Tests for reading and capping model answers.
use super::data::{Data, MindNode, QuestionKind};
use super::parse::{parse, Spec};
use super::Kind;
use crate::tutor::calendar::day_number;
use serde_json::{json, Value};

fn spec(kind: Kind, count: usize) -> Spec {
    Spec {
        kind,
        count,
        sources: 3,
        first_day: day_number("2026-11-26").unwrap(),
        last_day: day_number("2026-12-05").unwrap(),
    }
}

fn read(kind: Kind, count: usize, answer: &Value) -> Option<Data> {
    parse(&answer.to_string(), &spec(kind, count), "Topic")
}

fn mcq(prompt: &str) -> Value {
    json!({"kind": "mcq", "prompt": prompt, "options": ["a", "b", "c", "d"],
           "answer_index": 2, "explanation": "Because.", "cites": [1]})
}

#[test]
fn quiz_keeps_valid_questions_up_to_the_count_and_drops_the_rest() {
    let answer = json!({"questions": [
        {"kind": "short", "prompt": "missing", "answer": "a"},
        {"kind": "short", "prompt": "empty", "answer": "a", "cites": []},
        {"kind": "mcq", "prompt": "invalid citation", "options": ["a", "b", "c", "d"], "answer_index": 0, "cites": [0, 4]},
        mcq("one"),
        {"kind": "short", "prompt": "two", "answer": "An answer", "explanation": "E", "cites": [2, 2, 9, 0, "x"]},
        {"kind": "mcq", "prompt": "three options", "options": ["a", "b", "c"], "answer_index": 0, "cites": [1]},
        {"kind": "mcq", "prompt": "index", "options": ["a", "b", "c", "d"], "answer_index": 4, "cites": [1]},
        {"kind": "mcq", "prompt": "no index", "options": ["a", "b", "c", "d"], "cites": [1]},
        {"kind": "mcq", "prompt": "same", "options": ["a", "A", "c", "d"], "answer_index": 0, "cites": [1]},
        {"kind": "mcq", "prompt": "blank", "options": ["a", " ", "c", "d"], "answer_index": 0, "cites": [1]},
        {"kind": "short", "prompt": "no answer", "cites": [1]},
        {"kind": "essay", "prompt": "unknown", "answer": "x", "cites": [1]},
        {"kind": "mcq", "prompt": "  ", "options": ["a", "b", "c", "d"], "answer_index": 0, "cites": [1]},
        "junk",
        mcq("four"),
        mcq("five"),
    ]});
    let Some(Data::Quiz(quiz)) = read(Kind::Quiz, 3, &answer) else {
        panic!("unreadable")
    };
    let prompts: Vec<_> = quiz.questions.iter().map(|q| q.prompt.as_str()).collect();
    assert_eq!(prompts, ["one", "two", "four"]);
    let two = &quiz.questions[1];
    assert_eq!(
        (two.kind, two.answer.as_deref()),
        (QuestionKind::Short, Some("An answer"))
    );
    assert_eq!((two.options.as_ref(), two.answer_index), (None, None));
    assert_eq!(two.cites, [2]);
    assert_eq!(quiz.questions[0].answer_index, Some(2));
    let json = serde_json::to_value(&quiz).unwrap();
    assert!(json["questions"][1].get("options").is_none());
}

#[test]
fn text_fields_are_capped() {
    let long = "я".repeat(2000);
    let answer = json!({"questions": [
        {"kind": "mcq", "prompt": long, "options": [long, "b", "c", "d"], "answer_index": 1, "explanation": long, "cites": [1]},
    ]});
    let Some(Data::Quiz(quiz)) = read(Kind::Quiz, 5, &answer) else {
        panic!("unreadable")
    };
    let q = &quiz.questions[0];
    assert_eq!(q.prompt.chars().count(), 500);
    assert_eq!(q.options.as_ref().unwrap()[0].chars().count(), 300);
    assert_eq!(q.explanation.chars().count(), 800);
}

#[test]
fn an_answer_with_nothing_valid_is_unreadable() {
    for (kind, answer) in [
        (Kind::Quiz, json!({"questions": []})),
        (Kind::Quiz, json!({"other": 1})),
        (
            Kind::Quiz,
            json!({"questions": [{"kind": "short", "prompt": "Q", "answer": "A", "cites": []}]}),
        ),
        (
            Kind::Flashcards,
            json!({"cards": [{"front": "F", "back": "B", "cites": []}]}),
        ),
        (Kind::Flashcards, json!({"cards": [{"front": "x"}]})),
        (Kind::Mindmap, json!({"root": {"title": "Only a root"}})),
        (Kind::Mindmap, json!({"root": {"children": []}})),
        (
            Kind::Plan,
            json!({"days": [{"date": "2026-11-27", "focus": "f", "tasks": []}]}),
        ),
        (Kind::Theory, json!({"title": "T"})),
        (
            Kind::Theory,
            json!({"markdown": "Only invalid [4], code `[1]` or math $[2]$."}),
        ),
        (Kind::Theory, json!({"title": "T", "markdown": "  "})),
    ] {
        assert_eq!(read(kind, 5, &answer), None, "{kind:?} {answer}");
    }
    for text in ["", "Sorry, I cannot.", "{\"questions\": [{\"kind\": \"mc"] {
        assert_eq!(parse(text, &spec(Kind::Quiz, 5), ""), None);
    }
}

#[test]
fn flashcards_are_capped_and_drop_cards_without_valid_citations() {
    let cards: Vec<Value> = (0..60)
        .map(|i| json!({"front": format!("front {i}"), "back": "back", "cites": [1, 7]}))
        .collect();
    let mut all = cards;
    all.insert(0, json!({"front": "", "back": "x"}));
    all.insert(1, json!({"front": "No cites", "back": "back"}));
    all.insert(
        2,
        json!({"front": "Invalid cites", "back": "back", "cites": [0, 7]}),
    );
    all.insert(
        3,
        json!({"front": "Empty cites", "back": "back", "cites": []}),
    );
    let Some(Data::Cards(cards)) = read(Kind::Flashcards, 50, &json!({"cards": all})) else {
        panic!("unreadable")
    };
    assert_eq!(cards.cards.len(), 50);
    assert_eq!(cards.cards[0].front, "front 0");
    assert_eq!(cards.cards[0].cites, [1]);
}

fn nodes(node: &MindNode) -> usize {
    1 + node.children.iter().map(nodes).sum::<usize>()
}

fn depth(node: &MindNode) -> usize {
    node.children
        .iter()
        .map(|c| 1 + depth(c))
        .max()
        .unwrap_or(0)
}

#[test]
fn mindmap_is_at_most_three_levels_deep_and_sixty_nodes() {
    let deep = json!({"title": "L0", "children": [{"title": "L1", "children": [{"title": "L2",
        "children": [{"title": "L3", "children": [{"title": "L4", "children": []}]}]}]}]});
    let Some(Data::Mindmap(map)) = read(Kind::Mindmap, 0, &json!({"root": deep})) else {
        panic!("unreadable")
    };
    assert_eq!(depth(&map.root), 3);

    let branch = |i: usize| {
        let leaves: Vec<Value> = (0..8)
            .map(|j| json!({"title": format!("leaf {i}.{j}")}))
            .collect();
        json!({"title": format!("branch {i}"), "children": leaves})
    };
    let branches: Vec<Value> = (0..10).map(branch).collect();
    let big = json!({"root": {"title": "Root", "children": branches}});
    let Some(Data::Mindmap(map)) = read(Kind::Mindmap, 0, &big) else {
        panic!("unreadable")
    };
    assert_eq!(nodes(&map.root), 60);
    // Leaves go, the main branches stay.
    assert_eq!(map.root.children.len(), 10);
    assert_eq!(map.root.children[9].children.len(), 0);

    // A bare root object is accepted too.
    let bare = json!({"title": "R", "children": [{"title": "A"}, {"title": "  "}]});
    let Some(Data::Mindmap(map)) = read(Kind::Mindmap, 0, &bare) else {
        panic!("unreadable")
    };
    assert_eq!(map.root.children.len(), 1);
    assert!(map.root.children[0].children.is_empty());
}

#[test]
fn plan_keeps_days_inside_the_window_once_and_in_order() {
    let day = |date: &str, tasks: Value| json!({"date": date, "focus": "Focus", "tasks": tasks});
    let answer = json!({"days": [
        day("2026-12-05", json!(["Review everything"])),
        day("2026-11-26", json!(["Read", " ", "Practise"])),
        day("2026-11-26", json!(["Duplicate"])),
        day("2026-11-25", json!(["Too early"])),
        day("2026-12-06", json!(["Too late"])),
        day("2026-02-30", json!(["Not a date"])),
        day("tomorrow", json!(["Not a date"])),
        day("2026-12-01", json!([])),
        {"date": "2026-12-02", "tasks": ["No focus"]},
        day("2026-12-03", json!((0..12).map(|i| format!("task {i}")).collect::<Vec<_>>())),
    ]});
    let Some(Data::Plan(plan)) = read(Kind::Plan, 0, &answer) else {
        panic!("unreadable")
    };
    let dates: Vec<_> = plan.days.iter().map(|d| d.date.as_str()).collect();
    assert_eq!(dates, ["2026-11-26", "2026-12-03", "2026-12-05"]);
    assert_eq!(plan.days[0].tasks, ["Read", "Practise"]);
    assert_eq!(plan.days[1].tasks.len(), 8);
}

#[test]
fn theory_drops_citations_to_missing_passages_and_is_capped() {
    let markdown = format!(
        "Slope [1] and [3], not [4] or [0], a list [x], link [2](u). {}",
        "я".repeat(13_000)
    );
    let Some(Data::Theory(theory)) = read(
        Kind::Theory,
        0,
        &json!({"title": " Derivatives ", "markdown": markdown}),
    ) else {
        panic!("unreadable")
    };
    assert_eq!(theory.title, "Derivatives");
    assert!(theory
        .markdown
        .starts_with("Slope [1] and [3], not  or , a list [x], link [2](u). я"));
    assert_eq!(
        theory.markdown.chars().count(),
        12_000 - "[4]".len() - "[0]".len()
    );

    // No title: the topic names the notes.
    let Some(Data::Theory(theory)) = read(Kind::Theory, 0, &json!({"markdown": "Text [1]"})) else {
        panic!("unreadable")
    };
    assert_eq!(
        (theory.title.as_str(), theory.markdown.as_str()),
        ("Topic", "Text [1]")
    );
}

#[test]
fn theory_preserves_code_and_math_when_cleaning_citations() {
    let literal =
        "`a[0]` $x[99]$ \\(a[0]\\) **`b[99]`**\r\n~~~\r\na[99]\r\n~~~\r\n$$\r\nx[0]\r\n$$";
    let raw = format!("{literal}\r\nSee [01, 99, 2] [0] and [3].");
    let Some(Data::Theory(theory)) = read(Kind::Theory, 0, &json!({"markdown": raw})) else {
        panic!("unreadable")
    };
    assert_eq!(
        theory.markdown,
        format!("{literal}\r\nSee [01, 2]  and [3].")
    );
}

#[test]
fn json_inside_fences_and_chatter_is_found() {
    let answer = "Here you go:\n```json\n{\"cards\": [{\"front\": \"F\", \"back\": \"B\", \"cites\": [1]}]}\n```\nEnjoy.";
    assert!(matches!(
        parse(answer, &spec(Kind::Flashcards, 5), ""),
        Some(Data::Cards(c)) if c.cards.len() == 1
    ));
    // A bare list works for lists.
    let bare = "[{\"front\": \"F\", \"back\": \"B\", \"cites\": [1]}]";
    assert!(parse(bare, &spec(Kind::Flashcards, 5), "").is_some());
}

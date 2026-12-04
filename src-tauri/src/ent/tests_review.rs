use super::{
    attempt::{Attempt, Mode},
    bank::source_hash,
    blueprint::Subject,
    model::{Content, Item, MAX_STEM},
    results::results,
    review::{review, ReviewState::*, States},
    scoring::Answer,
    session::Session,
    task_title::title,
    tests::{context, item, matching, multiple, single},
};
use crate::{
    concepts::store,
    library::{tests::indexed_vault, Library},
    tutor::{Error, Result, TutorError},
};
use std::fs;
use uuid::Uuid;

fn attempt(items: Vec<Item>) -> Attempt {
    Session::new(Subject::Mathematics, Mode::TopicPractice, items, None, 100)
        .attempt()
        .unwrap()
}
fn states(lib: &Library, a: &Attempt, selected: Option<&[Uuid]>) -> Result<States> {
    review(lib, a, &results(a)?, selected)
}

#[test]
fn all_shapes_keep_the_prompt_options_context_key_and_task_explanation() {
    let (_temp, lib, docs) = indexed_vault(&[("n.md", "A passage.")]);
    let mut a = attempt(
        [
            single(4, 2),
            matching([3, 1]),
            multiple(&[0, 4]),
            context(5),
        ]
        .into_iter()
        .map(item)
        .collect(),
    );
    for entry in &mut a.items {
        entry.item.cites[0].passage.document_id = docs[0].1;
        entry.item.explanation = "General explanation.".into();
    }
    // Match one pair, leave another blank; neither empty nor full credit.
    let r = &mut a.items[1].results[0];
    r.answer = Answer::Matching([Some(3), None]);
    r.points = 1;
    // One correct context question is ineligible, including in a mixed selection.
    let right = &mut a.items[3].results[0];
    right.answer = Answer::Single(Some(1));
    right.points = 1;
    let right = right.task_id;
    let id = a.items[0].item.id;
    for ids in [&[][..], &[id, id], &[id, right], &[id, Uuid::new_v4()]] {
        assert_eq!(
            states(&lib, &a, Some(ids)),
            Err(Error::Tutor(TutorError::InvalidInput))
        );
        assert!(store::load_all(&lib.vault_root().unwrap())
            .unwrap()
            .is_empty());
    }
    let before = states(&lib, &a, None).unwrap();
    assert_eq!(before.len(), 7);
    assert!(before.values().all(|s| *s == CanAdd));
    let ids: Vec<_> = before.keys().copied().collect();
    assert!(states(&lib, &a, Some(&ids))
        .unwrap()
        .values()
        .all(|s| *s == InReview));
    let all = store::load_all(&lib.vault_root().unwrap()).unwrap();
    let check = |id, front: &str, back: &str| {
        let c = all.iter().find(|c| c.id == id).unwrap();
        assert_eq!(c.task.as_deref(), Some(front));
        assert_eq!(c.definition, back);
        assert_eq!(c.sources[0].note, docs[0].1);
    };
    assert!(!a.items[0].item.verified, "unverified tasks are accepted");
    let four = "A) Option 0\n\nB) Option 1\n\nC) Option 2\n\nD) Option 3";
    check(
        id,
        &format!("Question\n\n{four}"),
        "C) Option 2\n\nGeneral explanation.",
    );
    check(
        a.items[1].item.id,
        &format!("Match\n\n**1.** Option 0\n\n**2.** Option 1\n\n{four}"),
        "**1.** Option 0 — D) Option 3\n\n**2.** Option 1 — B) Option 1\n\nGeneral explanation.",
    );
    check(
        a.items[2].item.id,
        &format!("Choose\n\n{four}\n\nE) Option 4\n\nF) Option 5"),
        "A) Option 0\n\nE) Option 4\n\nGeneral explanation.",
    );
    let Content::Context { questions, .. } = &a.items[3].item.content else {
        unreachable!()
    };
    for q in &questions[1..] {
        check(
            q.id,
            &format!("Text\n\n{}\n\n{four}", q.stem),
            "B) Option 1\n\nBecause.",
        );
    }
}

#[test]
fn repeated_stems_retries_renames_edits_and_deletion_use_the_exam_id() {
    let (_temp, lib, docs) = indexed_vault(&[("n.md", "A passage.")]);
    let vault = lib.vault_root().unwrap();
    let mut a = attempt(vec![item(single(4, 0)), item(single(4, 1))]);
    for entry in &mut a.items {
        entry.item.cites[0].passage.document_id = docs[0].1;
    }
    let ids: Vec<_> = a.items.iter().map(|e| e.item.id).collect();
    states(&lib, &a, Some(&ids)).unwrap();
    let cards = store::load_all(&vault).unwrap();
    assert_eq!(cards.len(), 2);
    assert_ne!(cards[0].path, cards[1].path);
    let card = &cards[0];
    let new_path = vault.join("Concepts/Renamed.md");
    fs::rename(vault.join(&card.path), &new_path).unwrap();
    let edited = fs::read_to_string(&new_path)
        .unwrap()
        .replace("title: Question", "title: Edited")
        + "My extra explanation.";
    fs::write(&new_path, &edited).unwrap();
    let mut later = a.clone();
    later.started += 1;
    later.finished += 1;
    for snapshot in [&a, &later, &a] {
        assert_eq!(
            states(&lib, snapshot, Some(&ids)).unwrap()[&card.id],
            InReview
        );
        assert_eq!(fs::read_to_string(&new_path).unwrap(), edited);
    }
    store::delete(&vault, card.id).unwrap();
    assert_eq!(states(&lib, &a, None).unwrap()[&card.id], CanAdd);
    states(&lib, &a, Some(&ids)).unwrap();
    assert!(store::load_all(&vault)
        .unwrap()
        .iter()
        .any(|c| c.id == card.id && c.title == "Question"));
}

#[test]
fn every_usable_citation_survives_source_changes_with_raw_utf16_offsets() {
    let pdf=format!("---\nid: {}\ntitle: Book\nkind: pdf\nimported_at: 0\nsource_sha256: x\n---\n<!-- page 1 -->\n😀первая\n<!-- page 2 -->\nвторая",Uuid::new_v4());
    let original = "A passage. A passage.";
    let (_temp, lib, docs) = indexed_vault(&[("n.md", original), ("p.md", &pdf)]);
    let vault = lib.vault_root().unwrap();
    let doc = |path: &str| {
        docs.iter()
            .find(|(_, id)| lib.note_path(*id).unwrap().as_deref() == Some(path))
            .unwrap()
            .1
    };
    let mut it = item(single(4, 0));
    let id = it.id;
    let c = &mut it.cites[0];
    c.passage.document_id = doc("n.md");
    c.source_sha256 = source_hash(original);
    c.passage.start_utf16 = 11;
    c.passage.end_utf16 = 21;
    let mut page = c.clone();
    page.passage.n = 2;
    page.passage.document_id = doc("p.md");
    page.passage.quote = "первая\nвторая".into();
    it.cites.push(page);
    let a = attempt(vec![it]);
    states(&lib, &a, Some(&[id])).unwrap();
    let cards = store::load_all(&vault).unwrap();
    let anchors = &cards[0].sources;
    assert_eq!(anchors.len(), 2);
    assert_eq!((anchors[0].start, anchors[0].end), (11, 21));
    assert_eq!(
        anchors[1].start,
        pdf[..pdf.find("первая").unwrap()].encode_utf16().count() as u32
    );
    assert_eq!(anchors[1].end, pdf.encode_utf16().count() as u32);
    store::delete(&vault, id).unwrap();
    fs::remove_file(vault.join("p.md")).unwrap();
    for (content, expected) in [
        ("Changed: A passage.", CanAdd),
        ("A passage. A passage. Again.", NoSource),
        ("Gone", NoSource),
    ] {
        fs::write(vault.join("n.md"), content).unwrap();
        assert_eq!(states(&lib, &a, None).unwrap()[&id], expected);
        if expected == CanAdd {
            states(&lib, &a, Some(&[id])).unwrap();
            let c = store::load_all(&vault).unwrap().pop().unwrap();
            assert_eq!(c.sources.len(), 1);
            assert_eq!((c.sources[0].start, c.sources[0].end), (9, 19));
            store::delete(&vault, id).unwrap();
        }
    }
    // A note that cannot be read is no source either, and no reason to fail.
    fs::write(vault.join("n.md"), [0xff, 0xfe, 0x00]).unwrap();
    assert!(lib.note_text(doc("n.md")).is_err());
    assert_eq!(states(&lib, &a, None).unwrap()[&id], NoSource);
    fs::remove_file(vault.join("n.md")).unwrap();
    assert_eq!(states(&lib, &a, Some(&[id])).unwrap()[&id], NoSource);
    assert!(store::load_all(&vault).unwrap().is_empty());
}

#[test]
fn slow_and_skipped_are_per_task_and_both_time_thresholds_are_inclusive() {
    let slow = |times: &[u64]| {
        let mut a = attempt(times.iter().map(|_| item(single(4, 0))).collect());
        for (entry, &ms) in a.items.iter_mut().zip(times) {
            entry.results[0].elapsed_ms = ms;
        }
        results(&a).unwrap().tasks[0].slow
    };
    assert!(slow(&[60_000, 30_000, 30_000, 30_000, 0]));
    assert!(!slow(&[60_000, 30_000, 30_000, 30_000, 1]));
    assert!(!slow(&[59_999, 0, 0, 0, 0]));
    assert!(!slow(&[60_000, 0, 0, 0]));
    let mut a = attempt(vec![
        item(matching([1, 2])),
        item(multiple(&[3, 5])),
        item(context(5)),
    ]);
    assert!(results(&a).unwrap().tasks.iter().all(|t| t.skipped));
    a.items[0].results[0].answer = Answer::Matching([None, Some(2)]);
    a.items[0].results[0].points = 1;
    a.items[1].results[0].answer = Answer::Multiple(vec![3]);
    a.items[1].results[0].points = 1;
    a.items[2].results[0].answer = Answer::Single(Some(0));
    let r = results(&a).unwrap();
    assert!(r.tasks[..3].iter().all(|t| !t.skipped));
}

#[test]
fn every_option_and_row_stays_one_paragraph_whatever_its_line_breaks() {
    let (_temp, lib, docs) = indexed_vault(&[("n.md", "A passage.")]);
    let mut single = single(4, 1);
    let Content::Single { options, .. } = &mut single else {
        unreachable!()
    };
    options[0] = "first\n- second\r\r\nthird".into();
    options[1] = "$$\n\\frac{1}{2}\n$$".into();
    let mut matching = matching([1, 2]);
    let Content::Matching { left, right, .. } = &mut matching else {
        unreachable!()
    };
    left[0] = "row\r\n1. nested".into();
    right[1] = "$x\n+ 1$".into();
    let mut a = attempt(vec![item(single), item(matching)]);
    for entry in &mut a.items {
        entry.item.cites[0].passage.document_id = docs[0].1;
        entry.item.explanation = "1. A step of its own.".into();
    }
    let ids: Vec<_> = a.items.iter().map(|e| e.item.id).collect();
    states(&lib, &a, Some(&ids)).unwrap();
    let all = store::load_all(&lib.vault_root().unwrap()).unwrap();
    let card = |i: usize| all.iter().find(|c| c.id == ids[i]).unwrap();
    assert_eq!(
        card(0).task.as_deref(),
        Some("Question\n\nA) first - second third\n\nB) $$ \\frac{1}{2} $$\n\nC) Option 2\n\nD) Option 3")
    );
    assert_eq!(
        card(0).definition,
        "B) $$ \\frac{1}{2} $$\n\n1. A step of its own."
    );
    assert_eq!(
        card(1).task.as_deref(),
        Some("Match\n\n**1.** row 1. nested\n\n**2.** Option 1\n\nA) Option 0\n\nB) $x + 1$\n\nC) Option 2\n\nD) Option 3")
    );
    assert_eq!(
        card(1).definition,
        "**1.** row 1. nested — B) $x + 1$\n\n**2.** Option 1 — C) Option 2\n\n1. A step of its own."
    );
}

#[test]
fn a_changed_source_with_the_quote_twice_gives_no_card() {
    let (_temp, lib, docs) = indexed_vault(&[("n.md", "A passage.")]);
    let vault = lib.vault_root().unwrap();
    let mut it = item(single(4, 0));
    let id = it.id;
    let cite = &mut it.cites[0];
    cite.passage.document_id = docs[0].1;
    cite.passage.quote = "A passage.".into();
    cite.passage.start_utf16 = 0;
    cite.passage.end_utf16 = 10;
    cite.source_sha256 = source_hash("A passage.");
    let a = attempt(vec![it]);
    assert_eq!(states(&lib, &a, None).unwrap()[&id], CanAdd);
    // The first copy still stands at the stored place, but the source is no longer the same.
    fs::write(vault.join("n.md"), "A passage. And again: A passage.").unwrap();
    assert_eq!(states(&lib, &a, Some(&[id])).unwrap()[&id], NoSource);
    assert!(store::load_all(&vault).unwrap().is_empty());
}

#[test]
fn an_unreadable_concepts_folder_leaves_the_attempt_open() {
    let (_temp, lib, docs) = indexed_vault(&[("n.md", "A passage.")]);
    let mut a = attempt(vec![item(single(4, 0))]);
    a.items[0].item.cites[0].passage.document_id = docs[0].1;
    let id = a.items[0].item.id;
    // A file where the folder belongs.
    fs::write(lib.vault_root().unwrap().join("Concepts"), "not a folder").unwrap();
    assert_eq!(states(&lib, &a, None).unwrap()[&id], CanAdd);
    assert!(states(&lib, &a, Some(&[id])).is_err());
}

#[test]
fn a_second_call_finishes_what_a_failure_left() {
    let (_temp, lib, docs) = indexed_vault(&[("n.md", "A passage.")]);
    let vault = lib.vault_root().unwrap();
    let mut a = attempt(vec![item(single(4, 0)), item(single(4, 1))]);
    for entry in &mut a.items {
        entry.item.cites[0].passage.document_id = docs[0].1;
    }
    let ids: Vec<_> = a.items.iter().map(|e| e.item.id).collect();
    let cards: Vec<_> = ids
        .iter()
        .map(|&id| store::TaskCard {
            id,
            title: "Question".into(),
            task: "Question".into(),
            definition: "A) Option 0".into(),
            sources: vec![],
        })
        .collect();
    let mut tried = 0;
    store::save_tasks_with(&vault, &cards, |path, text| {
        tried += 1;
        if tried == 2 {
            return Err(crate::library::Error::Io);
        }
        crate::mdfile::write_atomic(path, text)
    })
    .unwrap_err();
    let first = vault.join("Concepts/Question.md");
    let before = fs::read(&first).unwrap();
    let left = states(&lib, &a, None).unwrap();
    assert_eq!((left[&ids[0]], left[&ids[1]]), (InReview, CanAdd));
    assert!(states(&lib, &a, Some(&ids))
        .unwrap()
        .values()
        .all(|s| *s == InReview));
    assert_eq!(fs::read(&first).unwrap(), before);
    assert_eq!(store::load_all(&vault).unwrap().len(), 2);
}

#[test]
fn titles_write_formulas_out() {
    for (stem, expected) in [
        (r"$\frac{1}{2} \le x^2$", "1/2 ≤ x²"),
        (r"\(x^{-1} \ge 0\) и \[y^{n+1}\]", "x⁻¹ ≥ 0 и yⁿ⁺¹"),
        ("$$\nx^2\n$$", "x²"),
        (
            r"$\frac{\sqrt{2}}{2}$, $\dfrac{x+1}{2a}$",
            "√2/2, (x+1)/(2a)",
        ),
        (r"$\sqrt[3]{8} + \sqrt{x - 1}$", "³√8 + √(x - 1)"),
        (r"$H_2O$, $\mathrm{H}_2\mathrm{SO}_4$", "H₂O, H₂SO₄"),
        (r"$a_n$, $x_{12}$, $\log_2 8$", "a_n, x₁₂, log₂ 8"),
        (r"$\alpha + \Delta t = \pi$", "α + Δ t = π"),
        (r"$90^\circ$, $45^{\circ}$, $f \circ g$", "90°, 45°, f ∘ g"),
        (
            r"$x \to \infty \Rightarrow y \rightarrow 0$",
            "x → ∞ ⇒ y → 0",
        ),
        (r"$50\%$ от $a\,b\;c\!d$", "50% от a b cd"),
        (r"$S = 5\text{ см}^2$, $\text{pH} = 7$", "S = 5 см², pH = 7"),
        (r"$\left( x \right) \{1; 2\}$", "( x ) {1; 2}"),
        (r"$\sin x + \unknown{x}$", "sin x + unknown(x)"),
        (r"$x^k + e^{i\pi}$", "x^k + e^(iπ)"),
    ] {
        assert_eq!(title(stem, "Тақырып"), expected, "{stem}");
    }
}

#[test]
fn titles_part_the_rows_of_a_system_and_keep_a_root_index() {
    for (stem, expected) in [
        (
            r"$\begin{cases} x+y=5 \\ x-y=1 \end{cases}$",
            "x+y=5; x-y=1",
        ),
        (r"$\begin{cases} x=1 \\ y=2 \\ \end{cases}$", "x=1; y=2"),
        (
            r"$\begin{cases} x=1 \end{cases} \\ y=2$ и $$z \\$$",
            "x=1 y=2 и z",
        ),
        (r"$$\\ a=1 \\$$", "a=1"),
        (r"$\sqrt[n]{x} + \sqrt[k]{a}$", "ⁿ√x + ^k√a"),
        (r"$\sqrt[\alpha]{b}$", "^α√b"),
    ] {
        assert_eq!(title(stem, "Тақырып"), expected, "{stem}");
    }
}

#[test]
fn titles_of_the_deepest_nesting_fit_a_small_stack() {
    std::thread::Builder::new()
        .stack_size(1 << 20)
        .spawn(|| {
            for open in ["^{", r"\frac{", r"\sqrt{", r"\sqrt["] {
                // As many as a stem allows, closed too where that nests the root indices.
                let count = (MAX_STEM - 3) / open.len();
                for end in ["$", "]$"] {
                    let stem = format!("${}{end}", open.repeat(count));
                    assert!(stem.chars().count() <= MAX_STEM);
                    title(&stem, "Тақырып");
                }
            }
        })
        .unwrap()
        .join()
        .unwrap();
}

#[test]
fn titles_drop_markdown_marks_and_keep_what_is_text() {
    for (stem, expected) in [
        (
            "**Өрнек** және [шама](file_1.md) ~~емес~~",
            "Өрнек және шама емес",
        ),
        ("## Бір\nекі\n\n> үш", "Бір екі үш"),
        ("Дано:\n- масса\n- объём", "Дано: масса объём"),
        ("| а | б |\n|---|---|\n| 1 | 2 |", "а б 1 2"),
        ("Купили за $5 and $6", "Купили за $5 and $6"),
        (r"Цена \$x$", "Цена $x$"),
        ("1991. Что произошло?", "1991. Что произошло?"),
        (
            "#1 в списке: a * b * c = 2*3*4",
            "#1 в списке: a * b * c = 2*3*4",
        ),
        ("Что делает <br> в __init__?", "Что делает <br> в __init__?"),
        ("Выведет `a_1 * $b$`?", "Выведет a_1 * $b$?"),
        ("Код:\n```\nx_1 = \"$y$\"\n```", "Код: x_1 = \"$y$\""),
    ] {
        assert_eq!(title(stem, "Тақырып"), expected, "{stem}");
    }
}

#[test]
fn titles_are_cut_between_words_and_fall_back_to_the_topic() {
    assert_eq!(title("**---**", "Тақырып"), "Тақырып");
    assert_eq!(title(r"$\,$", "Тақырып"), "Тақырып");
    let prefix = "қ".repeat(197);
    assert_eq!(
        title(&format!("{prefix} $\\frac{{24}}{{25}}$"), "Тақырып"),
        prefix
    );
    let prefix = "ү".repeat(195);
    assert_eq!(
        title(&format!("{prefix} $x^2 + 1$"), "Тақырып"),
        format!("{prefix} x² +")
    );
    assert_eq!(title(&"ө".repeat(200), "Тақырып"), "ө".repeat(200));
    assert_eq!(title(&"ө".repeat(201), "Тақырып"), "Тақырып");
}

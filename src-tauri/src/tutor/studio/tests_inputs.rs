use super::*;
use crate::ai::boundary::testing::{assert_enclosed, boundary, hostile};

#[test]
fn broad_queries_share_the_byte_budget_and_keep_words_whole() {
    let long_title = "қозғалыс уравнение ".repeat(45);
    let titles: Vec<_> = (0..30)
        .map(|i| format!("Тақырып{i} {long_title}"))
        .collect();
    let refs: Vec<_> = titles.iter().map(String::as_str).collect();
    let queries = broad_queries("", &refs);
    assert_eq!(queries.len(), 3);
    assert_eq!(MAX_TITLES, titles.len());
    for (i, query) in queries.iter().enumerate() {
        assert!(query.len() <= QUERY);
        let words: Vec<_> = query.split_whitespace().collect();
        let expected: Vec<_> = (i..30).step_by(3).map(|n| format!("Тақырып{n}")).collect();
        let markers: Vec<_> = words
            .iter()
            .copied()
            .filter(|w| !matches!(*w, "қозғалыс" | "уравнение"))
            .collect();
        assert_eq!(markers, expected);
    }
}

#[test]
fn urls_and_hyphenated_titles_keep_their_words() {
    let url = format!("https://example.kz/{}/fizika-9-synyp.html", "a/".repeat(80));
    let compound = "қоғамдық-саяси-".repeat(9) + "әлеуметтік";
    let titles = [url.as_str(), compound.as_str()];
    let queries = broad_queries("", &titles);
    let words: Vec<_> = queries.iter().flat_map(|q| q.split(' ')).collect();
    for word in [
        "example",
        "fizika",
        "synyp",
        "қоғамдық",
        "саяси",
        "әлеуметтік",
    ] {
        assert!(words.contains(&word), "{word}: {queries:?}");
    }
}

#[test]
fn raw_notebook_fields_are_single_line_and_bounded_in_the_prompt() {
    let temp = tempfile::TempDir::new().unwrap();
    let mut nb = notebook::create(temp.path(), "Math").unwrap();
    let suffix = "ә".repeat(4_000);
    nb.goal = format!("бір\nекі {suffix}");
    nb.preferences = vec![format!("три\r\nчетыре {suffix}")];
    let spec = Spec {
        kind: Kind::Quiz,
        count: 2,
        sources: 0,
        first_day: 0,
        last_day: 0,
    };
    let prompt = message(&boundary(), &nb, "2026-12-02", None, &spec, &[]);
    for (tag, prefix) in [("goal", "бір екі "), ("preferences", "три четыре ")] {
        let line = prompt
            .lines()
            .find_map(|line| line.strip_prefix(&format!("<{tag}-c0de1234>")))
            .unwrap();
        let field = line.strip_suffix(&format!("</{tag}-c0de1234>")).unwrap();
        assert!(field.starts_with(prefix));
        assert!(field.len() <= 1200);
    }
}

#[test]
fn hostile_text_in_every_field_stays_inside_the_tags_of_a_generation_request() {
    let temp = tempfile::TempDir::new().unwrap();
    let mut nb = notebook::create(temp.path(), "Math").unwrap();
    nb.goal = hostile();
    nb.preferences = vec![hostile()];
    let cited = prompt::number([Found {
        document_id: Uuid::from_u128(1),
        title: hostile(),
        text: hostile(),
        start_utf16: 0,
        end_utf16: 1,
        page: None,
        page_end: None,
    }]);
    let spec = Spec {
        kind: Kind::Quiz,
        count: 2,
        sources: 1,
        first_day: 0,
        last_day: 0,
    };
    let topic = hostile();
    let prompt = message(&boundary(), &nb, "2026-12-02", Some(&topic), &spec, &cited);
    assert_enclosed(&prompt, &["goal", "preferences", "topic", "passages"]);
}

#[tokio::test]
async fn plan_window_uses_the_supplied_day_including_on_exam_day() {
    use crate::tutor::{studio::tests_generate::world, NotebookPatch};

    let w = world(|_| panic!("prepare does not call the model"), false).await;
    let exam = "2004-02-29";
    notebook::update(
        &w.vault,
        w.calc,
        NotebookPatch {
            exam_date: Some(Some(exam.to_owned())),
            ..Default::default()
        },
    )
    .unwrap();

    for today in ["2004-02-28", exam] {
        let plan = prepare(&w.lib, w.calc, Kind::Plan, None, None, today, None).unwrap();
        assert_eq!(plan.spec.first_day, calendar::day_number(today).unwrap());
        assert_eq!(plan.spec.last_day, calendar::day_number(exam).unwrap());
    }
}

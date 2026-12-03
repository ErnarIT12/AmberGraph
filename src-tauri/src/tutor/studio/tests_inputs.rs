use super::*;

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
    let prompt = message(&nb, "2026-12-02", None, &spec, &[]);
    for (tag, prefix) in [("goal", "бір екі "), ("preferences", "три четыре ")] {
        let line = prompt
            .lines()
            .find_map(|line| line.strip_prefix(&format!("<{tag}>")))
            .unwrap();
        let field = line.strip_suffix(&format!("</{tag}>")).unwrap();
        assert!(field.starts_with(prefix));
        assert!(field.len() <= 1200);
    }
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

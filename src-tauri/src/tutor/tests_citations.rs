//! Which passages an answer cites, on the cases the app's parser is tested with.
use super::citations::cited_numbers;
use serde::Deserialize;

#[derive(Deserialize)]
struct Case {
    text: String,
    cited: Vec<u32>,
}

#[test]
fn answers_cite_the_numbers_the_app_shows_as_chips() {
    // Shared with src/screens/notebooks/parseMarkdown.test.ts.
    let cases: Vec<Case> = serde_json::from_str(include_str!("citation_cases.json")).unwrap();
    let wrong: Vec<String> = cases
        .iter()
        .filter_map(|case| {
            let cited: Vec<u32> = cited_numbers(&case.text, 9).into_iter().collect();
            let wrong = cited != case.cited;
            wrong.then(|| format!("{:?}: {cited:?}, not {:?}", case.text, case.cited))
        })
        .collect();
    assert!(wrong.is_empty(), "{}", wrong.join("\n"));
}

#[test]
fn only_numbers_with_a_passage_are_cited() {
    let kept = |answer| cited_numbers(answer, 3).into_iter().collect::<Vec<_>>();
    assert_eq!(kept("[1, 2]"), [1, 2]);
    assert_eq!(kept("[1,3]"), [1, 3]);
    assert_eq!(kept("[0, 4] [3]"), [3]);
    for answer in ["[7]", "No sources."] {
        assert!(kept(answer).is_empty(), "{answer}");
    }
}

//! Tests for concept extraction: parts, dedupe and whole runs against a mock model server.

use super::{
    draft,
    extract::{body_start, cancel, is_running, known_titles, merge, plan, run, split},
    prompt, store, AcceptedConcept, Anchor, Candidate, Concept, ConceptError, Draft, Error,
    ExtractEvent,
};
use crate::ai::boundary::testing::code;
use crate::ai::{
    self,
    tests::{
        anthropic_wire, fixture, mock, openai_chunk, reply, sse, Fixture, Mock, Recorded, Reply,
    },
    Engine,
};
use serde_json::{json, Value};
use std::{
    sync::{Arc, Mutex},
    time::Duration,
};
use tempfile::TempDir;
use uuid::Uuid;

// ---- parts -------------------------------------------------------------------------------

fn chars(text: &str, range: &std::ops::Range<usize>) -> usize {
    text[range.clone()].chars().count()
}

fn assert_covers_body(text: &str) {
    let parts = split(text);
    assert_eq!(parts.first().unwrap().start, body_start(text));
    assert_eq!(parts.last().unwrap().end, text.len());
    for pair in parts.windows(2) {
        assert_eq!(pair[0].end, pair[1].start);
    }
    for part in &parts {
        assert!(chars(text, part) <= 12_000);
        assert!(!text[part.clone()].trim().is_empty());
    }
}

#[test]
fn frontmatter_is_not_part_of_the_body() {
    assert_eq!(body_start("---\nid: x\n---\nBody"), 14);
    assert_eq!(body_start("---\r\nid: x\r\n---\r\nBody"), 17);
    assert_eq!(body_start("---\nnever closed\nBody"), 0);
    assert_eq!(body_start("Body\n---\nid: x\n---\n"), 0);
    assert_eq!(body_start(""), 0);
    let text = "---\nid: x\n---\n# Title\n\nBody text.\n";
    let parts = split(text);
    assert_eq!(parts.len(), 1);
    assert_eq!(&text[parts[0].clone()], "# Title\n\nBody text.\n");
}

#[test]
fn small_sections_merge_into_one_part() {
    let text = "# A\n\nFirst.\n\n## B\nSecond.\n\nThird paragraph.\n\n# C\nFourth.";
    assert_eq!(split(text), vec![0..text.len()]);
}

#[test]
fn sections_split_at_headings_when_they_do_not_fit_together() {
    let section = |title: &str| format!("# {title}\n{}\n\n", "слово ".repeat(1000));
    let text = format!(
        "{}{}{}",
        section("Первая"),
        section("Вторая"),
        section("Третья")
    );
    let parts = split(&text);
    assert_eq!(parts.len(), 3);
    assert!(text[parts[1].clone()].starts_with("# Вторая"));
    assert!(text[parts[2].clone()].starts_with("# Третья"));
    assert_covers_body(&text);
}

#[test]
fn blank_lines_split_paragraphs_and_leading_blank_lines_stay_with_the_first_part() {
    let paragraph = format!("{}\n\n", "слово ".repeat(800));
    let text = format!("\n\n{paragraph}{paragraph}{paragraph}");
    let parts = split(&text);
    assert_eq!(parts.len(), 2);
    assert_covers_body(&text);
    assert!(text[parts[1].clone()].starts_with("слово"));
}

#[test]
fn a_long_paragraph_is_cut_at_a_sentence_end() {
    let text: String = (0..2000)
        .map(|i| format!("Это предложение номер {i}. "))
        .collect();
    let parts = split(&text);
    assert!(parts.len() >= 4);
    assert_covers_body(&text);
    for part in &parts[..parts.len() - 1] {
        assert!(
            text[part.clone()].ends_with(". "),
            "{:?}",
            &text[part.clone()]
        );
    }
}

#[test]
fn a_long_paragraph_without_sentences_is_cut_at_whitespace() {
    let text = "слово ".repeat(5000);
    let parts = split(&text);
    assert_covers_body(&text);
    for part in &parts[..parts.len() - 1] {
        assert!(text[part.clone()].ends_with(' '));
    }
}

#[test]
fn text_without_breaks_is_cut_between_characters() {
    let text = "😀".repeat(25_000);
    let parts = split(&text);
    assert_eq!(parts.len(), 3);
    assert_eq!(chars(&text, &parts[0]), 12_000);
    assert_covers_body(&text);
}

#[test]
fn an_empty_body_has_no_parts() {
    assert!(split("").is_empty());
    assert!(split("---\nid: x\n---\n  \n\n").is_empty());
}

#[test]
fn the_plan_counts_body_words_and_names_the_destination() {
    let text = "---\nid: x\n---\n# Title\n\nOne two  three\nfour.";
    let local = plan(text, Some(("ollama".into(), "llama".into())));
    assert_eq!((local.words, local.parts), (6, 1));
    let provider = local.provider.unwrap();
    assert_eq!(
        (provider.id.as_str(), provider.name.as_str(), provider.local),
        ("ollama", "Ollama", true)
    );
    assert_eq!(local.model.as_deref(), Some("llama"));
    let cloud = plan(text, Some(("openai".into(), "gpt-4o".into())));
    assert!(!cloud.provider.unwrap().local);
    for none in [None, Some(("nowhere".to_owned(), "m".to_owned()))] {
        let empty = plan(text, none);
        assert!(empty.provider.is_none() && empty.model.is_none());
    }
}

// ---- dedupe ------------------------------------------------------------------------------

fn candidate(title: &str, start: u32, end: u32, requires: &[&str]) -> Candidate {
    Candidate {
        key: Uuid::new_v4().to_string(),
        title: title.into(),
        definition: "d".into(),
        quote: format!("quote of {title}"),
        start,
        end,
        requires: requires.iter().map(|t| (*t).to_owned()).collect(),
        part: 0,
        existing: None,
        duplicate: false,
    }
}

fn concept(title: &str, aliases: &[&str], sources: Vec<Anchor>) -> Concept {
    Concept {
        task: None,
        id: Uuid::new_v4(),
        title: title.into(),
        aliases: aliases.iter().map(|a| (*a).to_owned()).collect(),
        definition: String::new(),
        requires: vec![],
        sources,
        path: format!("Concepts/{title}.md"),
    }
}

fn anchor(note: Uuid, start: u32, end: u32) -> Anchor {
    Anchor {
        note,
        path: "Sources/a.md".into(),
        quote: "q".into(),
        start,
        end,
    }
}

#[test]
fn same_title_in_a_run_merges_and_only_new_candidates_are_returned() {
    let note = Uuid::new_v4();
    let mut run = vec![];
    let first = merge(
        &mut run,
        &[],
        note,
        vec![
            candidate("Энтропия", 0, 10, &["Теплота"]),
            candidate("энтропия!", 20, 30, &["теплота", "Работа"]),
        ],
    );
    assert_eq!(first.len(), 1);
    assert_eq!(run.len(), 1);
    assert_eq!((run[0].start, run[0].end), (0, 10));
    assert_eq!(run[0].requires, ["Теплота", "Работа"]);

    let second = merge(
        &mut run,
        &[],
        note,
        vec![
            candidate("ЭНТРОПИЯ", 40, 50, &["Время"]),
            candidate("Работа", 60, 70, &[]),
        ],
    );
    assert_eq!(second.len(), 1);
    assert_eq!(second[0].title, "Работа");
    assert_eq!(run.len(), 2);
    assert_eq!(run[0].requires, ["Теплота", "Работа", "Время"]);
}

#[test]
fn an_existing_concept_matches_by_title_or_alias() {
    let note = Uuid::new_v4();
    let photo = concept("Фотосинтез", &["Photosynthesis"], vec![]);
    let existing = [concept("Другое", &[], vec![]), photo.clone()];
    let mut run = vec![];
    let added = merge(
        &mut run,
        &existing,
        note,
        vec![
            candidate("фотосинтез", 0, 5, &[]),
            candidate("PHOTOSYNTHESIS", 6, 9, &[]),
            candidate("Хлорофилл", 10, 12, &[]),
        ],
    );
    assert_eq!(added[0].existing, Some(photo.id));
    assert_eq!(added[1].existing, Some(photo.id));
    assert_eq!(added[2].existing, None);
    assert!(added.iter().all(|c| !c.duplicate));
}

#[test]
fn duplicate_needs_an_overlapping_anchor_in_the_same_note() {
    let note = Uuid::new_v4();
    let existing = [concept(
        "Энергия",
        &[],
        vec![anchor(Uuid::new_v4(), 100, 200), anchor(note, 100, 200)],
    )];
    let check = |start, end| {
        let mut run = vec![];
        merge(
            &mut run,
            &existing,
            note,
            vec![candidate("Энергия", start, end, &[])],
        )[0]
        .clone()
    };
    assert!(check(150, 160).duplicate);
    assert!(check(50, 101).duplicate);
    assert!(check(199, 300).duplicate);
    assert!(!check(0, 100).duplicate);
    assert!(!check(200, 300).duplicate);
    assert!(check(0, 100).existing.is_some());
    let other_note = Uuid::new_v4();
    let mut run = vec![];
    let added = merge(
        &mut run,
        &existing,
        other_note,
        vec![candidate("Энергия", 150, 160, &[])],
    );
    assert!(!added[0].duplicate && added[0].existing.is_some());
}

#[test]
fn known_titles_put_this_run_first_and_stop_at_150() {
    let run: Vec<Candidate> = ["Первый", "Второй"]
        .iter()
        .map(|t| candidate(t, 0, 1, &[]))
        .collect();
    let existing = [
        concept("Старый", &[], vec![]),
        concept("второй", &[], vec![]),
        concept("...", &[], vec![]),
    ];
    assert_eq!(
        known_titles(&run, &existing),
        ["Второй", "Первый", "Старый"]
    );

    let many: Vec<Concept> = (0..300)
        .map(|i| concept(&format!("Понятие {i}"), &[], vec![]))
        .collect();
    let titles = known_titles(&run, &many);
    assert_eq!(titles.len(), 150);
    assert_eq!(titles[2], "Понятие 0");
}

// ---- whole runs against a mock model -----------------------------------------------------

const S1: &str = "Фотосинтез — это процесс образования органических веществ на свету.";
const S2: &str = "Хлорофилл поглощает красный и синий свет.";
const MARK2: &str = "Хлорофилл поглощает";

/// Two sections of about 6,700 characters each: two parts.
fn note() -> String {
    let filler = "Заполнитель текста. ".repeat(330);
    format!(
        "---\nid: 11111111-1111-4111-8111-111111111111\n---\n# Свет 😀\n{S1} {filler}\n\n# Пигменты\n{S2} {filler}\n"
    )
}

fn span(text: &str, needle: &str) -> (u32, u32) {
    let at = text.find(needle).unwrap();
    let units = |end: usize| u32::try_from(text[..end].encode_utf16().count()).unwrap();
    (units(at), units(at + needle.len()))
}

struct Env {
    _fx: Fixture,
    engine: Arc<Engine>,
    server: Mock,
    drafts: TempDir,
}

async fn env_with(
    default: bool,
    answers: impl Fn(&Recorded) -> Reply + Send + Sync + 'static,
) -> Env {
    let server = mock(vec![(
        "/chat/completions",
        Reply::Dynamic(Arc::new(answers)),
    )])
    .await;
    let fx = fixture();
    let engine = Arc::new(fx.engine(&[("ollama", &server.base)]));
    if default {
        engine.set_default("ollama", "llama").await.unwrap();
    }
    Env {
        _fx: fx,
        engine,
        server,
        drafts: TempDir::new().unwrap(),
    }
}

async fn env(answers: impl Fn(&Recorded) -> Reply + Send + Sync + 'static) -> Env {
    env_with(true, answers).await
}

fn turns(request: &Recorded) -> Vec<(String, String)> {
    let body: Value = serde_json::from_str(&request.body).unwrap();
    body["messages"]
        .as_array()
        .unwrap()
        .iter()
        .map(|m| {
            (
                m["role"].as_str().unwrap().to_owned(),
                m["content"].as_str().unwrap().to_owned(),
            )
        })
        .collect()
}

fn mentions(request: &Recorded, marker: &str) -> bool {
    turns(request).iter().any(|(_, text)| text.contains(marker))
}

fn answer(text: &str) -> Reply {
    sse(&(openai_chunk(text) + "data: [DONE]\n\n"))
}

fn concepts(items: Value) -> Reply {
    answer(&json!({ "concepts": items }).to_string())
}

fn ended_with(finish_reason: &str) -> Reply {
    let data = json!({"choices": [{"delta": {"content": "{\"concepts\": ["}, "finish_reason": finish_reason}]});
    sse(&format!("data: {data}\n\n"))
}

fn label(event: &ExtractEvent) -> String {
    match event {
        ExtractEvent::Started { parts } => format!("started {parts}"),
        ExtractEvent::Part { index } => format!("part {index}"),
        ExtractEvent::Candidates { items } => {
            let titles: Vec<&str> = items.iter().map(|c| c.title.as_str()).collect();
            format!("candidates {}", titles.join(","))
        }
        ExtractEvent::PartFailed { index, error } => {
            format!("failed {index} {}", serde_json::to_value(error).unwrap())
        }
        ExtractEvent::Done {
            found,
            skipped,
            failed_parts,
        } => format!("done {found} {skipped} {failed_parts:?}"),
    }
}

#[derive(Clone, Default)]
struct Events(Arc<Mutex<Vec<ExtractEvent>>>);

impl Events {
    fn sink(&self) -> impl Fn(ExtractEvent) + Send + Sync + 'static {
        let events = self.0.clone();
        move |event| events.lock().unwrap().push(event)
    }
    fn labels(&self) -> Vec<String> {
        self.0.lock().unwrap().iter().map(label).collect()
    }
}

async fn extract(
    env: &Env,
    id: Uuid,
    text: &str,
    existing: &[Concept],
    events: &Events,
) -> super::Result<Draft> {
    run(
        &env.engine,
        env.drafts.path(),
        id,
        text,
        existing,
        "request-1",
        events.sink(),
    )
    .await
}

fn saved(env: &Env, id: Uuid) -> Option<Draft> {
    draft::load(env.drafts.path(), id).unwrap()
}

async fn wait_for_requests(server: &Mock, count: usize) {
    for _ in 0..500 {
        if server.seen.lock().unwrap().len() >= count {
            return;
        }
        tokio::time::sleep(Duration::from_millis(10)).await;
    }
    panic!("the model server did not get {count} requests");
}

#[tokio::test]
async fn a_two_part_run_locates_quotes_retries_and_merges() {
    let bad = "Конечно! Вот список понятий.";
    let env = env(move |request| {
        let last = turns(request).pop().unwrap().1;
        match (mentions(request, MARK2), last == prompt::RETRY) {
            (false, _) => concepts(json!([
                {"title": "Фотосинтез", "definition": "Образование веществ на свету.",
                 "quote": "Фотосинтез - это процесс образования органических веществ на свету.",
                 "requires": ["Хлорофилл"]},
                {"title": "Выдумка", "definition": "d", "quote": "Этого нет в тексте.", "requires": []},
            ])),
            (true, false) => answer(bad),
            (true, true) => concepts(json!([
                {"title": "Хлорофилл", "definition": "Пигмент.", "quote": S2, "requires": []},
                {"title": "фотосинтез", "definition": "d", "quote": S2, "requires": ["Свет"]},
            ])),
        }
    })
    .await;
    let text = note();
    let id = Uuid::new_v4();
    let (s2_start, s2_end) = span(&text, S2);
    let known = concept("Хлорофилл", &[], vec![anchor(id, s2_start, s2_end)]);
    let events = Events::default();

    let draft = extract(&env, id, &text, std::slice::from_ref(&known), &events)
        .await
        .unwrap();

    assert_eq!(
        events.labels(),
        [
            "started 2",
            "part 0",
            "candidates Фотосинтез",
            "part 1",
            "candidates Хлорофилл",
            "done 2 1 []"
        ]
    );
    assert!(draft.finished);
    assert_eq!((draft.parts, draft.skipped), (2, 1));
    assert_eq!(
        (draft.provider.as_str(), draft.model.as_str()),
        ("ollama", "llama")
    );
    assert_eq!(saved(&env, id), Some(draft.clone()));

    let [photo, chlorophyll] = &draft.candidates[..] else {
        panic!("{:?}", draft.candidates);
    };
    assert_eq!(photo.quote, S1);
    assert_eq!(photo.part, 0);
    assert_eq!((photo.start, photo.end), span(&text, S1));
    assert!(
        photo.start > 20,
        "offsets include the frontmatter and the emoji"
    );
    let utf16: Vec<u16> = text.encode_utf16().collect();
    let slice = &utf16[photo.start as usize..photo.end as usize];
    assert_eq!(String::from_utf16(slice).unwrap(), S1);
    assert_eq!(photo.requires, ["Хлорофилл", "Свет"]);
    assert_eq!(photo.existing, None);
    assert_eq!(chlorophyll.part, 1);
    assert_eq!(chlorophyll.existing, Some(known.id));
    assert!(chlorophyll.duplicate);

    let seen = env.server.seen.lock().unwrap().clone();
    assert_eq!(seen.len(), 3);
    for request in &seen {
        let body: Value = serde_json::from_str(&request.body).unwrap();
        assert_eq!(body["response_format"]["type"], "json_schema");
        assert_eq!(
            body.pointer("/response_format/json_schema/schema/properties/concepts/type"),
            Some(&json!("array"))
        );
    }
    let first = turns(&seen[0]);
    assert_eq!(first[0], ("system".to_owned(), prompt::SYSTEM.to_owned()));
    let starts = |message: &str, known: &str, passage: &str| {
        let c = code(message);
        let body = format!(
            "\nKnown concepts:\n<known_concepts-{c}>\n{known}\n</known_concepts-{c}>\n\n<passage-{c}>\n{passage}"
        );
        assert!(message.contains(&body), "{message}");
    };
    starts(&first[1].1, "- Хлорофилл", "# Свет");
    let second = turns(&seen[1]);
    starts(&second[1].1, "- Фотосинтез\n- Хлорофилл", "# Пигменты");
    // Each part is a request with a code of its own, under the same instructions.
    assert_ne!(code(&first[1].1), code(&second[1].1));
    assert_eq!(first[0], second[0]);
    let retry = turns(&seen[2]);
    let roles: Vec<&str> = retry.iter().map(|(role, _)| role.as_str()).collect();
    assert_eq!(roles, ["system", "user", "assistant", "user"]);
    assert_eq!(retry[2].1, bad);
    assert_eq!(retry[3].1, prompt::RETRY);
}

fn format_type(request: &Recorded) -> Option<String> {
    let body: Value = serde_json::from_str(&request.body).unwrap();
    body.pointer("/response_format/type")
        .map(|t| t.as_str().unwrap().to_owned())
}

fn one_concept() -> Reply {
    concepts(json!([{"title": "Фотосинтез", "definition": "d", "quote": S1}]))
}

#[tokio::test]
async fn a_rejected_schema_steps_down_to_an_object_and_stays_there() {
    let env = env(|request| match format_type(request).as_deref() {
        Some("json_schema") => reply(400, json!({})),
        _ => one_concept(),
    })
    .await;

    let draft = extract(&env, Uuid::new_v4(), &note(), &[], &Events::default())
        .await
        .unwrap();

    assert!(draft.finished && draft.failed_parts.is_empty());
    let seen = env.server.seen.lock().unwrap();
    let formats: Vec<_> = seen.iter().map(format_type).collect();
    let (schema, object) = (
        Some("json_schema".to_owned()),
        Some("json_object".to_owned()),
    );
    assert_eq!(formats, [schema, object.clone(), object]);
}

#[tokio::test]
async fn a_rejected_object_steps_down_to_no_format() {
    let env = env(|request| match format_type(request) {
        Some(_) => reply(400, json!({})),
        None => one_concept(),
    })
    .await;

    extract(&env, Uuid::new_v4(), &note(), &[], &Events::default())
        .await
        .unwrap();

    let seen = env.server.seen.lock().unwrap();
    let formats: Vec<_> = seen.iter().map(format_type).collect();
    let (schema, object) = (
        Some("json_schema".to_owned()),
        Some("json_object".to_owned()),
    );
    assert_eq!(formats, [schema, object, None, None]);
}

#[tokio::test]
async fn a_400_without_any_format_is_still_fatal() {
    let env = env(|_| reply(400, json!({}))).await;

    let result = extract(&env, Uuid::new_v4(), &note(), &[], &Events::default()).await;

    assert_eq!(result.unwrap_err(), Error::Ai(ai::Error::BadRequest));
    assert_eq!(env.server.seen.lock().unwrap().len(), 3);
}

/// Every object schema is closed and lists all its properties as required.
fn assert_strict(schema: &Value) {
    if let Some(properties) = schema.get("properties") {
        assert_eq!(schema["additionalProperties"], false, "{schema}");
        let mut required: Vec<&str> = schema["required"]
            .as_array()
            .unwrap()
            .iter()
            .map(|r| r.as_str().unwrap())
            .collect();
        let mut keys: Vec<&str> = properties
            .as_object()
            .unwrap()
            .keys()
            .map(String::as_str)
            .collect();
        required.sort_unstable();
        keys.sort_unstable();
        assert_eq!(required, keys);
        properties
            .as_object()
            .unwrap()
            .values()
            .for_each(assert_strict);
    }
    if let Some(items) = schema.get("items") {
        assert_strict(items);
    }
}

#[tokio::test]
async fn the_concept_schema_is_sent_strict_with_every_property_required() {
    let env = env(|_| one_concept()).await;

    extract(&env, Uuid::new_v4(), &note(), &[], &Events::default())
        .await
        .unwrap();

    let seen = env.server.seen.lock().unwrap();
    let body: Value = serde_json::from_str(&seen[0].body).unwrap();
    let format = &body["response_format"]["json_schema"];
    assert_eq!(format["strict"], true);
    assert_strict(&format["schema"]);
    assert_eq!(format["schema"]["required"], json!(["concepts"]));
}

#[tokio::test]
async fn extraction_repairs_a_prompt_only_anthropic_answer() {
    let answer = r#"Here is the JSON:
{"concepts":[{"title":"Angle","definition":"The angle $\phi$.","quote":"An angle."}]}"#;
    let server = mock(vec![(
        "/v1/messages",
        sse(&anthropic_wire(&[answer], "end_turn")),
    )])
    .await;
    let fx = fixture();
    let engine = Arc::new(fx.engine(&[("anthropic", &server.base)]));
    engine
        .set_key("anthropic", "sk-test-0123456789abcdef")
        .await
        .unwrap();
    engine.set_default("anthropic", "m").await.unwrap();
    let drafts = TempDir::new().unwrap();
    let draft = run(
        &engine,
        drafts.path(),
        Uuid::new_v4(),
        "An angle.",
        &[],
        "extract",
        drop,
    )
    .await
    .unwrap();
    assert!(draft.failed_parts.is_empty());
    assert_eq!(draft.candidates.len(), 1);
    assert_eq!(draft.candidates[0].definition, r"The angle $\phi$.");
    let seen = server.seen.lock().unwrap();
    assert_eq!(seen.len(), 1);
    let body: Value = serde_json::from_str(&seen[0].body).unwrap();
    assert!(body.get("response_format").is_none());
    assert_eq!(body["system"], prompt::SYSTEM);
}

#[tokio::test]
async fn an_invalid_key_stops_the_run_and_keeps_the_draft() {
    let env = env(|request| {
        if mentions(request, MARK2) {
            reply(401, json!({}))
        } else {
            concepts(json!([{"title": "Фотосинтез", "definition": "d", "quote": S1}]))
        }
    })
    .await;
    let (id, events) = (Uuid::new_v4(), Events::default());

    let result = extract(&env, id, &note(), &[], &events).await;

    assert_eq!(result.unwrap_err(), Error::Ai(ai::Error::InvalidKey));
    assert_eq!(
        events.labels(),
        ["started 2", "part 0", "candidates Фотосинтез", "part 1"]
    );
    let draft = saved(&env, id).unwrap();
    assert!(!draft.finished);
    assert_eq!(draft.candidates.len(), 1);
    assert!(draft.failed_parts.is_empty());
}

#[tokio::test]
async fn without_a_default_model_the_run_fails_before_starting() {
    let env = env_with(false, |_| concepts(json!([]))).await;
    let (id, events) = (Uuid::new_v4(), Events::default());
    let result = extract(&env, id, &note(), &[], &events).await;
    assert_eq!(result.unwrap_err(), Error::Ai(ai::Error::NoModel));
    assert!(events.labels().is_empty());
    assert_eq!(saved(&env, id), None);
}

#[tokio::test]
async fn a_server_error_fails_that_part_and_the_run_continues() {
    let env = env(|request| {
        if mentions(request, MARK2) {
            concepts(json!([{"title": "Хлорофилл", "definition": "d", "quote": S2}]))
        } else {
            reply(500, json!({}))
        }
    })
    .await;
    let (id, events) = (Uuid::new_v4(), Events::default());

    let draft = extract(&env, id, &note(), &[], &events).await.unwrap();

    assert_eq!(
        events.labels(),
        [
            "started 2",
            "part 0",
            "failed 0 \"provider_unavailable\"",
            "part 1",
            "candidates Хлорофилл",
            "done 1 0 [0]"
        ]
    );
    assert!(draft.finished);
    assert_eq!(draft.failed_parts, [0]);
    assert_eq!(saved(&env, id), Some(draft));
}

#[tokio::test]
async fn refusals_and_truncated_answers_fail_the_part() {
    let env = env(|request| {
        if mentions(request, MARK2) {
            ended_with("length")
        } else {
            ended_with("content_filter")
        }
    })
    .await;
    let (id, events) = (Uuid::new_v4(), Events::default());

    let draft = extract(&env, id, &note(), &[], &events).await.unwrap();

    assert_eq!(
        events.labels(),
        [
            "started 2",
            "part 0",
            "failed 0 \"refused\"",
            "part 1",
            "failed 1 \"unreadable_answer\"",
            "done 0 0 [0, 1]"
        ]
    );
    // One request for the refusal, two for the truncated answer.
    assert_eq!(env.server.seen.lock().unwrap().len(), 3);
    assert!(draft.finished && draft.candidates.is_empty());
}

#[tokio::test]
async fn cancelling_ends_the_current_request_and_returns_an_unfinished_draft() {
    let env = env(|request| {
        if mentions(request, MARK2) {
            Reply::Sse {
                chunks: vec![openai_chunk("{\"concepts\"").into_bytes()],
                hold: true,
            }
        } else {
            concepts(json!([{"title": "Фотосинтез", "definition": "d", "quote": S1}]))
        }
    })
    .await;
    let (id, events) = (Uuid::new_v4(), Events::default());
    let task = tokio::spawn({
        let (engine, drafts, sink) = (
            env.engine.clone(),
            env.drafts.path().to_owned(),
            events.sink(),
        );
        async move { run(&engine, &drafts, id, &note(), &[], "request-cancel", sink).await }
    });

    wait_for_requests(&env.server, 2).await;
    cancel("another-request");
    cancel("request-cancel");
    let draft = tokio::time::timeout(Duration::from_secs(5), task)
        .await
        .expect("the run stops at once")
        .unwrap()
        .unwrap();

    assert!(!draft.finished);
    assert_eq!(draft.candidates.len(), 1);
    assert_eq!(saved(&env, id), Some(draft));
    assert_eq!(
        events.labels(),
        ["started 2", "part 0", "candidates Фотосинтез", "part 1"]
    );
}

#[tokio::test]
async fn a_document_runs_one_extraction_at_a_time_and_is_free_again_afterwards() {
    let env = env(|_| Reply::Sse {
        chunks: vec![openai_chunk("{").into_bytes()],
        hold: true,
    })
    .await;
    let id = Uuid::new_v4();
    let task = tokio::spawn({
        let (engine, drafts) = (env.engine.clone(), env.drafts.path().to_owned());
        async move { run(&engine, &drafts, id, &note(), &[], "first", |_| ()).await }
    });
    wait_for_requests(&env.server, 1).await;
    assert!(is_running(id) && !is_running(Uuid::new_v4()));

    let second = extract(&env, id, &note(), &[], &Events::default()).await;
    assert_eq!(second.unwrap_err(), Error::Concept(ConceptError::Busy));
    let accepted = AcceptedConcept {
        title: "A".into(),
        definition: "d".into(),
        quote: "q".into(),
        start: 0,
        end: 1,
        requires: vec![],
        existing: None,
    };
    let vault = TempDir::new().unwrap();
    let saving = store::save(vault.path(), id, "Sources/n.md", &[accepted]);
    assert_eq!(saving.unwrap_err(), Error::Concept(ConceptError::Busy));
    let other = run(
        &env.engine,
        env.drafts.path(),
        Uuid::new_v4(),
        "",
        &[],
        "other",
        |_| (),
    )
    .await;
    assert!(other.unwrap().finished);

    cancel("first");
    assert!(!task.await.unwrap().unwrap().finished);
    assert!(!is_running(id));
    let again = run(&env.engine, env.drafts.path(), id, "", &[], "again", |_| ()).await;
    assert!(again.unwrap().finished);
}

fn earlier_draft(env: &Env, id: Uuid) -> Draft {
    let draft = Draft {
        document_id: id,
        candidates: vec![candidate("Старый", 0, 5, &[])],
        skipped: 0,
        parts: 2,
        failed_parts: vec![],
        finished: true,
        provider: "ollama".into(),
        model: "llama".into(),
        created_at: 1,
    };
    draft::save(env.drafts.path(), &draft).unwrap();
    draft
}

#[tokio::test]
async fn a_fatal_error_before_any_part_finished_keeps_the_earlier_draft() {
    for (status, error) in [(401, ai::Error::InvalidKey), (400, ai::Error::BadRequest)] {
        let env = env(move |_| reply(status, json!({}))).await;
        let id = Uuid::new_v4();
        let before = earlier_draft(&env, id);
        let result = extract(&env, id, &note(), &[], &Events::default()).await;
        assert_eq!(result.unwrap_err(), Error::Ai(error));
        assert_eq!(saved(&env, id), Some(before));
    }
}

#[tokio::test]
async fn cancelling_before_any_part_finished_keeps_the_earlier_draft() {
    let env = env(|_| Reply::Sse {
        chunks: vec![openai_chunk("{").into_bytes()],
        hold: true,
    })
    .await;
    let id = Uuid::new_v4();
    let before = earlier_draft(&env, id);
    let task = tokio::spawn({
        let (engine, drafts) = (env.engine.clone(), env.drafts.path().to_owned());
        async move { run(&engine, &drafts, id, &note(), &[], "first", |_| ()).await }
    });
    wait_for_requests(&env.server, 1).await;
    cancel("first");
    assert!(!task.await.unwrap().unwrap().finished);
    assert_eq!(saved(&env, id), Some(before));
}

#[tokio::test]
async fn a_bad_request_id_is_rejected() {
    let env = env(|_| concepts(json!([]))).await;
    for id in ["", &"x".repeat(129)] {
        let result = run(
            &env.engine,
            env.drafts.path(),
            Uuid::new_v4(),
            "text",
            &[],
            id,
            |_| (),
        )
        .await;
        assert_eq!(
            result.unwrap_err(),
            Error::Concept(ConceptError::InvalidInput)
        );
    }
}

#[tokio::test]
async fn a_quote_copied_with_an_escaped_bracket_is_saved_as_the_note_has_it() {
    let quote = "A queue keeps every <task> until a worker takes it.";
    let text = format!("# Queues\n{quote}\n");
    // The model copies the sentence as it was shown to it.
    let env = env(|request| {
        let shown = &turns(request)[1].1;
        let line = shown.lines().find(|l| l.starts_with("A queue")).unwrap();
        concepts(json!([{"title": "Queue", "definition": "d", "quote": line}]))
    })
    .await;
    let draft = extract(&env, Uuid::new_v4(), &text, &[], &Events::default())
        .await
        .unwrap();
    let prompt = turns(&env.server.seen.lock().unwrap()[0])[1].1.clone();
    assert!(prompt.contains("every &lt;task> until"), "{prompt}");
    let found = &draft.candidates[0];
    assert_eq!(found.quote, quote);
    assert_eq!((found.start, found.end), span(&text, quote));
}

#[tokio::test]
async fn a_quote_over_a_page_break_is_read_without_the_marker_and_anchored_in_the_note() {
    const ID: &str = "11111111-1111-4111-8111-111111111111";
    let text = format!(
        "---\nid: {ID}\ntitle: Биология\nsource_sha256: abc\nimported_at: 0\nkind: pdf\n---\n<!-- page 7 -->\n# Свет 😀\nФотосинтез это процесс образования\n<!-- page 8 -->\nорганических веществ на свету.\n"
    );
    let clean = "Фотосинтез это процесс образования\nорганических веществ на свету.";
    let env = env(|_| {
        concepts(json!([{"title": "Фотосинтез", "definition": "d",
            "quote": "Фотосинтез это процесс образования органических веществ на свету."}]))
    })
    .await;
    let id: Uuid = ID.parse().unwrap();
    let draft = extract(&env, id, &text, &[], &Events::default())
        .await
        .unwrap();
    let found = &draft.candidates[0];
    assert_eq!(found.quote, clean);
    let (from, _) = span(&text, "Фотосинтез это");
    let (_, to) = span(&text, "на свету.");
    assert_eq!((found.start, found.end), (from, to));
    let prompt = turns(&env.server.seen.lock().unwrap()[0])[1].1.clone();
    assert!(prompt.contains(clean), "{prompt}");
    assert!(!prompt.contains("<!--"), "{prompt}");
    assert_eq!(plan(&text, None).words, 11);

    // Saving checks the quote against the note without markers; marking finds it again.
    let (_temp, lib, _) = crate::library::tests::indexed_vault(&[("book.md", &text)]);
    let accepted = |quote: &str| AcceptedConcept {
        title: "Фотосинтез".into(),
        definition: "d".into(),
        quote: quote.into(),
        start: from,
        end: to,
        requires: vec![],
        existing: None,
    };
    let with_marker = clean.replace('\n', "\n<!-- page 8 -->\n");
    assert!(store::save_accepted(&lib, id, &[accepted(&with_marker)]).is_err());
    store::save_accepted(&lib, id, &[accepted(clean)]).unwrap();
    let vault = lib.vault_root().unwrap();
    let marked = |note: &str| {
        let marks = store::marks(&vault, id, note).unwrap();
        (marks[0].start, marks[0].end)
    };
    assert_eq!(marked(&text), (from, to));
    // After an edit the quote is found anew, whether or not the break is still there.
    let moved = text.replace("# Свет 😀", "# Свет\nПредисловие.");
    let shifted = (
        span(&moved, "Фотосинтез это").0,
        span(&moved, "на свету.").1,
    );
    assert_eq!(marked(&moved), shifted);
    let joined = text.replace("<!-- page 8 -->\n", "");
    assert_eq!(marked(&joined), (from, span(&joined, "на свету.").1));
}

#[test]
fn exam_cards_are_absent_from_known_titles_and_candidate_matches() {
    let note = Uuid::new_v4();
    let mut card = concept("Same", &["Alias"], vec![anchor(note, 0, 5)]);
    card.task = Some("Task".into());
    let other = concept("Other", &[], vec![]);
    let existing = [card, other];
    assert_eq!(known_titles(&[], &existing), ["Other"]);
    let items = merge(
        &mut vec![],
        &existing,
        note,
        vec![candidate("Same", 0, 5, &[]), candidate("Alias", 6, 11, &[])],
    );
    assert_eq!(items.len(), 2);
    assert!(items.iter().all(|c| c.existing.is_none() && !c.duplicate));
}

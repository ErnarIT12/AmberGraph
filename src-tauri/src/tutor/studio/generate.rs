//! One generation: find passages in the notebook's sources, ask the default model for the item,
//! check its answer and save it.
//!
//! The library lock is held by `prepare` (retrieval) and `finish` (file writes) only; the
//! model call in between (`run`) runs without it.

use super::data::Data;
use super::parse::{self, Spec};
use super::{render, store, Kind, StudioItem};
use crate::ai::{self, Engine};
use crate::concepts::extract::{Model, Stop};
use crate::concepts::prompt::defuse;
use crate::library::{hybrid, Library};
use crate::mdfile::split_frontmatter;
use crate::tutor::chats::Source;
use crate::tutor::notebook::{self, vault_of};
use crate::tutor::prompt::{self, Cited, Found};
use crate::tutor::{calendar, Error, Notebook, Result, TutorError};
use std::{collections::HashSet, path::Path, sync::Arc};
use tauri::State;
use tokio::sync::Notify;
use uuid::Uuid;

const MAX_TOPIC: usize = 300;
const MAX_TITLE: usize = 120;
/// Passages taken for each query.
const LIMIT: usize = 12;
/// Bytes of a topic or goal used as a search query (the limit is 2048).
const QUERY: usize = 500;
/// Sources whose titles feed the broad queries.
const MAX_TITLES: usize = 60;
/// Bytes of a source's opening used when no search finds anything.
const OPENING: usize = 1500;
/// Days of a plan when the notebook has no (future) exam date, counting today.
const DEFAULT_DAYS: u64 = 14;

/// Everything decided under the lock before the model is asked.
pub struct Prepared {
    notebook: Uuid,
    notebook_title: String,
    kind: Kind,
    topic: Option<String>,
    spec: Spec,
    sources: Vec<Source>,
    message: String,
}

fn head(text: &str, bytes: usize) -> &str {
    &text[..text.floor_char_boundary(bytes)]
}

fn one_line(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn invalid<T>() -> Result<T> {
    Err(TutorError::InvalidInput.into())
}

fn system(kind: Kind) -> &'static str {
    match kind {
        Kind::Quiz => include_str!("quiz.md"),
        Kind::Flashcards => include_str!("flashcards.md"),
        Kind::Mindmap => include_str!("mindmap.md"),
        Kind::Plan => include_str!("plan.md"),
        Kind::Theory => include_str!("theory.md"),
    }
}

/// How many questions or cards; other kinds have no count.
fn count_for(kind: Kind, wanted: Option<u32>) -> Result<usize> {
    let (default, max) = match kind {
        Kind::Quiz => (parse::QUIZ_DEFAULT, parse::QUIZ_MAX),
        Kind::Flashcards => (parse::CARDS_DEFAULT, parse::CARDS_MAX),
        _ => return Ok(0),
    };
    match wanted.map(usize::try_from) {
        None => Ok(default),
        Some(Ok(n)) if (1..=max).contains(&n) => Ok(n),
        _ => invalid(),
    }
}

// ---------------------------------------------------------------- passages

/// The first passages of each list in turn, without repeats.
fn interleave(lists: Vec<Vec<hybrid::Passage>>) -> Vec<hybrid::Passage> {
    let longest = lists.iter().map(Vec::len).max().unwrap_or(0);
    let mut lists: Vec<_> = lists.into_iter().map(Vec::into_iter).collect();
    let (mut seen, mut out) = (HashSet::new(), Vec::new());
    for _ in 0..longest {
        for list in &mut lists {
            let Some(p) = list.next() else { continue };
            if seen.insert((p.hit.hit.document_id.clone(), p.hit.hit.start)) {
                out.push(p);
            }
        }
    }
    out
}

fn title_of(path: &str) -> String {
    Path::new(path)
        .file_stem()
        .map_or_else(String::new, |s| s.to_string_lossy().into_owned())
}

/// The goal and three queries made of the sources' titles, for a notebook without a topic.
fn broad_queries(goal: &str, titles: &[String]) -> Vec<String> {
    let mut queries = vec![goal.trim().to_owned()];
    for i in 0..3 {
        let words: Vec<&str> = titles
            .iter()
            .skip(i)
            .step_by(3)
            .take(10)
            .map(String::as_str)
            .collect();
        queries.push(words.join(" "));
    }
    queries
        .into_iter()
        .map(|q| head(&one_line(&q), QUERY).to_owned())
        .filter(|q| !q.is_empty())
        .collect()
}

/// The start of a source, for when no search finds anything.
fn opening(lib: &Library, id: Uuid) -> Option<Found> {
    let text = lib.note_text(id).ok()?;
    let start = split_frontmatter(&text).map_or(0, |(_, body)| text.len() - body.len());
    let end = start + head(&text[start..], OPENING).len();
    if text[start..end].trim().is_empty() {
        return None;
    }
    let utf16 = |at: usize| u32::try_from(text[..at].encode_utf16().count()).ok();
    Some(Found {
        document_id: id,
        title: title_of(&lib.note_path(id).ok()??),
        text: text[start..end].to_owned(),
        start_utf16: utf16(start)?,
        end_utf16: utf16(end)?,
    })
}

/// With a topic: the best passages for it. Without: the best for the goal and for the
/// sources' titles, mixed; the openings of the sources if those find nothing.
fn passages(
    lib: &Library,
    nb: &Notebook,
    sources: &[Uuid],
    topic: Option<&str>,
) -> Result<Vec<Cited>> {
    if sources.is_empty() {
        return Ok(vec![]);
    }
    let docs = Some(sources);
    if let Some(topic) = topic {
        return Ok(prompt::cite(hybrid::retrieve(
            lib,
            head(topic, QUERY),
            docs,
            LIMIT,
        )?));
    }
    let titles: Vec<String> = sources
        .iter()
        .take(MAX_TITLES)
        .filter_map(|id| lib.note_path(*id).ok().flatten())
        .map(|path| title_of(&path))
        .collect();
    let mut lists = Vec::new();
    for query in broad_queries(&nb.goal, &titles) {
        lists.push(hybrid::retrieve(lib, &query, docs, LIMIT)?);
    }
    let cited = prompt::cite(interleave(lists));
    if !cited.is_empty() {
        return Ok(cited);
    }
    Ok(prompt::number(
        sources
            .iter()
            .take(LIMIT)
            .filter_map(|id| opening(lib, *id)),
    ))
}

// ---------------------------------------------------------------- the request

fn safe(text: &str) -> String {
    defuse(text, "passages")
}

fn task(spec: &Spec, topic: Option<&str>) -> String {
    match spec.kind {
        Kind::Quiz => format!("Write {} questions.", spec.count),
        Kind::Flashcards => format!("Write {} cards.", spec.count),
        Kind::Mindmap => "Draw the mind map.".to_owned(),
        Kind::Plan => format!(
            "Plan window: {} to {} ({} days).",
            calendar::date_of_day(spec.first_day),
            calendar::date_of_day(spec.last_day),
            spec.last_day - spec.first_day + 1
        ),
        Kind::Theory => format!(
            "Write the theory notes on this topic: {}",
            safe(topic.unwrap_or_default())
        ),
    }
}

/// Today, the goal, preferences, topic and task, then the numbered passages.
fn message(
    nb: &Notebook,
    today: &str,
    topic: Option<&str>,
    spec: &Spec,
    cited: &[Cited],
) -> String {
    let goal = nb.goal.trim();
    let mut out = format!(
        "Today: {today}\nGoal: {}\nExam date: {}\n",
        if goal.is_empty() {
            "not set".to_owned()
        } else {
            safe(goal)
        },
        nb.exam_date.as_deref().unwrap_or("not set")
    );
    if nb.preferences.is_empty() {
        out.push_str("Student preferences: none known yet\n");
    } else {
        out.push_str("Student preferences:\n");
        for preference in &nb.preferences {
            out.push_str(&format!("- {}\n", safe(preference)));
        }
    }
    out.push_str(&format!(
        "Topic: {}\n{}\n\nPassages; cite them as [n].\n<passages>\n",
        topic.map_or_else(|| "none, cover the whole notebook".to_owned(), safe),
        task(spec, topic)
    ));
    for c in cited {
        out.push_str(&format!(
            "[{}] ({}) {}\n",
            c.source.n,
            safe(&c.source.title),
            safe(&c.text)
        ));
    }
    out.push_str("</passages>");
    out
}

/// Checks the input, finds the passages and builds the request. Call inside `blocking`.
pub fn prepare(
    lib: &Library,
    notebook_id: Uuid,
    kind: Kind,
    topic: Option<&str>,
    count: Option<u32>,
    today: &str,
    source_ids: Option<&[Uuid]>,
) -> Result<Prepared> {
    let topic = topic.map(one_line).filter(|t| !t.is_empty());
    let too_long = topic
        .as_ref()
        .is_some_and(|t| t.chars().count() > MAX_TOPIC);
    if too_long || (kind == Kind::Theory && topic.is_none()) {
        return invalid();
    }
    let count = count_for(kind, count)?;
    let Some(first_day) = calendar::day_number(today) else {
        return invalid();
    };
    let nb = notebook::find(&vault_of(lib)?, notebook_id)?.notebook;
    let last_day = nb
        .exam_date
        .as_deref()
        .and_then(calendar::day_number)
        .filter(|day| *day >= first_day)
        .unwrap_or(first_day + DEFAULT_DAYS - 1);
    let sources = notebook::active_sources(&nb, source_ids)?;
    let cited = passages(lib, &nb, &sources, topic.as_deref())?;
    if cited.is_empty() {
        return Err(TutorError::NoPassages.into());
    }
    let spec = Spec {
        kind,
        count,
        sources: u32::try_from(cited.len()).unwrap_or(u32::MAX),
        first_day,
        last_day,
    };
    Ok(Prepared {
        notebook: notebook_id,
        message: message(&nb, today, topic.as_deref(), &spec, &cited),
        notebook_title: nb.title,
        kind,
        topic,
        spec,
        sources: cited.into_iter().map(|c| c.source).collect(),
    })
}

fn stopped(stop: Stop) -> Error {
    match stop {
        Stop::Cancelled => TutorError::Cancelled.into(),
        Stop::Failed(error) => error.into(),
    }
}

/// Asks the default model, once more if the answer is unreadable. `cancel_chat(request_id)`
/// stops it (`cancelled`).
pub async fn run(engine: &Arc<Engine>, prepared: &Prepared, request_id: &str) -> Result<Data> {
    let (provider, model) = engine
        .default_model()
        .map(|d| (d.provider, d.model))
        .ok_or(ai::Error::NoModel)?;
    // Only `cancel_chat` stops the request, through the engine.
    let cancel = Notify::new();
    let asker = Model {
        engine,
        system: system(prepared.kind),
        provider: &provider,
        model: &model,
        request_id,
        cancel: &cancel,
    };
    let topic = prepared.topic.as_deref().unwrap_or_default();
    asker
        .ask(prepared.message.clone(), |answer| {
            parse::parse(answer, &prepared.spec, topic)
        })
        .await
        .map_err(stopped)
}

/// Saves the item. Call inside `blocking`.
pub fn finish(lib: &Library, prepared: Prepared, data: Data) -> Result<StudioItem> {
    let title: String = match &data {
        Data::Theory(theory) => theory.title.clone(),
        Data::Mindmap(map) => map.root.title.clone(),
        _ => prepared.topic.clone().unwrap_or(prepared.notebook_title),
    }
    .chars()
    .take(MAX_TITLE)
    .collect();
    let markdown = render::markdown(&title, &data, &prepared.sources);
    let item = StudioItem {
        id: store::new_id(),
        kind: prepared.kind,
        title,
        topic: prepared.topic,
        created: calendar::timestamp(calendar::now()),
        sources: prepared.sources,
        data: serde_json::to_value(&data).map_err(|_| crate::library::Error::Io)?,
        progress: None,
    };
    store::create(&vault_of(lib)?, prepared.notebook, item, &markdown)
}

/// Generates an item from the notebook's sources with the default model and saves it in the
/// notebook's studio. `cancel_chat(requestId)` stops the model (`cancelled`, nothing saved).
#[tauri::command]
#[allow(clippy::too_many_arguments)] // flat IPC arguments
pub async fn studio_generate(
    app: tauri::AppHandle,
    ai: State<'_, Arc<Engine>>,
    notebook_id: Uuid,
    kind: Kind,
    topic: Option<String>,
    count: Option<u32>,
    source_ids: Option<Vec<Uuid>>,
    request_id: String,
) -> Result<StudioItem> {
    if request_id.is_empty() || request_id.len() > 128 {
        return invalid();
    }
    let prepared = crate::library::blocking(app.clone(), move |lib| {
        let today = calendar::today();
        Ok(prepare(
            lib,
            notebook_id,
            kind,
            topic.as_deref(),
            count,
            &today,
            source_ids.as_deref(),
        ))
    })
    .await??;
    let data = run(ai.inner(), &prepared, &request_id).await?;
    crate::library::blocking(app, move |lib| Ok(finish(lib, prepared, data))).await?
}

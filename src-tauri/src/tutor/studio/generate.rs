//! One generation: find passages in the notebook's sources, ask the default model for the item,
//! check its answer and save it.
//!
//! `prepare` (retrieval) and `finish` (file writes) run under the library lock, except that
//! retrieval gives it back while it embeds the query and scores the vectors; the model call
//! in between (`run`) runs without it.

use super::data::Data;
use super::parse::{self, Spec};
use super::{render, store, Kind, StudioItem};
use crate::ai::{self, ChatRequest, Engine, Message, Role, StopReason};
use crate::library::{hybrid, Library};
use crate::mdfile::split_frontmatter;
use crate::tutor::chats::Source;
use crate::tutor::notebook::{self, vault_of};
use crate::tutor::prompt::{self, safe, Cited, Found};
use crate::tutor::{calendar, Notebook, Result, TutorError};
use std::{collections::HashSet, sync::Arc};
use tauri::State;
use uuid::Uuid;

const MAX_TOPIC: usize = 300;
const MAX_TITLE: usize = 120;
/// Passages taken for each query.
const LIMIT: usize = 12;
/// Maximum UTF-8 bytes per search query (the library limit is 2048).
const QUERY: usize = 1200;
const TITLE_QUERIES: usize = 3;
const TITLES_PER_QUERY: usize = 10;
/// Sources whose titles feed the broad queries.
const MAX_TITLES: usize = TITLE_QUERIES * TITLES_PER_QUERY;
/// Maximum UTF-8 bytes taken from each of the notebook goal and combined preferences.
const CONTEXT_FIELD_BYTES: usize = 1200;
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

/// Fit whole words into a byte budget, including the spaces between them. Words end where
/// keyword search ends them, so a URL or a hyphenated title is not one long word.
fn query_words(text: &str, budget: usize) -> String {
    let mut out = String::new();
    for word in text
        .split(|c: char| !c.is_alphanumeric())
        .filter(|w| !w.is_empty() && w.len() <= budget)
    {
        if !out.is_empty() {
            if out.len() + 1 + word.len() > budget {
                break;
            }
            out.push(' ');
        }
        out.push_str(word);
    }
    out
}

/// The goal and three queries made of the sources' titles, for a notebook without a topic.
fn broad_queries(goal: &str, titles: &[&str]) -> Vec<String> {
    let mut queries = vec![query_words(goal, QUERY)];
    for i in 0..TITLE_QUERIES {
        let group: Vec<_> = titles
            .iter()
            .skip(i)
            .step_by(TITLE_QUERIES)
            .take(TITLES_PER_QUERY)
            .collect();
        if group.is_empty() {
            break;
        }
        let share = (QUERY - (group.len() - 1)) / group.len();
        let parts: Vec<_> = group
            .into_iter()
            .map(|title| query_words(title, share))
            .filter(|part| !part.is_empty())
            .collect();
        queries.push(parts.join(" "));
    }
    queries.retain(|query| !query.is_empty());
    queries
}

/// The start of a source, for when no search finds anything.
fn opening(lib: &Library, id: Uuid, title: &str) -> Option<Found> {
    let text = lib.note_text(id).ok()?;
    let start = split_frontmatter(&text).map_or(0, |(_, body)| text.len() - body.len());
    let end = start + head(&text[start..], OPENING).len();
    if text[start..end].trim().is_empty() {
        return None;
    }
    let utf16 = |at: usize| u32::try_from(text[..at].encode_utf16().count()).ok();
    Some(Found {
        document_id: id,
        title: title.to_owned(),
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
    let indexed = lib.document_titles(sources)?;
    let titles: Vec<&str> = sources
        .iter()
        .filter_map(|id| indexed.get(&id.to_string()).map(String::as_str))
        .filter(|title| !title.trim().is_empty())
        .take(MAX_TITLES)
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
            .filter_map(|id| opening(lib, *id, indexed.get(&id.to_string())?))
            .take(LIMIT),
    ))
}

// ---------------------------------------------------------------- the request

fn task(spec: &Spec) -> String {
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
        Kind::Theory => "Write theory notes on the supplied topic.".to_owned(),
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
    // Cut first: cutting escaped text could split an escape.
    let field = |text: &str| safe(head(&one_line(text), CONTEXT_FIELD_BYTES));
    let goal = field(&nb.goal);
    let preferences = field(&nb.preferences.join(" | "));
    let topic = safe(topic.unwrap_or("none: cover the whole notebook"));
    let exam = nb.exam_date.as_deref().unwrap_or("not set");
    let task = task(spec);
    let mut out = format!(
        "Today: {today}\nExam date: {exam}\n<goal>{goal}</goal>\n\
         <preferences>{preferences}</preferences>\n<topic>{topic}</topic>\n\
         {task}\n\nPassages; cite them as [n].\n<passages>\n"
    );
    for c in cited {
        out.push_str(&prompt::passage_line(c));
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

fn retry_hint(kind: Kind) -> &'static str {
    match kind {
        Kind::Quiz | Kind::Flashcards => "Return the requested JSON object only. Every question or card must cite a supplied passage [n] by including its number in the cites array.",
        Kind::Theory => "Return the requested JSON object only. Cite at least one supplied passage as [n] in the Markdown text.",
        Kind::Mindmap | Kind::Plan => "Return the complete JSON object in the requested shape, grounded in the supplied passages.",
    }
}

/// Asks the default model, once more if the answer is unreadable. `cancel_chat(request_id)`
/// stops it (`cancelled`).
pub async fn run(engine: &Arc<Engine>, prepared: &Prepared, request_id: &str) -> Result<Data> {
    let selection = engine.default_model().ok_or(ai::Error::NoModel)?;
    let topic = prepared.topic.as_deref().unwrap_or_default();
    let mut messages = vec![Message {
        role: Role::User,
        content: prepared.message.clone(),
    }];
    for attempt in 1..=2 {
        let request = ChatRequest {
            provider: Some(selection.provider.clone()),
            model: Some(selection.model.clone()),
            system: Some(system(prepared.kind).to_owned()),
            messages: messages.clone(),
        };
        let done = engine.complete(request, request_id).await?;
        match done.stop_reason {
            StopReason::Cancelled => return Err(TutorError::Cancelled.into()),
            StopReason::Refused => return Err(TutorError::Refused.into()),
            StopReason::MaxTokens => (),
            _ => {
                if let Some(data) = parse::parse(&done.text, &prepared.spec, topic) {
                    return Ok(data);
                }
            }
        }
        if attempt == 1 {
            if !done.text.trim().is_empty() {
                messages.push(Message {
                    role: Role::Assistant,
                    content: done.text,
                });
            }
            messages.push(Message {
                role: Role::User,
                content: retry_hint(prepared.kind).to_owned(),
            });
        }
    }
    Err(TutorError::UnreadableAnswer.into())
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

#[cfg(test)]
#[path = "tests_inputs.rs"]
mod tests_inputs;

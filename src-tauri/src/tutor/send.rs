//! One tutor exchange: find passages, ask the model, stream the answer, save the chat.
//!
//! The library lock is held by `prepare` (retrieval) and by `finish` (file writes) only;
//! the model call in between runs without it.

use super::chats::{self, ChatSummary, Mode, Role, Source, Turn};
use super::notebook::{self, vault_of};
use super::progress;
use super::prompt::{self, Preferences};
use super::{calendar, Error, Notebook, NotebookPatch, Result, TutorError};
use crate::ai::{self, ChatRequest, Engine, Message, StopReason};
use crate::concepts::{self, Concept};
use crate::library::{hybrid, Library};
use crate::scheduler;
use serde::Serialize;
use std::{
    collections::BTreeSet,
    future::Future,
    path::{Path, PathBuf},
    sync::Arc,
};
use tauri::{ipc::Channel, State};
use uuid::Uuid;

const MAX_MESSAGE: usize = 8000;
/// Passages sent along with a message.
const LIMIT: usize = 10;
/// Bytes of the message and of the previous turns used as the search query; with the two
/// newlines they stay under `QUERY_MAX` (the search refuses more than 2048).
const QUERY_MESSAGE: usize = 1000;
const QUERY_PREVIOUS: usize = 400;
/// Bytes of the tutor's last answer added to the query, so "explain the second point" finds it.
const QUERY_ANSWER: usize = 600;
const QUERY_MAX: usize = 2000;
const MAX_MEMORY_IDS: usize = 5000;

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum TutorEvent {
    /// First: the passages the answer may cite as `[n]`.
    Sources {
        items: Vec<Source>,
    },
    Delta {
        text: String,
    },
    /// Last, once the exchange is saved.
    Done {
        stop_reason: StopReason,
    },
    Error {
        error: Error,
    },
}

/// Everything decided under the lock before the model is asked.
pub(super) struct Prepared {
    notebook: Uuid,
    chat: Option<String>,
    mode: Mode,
    message: String,
    sources: Vec<Source>,
    messages: Vec<Message>,
    /// What `add_progress` needs to rebuild `messages`.
    inputs: Inputs,
}

struct Inputs {
    vault: PathBuf,
    today: String,
    notebook: Notebook,
    cited: Vec<prompt::Cited>,
    history: Vec<Turn>,
    active: Vec<Uuid>,
}

impl Prepared {
    /// Adds the student's memory of the concepts to the request. Best effort, and meant to run
    /// without the library lock: it reads the concept files and the review journals.
    pub(super) fn add_progress(&mut self, reviews: &Path) {
        let i = &self.inputs;
        let progress = progress_of(&i.vault, reviews, &i.active, &self.sources);
        if !progress.is_empty() {
            self.messages = prompt::messages(
                &i.today,
                &i.notebook,
                &i.cited,
                &i.history,
                &self.message,
                &progress,
            );
        }
    }
}

pub(super) struct Outcome {
    /// The answer without `<preference>` lines.
    text: String,
    preferences: Vec<String>,
    stop: StopReason,
}

fn head(text: &str, bytes: usize) -> &str {
    &text[..text.floor_char_boundary(bytes)]
}

/// The search query: the message, the previous student message and the tutor's last answer,
/// each cut, at most `QUERY_MAX` bytes in all.
pub(super) fn query_of(message: &str, previous: &str, answer: &str) -> String {
    let query = format!(
        "{}\n{}\n{}",
        head(message, QUERY_MESSAGE),
        head(previous, QUERY_PREVIOUS),
        head(answer, QUERY_ANSWER)
    );
    head(&query, QUERY_MAX).to_owned()
}

/// The student's memory of the concepts anchored in `sources`; empty when there is none or
/// anything fails (the tutor works without it).
fn progress_of(vault: &Path, reviews: &Path, sources: &[Uuid], passages: &[Source]) -> String {
    let Ok(all) = concepts::store::load_all(vault) else {
        return String::new();
    };
    let concepts: Vec<Concept> = all
        .into_iter()
        .filter(|c| c.sources.iter().any(|a| sources.contains(&a.note)))
        .collect();
    // The memory call refuses more than 5,000 ids; the block lists 40 anyway.
    let ids: Vec<Uuid> = concepts.iter().take(MAX_MEMORY_IDS).map(|c| c.id).collect();
    let now = calendar::now();
    match scheduler::memory_at(reviews, &ids, now) {
        Ok(memory) => progress::block(&concepts, &memory, passages, now),
        Err(_) => String::new(),
    }
}

/// Searches the notebook's sources for the message (and the one before it, for context)
/// and builds the request. Call inside `blocking`.
pub(super) fn prepare(
    lib: &Library,
    notebook_id: Uuid,
    chat_id: Option<&str>,
    message: &str,
    source_ids: Option<&[Uuid]>,
    mode: Option<Mode>,
) -> Result<Prepared> {
    let message = message.trim();
    if message.is_empty() || message.chars().count() > MAX_MESSAGE {
        return Err(TutorError::InvalidInput.into());
    }
    let vault = vault_of(lib)?;
    let notebook = notebook::find(&vault, notebook_id)?.notebook;
    let chat = chat_id
        .map(|id| chats::load(&vault, notebook_id, id))
        .transpose()?;
    let mode = mode
        .or(chat.as_ref().map(|c| c.summary.mode))
        .unwrap_or_default();
    let history = chat.map_or_else(Vec::new, |c| c.turns);
    let previous = history.iter().rev().find(|t| t.role == Role::User);
    let answer = history.iter().rev().find(|t| t.role == Role::Tutor);
    let query = query_of(
        message,
        previous.map_or("", |t| &t.text),
        answer.map_or("", |t| &t.text),
    );
    let sources = notebook::active_sources(&notebook, source_ids)?;
    let cited = if sources.is_empty() {
        vec![]
    } else {
        prompt::cite(hybrid::retrieve(lib, &query, Some(&sources), LIMIT)?)
    };
    let today = calendar::today();
    let messages = prompt::messages(&today, &notebook, &cited, &history, message, "");
    Ok(Prepared {
        notebook: notebook_id,
        chat: chat_id.map(str::to_owned),
        mode,
        message: message.to_owned(),
        sources: cited.iter().map(|c| c.source.clone()).collect(),
        messages,
        inputs: Inputs {
            vault,
            today,
            notebook,
            cited,
            history,
            active: sources,
        },
    })
}

/// Streams the answer through `emit`, without the preference lines.
async fn ask(
    engine: &Arc<Engine>,
    prepared: &Prepared,
    request_id: &str,
    emit: &impl Fn(TutorEvent),
) -> Result<Outcome> {
    emit(TutorEvent::Sources {
        items: prepared.sources.clone(),
    });
    let request = ChatRequest {
        provider: None,
        model: None,
        messages: prepared.messages.clone(),
        system: Some(prompt::system(prepared.mode)),
    };
    let (mut filter, mut text) = (Preferences::default(), String::new());
    let mut show = |visible: String| {
        if !visible.is_empty() {
            text.push_str(&visible);
            emit(TutorEvent::Delta { text: visible });
        }
    };
    let done = engine
        .complete_streaming(request, request_id, |piece| show(filter.push(piece)))
        .await?;
    show(filter.finish());
    Ok(Outcome {
        text: text.trim().to_owned(),
        preferences: filter.found,
        stop: done.stop_reason,
    })
}

/// Runs the exchange. `save` stores it (see `finish`); it is called only when the tutor
/// wrote something. Events: sources, deltas, then done or error.
pub(super) async fn send<Saved>(
    engine: &Arc<Engine>,
    request_id: &str,
    emit: impl Fn(TutorEvent),
    prepared: Prepared,
    save: impl FnOnce(Prepared, Outcome) -> Saved,
) -> Result<ChatSummary>
where
    Saved: Future<Output = Result<ChatSummary>>,
{
    let result = async {
        let outcome = ask(engine, &prepared, request_id, &emit).await?;
        let stop = outcome.stop;
        if outcome.text.is_empty() {
            return Err(match stop {
                StopReason::Cancelled => TutorError::Cancelled.into(),
                _ => Error::Ai(ai::Error::BadResponse),
            });
        }
        Ok((save(prepared, outcome).await?, stop))
    }
    .await;
    match result {
        Ok((summary, stop_reason)) => {
            emit(TutorEvent::Done { stop_reason });
            Ok(summary)
        }
        Err(Error::Tutor(TutorError::Cancelled)) => {
            emit(TutorEvent::Done {
                stop_reason: StopReason::Cancelled,
            });
            Err(TutorError::Cancelled.into())
        }
        Err(error) => {
            emit(TutorEvent::Error { error });
            Err(error)
        }
    }
}

/// Bracketed groups of one to three ASCII digits per number, as in parseMarkdown.ts.
pub(super) fn cited_numbers(answer: &str, sources: usize) -> BTreeSet<u32> {
    // ECMAScript whitespace also includes the byte-order mark and excludes NEL.
    let space = |c: char| c == '\u{feff}' || (c.is_whitespace() && c != '\u{85}');
    let mut cited = BTreeSet::new();
    for segment in answer.split('[').skip(1) {
        let Some((group, _)) = segment.split_once(']') else {
            continue;
        };
        if group.starts_with(space) || group.ends_with(space) {
            continue;
        }
        let numbers = group.split(',').map(|part| part.trim_matches(space));
        if numbers
            .clone()
            .all(|n| (1..=3).contains(&n.len()) && n.bytes().all(|digit| digit.is_ascii_digit()))
        {
            cited.extend(
                numbers
                    .filter_map(|n| n.parse::<u32>().ok())
                    .filter(|&n| (1..=sources).contains(&(n as usize))),
            );
        }
    }
    cited
}

/// Saves the exchange: the student's message and the answer with the passages it cites go to
/// the chat file (a new chat on the first message); new preferences join the notebook's.
/// Call inside `blocking`.
pub(super) fn finish(lib: &Library, prepared: Prepared, outcome: Outcome) -> Result<ChatSummary> {
    let vault = vault_of(lib)?;
    let numbers = cited_numbers(&outcome.text, prepared.sources.len());
    let cited = prepared
        .sources
        .into_iter()
        .filter(|s| numbers.contains(&s.n))
        .collect();
    let turns = vec![
        Turn {
            role: Role::User,
            text: prepared.message,
            sources: vec![],
        },
        Turn {
            role: Role::Tutor,
            text: outcome.text,
            sources: cited,
        },
    ];
    let summary = chats::append(
        &vault,
        prepared.notebook,
        prepared.chat.as_deref(),
        turns,
        prepared.mode,
    )?;
    // The exchange is saved now, so a preference that cannot be stored must not fail the send:
    // the app takes a failed send as unsaved and hands the message back to be sent again.
    if !outcome.preferences.is_empty() {
        let _ = learn(&vault, prepared.notebook, &outcome.preferences);
    }
    Ok(summary)
}

/// Adds what the tutor learned about the student to the notebook's preferences.
fn learn(vault: &Path, notebook_id: Uuid, found: &[String]) -> Result<()> {
    let known = notebook::find(vault, notebook_id)?.notebook.preferences;
    let merged = prompt::merge_preferences(&known, found);
    if merged != known {
        let patch = NotebookPatch {
            preferences: Some(merged),
            ..Default::default()
        };
        notebook::update(vault, notebook_id, patch)?;
    }
    Ok(())
}

/// Sends a message to the tutor. Events arrive on `on_event`; `cancel_chat(requestId)` stops
/// the answer. Returns the saved chat; a stop before the first word saves nothing and
/// rejects with `cancelled`.
#[tauri::command]
#[allow(clippy::too_many_arguments)] // flat IPC arguments
pub async fn tutor_send(
    app: tauri::AppHandle,
    ai: State<'_, Arc<Engine>>,
    notebook_id: Uuid,
    chat_id: Option<String>,
    message: String,
    source_ids: Option<Vec<Uuid>>,
    mode: Option<Mode>,
    request_id: String,
    on_event: Channel<TutorEvent>,
) -> Result<ChatSummary> {
    if request_id.is_empty() || request_id.len() > 128 {
        return Err(TutorError::InvalidInput.into());
    }
    let reviews = scheduler::directory(&app).ok();
    let mut prepared = crate::library::blocking(app.clone(), move |lib| {
        Ok(prepare(
            lib,
            notebook_id,
            chat_id.as_deref(),
            &message,
            source_ids.as_deref(),
            mode,
        ))
    })
    .await??;
    if let Some(reviews) = reviews {
        prepared = tauri::async_runtime::spawn_blocking(move || {
            prepared.add_progress(&reviews);
            prepared
        })
        .await
        .map_err(|_| crate::library::Error::Worker)?;
    }
    send(
        ai.inner(),
        &request_id,
        move |event| {
            let _ = on_event.send(event);
        },
        prepared,
        |prepared, outcome| async move {
            crate::library::blocking(app, move |lib| Ok(finish(lib, prepared, outcome))).await?
        },
    )
    .await
}

//! One tutor exchange: find passages, ask the model, stream the answer, save the chat.
//!
//! The library lock is held by `prepare` (retrieval) and by `finish` (file writes) only;
//! the model call in between runs without it.

use super::chats::{self, ChatSummary, Mode, Role, Source, Turn};
use super::notebook::{self, vault_of};
use super::progress;
use super::prompt::{self, Preferences};
use super::{calendar, Error, NotebookPatch, Result, TutorError};
use crate::ai::{self, ChatRequest, Engine, Message, StopReason};
use crate::concepts::{self, Concept};
use crate::library::{hybrid, Library};
use crate::scheduler;
use serde::Serialize;
use std::{future::Future, path::Path, sync::Arc};
use tauri::{ipc::Channel, State};
use uuid::Uuid;

const MAX_MESSAGE: usize = 8000;
/// Passages sent along with a message.
const LIMIT: usize = 10;
/// Bytes of the message and of the previous turns used as the search query (the limit is 2048).
const QUERY_MESSAGE: usize = 1500;
const QUERY_PREVIOUS: usize = 500;
/// Bytes of the tutor's last answer added to the query, so "explain the second point" finds it.
const QUERY_ANSWER: usize = 600;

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
    let ids: Vec<Uuid> = concepts.iter().map(|c| c.id).collect();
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
    reviews: &Path,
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
    let query = format!(
        "{}\n{}\n{}",
        head(message, QUERY_MESSAGE),
        previous.map_or("", |t| head(&t.text, QUERY_PREVIOUS)),
        answer.map_or("", |t| head(&t.text, QUERY_ANSWER))
    );
    let sources = notebook::active_sources(&notebook, source_ids)?;
    let cited = if sources.is_empty() {
        vec![]
    } else {
        prompt::cite(hybrid::retrieve(lib, &query, Some(&sources), LIMIT)?)
    };
    let passages: Vec<Source> = cited.iter().map(|c| c.source.clone()).collect();
    let progress = progress_of(&vault, reviews, &sources, &passages);
    let messages = prompt::messages(
        &calendar::today(),
        &notebook,
        &cited,
        &history,
        message,
        &progress,
    );
    Ok(Prepared {
        notebook: notebook_id,
        chat: chat_id.map(str::to_owned),
        mode,
        message: message.to_owned(),
        sources: cited.into_iter().map(|c| c.source).collect(),
        messages,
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

/// Saves the exchange: the student's message and the answer with the passages it cites go to
/// the chat file (a new chat on the first message); new preferences join the notebook's.
/// Call inside `blocking`.
pub(super) fn finish(lib: &Library, prepared: Prepared, outcome: Outcome) -> Result<ChatSummary> {
    let vault = vault_of(lib)?;
    let cited = prepared
        .sources
        .into_iter()
        .filter(|s| outcome.text.contains(&format!("[{}]", s.n)))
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
    if !outcome.preferences.is_empty() {
        let known = notebook::find(&vault, prepared.notebook)?
            .notebook
            .preferences;
        let merged = prompt::merge_preferences(&known, &outcome.preferences);
        if merged != known {
            let patch = NotebookPatch {
                preferences: Some(merged),
                ..Default::default()
            };
            notebook::update(&vault, prepared.notebook, patch)?;
        }
    }
    Ok(summary)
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
    let reviews = scheduler::directory(&app).map_err(|_| crate::library::Error::Io)?;
    let prepared = crate::library::blocking(app.clone(), move |lib| {
        Ok(prepare(
            lib,
            notebook_id,
            chat_id.as_deref(),
            &message,
            source_ids.as_deref(),
            mode,
            &reviews,
        ))
    })
    .await??;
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

//! IPC of the exam engine. Only these commands read the system clock.
use super::{
    assemble::{assemble, Assembly, Preview, TestRequest},
    attempt::Attempt,
    bank,
    results::{results, summary, Results, Summary},
    review::{review, States},
    scoring::Answer,
    session::{act, Action, Session, State},
    store,
    view::SessionView,
};
use crate::library::{blocking, Library};
use crate::tutor::{notebook, Result, TutorError};
use serde::Serialize;
use std::{
    collections::HashMap,
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};
use uuid::Uuid;

/// Why a test could not be started.
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Refusal {
    /// The notebook already has a session, possibly a damaged one.
    SessionOpen,
    /// The bank has nothing usable for the request.
    NoItems,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(untagged)]
pub enum StartError {
    Refused(Refusal),
    Tutor(crate::tutor::Error),
}

impl From<Refusal> for StartError {
    fn from(e: Refusal) -> Self {
        Self::Refused(e)
    }
}
impl From<crate::tutor::Error> for StartError {
    fn from(e: crate::tutor::Error) -> Self {
        Self::Tutor(e)
    }
}
impl From<crate::library::Error> for StartError {
    fn from(e: crate::library::Error) -> Self {
        Self::Tutor(e.into())
    }
}

fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_millis() as u64)
}

fn dir(lib: &Library, notebook_id: Uuid) -> Result<PathBuf> {
    Ok(notebook::find(&lib.vault_root()?, notebook_id)?.dir)
}

/// When each item was last in a finished attempt, and the seed of the next test: the newest
/// attempt's stamp, so that a preview shows the test that starts, until one more is finished.
fn past(notebook: &Path) -> Result<(HashMap<Uuid, u64>, u64)> {
    let attempts = store::list_attempts(notebook)?;
    let seed = attempts.first().map_or(0, |(stamp, _)| *stamp);
    let mut seen = HashMap::new();
    for (_, attempt) in attempts {
        for entry in &attempt.items {
            let last = seen.entry(entry.item.id).or_insert(0);
            *last = attempt.finished.max(*last);
        }
    }
    Ok((seen, seed))
}

fn assembled(
    lib: &Library,
    notebook_id: Uuid,
    request: &TestRequest,
) -> Result<(PathBuf, Assembly)> {
    let entry = notebook::find(&lib.vault_root()?, notebook_id)?;
    let subject = entry.notebook.ent_subject.ok_or(TutorError::InvalidInput)?;
    let items = bank::list(lib, notebook_id)?;
    let (seen, seed) = past(&entry.dir)?;
    let assembly = assemble(subject, request, &items, &seen, seed)?;
    Ok((entry.dir, assembly))
}

pub(super) fn preview(lib: &Library, notebook_id: Uuid, request: &TestRequest) -> Result<Preview> {
    Ok(assembled(lib, notebook_id, request)?.1.preview)
}

pub(super) fn start(
    lib: &Library,
    notebook_id: Uuid,
    request: &TestRequest,
    now: u64,
) -> std::result::Result<State, StartError> {
    // A session whose time is out is submitted here and no longer in the way.
    if matches!(
        act(&dir(lib, notebook_id)?, Action::Get, now)?,
        State::Open { .. } | State::Damaged
    ) {
        return Err(Refusal::SessionOpen.into());
    }
    let (dir, assembly) = assembled(lib, notebook_id, request)?;
    if assembly.items.is_empty() {
        return Err(Refusal::NoItems.into());
    }
    let session = Session::new(
        assembly.preview.subject,
        assembly.mode,
        assembly.items,
        assembly.preview.limit_ms,
        now,
    );
    store::save_session(&dir, &session)?;
    Ok(State::Open {
        session: Box::new(SessionView::of(&session)),
    })
}

/// The finished attempts, newest first.
pub(super) fn history(notebook: &Path) -> Result<Vec<Summary>> {
    store::list_attempts(notebook)?
        .iter()
        .map(|(stamp, attempt)| summary(*stamp, attempt))
        .collect()
}

#[derive(Debug, Serialize)]
pub struct AttemptDetail {
    pub attempt: Attempt,
    pub results: Results,
    pub review: States,
}

pub(super) fn detail(lib: &Library, notebook: &Path, stamp: u64) -> Result<AttemptDetail> {
    let attempt = store::load_attempt(notebook, stamp)?;
    let results = results(&attempt)?;
    Ok(AttemptDetail {
        review: review(lib, &attempt, &results, None)?,
        results,
        attempt,
    })
}

async fn with_dir<T: Send + 'static>(
    app: tauri::AppHandle,
    notebook_id: Uuid,
    op: impl FnOnce(&Path) -> Result<T> + Send + 'static,
) -> Result<T> {
    blocking(app, move |lib| {
        Ok(dir(lib, notebook_id).and_then(|dir| op(&dir)))
    })
    .await?
}

/// The clock is read once the library is ours, so that calls see it in the order they run.
async fn session(app: tauri::AppHandle, notebook_id: Uuid, action: Action) -> Result<State> {
    with_dir(app, notebook_id, move |dir| act(dir, action, now())).await
}

/// What `request` would give, without starting it.
#[tauri::command]
pub async fn ent_preview_test(
    app: tauri::AppHandle,
    notebook_id: Uuid,
    request: TestRequest,
) -> Result<Preview> {
    blocking(app, move |lib| Ok(preview(lib, notebook_id, &request))).await?
}

#[tauri::command]
pub async fn ent_start_test(
    app: tauri::AppHandle,
    notebook_id: Uuid,
    request: TestRequest,
) -> std::result::Result<State, StartError> {
    blocking(app, move |lib| Ok(start(lib, notebook_id, &request, now()))).await?
}

#[tauri::command]
pub async fn ent_session(app: tauri::AppHandle, notebook_id: Uuid) -> Result<State> {
    session(app, notebook_id, Action::Get).await
}

#[tauri::command]
pub async fn ent_answer(
    app: tauri::AppHandle,
    notebook_id: Uuid,
    task_id: Uuid,
    answer: Answer,
) -> Result<State> {
    let action = Action::Answer {
        task: task_id,
        answer,
    };
    session(app, notebook_id, action).await
}

#[tauri::command]
pub async fn ent_flag(
    app: tauri::AppHandle,
    notebook_id: Uuid,
    task_id: Uuid,
    flagged: bool,
) -> Result<State> {
    let action = Action::Flag {
        task: task_id,
        flagged,
    };
    session(app, notebook_id, action).await
}

#[tauri::command]
pub async fn ent_record_time(
    app: tauri::AppHandle,
    notebook_id: Uuid,
    task_id: Uuid,
    elapsed_ms: u64,
) -> Result<State> {
    let action = Action::Time {
        task: task_id,
        elapsed_ms,
    };
    session(app, notebook_id, action).await
}

#[tauri::command]
pub async fn ent_pause(app: tauri::AppHandle, notebook_id: Uuid) -> Result<State> {
    session(app, notebook_id, Action::Pause).await
}

#[tauri::command]
pub async fn ent_resume(app: tauri::AppHandle, notebook_id: Uuid) -> Result<State> {
    session(app, notebook_id, Action::Resume).await
}

#[tauri::command]
pub async fn ent_submit(app: tauri::AppHandle, notebook_id: Uuid) -> Result<State> {
    session(app, notebook_id, Action::Submit).await
}

/// Throws the open session away without an attempt.
#[tauri::command]
pub async fn ent_discard(app: tauri::AppHandle, notebook_id: Uuid) -> Result<()> {
    with_dir(app, notebook_id, store::remove_session).await
}

#[tauri::command]
pub async fn ent_list_attempts(app: tauri::AppHandle, notebook_id: Uuid) -> Result<Vec<Summary>> {
    with_dir(app, notebook_id, history).await
}

#[tauri::command]
pub async fn ent_get_attempt(
    app: tauri::AppHandle,
    notebook_id: Uuid,
    attempt: u64,
) -> Result<AttemptDetail> {
    blocking(app, move |lib| {
        Ok(dir(lib, notebook_id).and_then(|d| detail(lib, &d, attempt)))
    })
    .await?
}

#[tauri::command]
pub async fn ent_add_to_review(
    app: tauri::AppHandle,
    notebook_id: Uuid,
    attempt: u64,
    task_ids: Vec<Uuid>,
) -> Result<States> {
    blocking(app, move |lib| {
        Ok((|| {
            let attempt = store::load_attempt(&dir(lib, notebook_id)?, attempt)?;
            review(lib, &attempt, &results(&attempt)?, Some(&task_ids))
        })())
    })
    .await?
}

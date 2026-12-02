//! IPC for generating ENT items and reading the bank.
use super::{
    bank::{self, BankItem},
    generate::{self, Progress, Report},
    model::Lang,
    plan::Request,
    prepare::{self, Estimate},
    topics::Medium,
};
use crate::ai::{self, Engine};
use crate::library::blocking;
use crate::tutor::Result;
use std::sync::Arc;
use tauri::{ipc::Channel, State};
use uuid::Uuid;

#[tauri::command]
pub async fn ent_estimate(
    app: tauri::AppHandle,
    ai: State<'_, Arc<Engine>>,
    notebook_id: Uuid,
    request: Request,
    verify: Option<bool>,
) -> Result<Estimate> {
    let selection = ai
        .default_model()
        .map(|d| (d.provider, d.model))
        .ok_or(ai::Error::NoModel)?;
    let verify = verify.unwrap_or(true);
    blocking(app, move |lib| {
        Ok(prepare::estimate(
            lib,
            notebook_id,
            &request,
            verify,
            selection,
        ))
    })
    .await?
}

/// Generates items from the notebook's sources into its bank, reporting after every batch.
/// `verify` (true when absent) asks for blind verification. `ent_cancel(requestId)` stops
/// the job; items already saved stay.
#[tauri::command]
#[allow(clippy::too_many_arguments)] // flat IPC arguments
pub async fn ent_generate(
    app: tauri::AppHandle,
    ai: State<'_, Arc<Engine>>,
    notebook_id: Uuid,
    request: Request,
    lang: Lang,
    medium: Option<Medium>,
    verify: Option<bool>,
    request_id: String,
    on_event: Channel<Progress>,
) -> Result<Report> {
    let job = generate::register(notebook_id, &request_id)?;
    // Fail before searching the sources when there is no model to ask.
    ai.default_model().ok_or(ai::Error::NoModel)?;
    let prepared = blocking(app.clone(), move |lib| {
        let medium = medium.unwrap_or_default();
        let verify = verify.unwrap_or(true);
        Ok(prepare::prepare(
            lib,
            notebook_id,
            &request,
            lang,
            medium,
            verify,
        ))
    })
    .await??;
    let subject = prepared.subject;
    generate::run(
        ai.inner(),
        &prepared,
        &request_id,
        &job.cancel,
        |items| {
            let app = app.clone();
            async move {
                blocking(app, move |lib| {
                    Ok(bank::save(lib, notebook_id, subject, &items))
                })
                .await?
            }
        },
        |progress| {
            let _ = on_event.send(progress);
        },
    )
    .await
}

#[tauri::command]
pub fn ent_cancel(request_id: String) {
    generate::cancel(&request_id);
}

#[tauri::command]
pub async fn ent_list_bank(app: tauri::AppHandle, notebook_id: Uuid) -> Result<Vec<BankItem>> {
    blocking(app, move |lib| Ok(bank::list(lib, notebook_id))).await?
}

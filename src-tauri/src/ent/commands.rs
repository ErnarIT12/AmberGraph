//! IPC for generating ENT items and reading the bank.
use super::{
    bank::{self, BankItem},
    generate::{self, Progress, Report},
    jobs,
    model::Lang,
    plan::Request,
    prepare::{self, Estimate, Terms},
    topics::Medium,
};
use crate::ai::{self, Engine};
use crate::library::blocking;
use crate::tutor::Result;
use std::sync::{Arc, Mutex};
use tauri::{ipc::Channel, State};
use uuid::Uuid;

#[tauri::command]
pub async fn ent_estimate(
    app: tauri::AppHandle,
    ai: State<'_, Arc<Engine>>,
    notebook_id: Uuid,
    request: Request,
    medium: Option<Medium>,
    verify: Option<bool>,
) -> Result<Estimate> {
    let selection = ai
        .default_model()
        .map(|d| (d.provider, d.model))
        .ok_or(ai::Error::NoModel)?;
    let medium = medium.unwrap_or_default();
    let verify = verify.unwrap_or(true);
    blocking(app, move |lib| {
        Ok(prepare::estimate(
            lib,
            notebook_id,
            &request,
            medium,
            verify,
            selection,
        ))
    })
    .await?
}

/// Generates items from the notebook's sources into its bank, reporting after every batch.
/// `provider` and `model` are the ones the student saw in the estimate; the job uses them even
/// if the default changes. `verify` (true when absent) asks for blind verification.
/// `ent_cancel(requestId)` stops the job; items already saved stay.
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
    provider: String,
    model: String,
    request_id: String,
    on_event: Channel<Progress>,
) -> Result<Report> {
    let job = jobs::register(notebook_id, &request_id)?;
    let terms = Terms {
        lang,
        medium: medium.unwrap_or_default(),
        verify: verify.unwrap_or(true),
        model: (provider, model),
    };
    // Fail before searching the sources when the model cannot be asked.
    prepare::check_model(&terms.model)?;
    let cancel = job.cancel.clone();
    let prepared = blocking(app.clone(), move |lib| {
        Ok(prepare::prepare(lib, notebook_id, &request, terms, &cancel))
    })
    .await??;
    let target = Arc::new(Mutex::new(prepared.target.clone()));
    generate::run(
        ai.inner(),
        &prepared,
        &request_id,
        &job.cancel,
        |items| {
            let (app, target) = (app.clone(), target.clone());
            async move {
                blocking(app, move |lib| {
                    Ok(bank::save(lib, &mut crate::sync::lock(&target), &items))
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
    jobs::cancel(&request_id);
}

#[tauri::command]
pub async fn ent_list_bank(app: tauri::AppHandle, notebook_id: Uuid) -> Result<Vec<BankItem>> {
    blocking(app, move |lib| Ok(bank::list(lib, notebook_id))).await?
}

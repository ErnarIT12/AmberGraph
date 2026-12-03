//! IPC for generating ENT items and reading the bank.
use super::{
    bank::{self, BankItem},
    blueprint::Subject,
    generate::{self, Progress, Report},
    jobs,
    model::Lang,
    plan::{ItemType, Request},
    prepare::{self, Estimate, Terms, TopicRef},
    topics::{self, Medium},
};
use crate::ai::{self, Engine};
use crate::library::blocking;
use crate::tutor::{Result, TutorError};
use serde::Serialize;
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

#[derive(Debug, PartialEq, Serialize)]
pub struct TypeTasks {
    pub kind: ItemType,
    pub tasks: u32,
}

/// What a test of a subject can be asked for.
#[derive(Debug, PartialEq, Serialize)]
pub struct SubjectInfo {
    /// The official topics in list order, titled as the generator and the preview title them.
    pub topics: Vec<TopicRef>,
    /// Tasks of the full blueprint.
    pub tasks: u32,
    /// The types the blueprint has, in the order of a test.
    pub types: Vec<TypeTasks>,
}

fn subject_info(subject: Subject, lang: Lang, medium: Medium) -> Result<SubjectInfo> {
    let list = topics::topic_list(subject, medium).ok_or(TutorError::InvalidInput)?;
    let topics = list
        .sections
        .iter()
        .flat_map(|section| &section.topics)
        .map(|topic| TopicRef {
            id: topic.id.clone(),
            title: topic.title(lang.into()).unwrap_or(&topic.id).to_owned(),
        })
        .collect();
    let blueprint = subject.blueprint();
    let types = [
        (ItemType::Single, blueprint.single),
        (ItemType::Context, blueprint.context_blocks.iter().sum()),
        (ItemType::Matching, blueprint.matching),
        (ItemType::Multiple, blueprint.multiple),
    ]
    .into_iter()
    .filter(|&(_, tasks)| tasks > 0)
    .map(|(kind, tasks)| TypeTasks {
        kind,
        tasks: tasks.into(),
    })
    .collect();
    Ok(SubjectInfo {
        topics,
        tasks: blueprint.tasks().into(),
        types,
    })
}

/// The official topics of a subject and the size of its full test. Reads nothing of the vault.
#[tauri::command]
pub fn ent_subject_info(
    subject: Subject,
    lang: Lang,
    medium: Option<Medium>,
) -> Result<SubjectInfo> {
    subject_info(subject, lang, medium.unwrap_or_default())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_subject_lists_its_topics_in_order_and_the_tasks_of_its_blueprint() {
        let info = subject_info(Subject::Chemistry, Lang::Kk, Medium::Native).unwrap();
        assert_eq!(info.topics[0].id, "atomic_structure_and_chemical_bonding");
        assert!(info.topics[0].title.starts_with("Атом"));
        assert_eq!(info.tasks, 40);
        let tasks: Vec<_> = info.types.iter().map(|t| (t.kind, t.tasks)).collect();
        assert_eq!(
            tasks,
            [
                (ItemType::Single, 25),
                (ItemType::Context, 5),
                (ItemType::Matching, 5),
                (ItemType::Multiple, 5),
            ]
        );
    }

    #[test]
    fn a_subject_lists_only_the_types_it_has() {
        let info = subject_info(Subject::ReadingLiteracy, Lang::Ru, Medium::Native).unwrap();
        assert_eq!(info.tasks, 10);
        assert_eq!(
            info.types,
            [TypeTasks {
                kind: ItemType::Context,
                tasks: 10
            }]
        );
    }

    #[test]
    fn the_medium_picks_the_topic_list() {
        let ids = |medium| {
            subject_info(Subject::KazakhLanguage, Lang::Kk, medium)
                .unwrap()
                .topics
                .into_iter()
                .map(|t| t.id)
                .collect::<Vec<_>>()
        };
        assert_ne!(ids(Medium::Native), ids(Medium::Second));
    }
}

//! Everything a generation job decides before the model is asked: the cost shown to the
//! student, the passages for every official topic and the planned slots. Runs under the
//! library lock.

use super::{
    bank,
    blueprint::Subject,
    draft::Passage,
    generate::MAX_FIXES,
    model::Lang,
    plan::{self, Request, Slot},
    store,
    topics::{self, Medium},
};
use crate::ai;
use crate::library::{hybrid, Library};
use crate::tutor::notebook;
use crate::tutor::prompt::{self, safe};
use crate::tutor::{Notebook, Result, TutorError};
use serde::Serialize;
use std::{collections::HashMap, sync::Arc};
use uuid::Uuid;

/// Passages retrieved for a topic.
pub(super) const PER_TOPIC: usize = 6;
/// Bytes of a topic title used as a search query (the limit is 2048).
const QUERY: usize = 500;

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct TopicRef {
    pub id: String,
    pub title: String,
}

/// What the student is told before a job starts.
#[derive(Debug, PartialEq, Serialize)]
pub struct Estimate {
    pub items: usize,
    /// Questions, counting each one in a context block.
    pub tasks: usize,
    /// Model calls if every item is accepted at once, and if every item needs every retry.
    /// Re-asking after an unreadable answer is not counted.
    pub min_calls: usize,
    pub max_calls: usize,
    pub provider: String,
    pub provider_name: String,
    pub model: String,
    /// Passages from the sources go to the provider's servers.
    pub leaves_device: bool,
}

pub(super) struct Planned {
    pub slot: Slot,
    pub title: String,
    pub passages: Arc<[Passage]>,
}

/// Everything decided under the lock before the model is asked.
pub struct Prepared {
    pub notebook: Uuid,
    pub subject: Subject,
    pub(super) lang: Lang,
    /// Whether items must pass blind verification.
    pub(super) verify: bool,
    /// The notebook's goal and preferences, neutralised.
    pub(super) student: String,
    pub(super) requested: usize,
    pub(super) slots: Vec<Planned>,
    pub(super) missing: Vec<TopicRef>,
}

fn entry_for(lib: &Library, id: Uuid) -> Result<(notebook::Entry, Subject, Vec<Uuid>)> {
    let entry = notebook::find(&lib.vault_root()?, id)?;
    let subject = entry.notebook.ent_subject.ok_or(TutorError::InvalidInput)?;
    let sources = notebook::active_sources(&entry.notebook, None)?;
    if sources.is_empty() {
        return Err(TutorError::NoPassages.into());
    }
    Ok((entry, subject, sources))
}

/// The cost of a request, without searching the sources: a test over sources that cover
/// only part of the subject comes out shorter.
pub(crate) fn estimate(
    lib: &Library,
    notebook_id: Uuid,
    request: &Request,
    verify: bool,
    (provider, model): (String, String),
) -> Result<Estimate> {
    let (_, subject, _) = entry_for(lib, notebook_id)?;
    let shapes = plan::shapes(subject, request)?;
    let (name, local) = ai::provider_summary(&provider).ok_or(ai::Error::UnknownProvider)?;
    let items = shapes.len();
    let tasks = shapes.iter().map(|s| usize::from(s.questions)).sum();
    let checks = if verify { items } else { 0 };
    let calls = plan::batches(shapes).len() + checks;
    Ok(Estimate {
        items,
        tasks,
        min_calls: calls,
        max_calls: calls * (1 + MAX_FIXES),
        provider_name: name.to_owned(),
        provider,
        model,
        leaves_device: !local,
    })
}

fn student(nb: &Notebook) -> String {
    let goal = match nb.goal.trim() {
        "" => "not set".to_owned(),
        goal => safe(goal),
    };
    let mut out = format!("Goal: {goal}\n");
    for preference in &nb.preferences {
        out.push_str(&format!("Student preference: {}\n", safe(preference)));
    }
    out
}

/// The best passages of the sources for a topic, each with its source's hash.
fn passages(
    lib: &Library,
    sources: &[Uuid],
    title: &str,
    hashes: &mut HashMap<Uuid, String>,
) -> Result<Vec<Passage>> {
    let query = &title[..title.floor_char_boundary(QUERY)];
    let found = hybrid::retrieve(lib, query, Some(sources), PER_TOPIC)?;
    prompt::cite(found)
        .into_iter()
        .map(|cited| {
            let id = cited.source.document_id;
            let source_sha256 = match hashes.get(&id) {
                Some(hash) => hash.clone(),
                None => {
                    let hash = bank::source_hash(&lib.note_text(id)?);
                    hashes.insert(id, hash.clone());
                    hash
                }
            };
            Ok(Passage {
                source: cited.source,
                text: cited.text,
                source_sha256,
            })
        })
        .collect()
}

/// Checks the input, searches the sources for every official topic and plans the slots over
/// those they cover. Call inside `blocking`.
pub(crate) fn prepare(
    lib: &Library,
    notebook_id: Uuid,
    request: &Request,
    lang: Lang,
    medium: Medium,
    verify: bool,
) -> Result<Prepared> {
    let (entry, subject, sources) = entry_for(lib, notebook_id)?;
    let shapes = plan::shapes(subject, request)?;
    let list = topics::topic_list(subject, medium).ok_or(TutorError::InvalidInput)?;
    let title_lang = match lang {
        Lang::Ru => topics::Lang::Ru,
        Lang::Kk => topics::Lang::Kk,
    };
    // Counted before retrieval gives the lock back, while `entry.dir` is certainly current.
    let offset = store::list_items(&entry.dir)?.len();
    let (mut covered, mut missing) = (Vec::new(), Vec::new());
    let (mut found, mut hashes) = (HashMap::new(), HashMap::new());
    let mut programme = 0;
    for topic in list.sections.iter().flat_map(|s| &s.topics) {
        programme += 1;
        let title = topic.title(title_lang).unwrap_or(&topic.id);
        let hits = passages(lib, &sources, title, &mut hashes)?;
        if hits.is_empty() {
            missing.push(TopicRef {
                id: topic.id.clone(),
                title: title.to_owned(),
            });
        } else {
            covered.push(topic);
            found.insert(topic.id.as_str(), (title, Arc::<[Passage]>::from(hits)));
        }
    }
    let requested = shapes.len();
    let slots: Vec<Planned> = plan::plan(shapes, &covered, programme, request, offset)
        .into_iter()
        .filter_map(|slot| {
            let (title, passages) = found.get(slot.topic.id.as_str())?;
            Some(Planned {
                slot,
                title: (*title).to_owned(),
                passages: passages.clone(),
            })
        })
        .collect();
    if slots.is_empty() {
        return Err(TutorError::NoPassages.into());
    }
    Ok(Prepared {
        notebook: notebook_id,
        subject,
        lang,
        verify,
        student: student(&entry.notebook),
        requested,
        slots,
        missing,
    })
}

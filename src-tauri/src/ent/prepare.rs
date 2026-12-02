//! Everything a generation job decides before the model is asked: the cost shown to the
//! student, the passages for every official topic and the planned slots. Runs under the
//! library lock.

use super::{
    bank,
    batch::MAX_FIXES,
    blueprint::Subject,
    draft::Passage,
    jobs::Cancel,
    model::{require, Lang},
    plan::{self, Request, Slot},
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
const QUERY: usize = 1500;
/// Bytes of the notebook's goal, and of its preferences, sent with every drafting call.
const STUDENT_FIELD: usize = 1200;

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

/// What the student agreed to, apart from the request itself.
#[derive(Clone)]
pub struct Terms {
    pub lang: Lang,
    pub medium: Medium,
    /// Whether items must pass blind verification.
    pub verify: bool,
    /// The provider and model shown with the estimate; the whole job uses them.
    pub model: (String, String),
}

pub(super) struct Planned {
    pub slot: Slot,
    pub title: String,
    pub passages: Arc<[Passage]>,
}

/// Everything decided under the lock before the model is asked.
pub struct Prepared {
    pub target: bank::Target,
    pub(super) terms: Terms,
    /// The notebook's goal and preferences, neutralised.
    pub(super) student: String,
    pub(super) requested: usize,
    /// Empty only if the job was cancelled while the sources were searched.
    pub(super) slots: Vec<Planned>,
    pub(super) missing: Vec<TopicRef>,
}

/// The provider's name and whether it runs on this device. The ids come over IPC, so they are
/// held to the engine's own rules (`ai::valid_model`).
pub fn check_model((provider, model): &(String, String)) -> Result<(&'static str, bool)> {
    require((1..=200).contains(&model.len()) && model.bytes().all(|b| b.is_ascii_graphic()))?;
    Ok(ai::provider_summary(provider).ok_or(ai::Error::UnknownProvider)?)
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
    medium: Medium,
    verify: bool,
    selection: (String, String),
) -> Result<Estimate> {
    let (_, subject, _) = entry_for(lib, notebook_id)?;
    let shapes = plan::shapes(subject, request)?;
    let list = topics::topic_list(subject, medium).ok_or(TutorError::InvalidInput)?;
    plan::asked_topics(list, request)?;
    let (name, local) = check_model(&selection)?;
    let items = shapes.len();
    let tasks = shapes.iter().map(|s| usize::from(s.questions)).sum();
    let checks = if verify { items } else { 0 };
    let calls = plan::batches(shapes).len() + checks;
    let (provider, model) = selection;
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

/// The notebook's goal and preferences, each on one line and bounded, as Studio sends them.
fn student(nb: &Notebook) -> String {
    let field = |text: &str| {
        let line = text.split_whitespace().collect::<Vec<_>>().join(" ");
        safe(&line[..line.floor_char_boundary(STUDENT_FIELD)])
    };
    format!(
        "<goal>{}</goal>\n<preferences>{}</preferences>\n",
        field(&nb.goal),
        field(&nb.preferences.join(" | "))
    )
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

/// Checks the input, searches the sources for every topic asked about and plans the slots over
/// those they cover. A cancelled search plans nothing. Call inside `blocking`.
pub(crate) fn prepare(
    lib: &Library,
    notebook_id: Uuid,
    request: &Request,
    terms: Terms,
    cancel: &Cancel,
) -> Result<Prepared> {
    let (entry, subject, sources) = entry_for(lib, notebook_id)?;
    let shapes = plan::shapes(subject, request)?;
    let list = topics::topic_list(subject, terms.medium).ok_or(TutorError::InvalidInput)?;
    let asked = plan::asked_topics(list, request)?;
    check_model(&terms.model)?;
    let title_lang = match terms.lang {
        Lang::Ru => topics::Lang::Ru,
        Lang::Kk => topics::Lang::Kk,
    };
    // Read before retrieval gives the lock back, while the notebook is certainly current.
    let target = bank::Target::new(lib.vault_root()?, notebook_id, subject);
    let student = student(&entry.notebook);
    let offset = bank::list(lib, notebook_id)?
        .iter()
        .filter(|b| b.subject == subject && !b.stale)
        .count();
    let (mut covered, mut missing) = (Vec::new(), Vec::new());
    let (mut found, mut hashes) = (HashMap::new(), HashMap::new());
    for &topic in &asked {
        if cancel.is_cancelled() {
            break;
        }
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
    let programme = list.sections.iter().map(|s| s.topics.len()).sum();
    let cancelled = cancel.is_cancelled();
    let slots: Vec<Planned> = plan::plan(shapes, &covered, programme, request, offset)
        .into_iter()
        .filter(|_| !cancelled)
        .filter_map(|slot| {
            let (title, passages) = found.get(slot.topic.id.as_str())?;
            Some(Planned {
                slot,
                title: (*title).to_owned(),
                passages: passages.clone(),
            })
        })
        .collect();
    if slots.is_empty() && !cancelled {
        return Err(TutorError::NoPassages.into());
    }
    Ok(Prepared {
        target,
        terms,
        student,
        requested,
        slots,
        missing,
    })
}

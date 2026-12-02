//! One generation job: plan slots over the topics the sources cover, then batch by batch
//! draft, check, verify blind (unless the student turned that off) and hand the accepted
//! items to be saved.
//!
//! `prepare` (retrieval, under the library lock) comes first; `run` asks the model without
//! the lock and saves through the caller after every batch, so a cancelled or failed job
//! keeps its work.

use super::{
    draft::{self, Order, Passage},
    model::Item,
    plan::{self, ItemType},
    prepare::{Planned, Prepared, TopicRef, PER_TOPIC},
    verify, Reason,
};
use crate::ai::{self, Engine, ResponseFormat};
use crate::concepts::{
    extract::{Model, Stop},
    ConceptError,
};
use crate::tutor::{Result, TutorError};
use serde::Serialize;
use serde_json::Value;
use std::{
    collections::{HashMap, HashSet},
    future::Future,
    sync::{Arc, Mutex},
};
use tokio::sync::Notify;
use uuid::Uuid;

/// Passages one drafting call carries; with the size cap of a passage they stay within what
/// the tutor sends.
const CALL_PASSAGES: usize = 10;
/// Times a rejected item is sent back before it is dropped.
pub(super) const MAX_FIXES: usize = 2;
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Dropped {
    pub topic: String,
    pub kind: ItemType,
    pub reason: Reason,
}

/// Sent after every batch.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Progress {
    pub batch: usize,
    pub batches: usize,
    /// Items saved so far.
    pub accepted: usize,
    /// Items dropped in this batch.
    pub dropped: Vec<Dropped>,
    /// Topics found missing so far.
    pub missing: Vec<TopicRef>,
}

#[derive(Debug, PartialEq, Serialize)]
pub struct Report {
    /// Items the request asked for, and the ones planned on the covered topics.
    pub requested: usize,
    pub planned: usize,
    pub accepted: usize,
    pub dropped: Vec<Dropped>,
    pub missing: Vec<TopicRef>,
    pub cancelled: bool,
}

// ---------------------------------------------------------------- running jobs

struct Active {
    notebook: Uuid,
    request_id: String,
    cancel: Arc<Notify>,
}

static ACTIVE: Mutex<Vec<Active>> = Mutex::new(Vec::new());

/// A notebook's place among the running jobs, held until dropped.
pub struct Registration {
    notebook: Uuid,
    pub cancel: Arc<Notify>,
}

impl Drop for Registration {
    fn drop(&mut self) {
        crate::sync::lock(&ACTIVE).retain(|a| a.notebook != self.notebook);
    }
}

/// One job per notebook (`busy`).
pub fn register(notebook: Uuid, request_id: &str) -> Result<Registration> {
    if request_id.is_empty() || request_id.len() > 128 {
        return Err(TutorError::InvalidInput.into());
    }
    let mut active = crate::sync::lock(&ACTIVE);
    if active
        .iter()
        .any(|a| a.notebook == notebook || a.request_id == request_id)
    {
        return Err(TutorError::Busy.into());
    }
    let cancel = Arc::new(Notify::new());
    active.push(Active {
        notebook,
        request_id: request_id.to_owned(),
        cancel: cancel.clone(),
    });
    Ok(Registration { notebook, cancel })
}

/// Ends the job's current model call and every later one. Unknown ids are ignored.
pub fn cancel(request_id: &str) {
    for job in crate::sync::lock(&ACTIVE)
        .iter()
        .filter(|a| a.request_id == request_id)
    {
        job.cancel.notify_one();
    }
}

// ---------------------------------------------------------------- one batch

struct Askers<'a> {
    writer: Model<'a>,
    reader: Model<'a>,
    /// The response formats, lowered for the rest of the job if the provider rejects one.
    writing: Option<ResponseFormat>,
    reading: Option<ResponseFormat>,
}

#[derive(Default)]
struct Outcome {
    accepted: Vec<Item>,
    dropped: Vec<Dropped>,
    /// Topics the model said the passages do not support.
    unsupported: Vec<TopicRef>,
    /// Why the batch, and with it the job, ended early.
    stopped: Option<Stop>,
}

/// An answer that stays unusable costs its items, not the job.
fn unusable(stop: &Stop) -> bool {
    matches!(
        stop,
        Stop::Failed(crate::concepts::Error::Concept(
            ConceptError::UnreadableAnswer | ConceptError::Refused
        ))
    )
}

/// The passages of a call, each topic once, and every slot's numbers in that list.
fn gather<'a>(slots: &[&'a Planned]) -> (Vec<&'a Passage>, Vec<Vec<usize>>) {
    let distinct: HashSet<&str> = slots.iter().map(|p| p.slot.topic.id.as_str()).collect();
    let each = (CALL_PASSAGES / distinct.len().max(1)).clamp(1, PER_TOPIC);
    let mut list: Vec<&Passage> = Vec::new();
    let mut at: HashMap<&str, Vec<usize>> = HashMap::new();
    let numbers = slots
        .iter()
        .map(|planned| {
            at.entry(planned.slot.topic.id.as_str())
                .or_insert_with(|| {
                    let first = list.len() + 1;
                    list.extend(planned.passages.iter().take(each));
                    (first..=list.len()).collect()
                })
                .clone()
        })
        .collect();
    (list, numbers)
}

struct Pending<'a> {
    planned: &'a Planned,
    rejected: Option<(Reason, Option<Value>)>,
}

/// Whether a second call, given only the item and its cited passages, answers with the key.
async fn confirmed(
    askers: &mut Askers<'_>,
    item: &Item,
    passages: &[&Passage],
) -> std::result::Result<bool, Stop> {
    let answers = askers
        .reader
        .ask_with_format(
            verify::message(item, passages),
            &mut askers.reading,
            verify::parse,
        )
        .await?;
    Ok(verify::agrees(item, &answers))
}

async fn batch(askers: &mut Askers<'_>, prepared: &Prepared, slots: &[Planned]) -> Outcome {
    let mut out = Outcome::default();
    let mut pending: Vec<Pending> = slots
        .iter()
        .map(|planned| Pending {
            planned,
            rejected: None,
        })
        .collect();
    for _ in 0..=MAX_FIXES {
        if pending.is_empty() {
            break;
        }
        let asked: Vec<&Planned> = pending.iter().map(|p| p.planned).collect();
        let (passages, numbers) = gather(&asked);
        let orders: Vec<Order> = pending
            .iter()
            .zip(numbers)
            .map(|(p, passages)| Order {
                slot: &p.planned.slot,
                title: &p.planned.title,
                passages,
                rejected: p.rejected.as_ref(),
            })
            .collect();
        let message = draft::message(
            prepared.subject,
            prepared.lang,
            &prepared.student,
            &passages,
            &orders,
        );
        let answer = match askers
            .writer
            .ask_with_format(message, &mut askers.writing, draft::parse)
            .await
        {
            Ok(answer) => answer,
            Err(stop) if unusable(&stop) => {
                for p in &mut pending {
                    p.rejected = Some((Reason::Unreadable, None));
                }
                continue;
            }
            Err(stop) => {
                out.stopped = Some(stop);
                return out;
            }
        };
        let mut again = Vec::new();
        for (i, mut p) in pending.into_iter().enumerate() {
            let number = i + 1;
            if answer.unsupported(number) {
                out.unsupported.push(TopicRef {
                    id: p.planned.slot.topic.id.clone(),
                    title: p.planned.title.clone(),
                });
                continue;
            }
            let Some(written) = answer.item(number) else {
                p.rejected = Some((Reason::NotWritten, None));
                again.push(p);
                continue;
            };
            let item = draft::assemble(
                written,
                prepared.subject,
                prepared.lang,
                &p.planned.slot,
                &passages,
            );
            let reason = match item {
                Err(reason) => reason,
                Ok(item) if !prepared.verify => {
                    out.accepted.push(item);
                    continue;
                }
                Ok(mut item) => match confirmed(askers, &item, &passages).await {
                    Ok(true) => {
                        item.verified = true;
                        out.accepted.push(item);
                        continue;
                    }
                    Ok(false) => Reason::Disagreed,
                    Err(stop) if unusable(&stop) => Reason::Unreadable,
                    Err(stop) => {
                        out.stopped = Some(stop);
                        return out;
                    }
                },
            };
            p.rejected = Some((reason, Some(written.clone())));
            again.push(p);
        }
        pending = again;
    }
    out.dropped = pending
        .into_iter()
        .map(|p| Dropped {
            topic: p.planned.slot.topic.id.clone(),
            kind: p.planned.slot.shape.kind,
            reason: p.rejected.map_or(Reason::NotWritten, |r| r.0),
        })
        .collect();
    out
}

fn kind_of(item: &Item) -> ItemType {
    use super::model::Content;
    match item.content {
        Content::Single { .. } => ItemType::Single,
        Content::Context { .. } => ItemType::Context,
        Content::Matching { .. } => ItemType::Matching,
        Content::Multiple { .. } => ItemType::Multiple,
    }
}

/// Runs the job with the default model. `save` stores a batch's accepted items and returns
/// the ids it left out as repeats; `emit` follows. A cancelled job reports what it saved; a
/// failing provider ends the job with its error, and saved items stay.
pub async fn run<F>(
    engine: &Arc<Engine>,
    prepared: &Prepared,
    request_id: &str,
    cancel: &Notify,
    mut save: impl FnMut(Vec<Item>) -> F,
    emit: impl Fn(Progress),
) -> Result<Report>
where
    F: Future<Output = Result<HashSet<Uuid>>>,
{
    let (provider, model) = engine
        .default_model()
        .map(|d| (d.provider, d.model))
        .ok_or(ai::Error::NoModel)?;
    let asker = |system| Model {
        engine,
        system,
        provider: &provider,
        model: &model,
        request_id,
        cancel,
    };
    let mut askers = Askers {
        writer: asker(draft::SYSTEM),
        reader: asker(verify::SYSTEM),
        writing: Some(draft::format()),
        reading: Some(verify::format()),
    };
    let sizes = plan::batches(prepared.slots.iter().map(|p| p.slot.shape));
    let mut report = Report {
        requested: prepared.requested,
        planned: prepared.slots.len(),
        accepted: 0,
        dropped: Vec::new(),
        missing: prepared.missing.clone(),
        cancelled: false,
    };
    let (mut written, mut unsupported) = (HashSet::new(), Vec::<TopicRef>::new());
    let mut rest = prepared.slots.as_slice();
    for (done, &size) in sizes.iter().enumerate() {
        let (slots, later) = rest.split_at(size);
        rest = later;
        let mut outcome = batch(&mut askers, prepared, slots).await;
        let accepted = std::mem::take(&mut outcome.accepted);
        if !accepted.is_empty() {
            let repeats = save(accepted.clone()).await?;
            for item in accepted {
                if repeats.contains(&item.id) {
                    outcome.dropped.push(Dropped {
                        kind: kind_of(&item),
                        topic: item.topic,
                        reason: Reason::Duplicate,
                    });
                } else {
                    report.accepted += 1;
                    written.insert(item.topic);
                }
            }
        }
        unsupported.append(&mut outcome.unsupported);
        // A topic is missing only if no slot on it produced an item.
        report.missing.clone_from(&prepared.missing);
        for topic in &unsupported {
            if !written.contains(&topic.id) && !report.missing.contains(topic) {
                report.missing.push(topic.clone());
            }
        }
        report.dropped.extend(outcome.dropped.iter().cloned());
        report.cancelled = matches!(outcome.stopped, Some(Stop::Cancelled));
        emit(Progress {
            batch: done + 1,
            batches: sizes.len(),
            accepted: report.accepted,
            dropped: outcome.dropped,
            missing: report.missing.clone(),
        });
        if let Some(Stop::Failed(error)) = outcome.stopped {
            return Err(error.into());
        }
        if report.cancelled {
            break;
        }
    }
    Ok(report)
}

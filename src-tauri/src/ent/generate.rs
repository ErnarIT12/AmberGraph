//! One generation job: plan slots over the topics the sources cover, then batch by batch
//! draft, check, verify blind (unless the student turned that off) and hand the accepted
//! items to be saved.
//!
//! `prepare` (retrieval, under the library lock) comes first; `run` asks the model without
//! the lock and saves through the caller after every batch, so a cancelled or failed job
//! keeps its work.

use super::{
    batch::{self, Askers},
    draft,
    jobs::Cancel,
    model::{Content, Item},
    plan::{self, ItemType},
    prepare::{Prepared, TopicRef},
    verify, Reason,
};
use crate::ai::Engine;
use crate::concepts::extract::{Model, Stop};
use crate::tutor::Result;
use serde::Serialize;
use std::{collections::HashSet, future::Future, sync::Arc};
use uuid::Uuid;

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Dropped {
    pub topic: String,
    pub kind: ItemType,
    pub reason: Reason,
}

/// Sent after every batch, but no longer once the job is cancelled.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Progress {
    pub batch: usize,
    pub batches: usize,
    /// Items saved so far.
    pub accepted: usize,
    /// Items dropped in this batch.
    pub dropped: Vec<Dropped>,
    /// Topics found missing so far, as in `Report::missing`.
    pub missing: Vec<TopicRef>,
}

#[derive(Debug, PartialEq, Serialize)]
pub struct Report {
    /// Items the request asked for, and the ones planned on the covered topics.
    pub requested: usize,
    pub planned: usize,
    pub accepted: usize,
    pub dropped: Vec<Dropped>,
    /// Official topics found without any passage in the sources, and topics the model called
    /// unsupported, or only wrote off-topic items for, when no item was written for them.
    /// Topics no slot reached are not judged yet, so their absence here promises nothing.
    pub missing: Vec<TopicRef>,
    pub cancelled: bool,
}

fn kind_of(item: &Item) -> ItemType {
    match item.content {
        Content::Single { .. } => ItemType::Single,
        Content::Context { .. } => ItemType::Context,
        Content::Matching { .. } => ItemType::Matching,
        Content::Multiple { .. } => ItemType::Multiple,
    }
}

/// Runs the job with the model the student agreed to. `save` stores a batch's accepted items
/// and returns the ids it left out as repeats; `emit` follows. A cancelled job reports what it
/// saved; a failing provider ends the job with its error, and saved items stay.
pub async fn run<F>(
    engine: &Arc<Engine>,
    prepared: &Prepared,
    request_id: &str,
    cancel: &Cancel,
    mut save: impl FnMut(Vec<Item>) -> F,
    emit: impl Fn(Progress),
) -> Result<Report>
where
    F: Future<Output = Result<HashSet<Uuid>>>,
{
    let (provider, model) = &prepared.terms.model;
    let asker = |system| Model {
        engine,
        system,
        provider,
        model,
        request_id,
        cancel: cancel.call(),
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
    let (mut written, mut uncovered) = (HashSet::new(), Vec::<TopicRef>::new());
    let mut rest = prepared.slots.as_slice();
    for (done, &size) in sizes.iter().enumerate() {
        if cancel.is_cancelled() {
            break;
        }
        let (slots, later) = rest.split_at(size);
        rest = later;
        let mut outcome = batch::run(&mut askers, prepared, slots).await;
        let accepted = std::mem::take(&mut outcome.accepted);
        if !accepted.is_empty() {
            let repeats = save(accepted.clone()).await?;
            for item in accepted {
                written.insert(item.topic.clone());
                if repeats.contains(&item.id) {
                    outcome.dropped.push(duplicate(item));
                } else {
                    report.accepted += 1;
                }
            }
        }
        uncovered.append(&mut outcome.uncovered);
        report.missing.clone_from(&prepared.missing);
        for topic in &uncovered {
            if !written.contains(&topic.id) && !report.missing.contains(topic) {
                report.missing.push(topic.clone());
            }
        }
        report.dropped.extend(outcome.dropped.iter().cloned());
        report.cancelled = matches!(outcome.stopped, Some(Stop::Cancelled));
        if !report.cancelled && !cancel.is_cancelled() {
            emit(Progress {
                batch: done + 1,
                batches: sizes.len(),
                accepted: report.accepted,
                dropped: outcome.dropped,
                missing: report.missing.clone(),
            });
        }
        if let Some(Stop::Failed(error)) = outcome.stopped {
            return Err(error.into());
        }
        if report.cancelled {
            break;
        }
    }
    report.cancelled |= cancel.is_cancelled();
    Ok(report)
}

fn duplicate(item: Item) -> Dropped {
    Dropped {
        kind: kind_of(&item),
        topic: item.topic,
        reason: Reason::Duplicate,
    }
}
